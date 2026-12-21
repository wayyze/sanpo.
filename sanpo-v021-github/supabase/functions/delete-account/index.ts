// Deploy as "delete-account" with JWT verification enabled.
// The service role exists only in the Edge Function environment.
import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const production = "https://sanpo.wayyzebaig.workers.dev";
const allowedOrigins = new Set([production, ...(Deno.env.get("SANPO_ALLOWED_ORIGINS") || "").split(",").map(s => s.trim()).filter(Boolean)]);
const authOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const recentMethods = new Set(["password", "oauth", "otp", "recovery", "magiclink", "email/signup", "totp", "webauthn"]);
function recentlyAuthenticated(claims) {
  const now = Math.floor(Date.now()/1000);
  return Array.isArray(claims.amr) && claims.amr.some(a => recentMethods.has(a.method) &&
    Number.isFinite(a.timestamp) && a.timestamp <= now+30 && now-a.timestamp <= 600);
}
async function handle(request) {
  const origin = request.headers.get("Origin");
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", "Vary": "Origin" };
  if (origin && allowedOrigins.has(origin)) Object.assign(headers, {
    "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info"
  });
  const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers});
  if(origin&&!allowedOrigins.has(origin))return reply(403,{code:"ORIGIN_NOT_ALLOWED"});
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(request.method!=="POST")return reply(405,{code:"METHOD_NOT_ALLOWED"});
  const token=request.headers.get("Authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if(!token)return reply(401,{code:"AUTH_REQUIRED"});
  let payload;
  try {
    if(Number(request.headers.get("Content-Length")||0)>1024)return reply(400,{code:"INVALID_CONFIRMATION"});
    const raw=await request.text();if(raw.length>1024)return reply(400,{code:"INVALID_CONFIRMATION"});
    payload=JSON.parse(raw);
  }catch{return reply(400,{code:"INVALID_CONFIRMATION"});}
  if(!payload||typeof payload!=="object"||Array.isArray(payload)||Object.keys(payload).length!==1||payload.confirm!=="DELETE")
    return reply(400,{code:"INVALID_CONFIRMATION"});
  const url=Deno.env.get("SUPABASE_URL"), secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!secret)return reply(503,{code:"SERVICE_UNAVAILABLE"});
  try {
    const admin=createClient(url,secret,authOptions);
    const userResult=await admin.auth.getUser(token);
    const user=userResult.data?.user;
    if(userResult.error||!user||user.is_anonymous||!uuid.test(user.id))return reply(401,{code:"AUTH_REQUIRED"});
    const claimsResult=await admin.auth.getClaims(token);
    const claims=claimsResult.data?.claims;
    if(claimsResult.error||!claims||claims.sub!==user.id||claims.role!=="authenticated"||!uuid.test(claims.session_id||""))
      return reply(401,{code:"AUTH_REQUIRED"});
    if(!recentlyAuthenticated(claims))return reply(403,{code:"RECENT_LOGIN_REQUIRED"});
    // A verified, unexpired JWT can outlive a revoked session. Check the live session too.
    const active=await admin.rpc("sanpo_deletion_session_active",{p_user_id:user.id,p_session_id:claims.session_id});
    if(active.error)return reply(503,{code:"SERVICE_UNAVAILABLE"});
    if(active.data!==true)return reply(401,{code:"AUTH_REQUIRED"});
    // Only the identity from verified auth is used. Never accept a target user ID from the caller.
    const removed=await admin.auth.admin.deleteUser(user.id,false);
    if(removed.error)return reply(502,{code:"DELETION_FAILED"});
    return reply(200,{deleted:true});
  }catch{return reply(503,{code:"SERVICE_UNAVAILABLE"});}
}
Deno.serve(handle);
