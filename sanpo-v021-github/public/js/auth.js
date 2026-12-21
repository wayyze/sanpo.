/* Optional account layer; guest mode does not require the SDK or backend. */
(() => {
  'use strict';
  const cfg = window.SANPO_AUTH_CONFIG || {};
  const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(cfg.url || '') && /^sb_publishable_[A-Za-z0-9_-]+$/.test(cfg.publishableKey || '');
  // Return to the same HTTPS origin so the PKCE verifier remains available.
  const redirect = location.origin + location.pathname;
  let oauthPending = false;
  let client, account = null, busy = false, status = configured ? 'Connecting…' : 'Accounts are not configured yet.', ready = false;
  const local = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k,v) { try { localStorage.setItem(k,v); } catch {} },
    remove(k) { try { localStorage.removeItem(k); } catch {} }
  };
  const accountKey = id => key + ':account:' + id;
  const revisionKey = id => accountKey(id) + ':revision';
  const clearMarker = id => accountKey(id) + ':clear-marker';
  const cacheKeys = id => [accountKey(id),revisionKey(id),accountKey(id)+':sync-meta',accountKey(id)+':tab-recovery'];
  function clearAccountCache(id,broadcast=true){
    let cleared=true;
    for(const k of cacheKeys(id)){try{localStorage.removeItem(k);if(localStorage.getItem(k)!==null)cleared=false;}catch{cleared=false;}}
    if(broadcast){try{localStorage.setItem(clearMarker(id),String(Date.now()));localStorage.removeItem(clearMarker(id));}catch{cleared=false;}}
    return cleared;
  }
  const deletedAccounts=new Set();
  const valid = s => s && Array.isArray(s.boards) && s.boards.length && Array.isArray(s.tasks) && Array.isArray(s.goals) && Array.isArray(s.sessions) && s.prefs;
  function readWorkspace(k) { try { const s = JSON.parse(local.get(k)); return valid(s) && s.timer ? s : defaults(); } catch { return defaults(); } }
  const {canonical,decide}=window.SanpoSyncCore;
  const metaKey=id=>accountKey(id)+':sync-meta';
  let syncTimer=null, pollTimer=null, syncing=false, epoch=0, base=null, revision=null, pristine=false, lastObserved=null, blocked=false, tabConflict=false, lastDisk=null, syncState='guest';
  function redraw() { if(page === 'profile') render(); paintStatus(); }
  function paintStatus(){
    const el=document.getElementById('syncStatus');
    if(el){el.textContent=account?syncState:'Guest / local only';el.dataset.state=syncState;}
    const p=document.getElementById('accountSyncMessage');if(p)p.textContent=status;
    document.querySelectorAll('[data-sync-conflict]').forEach(e=>e.hidden=!blocked);
  }
  function state(s,message){syncState=s;status=message;paintStatus();}
  function markBase(id,rev,sig){
    base=sig;revision=Number(rev);pristine=false;
    local.set(revisionKey(id),String(revision));
    local.set(metaKey(id),JSON.stringify({revision,base}));
  }
  function signature(){return canonical(snapshot());}
  function schedule(delay=1000){
    clearTimeout(syncTimer);
    if(account&&!blocked)syncTimer=setTimeout(()=>sync(),delay);
  }
  function safePull(){
    return idleTimer()&&!dlg.open&&!dialog.open&&!document.fullscreenElement&&!dragId&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]');
  }
  function current(id,token){return account?.id===id&&epoch===token;}
  function failConflict(message){blocked=true;state('Conflict',message+' Your local changes are retained. Export a backup before choosing Restore from cloud.');}
  function saveLocal(){
    if(!account)return false;
    const id=account.id, disk=local.get(workspaceStorageKey);
    if(tabConflict||disk!==lastDisk){
      tabConflict=true;blocked=true;
      local.set(accountKey(id)+':tab-recovery',JSON.stringify(S));
      state('Conflict','Another tab changed this workspace. This tab is paused; export your current data before closing it. A recovery copy is kept on this browser if storage permits.');
      return true;
    }
    return false;
  }
  function localChanged(){
    if(!account)return;
    lastDisk=local.get(workspaceStorageKey);
    const sig=signature();
    if(sig===lastObserved)return;
    lastObserved=sig;pristine=false;
    if(!blocked){state('Changes pending','Changes saved locally; cloud sync pending.');schedule();}
  }
  async function sync(force=false){
    if(!account||syncing||busy||blocked)return;
    if(!navigator.onLine){state('Offline','Offline — changes remain in this browser.');return;}
    const id=account.id, token=epoch, before=signature(), wasPristine=pristine;
    syncing=true;state('Synchronising','Checking cloud workspace…');
    try{
      const row=await remote(id);if(!current(id,token)||blocked)return;
      const now=signature(), remoteSig=row?canonical(row.workspace):null;
      const choice=decide({local:now,remote:remoteSig,base,revision,remoteRevision:row?Number(row.revision):null,pristine:wasPristine&&pristine&&now===before});
      if(choice==='conflict'){failConflict('Cloud and local versions differ.');return;}
      if(choice==='clean'){markBase(id,row.revision,remoteSig);state('All changes saved','Cloud workspace is up to date.');return;}
      if(choice==='pull'){
        if(!safePull()||now!==signature()){state('Update pending','A cloud update is ready. Finish editing or reset the timer to restore it safely.');return;}
        if(!valid(row.workspace))throw Error('Invalid cloud workspace.');
        markBase(id,row.revision,remoteSig);
        applyWorkspace(row.workspace,true);lastObserved=signature();
        state('All changes saved','Latest cloud workspace restored.');return;
      }
      const data=snapshot(), sig=canonical(data);
      if(sig!==now){schedule();return;}
      let r;
      if(!row)r=await client.from('sanpo_workspaces').insert({user_id:id,workspace:data,revision:1}).select('revision').single();
      else r=await client.from('sanpo_workspaces').update({workspace:data,revision:Number(row.revision)+1,updated_at:new Date().toISOString()}).eq('user_id',id).eq('revision',row.revision).select('revision').maybeSingle();
      if(!current(id,token)||blocked)return;
      if(r.error){if(r.error.code==='23505'){failConflict('A cloud workspace was created on another device.');return;}throw r.error;}
      if(!r.data){failConflict('Cloud changed during save.');return;}
      markBase(id,r.data.revision,sig);
      if(signature()===sig)state('All changes saved','Cloud workspace is up to date.');
      else{state('Changes pending','Newer local edits are pending.');schedule();}
    }catch(err){if(current(id,token))state(navigator.onLine?'Sync unavailable':'Offline','Cloud sync unavailable: '+(err.message||'connection error')+'. Local changes are retained.');}
    finally{if(current(id,token)){syncing=false;if(!blocked&&signature()!==lastObserved){lastObserved=signature();schedule();}}}
  }
  function startSync(){
    clearInterval(pollTimer);clearTimeout(syncTimer);epoch++;syncing=false;blocked=false;tabConflict=false;base=null;revision=null;pristine=false;lastObserved=null;lastDisk=null;
    if(!account){state('Guest / local only','Guest mode. Your local workspace is unchanged.');return;}
    const id=account.id;
    lastDisk=local.get(accountKey(id));pristine=lastDisk===null;lastObserved=signature();
    try{const m=JSON.parse(local.get(metaKey(id)));if(m&&typeof m.base==='string'&&Number.isSafeInteger(m.revision)){base=m.base;revision=m.revision;}}catch{}
    if(revision===null){const old=local.get(revisionKey(id));if(old&&/^\d+$/.test(old))revision=Number(old);}
    state('Synchronising','Connecting to your cloud workspace…');
    schedule(50);pollTimer=setInterval(()=>{if(!document.hidden)sync();},15000);
  }
  window.addEventListener('online',()=>schedule(0));
  window.addEventListener('offline',()=>{if(account&&!blocked)state('Offline','Offline — changes remain in this browser.');});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule(0);});
  window.addEventListener('storage',e=>{
    if(e.storageArea!==localStorage)return;
    const prefix=key+':account:',suffix=':clear-marker';
    if(e.key?.startsWith(prefix)&&e.key.endsWith(suffix)&&e.newValue){
      const id=e.key.slice(prefix.length,-suffix.length);
      if(!/^[a-f0-9-]{36}$/i.test(id))return;
      if(account?.id===id){if(dialog.open)dialog.close();adopt(null);notify('Signed out on another tab. This account cache was cleared.');}
      clearAccountCache(id,false);return;
    }
    if(account&&e.key===workspaceStorageKey&&e.newValue!==lastDisk){tabConflict=true;failConflict('Another tab changed this workspace. Close this tab after exporting any unsaved changes.');}
  });

  function notify(message) { status = message; redraw(); toast(message); }
  function adopt(user) {
    if(user&&deletedAccounts.has(user.id))user=null;
    if ((user?.id || null) === (account?.id || null)) { account = user || null; return; }
    if(dlg.open) dlg.close();
    if(noiseSource){try{noiseSource.stop()}catch{}noiseSource=null;}
    $('#mascot').hidden=true;
    account = user || null;
    workspaceStorageKey = account ? accountKey(account.id) : key;
    S = readWorkspace(workspaceStorageKey);
    query = ''; archived = false; selectedDay = today();
    status = account ? 'Signed in. Cloud backup is available from this profile.' : 'Guest mode. Your local workspace is unchanged.';
    startSync();render();
  }
  function btn(action,label,primary=false) {
    return '<button type="button" data-account="'+action+'"'+(primary?' class="primary"':'')+((busy||(action==='google'&&oauthPending))?' disabled':'')+'>'+label+'</button>';
  }
  window.sanpoAccount = {saveLocal,localChanged,paintStatus,panel() {
    const title = account ? 'Your account.' : 'Guest profile.';
    const label = account ? 'ACCOUNT / PRIVATE WORKSPACE' : 'ACCOUNT / LOCAL WORKSPACE';
    const details = account ? '<p>'+esc(account.email || 'Signed in')+'</p><p class="muted">Changes sync automatically when online. The running timer remains on this device. Conflicting edits are kept locally until you choose how to resolve them.</p>' : '<p class="muted">Use sanpo without an account. Your guest workspace stays on this device unless you choose to copy it into an account.</p>';
    let actions = account ? btn('save','Sync now',true)+btn('load','Restore from cloud')+btn('import','Copy guest data')+btn('signout','Sign out')+(cfg.deleteEnabled?btn('delete','Delete account'):'') : (ready ? btn('signin','Sign in',true)+btn('signup','Create account')+btn('reset','Forgot password?')+(cfg.googleEnabled?btn('google','Continue with Google'):'') : '');
    return '<section class="panel profile-account"><span class="label">'+label+'</span><h2>'+title+'</h2>'+details+'<p class="muted" id="accountSyncMessage" role="status">'+esc(status)+'</p><div class="actions">'+actions+'<button data-do="settings">Preferences &amp; backups ↗</button></div></section>';
  }};
  const dialog = document.createElement('dialog');
  dialog.id = 'accountDialog';
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  document.body.append(dialog);
  const titles = {signin:'Sign in.',signup:'Create your account.',reset:'Reset your password.',recover:'Choose a new password.'};
  function openForm(mode) {
    const email = mode !== 'recover';
    const password = mode !== 'reset';
    dialog.innerHTML = '<form id="accountForm"><div class="modal-head"><h2>'+titles[mode]+'</h2><button type="button" class="small" data-account="close" aria-label="Close">×</button></div>'+
      (email?'<div class="field"><label for="accountEmail">Email address</label><input id="accountEmail" name="email" type="email" autocomplete="email" required></div>':'')+
      (password?'<div class="field"><label for="accountPassword">Password</label><input id="accountPassword" name="password" type="password" autocomplete="'+(mode==='signin'?'current-password':'new-password')+'" '+(mode==='signin'?'':'minlength="12"')+' required></div>':'')+
      (mode==='signup'?'<p class="muted">Use at least 12 characters. Your email and synced workspace will be stored by the authentication and database provider. Open your confirmation link in this same browser.</p>':'')+
      '<p class="muted" id="accountMessage" role="status"></p><div class="actions"><button class="primary" type="submit">'+(mode==='reset'?'Send reset link':mode==='recover'?'Update password':mode==='signup'?'Create account':'Sign in')+' ↗</button></div></form>';
    const form = dialog.querySelector('form');
    form.onsubmit = async e => {
      e.preventDefault();
      const data = new FormData(form), email = String(data.get('email')||'').trim(), password=String(data.get('password')||'');
      const message = dialog.querySelector('#accountMessage'), submit = form.querySelector('[type=submit]');
      submit.disabled=true; message.textContent='Working…';
      try {
        let result;
        if(mode==='signin') result=await client.auth.signInWithPassword({email,password});
        if(mode==='signup') result=await client.auth.signUp({email,password,options:{emailRedirectTo:redirect}});
        if(mode==='reset') result=await client.auth.resetPasswordForEmail(email,{redirectTo:redirect});
        if(mode==='recover') result=await client.auth.updateUser({password});
        if(result.error) throw result.error;
        if(mode==='signup'&&!result.data.session) { message.textContent='If registration is available for this address, check your email to confirm.'; form.reset(); }
        else if(mode==='reset') {message.textContent='If an account exists, a reset link will be sent. Open it in this same browser.';form.reset();}
        else {dialog.close();form.reset();route('profile');notify(mode==='recover'?'Password updated.':'Signed in.');}
      } catch (err) { message.textContent=err.message||'Unable to complete this request.'; }
      finally { submit.disabled=false; }
    };
    if(!dialog.open)dialog.showModal();
  }
  function openSignOut(){
    const clean=syncState==='All changes saved'&&!blocked&&!tabConflict&&idleTimer();
    dialog.innerHTML='<form><div class="modal-head"><h2>Sign out.</h2><button type="button" class="small" data-account="close" aria-label="Close">×</button></div><p>Clear this account’s local workspace from this browser when you sign out. Guest data and cloud data are unaffected.</p><p class="muted">'+(clean?'Your workspace was last reported synced. Export a backup if you want to keep a copy.':'Your workspace may have unsynced changes, a conflict or an active timer. Export a backup before clearing this device.')+'</p><div class="actions"><button type="button" data-account="backup">Export backup</button></div><label class="row"><input type="checkbox" name="clear" checked> Clear account data on this device</label><p class="muted">Uncheck only if this is your own trusted device and you need to retain local changes.</p><label class="row"><input type="checkbox" name="ack"> I understand clearing this device can remove unsynced work.</label><p id="accountMessage" class="muted" role="status"></p><div class="actions"><button type="button" data-account="close">Cancel</button><button type="submit" class="primary">Sign out ↗</button></div></form>';
    const form=dialog.querySelector('form');
    form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form),clear=f.has('clear');if(clear&&!f.has('ack')){dialog.querySelector('#accountMessage').textContent='Confirm that you understand the risk to unsynced local work, or keep the local cache.';return;}await run('signoutConfirmed',{clear});};
    if(!dialog.open)dialog.showModal();
  }
  function openDelete(){
    dialog.innerHTML='<form><div class="modal-head"><h2>Delete your account.</h2><button type="button" class="small" data-account="close" aria-label="Close">×</button></div><p>This permanently removes your sign-in and cloud workspace, and clears this account’s local cache on this browser. Guest data is not deleted. Other devices may still have local copies. Export a backup first if you want to retain your tasks, goals and sessions.</p><p class="muted">For security you must have signed in within the last 10 minutes.</p><div class="actions"><button type="button" data-account="backup">Export backup</button></div><div class="field"><label for="deleteConfirm">Type DELETE to confirm</label><input id="deleteConfirm" name="confirm" required autocomplete="off" spellcheck="false" pattern="DELETE"></div><p id="accountMessage" class="muted" role="status"></p><div class="actions"><button type="button" data-account="close">Cancel</button><button type="submit" class="primary">Permanently delete account</button></div></form>';
    const form=dialog.querySelector('form');
    form.onsubmit=async e=>{e.preventDefault();if(new FormData(form).get('confirm')!=='DELETE')return;await run('deleteConfirmed',{confirm:'DELETE'});};
    if(!dialog.open)dialog.showModal();
  }
  function snapshot() { const s=JSON.parse(JSON.stringify(S));delete s.timer;return s; }
  async function remote(id) {
    const r=await client.from('sanpo_workspaces').select('workspace,revision,updated_at').eq('user_id',id).maybeSingle();
    if(r.error)throw r.error;return r.data;
  }
  function idleTimer() { return !S.timer.end && S.timer.remaining===S.timer.total; }
  function applyWorkspace(data,fromCloud=false) {
    if(!valid(data))throw Error('Cloud backup format is invalid.');
    const p=data.prefs;
    S={...data,timer:{mode:'focus',remaining:p.focus*60,total:p.focus*60,end:null,taskId:'',count:0,interrupted:false}};
    query='';archived=false;if(fromCloud){local.set(workspaceStorageKey,JSON.stringify(S));lastDisk=local.get(workspaceStorageKey);lastObserved=signature();}else save();render();
  }
  async function run(action,details={}) {
    if(action==='close'){if(!busy)dialog.close();return;}
    if(action==='backup'){if(account&&!busy)exportData();return;}
    if(!ready||busy)return;
    if(['signin','signup','reset'].includes(action)){openForm(action);return;}
    if(action==='google'){
      if(!cfg.googleEnabled||oauthPending||account)return;
      oauthPending=true;redraw();
      try {
        const r=await client.auth.signInWithOAuth({provider:'google',options:{
          redirectTo:redirect,skipBrowserRedirect:true,
          queryParams:{prompt:'select_account'}
        }});
        if(r.error)throw r.error;
        const target=new URL(r.data.url);
        if(target.origin!==new URL(cfg.url).origin||target.pathname!=='/auth/v1/authorize')throw Error('Unexpected authentication destination.');
        try{sessionStorage.setItem('sanpo-oauth-return','google')}catch{}
        location.assign(target.href);
      }catch{
        oauthPending=false;redraw();notify('Google sign-in could not start. Please try again or use email.');
      }
      return;
    }
    if(!account)return;
    if(action==='signout'){openSignOut();return;}
    if(action==='delete'){if(cfg.deleteEnabled)openDelete();return;}
    if(action==='save'){if(blocked){notify('Resolve the conflict or export your local data first.');return;}await sync(true);return;}
    if(syncing){toast('Sync is in progress. Try again shortly.');return;}
    const id=account.id, token=epoch;
    busy=true;redraw();
    const modalAction=['signoutConfirmed','deleteConfirmed'].includes(action);
    if(modalAction)dialog.querySelectorAll('button,input').forEach(el=>el.disabled=true);
    try {
      if(action==='signoutConfirmed'){
        const r=await client.auth.signOut({scope:'local'});if(r.error)throw r.error;
        if(account?.id===id)adopt(null);
        if(dialog.open)dialog.close();
        const cleared=!details.clear||clearAccountCache(id);
        notify(cleared?(details.clear?'Signed out. Account cache cleared on this browser.':'Signed out. Account cache retained on this device.'):'Signed out, but some local cache could not be cleared. Clear this site’s browser data on a shared device.');
        return;
      }
      if(action==='deleteConfirmed'){
        if(!cfg.deleteEnabled||details.confirm!=='DELETE')return;
        const sessionResult=await client.auth.getSession();
        const session=sessionResult.data?.session;
        if(sessionResult.error||!session?.access_token||session.user?.id!==id||!current(id,token))throw Error('Your session changed. Sign in again.');
        const r=await client.functions.invoke('delete-account',{body:{confirm:'DELETE'},headers:{Authorization:'Bearer '+session.access_token}});
        if(r.error){
          let body=null;try{body=await r.error.context?.json();}catch{}
          throw Error(body?.code==='RECENT_LOGIN_REQUIRED'?'Sign out and sign in again, then retry within 10 minutes.': 'Account deletion could not be confirmed. Your local workspace is retained; try again or contact support.');
        }
        if(r.data?.deleted!==true)throw Error('Account deletion could not be confirmed. Your local workspace is retained.');
        deletedAccounts.add(id);
        let signoutFailed=false;
        if(account?.id===id){try{const out=await client.auth.signOut({scope:'local'});signoutFailed=!!out.error;}catch{signoutFailed=true;}adopt(null);}
        const cleared=clearAccountCache(id);
        if(dialog.open)dialog.close();
        notify(cleared&&!signoutFailed?'Account deleted. This browser’s account cache was cleared.':'Account deleted. Clear this site’s browser data to finish removing local account information.');
        return;
      }
      if(action==='import'){
        if(!idleTimer())throw Error('Finish or reset the current timer first.');
        const raw=local.get(key);if(!raw)throw Error('No guest workspace is stored on this device.');
        if(!confirm('Replace the current account workspace with a copy of your guest data? Export a backup first if needed. Guest data is retained separately.'))return;
        const guest=JSON.parse(raw);applyWorkspace(guest);notify('Guest data copied locally. Automatic sync will check for conflicts.');return;
      }
      if(action==='load'){
        if(!idleTimer())throw Error('Finish or reset the current timer first.');
        if(!confirm('Replace this account’s local workspace with its cloud backup? Export a backup first if needed.'))return;
        const before=JSON.stringify(S);
        const r=await remote(id);
        if(!current(id,token))return;
        if(JSON.stringify(S)!==before)throw Error('Local data changed during restore. Try again.');
        if(!r)throw Error('No cloud backup exists yet.');
        if(tabConflict)throw Error('Close this tab after exporting your data, then restore from a fresh tab.');
        if(!valid(r.workspace))throw Error('Invalid cloud workspace.');
        markBase(id,r.revision,canonical(r.workspace));blocked=false;applyWorkspace(r.workspace,true);state('All changes saved','Cloud workspace restored.');toast('Cloud workspace restored.');return;
      }

    } catch(err){const message=err.message||'Account action failed. Your local data is unchanged.';notify(message);if(modalAction&&dialog.open){const el=dialog.querySelector('#accountMessage');if(el)el.textContent=message;}}
    finally{busy=false;if(modalAction&&dialog.open)dialog.querySelectorAll('button,input').forEach(el=>el.disabled=false);redraw();if(account&&!blocked)schedule();}
  }
  document.addEventListener('click',e=>{const b=e.target.closest('[data-account]');if(b)run(b.dataset.account).catch(err=>notify(err.message||'Account action failed.'));});
  window.addEventListener('pageshow',()=>{if(oauthPending){oauthPending=false;redraw();}});
  async function init(){
    if(!configured){redraw();return;}
    try{
      await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1';script.onload=resolve;script.onerror=reject;document.head.append(script);});
      client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
      ready=true;
      client.auth.onAuthStateChange((event,session)=>{setTimeout(()=>{
        adopt(session?.user||null);
        if(event==='PASSWORD_RECOVERY'){route('profile');openForm('recover');}
        if(event==='SIGNED_IN'&&session?.user){try{if(sessionStorage.getItem('sanpo-oauth-return')==='google'){sessionStorage.removeItem('sanpo-oauth-return');route('profile');}}catch{}}
        if(event==='INITIAL_SESSION'&&!session){status='Optional account access is ready.';redraw();}
      },0);});
    }catch{status='Account service is unavailable. Guest mode still works.';redraw();}
  }
  init();
})();
