const fs=require('node:fs');
const path=require('node:path');
const {URL}=require('node:url');
const src=fs.readFileSync(path.join(__dirname,'../public/js/auth.js'),'utf8');
const start=src.indexOf("    if(action==='google'){"),end=src.indexOf("\n    if(!account)return;",start);
if(start<0||end<0)throw Error('OAuth branch missing');
async function checkOAuth(block,URL){
 const assert=(condition,message)=>{if(!condition)throw Error(message)};
 async function scenario({enabled=true,account=null,pending=false,providerError=false,url='https://test.supabase.co/auth/v1/authorize?provider=google',failStorage=false}={}){
  let calls=0,assigned=null,message='',stored=null;
  const ctx={
    cfg:{googleEnabled:enabled,url:'https://test.supabase.co'},account,oauthPending:pending,redraw(){},
    client:{auth:{async signInWithOAuth(params){calls++;assert(params.provider==='google','provider');assert(params.options.skipBrowserRedirect,'manual redirect');assert(params.options.redirectTo==='https://preview.example/','same origin callback');return providerError?{error:new Error('provider')}:{data:{url}}}}},
    redirect:'https://preview.example/',URL,location:{assign(v){assigned=v}},
    sessionStorage:{setItem(k,v){if(failStorage)throw Error('storage');stored=v}},notify(v){message=v}
  };
  const run=new Function(...Object.keys(ctx),'return async function(action){'+block+'}');
  await run(...Object.values(ctx))('google');
  return {calls,assigned,message,stored};
 }
 const ok=await scenario();assert(ok.calls===1&&ok.assigned&&ok.stored==='google','valid authorization');
 assert((await scenario({enabled:false})).calls===0,'disabled feature');
 assert((await scenario({account:{id:'x'}})).calls===0,'already signed in');
 assert((await scenario({pending:true})).calls===0,'double click');
 for(const args of [{providerError:true},{url:'https://evil.example/auth/v1/authorize'},{url:'https://test.supabase.co/unexpected'},{url:'not a URL'}]){
  const v=await scenario(args);assert(!v.assigned&&v.message,'fail closed');
 }
 assert((await scenario({failStorage:true})).assigned,'session storage unavailable');
 return 9;
}
checkOAuth(src.slice(start,end),URL).then(n=>console.log(n+' Google OAuth mock scenarios passed')).catch(e=>{console.error(e);process.exitCode=1;});
