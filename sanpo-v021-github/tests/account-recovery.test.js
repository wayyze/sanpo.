const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../public/js/auth.js'),'utf8');
const start=src.indexOf('  const titles = '),end=src.indexOf('  function openSignOut()',start);
if(start<0||end<0)throw Error('Account form missing');
async function scenario(mode,options={}){
 let call=null,notice='',routeTo='',resetCount=0;
 const message={textContent:''},submit={disabled:false},form={reset(){resetCount++},querySelector:x=>x==='#accountMessage'?message:submit};
 const dialog={open:false,innerHTML:'',querySelector:x=>x==='#accountMessage'?message:form,showModal(){this.open=true},close(){this.open=false}};
 const invoke=async (name,...args)=>{call={name,args};return options.fail?{error:Error('Test service unavailable')}:{data:{session:options.session||null}}};
 const client={auth:{signInWithPassword:(...a)=>invoke('signin',...a),signUp:(...a)=>invoke('signup',...a),resetPasswordForEmail:(...a)=>invoke('reset',...a),updateUser:(...a)=>invoke('recover',...a)}};
 const data={email:'  beta@example.test  ',password:'not-a-real-password'};
 const FormData=function(){return {get:k=>data[k]}};
 const redirect='https://preview.example.test/';
 const open=new Function('dialog','client','FormData','route','notify','redirect',src.slice(start,end)+';return openForm;')(dialog,client,FormData,p=>routeTo=p,m=>notice=m,redirect);
 open(mode);assert.equal(dialog.open,true);
 await form.onsubmit({preventDefault(){}});
 return {call,notice,routeTo,resetCount,submit,message:message.textContent,open:dialog.open,html:dialog.innerHTML};
}
(async()=>{
 let n=0;
 const a=await scenario('reset');assert.deepEqual(a.call,{name:'reset',args:['beta@example.test',{redirectTo:'https://preview.example.test/'}]});assert.match(a.message,/If an account exists/);assert.equal(a.open,true);assert.equal(a.resetCount,1);n++;
 const b=await scenario('recover');assert.equal(b.call.name,'recover');assert.equal(b.call.args[0].password,'not-a-real-password');assert.equal(b.open,false);assert.equal(b.routeTo,'profile');assert.equal(b.notice,'Password updated.');assert.match(b.html,/minlength="12"/);n++;
 const c=await scenario('reset',{fail:true});assert.equal(c.message,'Test service unavailable');assert.equal(c.submit.disabled,false);assert.equal(c.open,true);n++;
 const d=await scenario('recover',{fail:true});assert.equal(d.message,'Test service unavailable');assert.equal(d.open,true);assert.equal(d.submit.disabled,false);n++;
 const e=await scenario('signup');assert.equal(e.call.name,'signup');assert.equal(e.call.args[0].options.emailRedirectTo,'https://preview.example.test/');assert.match(e.message,/check your email/);n++;
 const f=await scenario('signin',{session:{}});assert.equal(f.call.name,'signin');assert.equal(f.notice,'Signed in.');assert.equal(f.open,false);n++;
 assert.match(src,/event==='PASSWORD_RECOVERY'\)\{route\('profile'\);openForm\('recover'\);\}/);n++;
 console.log(n+' email authentication and recovery mock scenarios passed');
})().catch(err=>{console.error(err);process.exitCode=1;});
