const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../public/js/auth.js'),'utf8');
const core=require('../public/js/sync-core.js');
const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
function scenario(options={}){
 const key='sanpo-workspace-v1',prefix=key+':account:'+id,otherKey=key+':account:'+other;
 const defaults=()=>({boards:[{}],tasks:[],goals:[],sessions:[],prefs:{focus:25},timer:{remaining:1500,total:1500,end:null}});
 const S=defaults(),records=new Map([[key,'guest'],[prefix,JSON.stringify(S)],[prefix+':revision','1'],[prefix+':sync-meta','{}'],[prefix+':tab-recovery','recovery'],[otherKey,'other']]);
 const disk={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),removeItem:k=>{if(options.storageFail&&k===prefix)throw Error('blocked');records.delete(k);}};
 const dialog={id:'',open:false,addEventListener(){},showModal(){this.open=true},close(){this.open=false},querySelectorAll:()=>[],querySelector:()=>null};
 const listeners={};
 let deleted=0,signouts=0,exported=0,lastToast='';
 const client={auth:{
   signOut:async()=>{signouts++;return {error:options.signoutFail?Error('signout failed'):null}},
   getSession:async()=>({data:{session:{user:{id:options.wrongSession?other:id},access_token:'test-token'}}})
 },functions:{invoke:async(name,req)=>{deleted++;assert.equal(name,'delete-account');assert.deepEqual(JSON.parse(JSON.stringify(req.body)),{confirm:'DELETE'});assert.equal(req.headers.Authorization,'Bearer test-token');return options.deleteFail?{error:{context:{json:async()=>({code:'RECENT_LOGIN_REQUIRED'})}}}:{data:{deleted:true}}}}};
 const context={testHooks:null,window:{SANPO_AUTH_CONFIG:{deleteEnabled:!options.disabled},SanpoSyncCore:core,addEventListener:(k,fn)=>listeners[k]=fn},
 location:{origin:'https://test.example',pathname:'/'},localStorage:disk,sessionStorage:disk,document:{createElement:()=>dialog,body:{append(){}},addEventListener(){},getElementById:()=>null,querySelectorAll:()=>[]},
 key,S,defaults,workspaceStorageKey:prefix,page:'overview',dlg:{open:false},noiseSource:null,query:'',archived:false,selectedDay:'',today:()=>'',render(){},toast:m=>lastToast=m,$:()=>({hidden:false}),esc:s=>s,exportData:()=>exported++,setTimeout:()=>1,setInterval:()=>1,clearTimeout(){},clearInterval(){},navigator:{onLine:true},clientMock:client};
 const code=src.replace('  init();','  client=clientMock; ready=true; account={id:"'+id+'"}; testHooks={run,clearAccountCache,adopt,account:()=>account};');
 vm.createContext(context);vm.runInContext(code,context);
 return {hooks:context.testHooks,records,prefix,otherKey,key,disk,listeners,stats:()=>({deleted,signouts,exported,lastToast})};
}
(async()=>{
 let n=0;
 const a=scenario();await a.hooks.run('signoutConfirmed',{clear:true});assert.equal(a.hooks.account(),null);assert.equal(a.records.has(a.prefix),false);assert.equal(a.records.has(a.prefix+':sync-meta'),false);assert.equal(a.records.has(a.prefix+':tab-recovery'),false);assert.equal(a.records.get(a.key),'guest');assert.equal(a.records.get(a.otherKey),'other');n++;
 const b=scenario();await b.hooks.run('signoutConfirmed',{clear:false});assert.equal(b.records.has(b.prefix),true);assert.equal(b.hooks.account(),null);n++;
 const c=scenario({signoutFail:true});await c.hooks.run('signoutConfirmed',{clear:true});assert.equal(c.records.has(c.prefix),true);assert.equal(c.hooks.account().id,id);n++;
 const d=scenario();await d.hooks.run('deleteConfirmed',{confirm:'DELETE'});assert.equal(d.stats().deleted,1);assert.equal(d.records.has(d.prefix),false);assert.equal(d.records.get(d.key),'guest');assert.equal(d.records.get(d.otherKey),'other');assert.equal(d.hooks.account(),null);d.hooks.adopt({id});assert.equal(d.hooks.account(),null);n++;
 for(const options of [{deleteFail:true},{wrongSession:true},{disabled:true}]){const r=scenario(options);await r.hooks.run('deleteConfirmed',{confirm:'DELETE'});assert.equal(r.records.has(r.prefix),true);assert.equal(r.hooks.account().id,id);if(!options.deleteFail)assert.equal(r.stats().deleted,0);n++;}
 const no=scenario();await no.hooks.run('deleteConfirmed',{confirm:'no'});assert.equal(no.stats().deleted,0);n++;
 const f=scenario({storageFail:true});await f.hooks.run('signoutConfirmed',{clear:true});assert.match(f.stats().lastToast,/could not be cleared/);n++;
 const g=scenario();g.listeners.storage({storageArea:g.disk,key:g.prefix+':clear-marker',newValue:'1'});assert.equal(g.hooks.account(),null);assert.equal(g.records.has(g.prefix),false);assert.equal(g.records.get(g.otherKey),'other');n++;
 const h=scenario();await h.hooks.run('backup');assert.equal(h.stats().exported,1);n++;
 console.log(n+' account privacy and deletion client mock scenarios passed');
})().catch(err=>{console.error(err);process.exitCode=1;});
