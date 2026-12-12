import {derive,randomSalt,seal,unseal} from './crypto.mjs';
import {icon} from './icons.mjs';

const $ = id => document.getElementById(id);
export function accountUI({current,openSaved,clearSaved}){
  let user=null, register=false, busy=false, saving=false;
  const modal=$('account');
  function feedback(text,error=false){
    $('authStatus').hidden=!text;
    $('authStatus').className='notice'+(error?' error':'');
    $('authStatus').textContent=text;
  }
  async function api(action,params={}){
    const res=await fetch('/api/vault',{method:'POST',cache:'no-store',
      headers:{'Content-Type':'application/json','X-Toneleaf':'history-v1'},
      body:JSON.stringify({action,username:user?.username,proof:user?.proof,...params})});
    let data;
    try { data=await res.json(); } catch {throw Error('The history service is unavailable. Please try later.');}
    if(!res.ok)throw Error(data.error||'Please try again.');
    return data;
  }
  async function perform(work){
    if(busy)return;
    busy=true;feedback('');
    const controls=modal.querySelectorAll('button,input');
    controls.forEach(b=>b.disabled=true);
    try {await work();}
    catch(e){feedback(e.message||'Could not open your saved history.',true);}
    finally{busy=false;controls.forEach(b=>b.disabled=false);}
  }
  function showLogin(){
    $('accountForm').hidden=false;$('library').hidden=true;
    $('accountTitle').textContent=register?'Create your account':'Log in to Toneleaf';
    $('accessHint').textContent=register?'Get private, encrypted history across devices. Choose 3–24 letters, digits or underscores.':
      saving?'Log in to save your analysis. You can review it before saving.':'Access your encrypted feedback history on any device.';
    $('submitAccess').textContent=register?'Create account':'Log in';
    $('switchAccount').textContent=register?'Already registered? Log in':'New to Toneleaf? Create an account';
    $('repeatBox').hidden=$('passwordNote').hidden=!register;
    $('repeat').required=register;
    $('password').autocomplete=register?'new-password':'current-password';
    $('password').value=$('repeat').value='';
    feedback('');
  }
  function history(items) {
    $('accountForm').hidden=true;$('library').hidden=false;$('accountTitle').textContent='Your history';
    $('signedInAs').textContent='Logged in as '+user.username;
    $('who').textContent=user.username;
    $('signIn').title='Account and history';
    const active=current();
    $('saveForm').hidden=!active.canSave;
    $('savedName').value=active.name.slice(0,80);
    $('saveHint').textContent='Save '+active.rows.length+' analyzed messages from the full dataset. Only feedback text and its results are included.';
    $('savedList').replaceChildren();
    if(!items.length)$('savedList').textContent='No saved reports yet. Analyze feedback, then select Save analysis.';
    for(const item of items){
      const row=document.createElement('div');
      const open=document.createElement('button');
      open.className='openItem';
      open.textContent=new Date(item.created).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'medium'});
      open.title='Open saved analysis';
      const remove=document.createElement('button');
      remove.className='iconbtn';
      remove.setAttribute('aria-label','Delete report from '+open.textContent);
      remove.innerHTML=icon('trash');
      row.append(open,remove);
      $('savedList').append(row);
      open.onclick=()=>perform(async()=>{
        const itemData=await api('read',{id:item.id});
        const result=await unseal(itemData.payload,user);
        openSaved(result,item.id);modal.close();
      });
      remove.onclick=()=>{
        if(confirm('Delete this saved analysis permanently?'))perform(async()=>{
          await api('delete',{id:item.id});clearSaved(item.id);
          history((await api('list')).items);feedback('Report deleted.');
        });
      };
      // Keep report names encrypted, and load them only for the signed-in user.
      const target=user;
      if(item.title)open.textContent=item.title+' · '+open.textContent;
      else if(item.caption)unseal(item.caption,target).then(name=>{
        if(target===user)open.textContent=name+' · '+open.textContent;
      }).catch(()=>{});
    }
  }
  function show(save=false) {
    if(busy)return;
    saving=save;
    register=false;
    feedback('');
    if(!user)showLogin();
    else {
      $('accountForm').hidden=true;$('library').hidden=true;$('accountTitle').textContent='Opening history…';
      perform(async()=>history((await api('list')).items));
    }
    modal.showModal();
  }
  $('history').onclick=$('signIn').onclick=()=>show();
  $('accountClose').onclick=()=>modal.close();
  modal.oncancel=e=>{if(busy)e.preventDefault();};
  modal.onclose=()=>{$('accountForm').reset();};
  $('switchAccount').onclick=()=>{register=!register;showLogin();};
  $('accountForm').onsubmit=e=>{
    e.preventDefault();
    const username=$('username').value.toLowerCase();
    const password=$('password').value;
    if(register&&password!==$('repeat').value){feedback('The passwords do not match.',true);return;}
    if(password.trim().length<15){feedback('Choose a passphrase of at least 15 characters.',true);return;}
    perform(async()=>{
      feedback(register?'Creating account…':'Logging in…');
      const salt=register?randomSalt():(await api('salt',{username})).salt;
      const credentials=await derive(username,password,salt);
      const result=await api(register?'register':'list',{username,salt,proof:credentials.proof});
      user=credentials;
      $('accountForm').reset();
      history(result.items);
      feedback(register?'Your account is ready.':'Logged in.');
    });
  };
  $('saveForm').onsubmit=e=>{
    e.preventDefault();
    if(!user)return;
    const active=current();
    const name=$('savedName').value.trim();
    if(!active.canSave||!name){feedback('Choose a name and analyze your own feedback first.',true);return;}
    perform(async()=>{
      feedback('Encrypting your report…');
      const caption=await seal(name,user);
      const payload=await seal({name,rows:active.rows.map(r=>[r.record,r.text,r.lang,r.label,r.confidence])},user);
      await api('save',{payload,caption});
      $('saveForm').hidden=true;
      history((await api('list')).items);
      $('saveForm').hidden=true;
      feedback('Analysis saved to your account.');
    });
  };
  function logout(){
    user=null;
    $('accountForm').reset();
    // A full reload discards the key and every open copy, including chat excerpts.
    location.reload();
  }
  $('logout').onclick=logout;
  $('closeAccount').onclick=()=>{
    if(confirm('Permanently delete your account and every saved report? This cannot be undone.'))
      perform(async()=>{await api('close');logout();});
  };
  return {show};
}
