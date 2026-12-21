// Optional real-backend check. Run ONLY with two dedicated disposable beta accounts.
// No password/token is printed, written to disk, or passed as a command-line argument.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
if(process.env.SANPO_RUN_LIVE_TESTS!=='1')throw Error('Explicit opt-in required: SANPO_RUN_LIVE_TESTS=1');
const config=fs.readFileSync(path.join(__dirname,'../public/js/auth.config.js'),'utf8');
const url=config.match(/"url":\s*"([^"]+)"/)?.[1]?.replace(/\/$/,'');
const key=config.match(/"publishableKey":\s*"([^"]+)"/)?.[1];
if(!url||!key?.startsWith('sb_publishable_'))throw Error('Public config missing.');
const must=k=>{const v=process.env[k];if(!v)throw Error('Missing '+k);return v;};
async function login(which){
 const email=must('SANPO_TEST_EMAIL_'+which),password=must('SANPO_TEST_PASSWORD_'+which);
 const r=await fetch(url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email,password})});
 if(!r.ok)throw Error('Test account '+which+' sign-in failed: HTTP '+r.status);
 const data=await r.json();return {id:data.user.id,token:data.access_token};
}
async function request(account,method='GET',query='',body){
 const h={apikey:key,'Content-Type':'application/json',Prefer:'return=representation'};
 if(account)h.Authorization='Bearer '+account.token;
 const r=await fetch(url+'/rest/v1/sanpo_workspaces?'+query,{method,headers:h,...(body===undefined?{}:{body:JSON.stringify(body)})});
 return {status:r.status,data:await r.json().catch(()=>null)};
}
(async()=>{
  const a=await login('A'),b=await login('B');assert.notEqual(a.id,b.id,'Use two distinct dedicated test accounts.');
  const oa=await request(a,'GET','select=user_id,revision'),ob=await request(b,'GET','select=user_id,revision');
  for(const [owner,result] of [[a,oa],[b,ob]]){assert.equal(result.status,200);assert.equal(result.data.length,1,'Each test account must first create and sync a workspace.');assert.equal(result.data[0].user_id,owner.id);}
  for(const [caller,target,revision] of [[a,b,ob.data[0].revision],[b,a,oa.data[0].revision]]){
    const query='user_id=eq.'+encodeURIComponent(target.id);
    const read=await request(caller,'GET',query+'&select=user_id');assert.equal(read.status,200);assert.deepEqual(read.data,[]);
    // Same revision value: no substantive change even if the RLS test exposes a failure.
    const update=await request(caller,'PATCH',query+'&select=user_id',{revision});assert.equal(update.status,200);assert.deepEqual(update.data,[],'Cross-account update unexpectedly returned a row.');
  }
  const guest=await request(null,'GET','select=user_id');
  assert.ok([401,403].includes(guest.status)||(guest.status===200&&Array.isArray(guest.data)&&guest.data.length===0),'Guest unexpectedly has access.');
  console.log('Live test passed: own reads, bidirectional cross-account read/update isolation, and guest denial.');
})().catch(err=>{console.error(err.message);process.exitCode=1;});
