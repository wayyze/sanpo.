/* Optional account layer; guest mode does not require the SDK or backend. */
(() => {
  'use strict';
  const cfg = window.SANPO_AUTH_CONFIG || {};
  const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(cfg.url || '') && /^sb_publishable_[A-Za-z0-9_-]+$/.test(cfg.publishableKey || '');
  const redirect = location.origin + location.pathname;
  let client, account = null, busy = false, status = configured ? 'Connecting…' : 'Accounts are not configured yet.', ready = false;
  const local = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k,v) { try { localStorage.setItem(k,v); } catch {} },
    remove(k) { try { localStorage.removeItem(k); } catch {} }
  };
  const accountKey = id => key + ':account:' + id;
  const revisionKey = id => accountKey(id) + ':revision';
  const valid = s => s && Array.isArray(s.boards) && s.boards.length && Array.isArray(s.tasks) && Array.isArray(s.goals) && Array.isArray(s.sessions) && s.prefs;
  function readWorkspace(k) { try { const s = JSON.parse(local.get(k)); return valid(s) && s.timer ? s : defaults(); } catch { return defaults(); } }
  function redraw() { if(page === 'profile') render(); }
  function notify(message) { status = message; redraw(); toast(message); }
  function adopt(user) {
    if ((user?.id || null) === (account?.id || null)) { account = user || null; return; }
    if(dlg.open) dlg.close();
    if(noiseSource){try{noiseSource.stop()}catch{}noiseSource=null;}
    $('#mascot').hidden=true;
    account = user || null;
    workspaceStorageKey = account ? accountKey(account.id) : key;
    S = readWorkspace(workspaceStorageKey);
    query = ''; archived = false; selectedDay = today();
    status = account ? 'Signed in. Cloud backup is available from this profile.' : 'Guest mode. Your local workspace is unchanged.';
    render();
  }
  function btn(action,label,primary=false) {
    return '<button type="button" data-account="'+action+'"'+(primary?' class="primary"':'')+(busy?' disabled':'')+'>'+label+'</button>';
  }
  window.sanpoAccount = {panel() {
    const title = account ? 'Your account.' : 'Guest profile.';
    const label = account ? 'ACCOUNT / PRIVATE WORKSPACE' : 'ACCOUNT / LOCAL WORKSPACE';
    const details = account ? '<p>'+esc(account.email || 'Signed in')+'</p><p class="muted">Your account has its own local workspace. Cloud backups exclude the running timer. Save and restore explicitly between devices; simultaneous edits are not merged.</p>' : '<p class="muted">Use sanpo without an account. Your guest workspace stays on this device unless you choose to copy it into an account.</p>';
    let actions = account ? btn('save','Save to cloud',true)+btn('load','Restore from cloud')+btn('import','Copy guest data')+btn('signout','Sign out') : (ready ? btn('signin','Sign in',true)+btn('signup','Create account')+btn('reset','Forgot password?')+(cfg.googleEnabled?btn('google','Continue with Google'):'') : '');
    return '<section class="panel profile-account"><span class="label">'+label+'</span><h2>'+title+'</h2>'+details+'<p class="muted" role="status">'+esc(status)+'</p><div class="actions">'+actions+'<button data-do="settings">Preferences &amp; backups ↗</button></div></section>';
  }};
  const dialog = document.createElement('dialog');
  dialog.id = 'accountDialog';
  document.body.append(dialog);
  const titles = {signin:'Sign in.',signup:'Create your account.',reset:'Reset your password.',recover:'Choose a new password.'};
  function openForm(mode) {
    const email = mode !== 'recover';
    const password = mode !== 'reset';
    dialog.innerHTML = '<form id="accountForm"><div class="modal-head"><h2>'+titles[mode]+'</h2><button type="button" class="small" data-account="close" aria-label="Close">×</button></div>'+
      (email?'<div class="field"><label for="accountEmail">Email address</label><input id="accountEmail" name="email" type="email" autocomplete="email" required></div>':'')+
      (password?'<div class="field"><label for="accountPassword">Password</label><input id="accountPassword" name="password" type="password" autocomplete="'+(mode==='signin'?'current-password':'new-password')+'" '+(mode==='signin'?'':'minlength="12"')+' required></div>':'')+
      (mode==='signup'?'<p class="muted">Use at least 12 characters. Your email and chosen cloud backups will be stored by the authentication and database provider.</p>':'')+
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
        else if(mode==='reset') {message.textContent='If an account exists, a reset link will be sent.';form.reset();}
        else {dialog.close();form.reset();route('profile');notify(mode==='recover'?'Password updated.':'Signed in.');}
      } catch (err) { message.textContent=err.message||'Unable to complete this request.'; }
      finally { submit.disabled=false; }
    };
    if(!dialog.open)dialog.showModal();
  }
  function snapshot() { const s=JSON.parse(JSON.stringify(S));delete s.timer;return s; }
  async function remote(id) {
    const r=await client.from('sanpo_workspaces').select('workspace,revision,updated_at').eq('user_id',id).maybeSingle();
    if(r.error)throw r.error;return r.data;
  }
  function idleTimer() { return !S.timer.end && S.timer.remaining===S.timer.total; }
  function applyWorkspace(data) {
    if(!valid(data))throw Error('Cloud backup format is invalid.');
    const p=data.prefs;
    S={...data,timer:{mode:'focus',remaining:p.focus*60,total:p.focus*60,end:null,taskId:'',count:0,interrupted:false}};
    query='';archived=false;save();render();
  }
  async function run(action) {
    if(action==='close'){dialog.close();return;}
    if(!ready||busy)return;
    if(['signin','signup','reset'].includes(action)){openForm(action);return;}
    if(action==='google'){
      const r=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:redirect}});
      if(r.error)notify(r.error.message);return;
    }
    if(!account)return;
    const id=account.id;
    busy=true;redraw();
    try {
      if(action==='signout'){
        if(!confirm('Sign out? Your account workspace will remain cached on this browser. Export a backup before using a shared device.'))return;
        const r=await client.auth.signOut({scope:'local'});if(r.error)throw r.error;
        adopt(null);return;
      }
      if(action==='import'){
        if(!idleTimer())throw Error('Finish or reset the current timer first.');
        const raw=local.get(key);if(!raw)throw Error('No guest workspace is stored on this device.');
        if(!confirm('Replace the current account workspace with a copy of your guest data? Export a backup first if needed. Guest data is retained separately.'))return;
        const guest=JSON.parse(raw);applyWorkspace(guest);notify('Guest data copied locally. Save to cloud when ready.');return;
      }
      if(action==='load'){
        if(!idleTimer())throw Error('Finish or reset the current timer first.');
        if(!confirm('Replace this account’s local workspace with its cloud backup? Export a backup first if needed.'))return;
        const before=JSON.stringify(S);
        const r=await remote(id);
        if(account?.id!==id)return;
        if(JSON.stringify(S)!==before)throw Error('Local data changed during restore. Try again.');
        if(!r)throw Error('No cloud backup exists yet.');
        applyWorkspace(r.workspace);local.set(revisionKey(id),String(r.revision));notify('Cloud backup restored.');return;
      }
      if(action==='save'){
        const data=snapshot(), rev=local.get(revisionKey(id));
        const current=await remote(id);
        if(account?.id!==id)return;
        let r;
        if(!current){
          r=await client.from('sanpo_workspaces').insert({user_id:id,workspace:data,revision:1}).select('revision').single();
        }else{
          if(rev!==String(current.revision))throw Error('A newer cloud backup exists. Export your local data, then restore the cloud backup before saving again.');
          r=await client.from('sanpo_workspaces').update({workspace:data,revision:current.revision+1,updated_at:new Date().toISOString()}).eq('user_id',id).eq('revision',current.revision).select('revision').maybeSingle();
        }
        if(r.error)throw r.error;
        if(!r.data)throw Error('Cloud backup changed on another device. Restore before saving.');
        if(account?.id!==id)return;
        local.set(revisionKey(id),String(r.data.revision));notify(JSON.stringify(snapshot())===JSON.stringify(data)?'Cloud backup saved.':'Cloud backup saved; newer local edits still need saving.');
      }
    } catch(err){notify(err.message||'Account action failed. Your local data is unchanged.');}
    finally{busy=false;redraw();}
  }
  document.addEventListener('click',e=>{const b=e.target.closest('[data-account]');if(b)run(b.dataset.account).catch(err=>notify(err.message||'Account action failed.'));});
  async function init(){
    if(!configured){redraw();return;}
    try{
      await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1';script.onload=resolve;script.onerror=reject;document.head.append(script);});
      client=window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
      ready=true;
      client.auth.onAuthStateChange((event,session)=>{setTimeout(()=>{
        adopt(session?.user||null);
        if(event==='PASSWORD_RECOVERY'){route('profile');openForm('recover');}
        if(event==='INITIAL_SESSION'&&!session){status='Optional account access is ready.';redraw();}
      },0);});
    }catch{status='Account service is unavailable. Guest mode still works.';redraw();}
  }
  init();
})();
