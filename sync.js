// Sign-in and sync. Every change is saved on this device first, then sent to Supabase.
{
const C=window.TRACKER||{},LS=localStorage,$=i=>document.getElementById(i),UID='ft-user',AK='ft-auth',home=location.origin+location.pathname;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt()+';');
let sb,uid,email='',cb,go,chan,busy=null,again=false,state='',timer;
const started=new Promise(r=>go=r);
const SK=()=>'ft-sync-v1:'+uid,load=()=>JSON.parse(LS.getItem(SK())||'null')||{e:{},q:{},off:0,loaded:false},store=s=>LS.setItem(SK(),JSON.stringify(s));
// One entry per tick or field, so two devices can change the same day without overwriting each other.
const flat=(o,p,r={})=>{for(const k in o){const v=o[k],n=p+'.'+k;if(v&&typeof v=='object')flat(v,n,r);else if(v!=null)r[n]=v}return r};
const view=s=>{const o={},all={...s.e};for(const k in s.q)all[k]=s.q[k].v;for(const k in all){if(all[k]==null)continue;const p=k.split('.');if(p.some(x=>x=='__proto__'||x=='constructor'))continue;let t=o;p.forEach((x,i)=>{if(i==p.length-1)t[x]=all[k];else t=t[x]=t[x]&&typeof t[x]=='object'?t[x]:{}})}return o};
const tell=()=>{const s=load();if(cb&&s.loaded)cb({docs:Object.entries(view(s)).map(([id,d])=>({id,data:()=>d})),metadata:{fromCache:false}});pill()};
function change(id,doc,keep){const s=load(),old=flat(view(s)[id]||{},id),nw=flat(doc||{},id),t=Date.now()+s.off;
  for(const k in nw)if(nw[k]!==old[k])s.q[k]={v:nw[k],t};
  if(!keep)for(const k in old)if(!(k in nw))s.q[k]={v:null,t};
  store(s);tell();sync()}
function pill(t){if(t!==undefined)state=t;const n=uid?Object.keys(load().q).length:0,m=n?(state=='err'||!navigator.onLine?`${n} change${n>1?'s':''} saved on this device, waiting to sync`:'Syncing…'):state=='err'||!navigator.onLine?'Offline. Showing the last synced copy':'Synced';
  for(const e of document.querySelectorAll('.syncs'))if(e.textContent!=m)e.textContent=m}
async function info(){const{data,error}=await sb.rpc('my_plan');if(error)throw error;const s=load();if(s.plan&&s.plan!=data.id){s.e={};s.loaded=false}Object.assign(s,{plan:data.id,owner:data.owner,code:data.code,members:data.members,off:Math.round(data.now-Date.now())});store(s);return data}
async function once(){
  const{data:{session}}=await sb.auth.getSession();if(!session)throw Error('no session');if(session.user.id!=uid)return location.reload();email=session.user.email||'';
  const plan=(await info()).id;listen(plan);
  for(;;){const q=Object.entries(load().q).slice(0,400);if(!q.length)break;
    const{error}=await sb.rpc('save_entries',{p_plan:plan,p_items:q.map(([k,x])=>({k,v:x.v,t:x.t}))});if(error)throw error;
    const s=load();for(const[k,x]of q){if(s.q[k]&&s.q[k].t===x.t&&s.q[k].v===x.v){delete s.q[k];s.e[k]=x.v}}store(s)}
  const e={};for(let i=0;;i+=500){const{data,error}=await sb.from('entries').select('key,value').eq('plan_id',plan).order('key').range(i,i+499);if(error)throw error;for(const r of data)e[r.key]=r.value;if(data.length<500)break}
  const s=load();if(s.plan!=plan)return;const was=JSON.stringify(s.e),l=s.loaded;s.e=e;s.loaded=true;store(s);if(!l||was!=JSON.stringify(e))tell()}
function sync(){if(busy){again=true;return busy}
  busy=(async()=>{let ok=true;do{again=false;try{await once();pill('ok')}catch(x){console.warn('Sync will retry',x?.message||x);pill('err');ok=false;again=false}}while(again);return ok})().finally(()=>busy=null);return busy}
function listen(plan){if(chan?.plan==plan)return;if(chan)sb.removeChannel(chan.c);
  chan={plan,c:sb.channel('entries-'+plan).on('postgres_changes',{event:'*',schema:'public',table:'entries',filter:'plan_id=eq.'+plan},()=>{clearTimeout(timer);timer=setTimeout(sync,400)}).subscribe()}}
function open(id){uid=id;LS.setItem(UID,id);document.body.classList.remove('gated');go();tell();sync();
  setInterval(()=>document.hidden||sync(),20000);addEventListener('online',sync);addEventListener('offline',()=>pill());addEventListener('visibilitychange',()=>document.hidden||sync());
  addEventListener('storage',e=>{if(e.key==SK())tell();if(e.key==UID&&e.newValue!=uid)location.reload()})}
let mode='in';
const G={in:['Hey, red haired fox','Use the same account on every device.','Sign in'],up:['Welcome, light rainbow','Your progress is saved to this account.','Create account'],new:['Choose a new password','Use at least 8 characters.','Save password']};
function gate(m,note=''){mode=m;document.body.classList.add('gated');const g=G[m];
  $('gt').textContent=g[0];$('gp').textContent=g[1];$('gb').textContent=g[2];$('gn').textContent=note;$('gn').className=note?'warn':'';
  $('gel').hidden=m=='new';$('gmail').required=m!='new';$('gpass').autocomplete=m=='in'?'current-password':'new-password';$('gpass').value='';$('gsw').textContent=m=='in'?'Create an account':m=='up'?'I already have an account':'Cancel';$('gfo').hidden=m!='in'}
