const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../supabase/functions/delete-account/index.ts'),'utf8').replace(/^import .*;$/m,'');
const origin='https://sanpo.wayyzebaig.workers.dev',preview='https://preview.example.test';
const id='11111111-1111-4111-8111-111111111111',sid='22222222-2222-4222-8222-222222222222';
async function scenario(opts={}){
  let deleted=[],checks=[],handler;
  const now=Math.floor(Date.now()/1000);
  const claims={sub:id,role:'authenticated',session_id:sid,amr:[{method:'password',timestamp:now-30}],...opts.claims};
  const admin={auth:{
    getUser:async token=>({data:{user:opts.invalid?null:{id,is_anonymous:!!opts.anonymous}},error:opts.invalid?Error('bad'):null}),
    getClaims:async token=>({data:{claims},error:opts.badClaims?Error('bad'):null}),
    admin:{deleteUser:async (target,soft)=>{deleted.push([target,soft]);return {error:opts.deleteFails?Error('failed'):null}}}
  },rpc:async (name,args)=>{checks.push([name,args]);return {data:opts.revoked?false:true,error:opts.rpcFails?Error('db'):null}}};
  const env={SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'server-only',SANPO_ALLOWED_ORIGINS:preview};
  if(opts.noSecret)delete env.SUPABASE_SERVICE_ROLE_KEY;
  const Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
  new Function('Deno','createClient',src)(Deno,()=>admin);
  const method=opts.method||'POST',headers={Origin:opts.origin||origin};
  if(!opts.noAuth)headers.Authorization='Bearer valid-test-token';
  const req=new Request('https://test.supabase.co/functions/v1/delete-account',{method,headers,...(method==='POST'?{body:opts.body===undefined?JSON.stringify({confirm:'DELETE'}):opts.body}:{})});
  const response=await handler(req);
  return {status:response.status,body:response.status===204?null:await response.json(),deleted,checks,cors:response.headers.get('access-control-allow-origin')};
}
(async()=>{
  let n=0;
  const ok=await scenario();assert.equal(ok.status,200);assert.deepEqual(ok.deleted,[[id,false]]);assert.equal(ok.body.deleted,true);assert.deepEqual(ok.checks,[['sanpo_deletion_session_active',{p_user_id:id,p_session_id:sid}]]);n++;
  for(const [opts,status] of [
    [{noAuth:true},401],[{invalid:true},401],[{anonymous:true},401],[{badClaims:true},401],
    [{claims:{sub:'other'}},401],[{claims:{role:'anon'}},401],[{claims:{session_id:'bad'}},401],
    [{claims:{amr:[]}},403],[{claims:{amr:[{method:'password',timestamp:1}]}},403],
    [{claims:{amr:[{method:'token_refresh',timestamp:Math.floor(Date.now()/1000)}]}},403],
    [{revoked:true},401],[{rpcFails:true},503],[{noSecret:true},503],
    [{origin:'https://evil.example'},403],[{method:'GET'},405],[{body:'not json'},400],
    [{body:'{"confirm":"DELETE","user_id":"victim"}'},400],[{body:'{"confirm":"no"}'},400]
  ]){const r=await scenario(opts);assert.equal(r.status,status,JSON.stringify(opts));assert.equal(r.deleted.length,0);n++;}
  const google=await scenario({claims:{amr:[{method:'oauth',timestamp:Math.floor(Date.now()/1000)}]},origin:preview});assert.equal(google.status,200);assert.equal(google.cors,preview);n++;
  const preflight=await scenario({method:'OPTIONS',origin:preview,noAuth:true});assert.equal(preflight.status,204);assert.equal(preflight.cors,preview);assert.equal(preflight.deleted.length,0);n++;
  const failure=await scenario({deleteFails:true});assert.equal(failure.status,502);assert.equal(failure.body.deleted,undefined);n++;
  console.log(n+' account-deletion server mock scenarios passed');
})().catch(err=>{console.error(err);process.exitCode=1;});