const say=(t,bad)=>{$('gn').textContent=t;$('gn').className=t?'warn':''};
window.claude={use:async()=>{await started;return{doc:p=>{const id=p.split('/')[1];return{set:async d=>change(id,d),delete:async()=>change(id,null)}},collection:()=>({onSnapshot:f=>{cb=f;tell()}})}},
  restore:o=>{for(const id in o)change(id,o[id],true)},
  account(){if(!uid)return'';const s=load();return`<h2>Account and sync</h2><p>${email?'Signed in as <b>'+esc(email)+'</b>. ':''}<span class="syncs"></span></p>${s.plan?s.owner?`<p>${s.members>1?`Shared with ${s.members-1} other${s.members>2?'s':''}. They can see and change everything here, including weights.`:'Only you can see this plan. To share it, give someone this invite code. They will see and can change everything, including weights.'}</p><p>Invite code: <b style="overflow-wrap:anywhere">${esc(s.code)}</b></p><div class="seg"><button data-s="copy">Copy invite code</button>${s.members>1?'<button data-s="stop">Stop sharing</button>':''}</div><form id="jf"><div><label for="jcode">Join someone else\'s plan with their code</label><input id="jcode" maxlength="20" autocapitalize="off" autocomplete="off" required></div><button>Join plan</button></form>`:'<p>You are using a shared plan. Your own plan is kept and comes back if you leave.</p><div class="seg"><button data-s="leave">Leave shared plan</button></div>':''}<div class="seg"><button data-s="pass">Change password</button><button data-s="out">Sign out</button></div><p id="smsg" role="status"></p>`},
  pill};
const tellMe=t=>{const e=$('smsg');if(e)e.textContent=t};
async function move(fn,args,done){tellMe('Working…');if(!await sync()||Object.keys(load().q).length)return tellMe('Not all changes are synced yet. Connect to the internet and try again.');
  const{error}=await sb.rpc(fn,args);if(error)return tellMe(error.message);await sync();tell();tellMe(done)}
addEventListener('click',async e=>{const b=e.target.closest('[data-s]');if(!b)return;const a=b.dataset.s;
  if(a=='copy')try{await navigator.clipboard.writeText(load().code);tellMe('Copied.')}catch{tellMe('Could not copy. Select the code above instead.')}
  if(a=='stop')move('stop_sharing',{},'Sharing stopped. The old code no longer works.');
  if(a=='leave')move('leave_plan',{},'You are back on your own plan.');
  if(a=='pass')gate('new');
  if(a=='out'){tellMe('Checking that everything is synced…');if(!await sync()||Object.keys(load().q).length)return tellMe('Some changes are not synced yet, so you are still signed in. Connect to the internet and try again.');
    const k=SK();await sb.auth.signOut({scope:'local'});LS.removeItem(k);LS.removeItem(UID);location.reload()}});
addEventListener('submit',async e=>{if(e.target.id=='jf'){e.preventDefault();move('join_plan',{p_code:$('jcode').value},'You joined the plan.')}
  if(e.target.id!='gf')return;e.preventDefault();const m=$('gmail').value.trim(),p=$('gpass').value,b=$('gb');b.disabled=true;say('');
  try{if(mode=='new'){const{error}=await sb.auth.updateUser({password:p});if(error)throw error;history.replaceState(null,'',home);location.reload();return}
    const{data,error}=mode=='in'?await sb.auth.signInWithPassword({email:m,password:p}):await sb.auth.signUp({email:m,password:p,options:{emailRedirectTo:home}});
    if(error)throw error;if(data.session){$('gpass').value='';open(data.user.id)}else gate('in','Check your email to confirm the account, then sign in here.')}
  catch(x){say(x.message||'That did not work. Check the connection and try again.')}finally{b.disabled=false}});
$('gsw').onclick=()=>mode=='new'?(history.replaceState(null,'',home),location.reload()):gate(mode=='in'?'up':'in');
$('gfo').onclick=async()=>{const m=$('gmail').value.trim();if(!m)return say('Type your email first.');const{error}=await sb.auth.resetPasswordForEmail(m,{redirectTo:home});say(error?error.message:'If that account exists, a reset link is on its way.')};
const secret=k=>{if(k.startsWith('sb_secret_'))return true;try{return JSON.parse(atob(k.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role=='service_role'}catch{return false}};
(async()=>{
  if(!C.url||!C.key){gate('in','Setup is not finished: add your Supabase URL and publishable key to config.js.');$('gb').disabled=true;return}
  if(secret(C.key)){gate('in','Stop: config.js has a secret key. Replace it with the publishable key, and create a new secret key in Supabase.');$('gb').disabled=true;return}
  try{LS.setItem('ft-t','1');LS.removeItem('ft-t')}catch{gate('in','This browser is blocking storage. Turn off private browsing and try again.');$('gb').disabled=true;return}
  const link=/access_token|type=recovery|error_description/.test(location.hash),recover=/type=recovery/.test(location.hash);
  sb=supabase.createClient(C.url.trim().replace(/\/(rest\/v1\/?)?$/,''),C.key.trim(),{auth:{storageKey:AK,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'implicit'}});
  let rec=recover;sb.auth.onAuthStateChange((ev)=>{if(ev=='PASSWORD_RECOVERY'){rec=true;gate('new')}});
  const last=LS.getItem(UID);
  if(!link&&last&&LS.getItem(AK))return open(last);
  gate('in',last?'Please sign in again. Changes saved on this device are kept.':'');
  const{data}=await sb.auth.getSession();if(rec)return data?.session?gate('new'):gate('in','That reset link has expired. Ask for a new one.');if(data?.session){history.replaceState(null,'',home);open(data.session.user.id)}
})();
if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('sw.js').catch(()=>{});
}
