// Kitchen Operations (Prep) – app screens. Talks only to window.PrepDB (demo or live).
(function(){
const C=window.PREP_CONFIG, DB=window.PrepDB, U=window.PrepUtil;
const {esc,fmtDur,fmtNum,hm,addDays,dayLabel,readyMs}=U;
const $=s=>document.querySelector(s);
const main=()=>$('#main');

/* ---------------- state ---------------- */
const st={addMsg:'',me:null,people:[],tasks:[],day:null,loadedDay:null,msgs:[],hands:[],dress:[],finishing:null,helping:null,push:null,helpSeen:null,busy:new Set(),unsub:null,navs:0,notified:new Set(),toastT:null};
const today=()=>U.workDay();
const person=id=>st.people.find(p=>p.id===id);
const pName=id=>{const p=person(id);return p?p.name:''};
const activePeople=()=>st.people.filter(p=>p.active);
const isAdmin=()=>!!(st.me&&st.me.is_admin);

/* ---------------- task helpers ---------------- */
const ACT={cut:'Cut',cook:'Cook',dressing:'Dressing',tray:'Trays',assemble:'Assemble',vacuum:'Vacuum',clean:'Clean',boil:'Boil',open:'Open',defrost:'Defrost',pcs:'Pcs',task:'Task'};
const PCS=/^(pcs|pc|uds|ud|stk|x)$/i, CUPS=/^cups?$/i, CK=/(^|\s)cook(ing|ed)?(?=\s|$)/i, TRAY=/^trays?$/i, ASM=/^assembl(e|ing|y)\b/i, VAC=/(^|\s)(vacuum|vacum|vaccum|vakuum|vac)(?=\s|$)/i, CLN=/^clean(ing)?\b/i, DR=/(^|\s)dressing(?=\s|$)/i;
const act=t=>ACT[t.action]?t.action:'cut';
const elapsed=t=>(t.segments||[]).reduce((a,s)=>a+((s.e||Date.now())-s.s),0);
const rate=t=>t.status==='done'&&+t.done_qty>0&&t.minutes>0?t.minutes/+t.done_qty:null;
const tag=t=>'<span class="tag '+act(t)+'">'+ACT[act(t)]+'</span>';
const qtyTxt=t=>act(t)==='task'||t.qty==null||t.area==='cleaning'?'':act(t)==='dressing'?fmtNum(t.qty)+' cups':fmtNum(t.qty)+' '+esc(t.unit||'');
const isDress=n=>{const l=String(n||'').trim().toLowerCase();return st.dress.includes(l)||st.dress.includes(dKey(l))};
const inTeam=t=>(t.team||[]).includes(st.me.id);
const teamTxt=t=>(t.team||[]).length>1?t.team.map(id=>pName(id).split(' ')[0]).filter(Boolean).join(' + '):'';
const mine=t=>t.assignee===st.me.id||inTeam(t)||t.worker===st.me.id||(t.partner===st.me.id&&t.partner_status==='accepted');
const open=t=>!t.assignee&&!t.worker;
// oven / stove jobs run side by side – they can always be taken and started together
const PARA=t=>t.area!=='cleaning';
function timing(t){const r=readyMs(t.date,t.ready_by);if(!r)return null;
  if(t.status==='done'){const f=Date.parse(t.finished_at);return f>r+60000?'donelate':'ontime'}
  const left=r-Date.now();return left<0?'late':left<C.REMIND_MINUTES*60000?'soon':'ok'}
const readyChip=t=>{if(!t.ready_by)return'';const s=timing(t);
  return '<span class="pill '+(s==='late'?'late':s==='soon'?'soon':s==='donelate'?'paused':'')+'">'+(s==='late'?'Late · was ':s==='donelate'?'Finished late · ':'Ready by ')+esc(t.ready_by)+'</span>'};

/* ---------------- ui bits ---------------- */
function banner(text,kind){const b=$('#note');b.textContent=text||'';b.className='banner '+(kind||'warn');b.hidden=!text}
function toast(text,undo){clearTimeout(st.toastT);const el=$('#toast');el.innerHTML='<span>'+esc(text)+'</span>'+(undo?'<button id="undoBtn">Undo</button>':'')+'<button id="toastX" aria-label="Close">✕</button>';el.hidden=false;
  if(undo)$('#undoBtn').onclick=()=>{el.hidden=true;undo()};$('#toastX').onclick=()=>{el.hidden=true};
  st.toastT=setTimeout(()=>{el.hidden=true},(undo?C.UNDO_SECONDS:4)*1000)}
const err=e=>{console.warn(e);let m=String(e&&e.message||e);
  if(/tasks_area_chk/.test(m))m='Cleaning is not switched on in Supabase yet – run SQL 16 (Supabase update · 16).';
  else if(/tasks_action_check/.test(m))m='This task type is not switched on in Supabase yet – run the newest SQL update.';
  banner('Could not save: '+m,'warn');toast('⚠️ '+m);window.scrollTo(0,0)};
function go(h){if(location.hash===h){render();return}st.navs++;location.hash=h}

/* ---------------- routing ---------------- */
function route(){const p=location.hash.replace(/^#\/?/,'').split('/');return {name:p[0]||'home',a:p[1]||'',b:p[2]||'',c:p[3]||''}}
window.addEventListener('hashchange',()=>{st.finishing=null;render()});

/* ---------------- data loading ---------------- */
async function loadDay(day,force){
  if(st.loadedDay!==day||force){
    st.carryLoaded=false;
    if(st.unsub){st.unsub();st.unsub=null}
    st.loadedDay=day;st.tasks=[];
    if(day>=today())await DB.ensureRecurring(day).catch(e=>console.warn('repeat tasks',e));
    st.unsub=DB.subscribe(day,()=>refresh());
  }
  await refresh();
}
// only screens that show live task data redraw by themselves – forms (catering, recipes, dressings, people…) are never wiped while you type
function liveRoute(){const r=route();if(r.name==='admin')return !r.a||r.a==='day';return r.name==='home'||r.name==='day'||r.name==='task'}
async function refresh(){try{
  const d=st.loadedDay;const [tasks,msgs,hands,people]=await Promise.all([DB.tasks(d),DB.messages(),DB.handovers(3),DB.profiles()]);
  if(d!==st.loadedDay)return;
  if(st.me&&!isAdmin()){const mineNow=tasks.filter(t=>t.assignee===st.me.id||t.helper===st.me.id).map(t=>t.id);
    if(st.seenDay===d){const fresh=mineNow.filter(id=>!st.seenIds.has(id));if(fresh.length)toast('📋 '+fresh.length+' new task'+(fresh.length>1?'s':'')+' for you')}
    st.seenDay=d;st.seenIds=new Set(mineNow)}
  st.tasks=tasks;st.msgs=msgs;st.hands=hands;st.people=people;
  const meNow=people.find(p=>p.id===st.me.id);if(meNow){st.me=meNow;if(!meNow.active){render();return}}
  if(!st.leftLoaded){st.leftLoaded=true;DB.getSetting('leftovers').then(v=>{st.leftOn=!!(v&&v.on);if(st.leftOn&&isAdmin())render()}).catch(()=>{st.leftOn=false})}
  if(!st.itLoaded&&window.KO_I18N){st.itLoaded=true;DB.getSetting('it_names').then(v=>{st.itNames=(v&&v.names)||{};KO_I18N.setNames(st.itNames);if(KO_I18N.lang()==='it')render()}).catch(()=>{st.itNames={}})}
  if(!st.hteLoaded){st.hteLoaded=true;DB.getSetting('hte').then(v=>{st.hte=(v&&v.names)||[]}).catch(e=>{console.warn('hte',e);st.hte=[];st.hteErr=true})}
  if(!st.dressLoaded){st.dressLoaded=true;DB.dressingNames().then(d=>{st.dress=d}).catch(()=>{st.dressLoaded=false})}
  if(navigator.onLine)banner('');if(liveRoute())render();helpAlert();if(isAdmin()&&d===today()&&!st.carryLoaded){st.carryLoaded=true;loadCarry()}if(isAdmin())loadMissing();if(st.push===undefined||st.push===null){st.push='';checkPush()}
}catch(e){banner('Data can’t be reached: '+(e.message||e),'warn')}}

/* ---------------- shell ---------------- */
function shell(){const r=route();const adm=isAdmin();
  $('#top').innerHTML='<button id="backBtn" aria-label="Back">‹</button><div class="brand"><i></i><span>Kitchen Ops</span>'+(DB.mode==='demo'?'<span class="demo-tag">DEMO</span>':'')+'</div>'+
    (st.me&&st.me.active?'<button id="homeBtn" aria-label="Home">⌂</button>'+(!adm&&st.me.can_report?'<button id="repBtn"'+(r.name==='report'?' class="pri"':'')+'>Report</button>':'')+(adm?'<button id="admBtn"'+(r.name==='admin'?' class="pri"':'')+'>Admin'+(helpOpen().length?' <span class="badge">🆘'+helpOpen().length+'</span>':'')+((st.missing||[]).length?' <span class="badge">🥗'+st.missing.length+'</span>':'')+'</button>':''):'')+(st.me?'<button id="outBtn" title="Sign out">Out</button>':'');
  $('#backBtn').onclick=()=>{if(st.navs>0){st.navs--;history.back()}else go('#/')};
  if($('#homeBtn'))$('#homeBtn').onclick=()=>go('#/');
  if($('#admBtn'))$('#admBtn').onclick=()=>go('#/admin');if($('#repBtn'))$('#repBtn').onclick=()=>go('#/report');
  if($('#outBtn'))$('#outBtn').onclick=async()=>{if(st.push==='on'){try{const reg=await navigator.serviceWorker.getRegistration();const sub=reg&&await reg.pushManager.getSubscription();if(sub){await DB.removePush(sub.endpoint);await sub.unsubscribe()}}catch(e){}}st.push=null;st.homeArea=null;await DB.signOut();st.me=null;if(st.unsub)st.unsub();st.unsub=null;st.loadedDay=null;st.dressLoaded=false;go('#/')};
  const sub=$('#subnav');
  if(adm&&r.name==='admin'){const items=[['','Today'],['dressings','Dressings'],['report','Report'],...(C.FEATURES&&C.FEATURES.catering?[['catering','Catering']]:[]),['cooking','Cooking'],['week','Week'],...(C.FEATURES&&C.FEATURES.repeating?[['repeat','Repeating']]:[]),['messages','Messages'],['people','People'],['stats','Times'],['qr','QR']];
    const cur=r.a==='day'?'':(r.a==='recipe'||r.a==='cevent')?'catering':r.a;sub.innerHTML=items.map(([k,l])=>'<a href="#/admin'+(k?'/'+k:'')+'"'+(cur===k?' aria-current="page"':'')+'>'+l+'</a>').join('');sub.hidden=false}
  else sub.hidden=true;}

/* keep typed text when the screen redraws */
function keepInputs(fn){const kept={};document.querySelectorAll('#main [data-keep]').forEach(el=>{if(el.dataset.dirty)kept[el.id]=el.value});
  const f=document.activeElement&&document.activeElement.id;fn();
  for(const [id,v] of Object.entries(kept)){const el=document.getElementById(id);if(el){el.value=v;el.dataset.dirty=1}}
  if(f){const el=document.getElementById(f);if(el&&el.matches('input,textarea'))el.focus()}}
document.addEventListener('input',e=>{if(e.target.matches('[data-keep]'))e.target.dataset.dirty=1});

/* ---------------- render ---------------- */
async function render(){shell();const r=route();
  if(!st.me)return renderLogin();
  if(!st.me.active)return renderInactive();
  if(r.name==='admin'&&!isAdmin()){go('#/');return}
  // pages opened directly (after a refresh) need the team list too
  if(!st.people.length&&!st.peopleTried){st.peopleTried=true;try{st.people=await DB.profiles()}catch(e){console.warn(e)}st.peopleTried=false}
  if(r.name==='admin'){const sub=r.a||'';
    if(sub===''||sub==='day'){const d=r.b||today();st.day=d;if(st.loadedDay!==d){await loadDay(d);return}return keepInputs(renderBoard)}
    if(sub==='week')return renderWeek(r.b);
    if(sub==='dressings')return renderDressings();
    if(sub==='report')return renderReport(r.b||today(),'#/admin/report/');
    if(sub==='catering'||sub==='recipe'||sub==='cevent')return catering(r);
    if(sub==='cooking')return cooking(r);
    if(sub==='repeat')return renderRepeat();
    if(sub==='messages')return keepInputs(renderMsgs);
    if(sub==='people')return keepInputs(renderPeople);
    if(sub==='stats')return renderStats();
    if(sub==='qr')return renderQR();}
  if(r.name==='task'){if(!st.loadedDay){await loadDay(today());return}if(!st.tasks.find(t=>t.id===r.a)&&st.loadedDay)return main().innerHTML='<div class="band"><div class="empty">Task not found on this day.</div></div>';return keepInputs(()=>renderTask(r.a))}
  if(r.name==='handover')return keepInputs(renderHandover);
  if(r.name==='count')return renderCount();
  if(r.name==='catering'||r.name==='print')return catering(r);
  if(r.name==='cooking'){if(!isAdmin()&&!st.me.can_cook)return main().innerHTML='<div class="band"><div class="empty">🔒 Cooking is only for the people the manager chooses.</div></div>';return cooking(r)}
  if(r.name==='report'){if(!st.me.can_report&&!isAdmin()){go('#/');return}return renderReport(r.a||today(),'#/report/')}
  const d=r.name==='day'&&r.a?r.a:today();st.day=d;
  if(st.loadedDay!==d){await loadDay(d);return}
  keepInputs(renderHome);}

/* ---------------- login ---------------- */
function renderLogin(){
  if(DB.mode==='demo'){const ppl=DB.demoPeople();
    main().innerHTML='<div class="login"><h1>Who are you?</h1><p class="mute">Demo with fake data – nothing here is real. Tap a name to try the app as that person. <b>Iván Demo</b> is the admin.</p><div class="who">'+
      ppl.map(p=>'<button data-demo="'+esc(p.id)+'">'+esc(p.name)+(p.is_admin?'<small>Admin</small>':'<small>Operator</small>')+'</button>').join('')+'</div><p style="margin-top:28px"><button id="resetDemo" class="ghost">Reset demo data</button></p></div>';
    main().querySelectorAll('[data-demo]').forEach(b=>b.onclick=async()=>{st.me=await DB.demoLogin(b.dataset.demo);st.loadedDay=null;st.navs=0;render()});
    $('#resetDemo').onclick=()=>{DB.resetDemo();toast('Demo data reset.')};return}
  main().innerHTML='<div class="login"><h1>Sign in</h1><p class="mute">'+esc(C.KITCHEN_NAME)+' kitchen operations. Use the email and password your manager set up for you.</p><form id="lf"><label>Email<input type="email" id="em" autocomplete="username" required></label><label>Password<input type="password" id="pw" autocomplete="current-password" required></label><button class="pri" id="lb">Sign in</button><p id="lmsg" class="mute small" role="alert"></p></form></div>';
  $('#lf').onsubmit=async e=>{e.preventDefault();$('#lb').disabled=true;$('#lmsg').textContent='';
    try{st.me=await DB.signIn($('#em').value.trim(),$('#pw').value);st.loadedDay=null;render()}catch(x){$('#lmsg').textContent=/invalid/i.test(x.message)?'Invalid login credentials – check email and password, or ask your manager to reset it.':x.message;$('#lb').disabled=false}}}
function renderInactive(){main().innerHTML='<div class="login"><h1>Not activated yet</h1><p>Your account isn’t activated yet. Ask your manager to activate <b>'+esc(st.me.email||'')+'</b> on the People page, then tap Try again.</p><div class="row"><button class="pri" id="again">Try again</button></div></div>';
  $('#again').onclick=async()=>{st.me=await DB.session();render()}}

/* ---------------- operator home ---------------- */
function dayer(d,base){const t=today();return '<div class="dayer"><button data-day="'+addDays(d,-1)+'" aria-label="Previous day">‹</button><b>'+(d===t?'Today · ':'')+dayLabel(d)+'</b><button data-day="'+addDays(d,1)+'" aria-label="Next day">›</button></div>'+
  (d===addDays(t,1)?'<div class="viewonly row between" style="background:var(--greenbg)"><span><b>Tomorrow’s prep</b> – you can work ahead.</span><button data-day="'+t+'">Back to today</button></div>'
   :d!==t?'<div class="viewonly row between"><span>Looking at another day – view only.</span><button data-day="'+t+'">Back to today</button></div>':'')}
function bindDayer(base){main().querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{const d=b.dataset.day;go(d===today()&&base==='#/day/'?'#/':base+d)})}

function renderHome(){const d=st.day,ro=d!==today()&&d!==addDays(today(),1),me=st.me.id;
  const all=st.tasks.filter(t=>mine(t)||(open(t)&&t.status==='todo')||(t.worker===me)||(t.helper===me&&t.help_status==='sent'));
  const AREAS=[['prep','Prep']].concat(C.FEATURES&&C.FEATURES.catering?[['catering','🍽 Catering']]:[]).concat(all.some(t=>t.area==='cleaning')?[['cleaning','🧽 Cleaning']]:[]).concat(isAdmin()||st.me.can_cook?[['cooking','🔥 Cooking']]:[]);
  const areaOf=t=>t.area||'prep',pend=a=>all.filter(t=>areaOf(t)===a&&t.status!=='done').length;
  if(!st.homeArea||st.homeArea==='cooking'||!AREAS.some(x=>x[0]===st.homeArea))st.homeArea=(!pend('prep')&&AREAS.some(([a])=>a!=='prep'&&pend(a)))?AREAS.find(([a])=>a!=='prep'&&pend(a))[0]:'prep';
  const area=st.homeArea,list=all.filter(t=>areaOf(t)===area);
  const byTime=(a,b)=>(a.ready_by?readyMs(a.date,a.ready_by):9e15)-(b.ready_by?readyMs(b.date,b.ready_by):9e15)||(a.sort||0)-(b.sort||0);
  const own=list.filter(t=>!open(t));
  const free=list.filter(t=>open(t)&&t.status==='todo').sort((a,b)=>(b.urgent-a.urgent)||byTime(a,b));
  const urgent=own.filter(t=>t.urgent&&t.status!=='done').sort(byTime);
  const running=own.filter(t=>!t.urgent&&(t.status==='doing'||t.status==='paused')).sort(byTime);
  const todo=own.filter(t=>!t.urgent&&t.status==='todo').sort(byTime);
  const done=list.filter(t=>t.status==='done').sort((a,b)=>(b.finished_at||'').localeCompare(a.finished_at||''));
  const left=own.filter(t=>t.status!=='done').length;st.ownLeft=d===today()?left:0;
  const msgs=st.msgs.filter(m=>!m.show_until||m.show_until>=today());
  const hand=st.hands.find(h=>Date.now()-Date.parse(h.created_at)<36*3600e3);
  const asks=st.tasks.filter(t=>t.partner===me&&t.partner_status==='pending');
  const warn=ro?[]:list.filter(t=>t.status!=='done'&&['late','soon'].includes(timing(t)));
  const itOn=window.KO_I18N&&KO_I18N.lang()==='it';
  let h='<div class="band">'+dayer(d)+'<button class="sm" id="langBtn" style="float:right;margin-top:6px" title="Language / Lingua">'+(itOn?'🇬🇧 English':'🇮🇹 Italiano')+'</button><h1>Hi '+esc((st.me.name||'').split(' ')[0])+'</h1><p class="mute" style="margin:0">'+(left?left+' of your tasks to go':'None of your tasks left')+(free.length?' · '+free.length+' for everyone':'')+'</p>';
  if(AREAS.length>1)h+='<div class="row" style="margin:12px 0 4px;gap:6px">'+AREAS.map(([a,l])=>{const n=pend(a);return '<button data-harea="'+a+'"'+(a===area?' class="pri"':'')+' style="flex:1;min-height:52px;font-size:17px">'+l+(n?' <span class="badge" style="'+(a===area?'':'background:var(--red);color:#fff')+'">'+n+'</span>':'')+'</button>'}).join('')+'</div>';
  h+=msgs.map(m=>'<div class="card msg"><h3>📣 Team message</h3>'+esc(m.body).replace(/\n/g,'<br>')+'</div>').join('');
  if(hand)h+='<div class="card hand"><h3>Handover from '+esc(pName(hand.author)||'last shift')+' · '+hm(hand.created_at)+'</h3>'+esc(hand.body).replace(/\n/g,'<br>')+'</div>';
  if(!ro)h+=pushCard(isAdmin());
  if(isAdmin()&&!ro)h+=(d===today()?thuCard():'')+helpCards()+'<div id="cookAlert"></div>'+missingCard();
  h+=asks.map(t=>'<div class="card ask"><h3>Did you do this together?</h3><b>'+esc(pName(t.worker))+'</b> says you did <b>'+esc(t.item)+'</b> ('+qtyTxt(t)+') together.<div class="row" style="margin-top:10px"><button class="go" data-pa="accepted" data-id="'+t.id+'">Yes, confirm</button><button data-pa="declined" data-id="'+t.id+'">No</button></div></div>').join('');
  if(warn.length)h+='<div class="card alert"><h3>⏰ Ready-by times</h3>'+warn.map(t=>esc(t.item)+' – '+(timing(t)==='late'?'<b>late</b> (was '+t.ready_by+')':'ready by <b>'+t.ready_by+'</b>')).join('<br>')+
'</div>';
  const sec=(title,arr,cls)=>arr.length?'<div class="sec '+(cls||'')+'">'+title+'</div><div class="rail">'+arr.map(t=>ticket(t,ro)).join('')+'</div>':'';
  if(!list.length)h+='<div class="empty">Nothing for you on this day yet.</div>';
  if(d===today()&&own.length&&!left&&free.length)h+='<div class="card hand"><h3>Your tasks are done 👏</h3>Take one of the <b>👥 for everyone</b> tasks below.</div>';
  if(d===today()&&!left&&!free.length&&list.length)h+='<div class="card hand"><h3>All done for today? 👏</h3>Check tomorrow’s prep and work ahead.<div style="margin-top:8px"><button class="pri" data-day="'+addDays(d,1)+'">See tomorrow’s prep ›</button></div></div>';
  if(area==='catering'&&list.length)h+='<div id="catDay"></div>';
  if(area==='cleaning'&&!ro)h+='<div class="card" style="border:2px solid var(--blue,#1d4ed8)"><h3 style="margin-top:0">🧽 Cleaning – required</h3>📱 Scan the <b>QR code</b> on the wall to open the app.<br>When you finish, write <b>what you cleaned</b> and <b>what you did not clean</b> (and why). You cannot finish without it.</div>';
  if(!ro&&d===today()&&area!=='cleaning'){
    const canStart=list.filter(t=>t.status==='todo'&&!askLeft(t)&&act(t)!=='task'&&(!open(t)||t.urgent||['cook','boil'].includes(act(t))||!left)&&(!t.worker||t.worker===me)).sort(byTime);
    const canFin=list.filter(t=>(t.status==='doing'||t.status==='paused')&&t.worker===me);
    const mxS=st.mxS||(st.mxS={}),mxQ=st.mxQ||(st.mxQ={});
    if(st.multi==='start'&&canStart.length)h+='<div class="card" id="multi" style="border:2px solid var(--blue,#1d4ed8)"><h3 style="margin-top:0">▶ Start several at the same time</h3><p class="mute small" style="margin:0 0 8px">Tick everything you are starting now. Each one gets its own clock.</p>'+canStart.map(t=>'<label style="display:flex;gap:10px;align-items:center;padding:10px 4px;border-top:1px solid var(--line,#eee);font-size:17px"><input type="checkbox" data-mx="'+t.id+'" style="width:26px;height:26px"'+((t.id in mxS?mxS[t.id]:false)?' checked':'')+'><span style="flex:1">'+tag(t)+'<b class="it-name">'+esc(t.item)+'</b>'+(open(t)?' <span class="small mute">👥</span>':'')+'</span><b>'+qtyTxt(t)+'</b></label>').join('')+'<div class="row" style="margin-top:10px"><button class="pri" id="mxGo" style="flex:1;min-height:56px;font-size:18px">▶ Start</button><button id="mxNo" style="min-height:56px">Back</button></div></div>';
    else if(st.multi==='fin'&&canFin.length)h+='<div class="card" id="multi" style="border:2px solid var(--green,#15a34a)"><h3 style="margin-top:0">✓ Finish several</h3><p class="mute small" style="margin:0 0 8px">Tick what is ready and check the quantity you made.</p>'+canFin.map(t=>'<label style="display:flex;gap:10px;align-items:center;padding:10px 4px;border-top:1px solid var(--line,#eee);font-size:17px"><input type="checkbox" data-mx="'+t.id+'" style="width:26px;height:26px"'+((t.id in mxS?mxS[t.id]:true)?' checked':'')+'><span style="flex:1">'+tag(t)+'<b class="it-name">'+esc(t.item)+'</b><br><span class="small mute">'+fmtDur(elapsed(t))+'</span></span>'+(act(t)==='task'?'':'<input inputmode="decimal" data-mq="'+t.id+'" value="'+esc(t.id in mxQ?mxQ[t.id]:fmtNum(t.qty))+'" style="width:80px;font-size:18px;text-align:right"> <span class="small">'+(act(t)==='dressing'?'cups':esc(t.unit||''))+'</span>')+'</label>').join('')+'<p id="mxErr" style="color:var(--red);font-weight:700;margin:6px 0 0"></p><div class="row" style="margin-top:10px"><button class="go" id="mxGo" style="flex:1;min-height:56px;font-size:18px">✓ Finish</button><button id="mxNo" style="min-height:56px">Back</button></div></div>';
    else{st.multi=null;const bs=(canStart.length>=2?'<button id="mxS" style="flex:1;min-height:52px">▶ Start several at once</button>':'')+(canFin.length>=2?'<button id="mxF" style="flex:1;min-height:52px">✓ Finish several at once</button>':'');if(bs)h+='<div class="row" style="margin-top:12px">'+bs+'</div>'}}
  if(!ro&&area==='prep')h+=leftCard(list);
  h+=sec('Urgent',urgent,'red')+sec('In progress',running)+sec(own.length?'Your tasks':'To do',todo)+'';
  // tasks for everyone: always after your own – folded away while you still have your own tasks
  if(free.length){const fu=free.filter(t=>t.urgent);
    const head='<span style="font-size:18px">👥 For everyone</span> <span class="badge">'+free.length+'</span>';
    if(left&&d===today())h+='<details style="margin-top:30px;border:2px dashed #94a3b8;border-radius:14px;padding:4px 10px 10px"'+(fu.length||free.some(t=>['cook','boil'].includes(act(t)))?' open':'')+'><summary style="cursor:pointer;padding:8px 0;font-weight:800">'+head+' <span class="mute small" style="font-weight:600">· after your own tasks'+(fu.length?' · '+fu.length+' urgent':'')+'</span></summary><p class="mute small" style="margin:0 0 6px">Not anybody’s yet. Finish <b>your tasks</b> first, then take one of these.'+(fu.length?' Urgent ones can be taken now.':'')+(free.some(t=>['cook','boil'].includes(act(t)))?' 🔥 Cook / boil can be taken now – they run at the same time as your work.':'')+'</p><div class="rail">'+free.map(t=>ticket(t,ro)).join('')+'</div></details>';
    else h+='<div style="margin-top:30px;border:2px dashed #94a3b8;border-radius:14px;padding:4px 10px 10px"><div class="sec" style="margin-top:6px">'+head+'</div><p class="mute small" style="margin:0 0 6px">Not anybody’s yet. Tap <b>Take it</b> and it becomes yours.</p><div class="rail">'+free.map(t=>ticket(t,ro)).join('')+'</div></div>'}
  h+=sec('Done',done);
  if(!ro)h+='<div style="margin-top:28px" class="row"><button id="handBtn">✍️ Write handover note</button><button id="cntBtn">🥗 Count dressing stock</button>'+(C.FEATURES&&C.FEATURES.catering?'<button id="catBtn">🍽 Catering</button>':'')+'</div>';
  main().innerHTML=h+'</div>';bindDayer('#/day/');bindTickets();bindHelp();bindMulti();bindLeft();if($('#langBtn'))$('#langBtn').onclick=()=>KO_I18N.set(KO_I18N.lang()==='it'?'en':'it');
  main().querySelectorAll('[data-harea]').forEach(b=>b.onclick=()=>{if(b.dataset.harea==='cooking')return go('#/cooking');st.homeArea=b.dataset.harea;render()});
  if($('#handBtn'))$('#handBtn').onclick=()=>go('#/handover');if($('#cntBtn'))$('#cntBtn').onclick=()=>go('#/count');if($('#catBtn'))$('#catBtn').onclick=()=>go('#/catering');
  bindPush();
  if($('#catDay')){const fill=(n)=>window.PrepCatering?window.PrepCatering.dayCards(d,$('#catDay'),list):n<40&&setTimeout(()=>fill(n+1),250);fill(0)}
  main().querySelectorAll('[data-pa]').forEach(b=>b.onclick=()=>upd(b.dataset.id,{partner_status:b.dataset.pa}).then(()=>toast(b.dataset.pa==='accepted'?'Confirmed – thanks!':'Noted – it counts for them only.')))}

function ticket(t,ro){const me=st.me.id,b=st.busy.has(t.id)?' disabled':'',other=t.worker&&t.worker!==me;let a='';
  const ph=(t.photos||[]).length,nt=t.op_note?1:0;
  const helpB=t.help_status==='open'||t.status==='done'||other||open(t)?'':'<button class="sm" data-a="help" data-id="'+t.id+'" aria-label="Ask for help">🆘 Help</button>';
  const extra=helpB+'<button class="sm" data-open="'+t.id+'" aria-label="Notes and photos">📝'+(ph?' 📷'+ph:'')+'</button>';
  const helping=t.helper===me&&t.assignee!==me&&t.worker!==me;
  // started by mistake (or can't do it after all) → back to "Not started"
  const undoB='<button class="sm ghost" data-a="undo" data-id="'+t.id+'"'+b+'>↩ Not started</button>';
  if(ro)a='<span class="pill '+t.status+'">'+({todo:'Not started',doing:'In progress',paused:'Paused',done:'Done'})[t.status]+'</span>'+(t.status==='done'?'<span class="mute small">'+esc(pName(t.worker))+'</span>':'');
  else if(helping&&t.status!=='done')a='<span><b>You are helping '+esc(pName(t.worker||t.assignee))+'.</b> Work on it together – they tick it at the end and pick you in “Done with”.</span><button class="sm" data-open="'+t.id+'" aria-label="Notes and photos">📝</button>';
  else if(askLeft(t))a='<button class="pri" data-golq="'+t.id+'" style="min-height:52px">📦 Enter leftovers</button><span class="small" style="font-weight:700;color:var(--amber)">First the leftovers, then Start</span>';
  else if(t.status==='todo'&&open(t)&&!t.urgent&&!['cook','boil'].includes(act(t))&&st.ownLeft>0)a='<span class="mute" style="font-weight:700">🔒 After your own tasks</span>'+extra;
  else if(t.status==='todo')a='<button class="pri" data-a="start" data-id="'+t.id+'"'+b+'>'+(open(t)?'Take it':'Start')+'</button>'+(act(t)==='task'?'<button class="go" data-a="fin" data-id="'+t.id+'"'+b+'>Done</button>':'')+extra;
  else if(t.status==='doing'&&other)a='<span class="mute">In progress · '+esc(pName(t.worker))+'</span>';
  else if(t.status==='doing')a='<span class="clock" data-clock="'+t.id+'">'+fmtDur(elapsed(t))+'</span><button data-a="pause" data-id="'+t.id+'"'+b+'>Pause</button><button class="go" data-a="fin" data-id="'+t.id+'"'+b+'>Finish</button>'+extra+undoB;
  else if(t.status==='paused'&&other)a='<span class="mute">Paused · '+esc(pName(t.worker))+'</span>';
  else if(t.status==='paused')a='<span class="mute">Paused at '+fmtDur(elapsed(t))+'</span><button class="pri" data-a="start" data-id="'+t.id+'"'+b+'>Resume</button><button class="go" data-a="fin" data-id="'+t.id+'"'+b+'>Finish</button>'+extra+undoB;
  else a='<span class="pill done">Done'+(act(t)==='dressing'?' · '+fmtNum(t.done_qty)+' cups':act(t)==='task'?'':' · '+fmtNum(t.done_qty)+' '+esc(t.unit||''))+' · '+hm(t.finished_at)+(other?' · '+esc(pName(t.worker)):'')+(t.partner?' · with '+esc(pName(t.partner))+(t.partner_status==='pending'?' (waiting)':t.partner_status==='declined'?' (declined)':''):'')+'</span>'+extra;
  if(st.helping===t.id){
    a='<div class="finish"><b>Ask for help with this task</b><label>Why?<select id="hr">'+['Too much for one person','Won’t make the ready-by time','Missing ingredient or equipment','Other'].map(x=>'<option>'+x+'</option>').join('')+'</select></label>'+
      '<label>Note (optional)<input id="hn" placeholder="E.g. 4 kg left, need someone for 30 min"></label>'+
      '<div class="row"><button class="pri" data-a="hsend" data-id="'+t.id+'"'+b+' style="flex:1;min-height:58px;font-size:18px">🆘 Send request</button><button data-a="cancel" style="min-height:58px">Back</button></div></div>'}
  if(st.finishing===t.id&&t.area==='cleaning'){
    // cleaning: what was cleaned and what not – both written down, required
    a='<div class="finish"><label>What did you clean? <b>(required)</b><textarea id="fcl" rows="3" placeholder="Floor, walls, tables, fridge RA1 inside…"></textarea></label>'+
      '<div style="font-weight:700;margin:6px 0 4px">Did you clean everything on your list? <b>(required)</b></div><div class="row" style="gap:8px"><button type="button" data-fall="yes" style="flex:1;min-height:52px">✓ Everything</button><button type="button" data-fall="no" style="flex:1;min-height:52px">✗ Not everything</button></div>'+
      '<label id="fnotw" hidden style="margin-top:8px">What was NOT cleaned, and why? <b>(required)</b><textarea id="fnot" rows="2" placeholder="Oven RA3 – still in use"></textarea></label><p id="ferr" class="small" style="color:var(--red);font-weight:700;min-height:1em"></p>'+
      '<label>Done with<select id="fp"><option value="">Just me</option>'+activePeople().filter(p=>p.id!==me).map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('')+'</select></label>'+
      '<div class="row"><button class="go" data-a="conf" data-id="'+t.id+'"'+b+' style="flex:1;min-height:58px;font-size:18px">Confirm done</button><button data-a="cancel" style="min-height:58px">Back</button></div></div>'}
  else if(st.finishing===t.id){const isD=act(t)==='dressing',isT=act(t)==='task';
    a='<div class="finish">'+(isT?'':'<label>'+(isD?'Cups filled':'How much did you make? ('+esc(t.unit||'')+')')+'<input type="number" inputmode="decimal" step="any" id="fq" value="'+esc(t.qty)+'"></label>')+
      '<label>Done with<select id="fp"><option value="">Just me</option>'+activePeople().filter(p=>p.id!==me).map(p=>'<option value="'+p.id+'"'+(p.id===t.helper&&t.help_status==='sent'?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label>'+
      '<div class="row"><button class="go" data-a="conf" data-id="'+t.id+'"'+b+' style="flex:1;min-height:58px;font-size:18px">Confirm done</button><button data-a="cancel" style="min-height:58px">Back</button></div></div>'}
  const meta=[t.urgent&&t.status!=='done'?'<span class="pill urgent">Urgent</span>':'',readyChip(t),open(t)?'<span class="pill" style="background:#334155;color:#fff">👥 For everyone</span>':'',teamTxt(t)&&!other?'<span class="pill">👥 '+esc(teamTxt(t))+'</span>':t.assignee&&t.assignee!==me&&!other?'<span class="pill">For '+esc(pName(t.assignee))+'</span>':'',helpChip(t),t.area==='catering'?'<button class="sm ghost" data-rcp="'+t.id+'" style="min-height:30px">📖 Recipe</button>':''].join('');
  return '<article class="tk '+t.status+(t.urgent?' urgent':'')+(open(t)&&t.status==='todo'?' free':'')+'"><div><h3>'+tag(t)+'<span class="it-name">'+esc(t.item)+'</span></h3>'+(meta?'<div class="meta">'+meta+'</div>':'')+(t.note?'<div style="margin-top:6px;font-weight:800;font-size:15px">📋 '+esc(t.note)+'</div>':'')+'</div><div class="qty">'+(askLeft(t)?'<span class="mute">?</span><span class="sub">need '+fmtNum(t.need_qty!=null?t.need_qty:t.qty)+' '+esc(t.unit||'')+'</span>':qtyTxt(t)+(act(t)==='dressing'?'<span class="sub">minimum</span>':'')+(t.left_status==='done'&&+t.left_qty>0?'<span class="sub">need '+fmtNum(t.need_qty)+' − left '+fmtNum(t.left_qty)+'</span>':''))+'</div><div class="acts">'+a+'</div></article>'}

function bindMulti(){const m=$('#multi');
  if($('#mxS'))$('#mxS').onclick=()=>{st.multi='start';render()};if($('#mxF'))$('#mxF').onclick=()=>{st.multi='fin';render()};
  st.mxS=st.mxS||{};st.mxQ=st.mxQ||{};if(!m){st.mxS={};st.mxQ={};return}
  m.querySelectorAll('[data-mx]').forEach(x=>x.onchange=()=>st.mxS[x.dataset.mx]=x.checked);m.querySelectorAll('[data-mq]').forEach(x=>x.oninput=()=>st.mxQ[x.dataset.mq]=x.value);
  $('#mxNo').onclick=()=>{st.multi=null;render()};
  $('#mxGo').onclick=async()=>{const ids=[...m.querySelectorAll('[data-mx]:checked')].map(x=>x.dataset.mx);if(!ids.length)return toast('Tick at least one.');
    const ts=ids.map(id=>st.tasks.find(t=>t.id===id)).filter(Boolean);
    if(st.multi==='fin'){const qs={};for(const t of ts){const f=m.querySelector('[data-mq="'+t.id+'"]');if(!f)continue;const q=parseFloat(String(f.value).replace(',','.'));if(!(q>=0)){$('#mxErr').textContent='Check the quantity of '+t.item+'.';return f.focus()}qs[t.id]=q}
      st.multi=null;for(const t of ts)await finishTask(t,t.id in qs?qs[t.id]:1,null);toast('Done: '+ts.length+' tasks')}
    else{st.multi=null;for(const t of ts)await startTask(t);toast('Started '+ts.length+' – each one has its own clock')}}}
function bindTickets(){main().querySelectorAll('[data-fall]').forEach(b=>b.onclick=()=>{st.fall=b.dataset.fall;main().querySelectorAll('[data-fall]').forEach(x=>x.classList.toggle('pri',x===b));const w=$('#fnotw');if(w){w.hidden=st.fall!=='no';if(st.fall==='no')$('#fnot').focus()}const e=$('#ferr');if(e)e.textContent=''});
  main().querySelectorAll('[data-a],[data-open]').forEach(b=>b.onclick=()=>{
  if(b.dataset.open)return go('#/task/'+b.dataset.open);
  const t=st.tasks.find(x=>x.id===b.dataset.id),a=b.dataset.a;
  if(a==='start'&&t)startTask(t);else if(a==='pause'&&t)pauseTask(t);
  else if(a==='undo'&&t){if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure? Back to not started';b.classList.add('pri');setTimeout(()=>{if(b.isConnected){delete b.dataset.sure;b.textContent='↩ Not started';b.classList.remove('pri')}},4000);return}
    const prev={status:t.status,worker:t.worker,segments:t.segments,started_at:t.started_at};upd(t.id,{status:'todo',worker:null,segments:[],started_at:null}).then(()=>toast(t.item+' is back to not started.',()=>upd(t.id,prev)))}
  else if(a==='fin'&&t){st.finishing=t.id;st.fall=null;st.helping=null;render();setTimeout(()=>{const f=$('#fq');if(f){f.focus();f.select()}},30)}
  else if(a==='conf'&&t&&t.area==='cleaning'){const cl=$('#fcl').value.trim(),all=st.fall,nt=($('#fnot')||{}).value||'';
    if(!cl)return ferr('Write what you cleaned.',$('#fcl'));if(!all)return ferr('Tap “Everything” or “Not everything”.');if(all==='no'&&!nt.trim())return ferr('Write what was not cleaned, and why.',$('#fnot'));
    st.fall=null;finishTask(t,null,$('#fp').value||null,{op_note:'Cleaned: '+cl+(all==='no'?'\nNOT cleaned: '+nt.trim():'\nEverything on the list ✓')})}
  else if(a==='conf'&&t){const f=$('#fq');const q=f?parseFloat(String(f.value).replace(',','.')):1;finishTask(t,q>0?q:(+t.qty||1),$('#fp').value||null)}
  else if(a==='help'&&t){st.helping=t.id;st.finishing=null;render()}
  else if(a==='hsend'&&t){const note=$('#hr').value+($('#hn').value.trim()?' – '+$('#hn').value.trim():'');st.helping=null;
    upd(t.id,{help_status:'open',help_note:note,help_at:new Date().toISOString()}).then(()=>{toast('Help requested. Your manager gets a notification.');DB.notify({kind:'help',task_id:t.id})})}
  else if(a==='cancel'){st.finishing=null;st.helping=null;render()}})}
const helpChip=t=>t.status==='done'?'':t.help_status==='open'?'<span class="pill late">🆘 Help requested</span>':t.help_status==='sent'&&t.helper?'<span class="pill done">Help: '+esc(pName(t.helper))+'</span>':t.help_status==='sent'?'<span class="pill done">Help sent</span>':t.help_status==='closed'&&t.helper?'<span class="pill">Part given to '+esc(pName(t.helper))+'</span>':'';

/* ---------------- task writes ---------------- */
async function upd(id,patch){if(st.busy.has(id))return;st.busy.add(id);render();
  try{const n=await DB.updateTask(id,patch);const i=st.tasks.findIndex(t=>t.id===id);if(i>=0)st.tasks[i]=n}catch(e){err(e)}
  st.busy.delete(id);render()}
async function startTask(t){const now=Date.now(),me=st.me.id;
  // cleaning is the exception: it is done on its own
  const busy=st.tasks.filter(x=>x.id!==t.id&&x.worker===me&&x.status==='doing');
  if(t.area==='cleaning'&&busy.length)return toast('Cleaning is done on its own. Pause or finish first: '+busy.map(x=>x.item).join(', '));
  const cl=busy.find(x=>x.area==='cleaning');if(cl)return toast('Finish or pause the cleaning first: '+cl.item);
  // several tasks can run at the same time (ovens, cooking, batches) – nothing is paused automatically
  const seg=(t.segments||[]).map(s=>({...s}));seg.push({s:now});
  await upd(t.id,{status:'doing',worker:me,started_at:t.started_at||new Date(now).toISOString(),segments:seg})}
function pauseTask(t){const seg=(t.segments||[]).map(s=>({...s}));if(seg.length&&!seg[seg.length-1].e)seg[seg.length-1].e=Date.now();return upd(t.id,{status:'paused',segments:seg})}
function ferr(m,el){const e=$('#ferr');if(e)e.textContent=m;if(el)el.focus()}
async function finishTask(t,qty,partner,extra){const prev={status:t.status,segments:t.segments,finished_at:t.finished_at,minutes:t.minutes,done_qty:t.done_qty,worker:t.worker,partner:t.partner,partner_status:t.partner_status,started_at:t.started_at};
  const now=Date.now();let seg=(t.segments||[]).map(s=>({...s}));if(!seg.length)seg=[{s:now,e:now}];if(!seg[seg.length-1].e)seg[seg.length-1].e=now;
  const ms=seg.reduce((a,s)=>a+(s.e-s.s),0);st.finishing=null;
  await upd(t.id,{status:'done',segments:seg,finished_at:new Date(now).toISOString(),started_at:t.started_at||new Date(seg[0].s).toISOString(),minutes:Math.round(ms/600)/100,done_qty:qty,worker:t.worker||st.me.id,partner:partner,partner_status:partner?'pending':null,...(extra||{})});
  toast('Done: '+t.item,()=>upd(t.id,prev));
}

/* ---------------- task detail: note + photos ---------------- */
function renderTask(id){const t=st.tasks.find(x=>x.id===id);if(!t){main().innerHTML='<div class="band"><div class="empty">Loading…</div></div>';return}
  const me=st.me.id,can=isAdmin()||(t.date>=addDays(today(),-1)&&t.date<=addDays(today(),1)&&(t.assignee===me||t.worker===me||t.partner===me||inTeam(t)||open(t)));
  let h='<div class="band"><p class="mute small" style="margin:0">'+dayLabel(t.date)+'</p><h1>'+tag(t)+esc(t.item)+'</h1><p style="font-size:20px;font-weight:800;margin:0">'+qtyTxt(t)+'</p><div class="row" style="margin:8px 0">'+readyChip(t)+(t.urgent?'<span class="pill urgent">Urgent</span>':'')+'<span class="pill '+t.status+'">'+({todo:'Not started',doing:'In progress',paused:'Paused',done:'Done'})[t.status]+'</span>'+(t.worker?'<span class="pill">'+esc(pName(t.worker))+'</span>':'')+(t.partner?'<span class="pill">with '+esc(pName(t.partner))+' · '+esc(t.partner_status||'')+'</span>':'')+'</div>';
  if(t.note)h+='<div class="card"><h3>From the manager</h3>'+esc(t.note)+'</div>';
  h+='<h2>Your note</h2>'+(can?'<textarea id="opn" data-keep placeholder="E.g. only 6 kg peppers delivered">'+esc(t.op_note||'')+'</textarea><div class="row" style="margin-top:8px"><button class="pri" id="saveN">Save note</button></div>':'<p>'+(esc(t.op_note)||'<span class="mute">No note.</span>')+'</p>');
  h+='<h2>Photos <span class="mute small">'+(t.photos||[]).length+'/3</span></h2><div class="photos" id="ph">'+(t.photos||[]).map((p,i)=>'<figure><img alt="Task photo '+(i+1)+'" data-ph="'+esc(p)+'">'+(can?'<button data-rmph="'+i+'" aria-label="Remove photo">✕</button>':'')+'</figure>').join('')+'</div>';
  if(can&&(t.photos||[]).length<3)h+='<div class="row" style="margin-top:10px"><label class="row" style="font-weight:600"><span class="pri" style="display:inline-flex;align-items:center;min-height:48px;padding:0 18px;border-radius:10px;background:var(--red);color:#fff;cursor:pointer">📷 Add photo</span><input type="file" accept="image/*" capture="environment" id="phIn" hidden></label><span id="phMsg" class="mute small"></span></div>';
  main().innerHTML=h+'</div>';
  main().querySelectorAll('img[data-ph]').forEach(async im=>{try{im.src=await DB.photoUrl(im.dataset.ph)}catch(e){im.alt='Photo could not load'}});
  if($('#saveN'))$('#saveN').onclick=async()=>{const v=$('#opn').value;delete $('#opn').dataset.dirty;await upd(t.id,{op_note:v});toast('Note saved.')};
  main().querySelectorAll('[data-rmph]').forEach(b=>b.onclick=()=>{const p=[...t.photos];p.splice(+b.dataset.rmph,1);upd(t.id,{photos:p})});
  if($('#phIn'))$('#phIn').onchange=async e=>{const f=e.target.files[0];if(!f)return;$('#phMsg').textContent='Uploading…';
    try{const blob=await compress(f);const path=await DB.uploadPhoto(t.id,blob);await upd(t.id,{photos:[...(t.photos||[]),path].slice(0,3)});toast('Photo added.')}catch(x){$('#phMsg').textContent='Upload failed: '+x.message}}}
function compress(file){return new Promise((ok,bad)=>{const img=new Image();img.onload=()=>{const m=1280,s=Math.min(1,m/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=Math.round(img.width*s);c.height=Math.round(img.height*s);c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(img.src);c.toBlob(b=>b?ok(b):bad(new Error('Could not read photo')),'image/jpeg',.72)};img.onerror=()=>bad(new Error('Not an image'));img.src=URL.createObjectURL(file)})}

/* ---------------- handover ---------------- */
function renderHandover(){main().innerHTML='<div class="band"><h1>Handover note</h1><p class="mute">For the next shift. It shows at the top of their screen.</p><textarea id="hb" data-keep placeholder="What the next shift needs to know: what’s left, where things are, what’s broken…"></textarea><div class="row" style="margin-top:10px"><button class="pri" id="hs">Save handover</button></div>'+
  (st.hands.length?'<h2>Recent</h2>'+st.hands.map(x=>'<div class="card hand"><h3>'+esc(pName(x.author))+' · '+dayLabel(x.date)+' '+hm(x.created_at)+'</h3>'+esc(x.body).replace(/\n/g,'<br>')+'</div>').join(''):'')+'</div>';
  $('#hs').onclick=async()=>{const v=$('#hb').value.trim();if(!v)return;$('#hs').disabled=true;try{await DB.addHandover(v,today());delete $('#hb').dataset.dirty;$('#hb').value='';toast('Handover saved.');await refresh();go('#/')}catch(e){err(e);$('#hs').disabled=false}}}

/* ================= ADMIN ================= */
/* phone notifications (Web Push) – arrive with the app closed */
const isIOS=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const standalone=()=>{try{return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}catch(e){return false}};
const b64u=s=>{const p='='.repeat((4-s.length%4)%4),b=atob((s+p).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0))};
const hidePushKey='kitchenOps.pushHidden';
const pushHidden=()=>{try{return localStorage.getItem(hidePushKey)==='1'}catch(e){return false}};
async function pushState(){
  if(DB.mode==='demo')return 'demo';if(!C.PUSH_PUBLIC_KEY)return 'nokey';
  if(isIOS&&!standalone())return 'ios-install';
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))return 'unsupported';
  if(Notification.permission==='denied')return 'blocked';
  try{const reg=await navigator.serviceWorker.getRegistration();const sub=reg&&await reg.pushManager.getSubscription();return sub?'on':'off'}catch(e){return 'off'}}
async function checkPush(){const s=await pushState();if(s==='on'){try{const reg=await navigator.serviceWorker.getRegistration();const sub=await reg.pushManager.getSubscription();if(sub)await DB.savePush(sub)}catch(e){console.warn(e)}}
  if(s!==st.push){st.push=s;render()}}
async function enablePush(){try{
  const perm=await Notification.requestPermission();if(perm!=='granted'){st.push=perm==='denied'?'blocked':'off';render();return toast('Notifications were not allowed.')}
  const reg=await navigator.serviceWorker.ready;let sub=await reg.pushManager.getSubscription();
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(C.PUSH_PUBLIC_KEY)});
  await DB.savePush(sub);st.push='on';render();toast('Notifications are on for this phone.')}catch(e){err(e)}}
function pushCard(admin){const s=st.push;if(!s||s==='on'||s==='nokey'||s==='unsupported')return'';if(!admin&&(pushHidden()||s==='demo'))return'';
  const why=admin?'Get help requests on this phone, even when the app is closed.':'Get a message on this phone when your manager sends you to help someone.';
  const body=s==='demo'?'In the real app, help requests arrive as phone notifications even when the app is closed. This demo can’t send them.'
    :s==='ios-install'?why+' On iPhone, first add the app to the Home Screen (Safari → Share → Add to Home Screen), open it from the icon, then turn notifications on here.'
    :s==='blocked'?'Notifications are blocked for this app. Allow them in the phone settings (or the browser’s site settings), then come back.'
    :why;
  return '<div class="card msg"><h3>🔔 Phone notifications</h3>'+body+(s==='off'?'<div class="row" style="margin-top:10px"><button class="pri" id="pushOn">Turn on notifications</button>'+(admin?'':'<button id="pushNo" class="ghost">Not now</button>')+'</div>':'')+'</div>'}
function bindPush(){if($('#pushOn'))$('#pushOn').onclick=enablePush;if($('#pushNo'))$('#pushNo').onclick=()=>{try{localStorage.setItem(hidePushKey,'1')}catch(e){}render()}}

/* unfinished tasks from earlier days → today (admin) */
// Thursday reminder for the manager (only for admins, only on Thursdays, until tapped "Hecho")
function thuCard(){if(!isAdmin())return'';const t=today();if(new Date(t+'T12:00:00').getDay()!==4)return'';try{if(localStorage.getItem('ko.thu.'+t))return''}catch(e){}
  return '<div class="card alert" id="thuCard"><h3 style="margin-top:0">📌 Jueves</h3><b>Necesario actualizar el stock de dressings hoy antes de enviar la prep de dressings.</b><div class="row" style="margin-top:10px;gap:8px"><a class="pill" href="#/admin/dressings" style="text-decoration:none;padding:8px 14px">🥗 Dressing stock ›</a><button class="sm" id="thuOk">✓ Hecho</button></div></div>'}
document.addEventListener('click',e=>{if(e.target&&e.target.id==='thuOk'){try{localStorage.setItem('ko.thu.'+today(),'1')}catch(x){}const c=document.getElementById('thuCard');if(c)c.remove()}});
function carryCard(d){const t=today();
  if(d<t){const open=st.tasks.filter(x=>x.status!=='done');if(!open.length)return'';
    return '<div class="card ask"><h3>'+open.length+' unfinished task'+(open.length>1?'s':'')+' on this day</h3>'+esc(open.slice(0,6).map(x=>x.item).join(', '))+(open.length>6?' +'+(open.length-6)+' more':'')+'<div style="margin-top:10px"><button class="pri" id="carryBtn">Move them to today</button></div></div>'}
  if(d!==t||!st.carry||!st.carry.length)return'';
  const days=[...new Set(st.carry.map(x=>x.date))].sort().map(dayLabel).join(', ');
  // one line per task: close it as done (with the real quantity, 0 allowed) or remove it
  return '<div class="card ask"><h3>'+st.carry.length+' unfinished task'+(st.carry.length>1?'s':'')+' from '+esc(days)+'</h3><p class="small" style="margin:0 0 8px">Forgotten in the app or really not done? Close each one, or move them all to today.</p>'+
    st.carry.map(x=>'<div class="row between" style="gap:6px;padding:6px 0;border-top:1px solid #0001"><span><b>'+esc(x.item)+'</b> '+(x.qty!=null&&act(x)!=='task'&&x.area!=='cleaning'?fmtNum(x.qty)+' '+esc(act(x)==='dressing'?'cups':x.unit||''):'')+' <span class="small mute">'+esc(dayLabel(x.date))+(x.assignee?' · '+esc(pName(x.assignee)):'')+'</span></span><span class="row" style="gap:6px"><button class="sm go" data-cdone="'+x.id+'">✓ Done…</button><button class="sm" data-crm="'+x.id+'">✕ Remove</button></span></div>').join('')+
    '<div style="margin-top:10px"><button class="pri" id="carryBtn">Move all to today</button></div></div>'}
function carryDone(x){const dlg=$('#dlg'),isT=act(x)==='task'||x.qty==null||x.area==='cleaning',isD=act(x)==='dressing';
  dlg.innerHTML='<form class="in" method="dialog"><h2 style="margin-top:0">'+esc(x.item)+'</h2><p class="mute" style="margin-top:0">'+esc(dayLabel(x.date))+(isT?'':' · planned '+fmtNum(x.qty)+' '+esc(isD?'cups':x.unit||''))+'</p>'+
    (isT?'':'<label>'+(isD?'Cups really made':'How much was really made?')+'<div class="row" style="gap:8px"><input id="cd_q" type="number" inputmode="decimal" step="any" value="'+esc(x.qty)+'" style="flex:1;font-size:22px"><button type="button" id="cd_0">0 – nothing</button></div></label>'+(isD?'<p class="small mute">Only what you write here goes into the dressing stock. 0 = nothing is added.</p>':''))+
    '<label>Done by<select id="cd_w"><option value="">Not known</option>'+activePeople().map(p=>'<option value="'+p.id+'"'+(p.id===(x.worker||x.assignee)?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label>'+
    '<div class="row" style="margin-top:12px"><button class="go" value="ok">✓ Close as done</button><button value="cancel" formnovalidate>Cancel</button></div></form>';
  if(!isT)dlg.querySelector('#cd_0').onclick=()=>{dlg.querySelector('#cd_q').value=0};
  dlg.onclose=async()=>{if(dlg.returnValue!=='ok')return;const q=isT?null:parseFloat(String(dlg.querySelector('#cd_q').value).replace(',','.'));if(!isT&&!(q>=0))return toast('Write the quantity.');
    try{await DB.updateTask(x.id,{status:'done',done_qty:q,finished_at:new Date().toISOString(),worker:dlg.querySelector('#cd_w').value||null,op_note:((x.op_note?x.op_note+'\n':'')+'Closed by the manager on '+dayLabel(today())).trim()});
      st.carry=(st.carry||[]).filter(y=>y.id!==x.id);toast('Closed: '+x.item+(isT?'':' – '+fmtNum(q)));render()}catch(e){err(e)}};
  dlg.returnValue='';dlg.showModal()}
async function loadCarry(){if(!isAdmin()||st.loadedDay!==today())return;try{const ts=await DB.tasksRange(addDays(today(),-3),addDays(today(),-1));st.carry=ts.filter(x=>x.status!=='done');render()}catch(e){console.warn(e)}}
async function moveUnfinished(){const t=today(),from=st.day<t?st.tasks.filter(x=>x.status!=='done'):(st.carry||[]);if(!from.length)return;
  const b=$('#carryBtn');if(b)b.disabled=true;let n=0;
  try{const firstSort=-from.length;for(const [i,x] of from.entries()){await DB.updateTask(x.id,{date:t,sort:firstSort+i});n++}}catch(e){err(e)}
  st.carry=[];if(n)DB.notify({kind:'tasks',mode:'updated',task_ids:from.slice(0,n).map(x=>x.id),detail:'Unfinished prep moved to today'});
  toast(n+' task'+(n===1?'':'s')+' moved to today.');if(st.day===t)await refresh();else go('#/admin')}

/* help requests (admin) */
const helpOpen=()=>st.tasks.filter(t=>t.help_status==='open'&&t.status!=='done');
// a started task handed to someone else (or Anyone): back to "Not started", the time already worked stays on it
function handPatch(t,who){const seg=(t.segments||[]).map(x=>({...x}));if(seg.length&&!seg[seg.length-1].e)seg[seg.length-1].e=Date.now();
  const from=t.worker?pName(t.worker):'';const p={assignee:who,worker:null,status:'todo',segments:seg};if((t.team||[]).length)p.team=null;
  if(from&&t.worker!==who)p.note=((t.note||'')+(t.note?' · ':'')+'Started by '+from+(seg.length?' ('+fmtDur(seg.reduce((a,x)=>a+(x.e-x.s),0))+')':'')).trim();return p}
/* ---------- leftovers first (switch in Admin → Today, under the paste box) ---------- */
const LEFT_SKIP=['dressing','task','clean','vacuum'];
const askLeft=t=>t.left_status==='ask'&&t.status==='todo';
function leftCard(list){const me=st.me.id,ask=list.filter(t=>askLeft(t)&&(t.assignee===me||(t.team||[]).includes(me)||open(t)));if(!ask.length)return'';
  const mineA=ask.filter(t=>!open(t)),openA=ask.filter(open),row=t=>{const u=t.unit||'';return '<div id="lr_'+t.id+'" style="border-top:1px solid var(--line,#ddd);padding:12px 0"><div style="font-size:18px"><b class="it-name">'+esc(t.item)+'</b>'+(open(t)?' <span class="small mute">👥 for everyone</span>':'')+'</div><div class="small" style="margin:2px 0 8px">Needed: <b>'+fmtNum(t.need_qty!=null?t.need_qty:t.qty)+' '+esc(u)+'</b> · How much is <b>left over</b>?</div>'+
    '<div class="row" style="gap:8px;align-items:center"><input inputmode="decimal" id="lq_'+t.id+'" data-keep data-lq="'+t.id+'" placeholder="0" style="width:110px;font-size:22px;text-align:right"> <b>'+esc(u)+'</b><button class="pri" data-ls="'+t.id+'" style="min-height:52px;flex:1">Save</button><button data-l0="'+t.id+'" style="min-height:52px">0 – none</button></div></div>'};
  return '<div class="card" id="leftCard" style="border:3px solid #f59e0b;background:var(--card);color:var(--ink)"><h3 style="margin-top:0">📦 First: count the leftovers ('+ask.length+')</h3><p class="small" style="margin:0 0 6px">Look in the fridges how much of each ingredient is already made. The app takes it off and gives you the real prep.</p>'+mineA.map(row).join('')+(openA.length?'<div class="small mute" style="margin-top:10px"><b>For everyone</b> – whoever checks first</div>'+openA.map(row).join(''):'')+'</div>'}
function bindLeft(){main().querySelectorAll('[data-golq]').forEach(b=>b.onclick=()=>{const r=$('#lr_'+b.dataset.golq),f=$('#lq_'+b.dataset.golq);if(r){r.scrollIntoView({behavior:'smooth',block:'center'});r.style.outline='3px solid var(--amber)';r.style.borderRadius='10px';setTimeout(()=>{if(f)f.focus()},350)}});
  const m=$('#leftCard');if(!m)return;
  const save=async(id,v)=>{const t=st.tasks.find(x=>x.id===id);if(!t)return;const q=parseFloat(String(v).replace(',','.'));if(!(q>=0))return toast('Enter how much is left (0 if nothing).');
    m.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{const r=await DB.setLeftover(id,q);toast(r>0?t.item+': make '+fmtNum(r)+' '+(t.unit||''):t.item+': leftovers cover it – nothing to make ✓');await refresh()}catch(e){err(e);m.querySelectorAll('button').forEach(b=>b.disabled=false)}};
  m.querySelectorAll('[data-ls]').forEach(b=>b.onclick=()=>{const f=m.querySelector('[data-lq="'+b.dataset.ls+'"]');if(!f.value.trim()){f.focus();return toast('Enter how much is left (0 if nothing).')}save(b.dataset.ls,f.value)});
  m.querySelectorAll('[data-l0]').forEach(b=>b.onclick=()=>save(b.dataset.l0,0))}
// admin: who still has to count
function leftAdminCard(ts){const a=ts.filter(t=>t.left_status==='ask'||t.left_status==='done');if(!a.length)return'';const w=a.filter(askLeft);
  const by={};w.forEach(t=>{const k=open(t)?'👥 Anyone':pName(t.assignee)||'?';by[k]=(by[k]||0)+1});
  return '<div class="card" style="border:2px solid #f59e0b"><h3 style="margin-top:0">📦 Leftovers: '+(a.length-w.length)+' of '+a.length+' counted</h3>'+(w.length?'<div>Waiting for: '+Object.entries(by).map(([k,n])=>'<b>'+esc(k)+'</b> ('+n+')').join(' · ')+'</div>':'<div><b>✓ All counted</b> – the prep below is the real prep.</div>')+'</div>'}
function helpCards(){const hs=helpOpen();if(!hs.length)return'';
  return hs.map(t=>{const owner=t.worker||t.assignee;const ppl=activePeople().filter(p=>p.id!==owner).map(p=>{const cur=st.tasks.find(x=>x.worker===p.id&&x.status==='doing');return '<option value="'+p.id+'">'+esc(p.name)+(cur?' (busy: '+esc(cur.item)+')':'')+'</option>'}).join('');
    return '<div class="card alert"><h3>🆘 '+esc(pName(owner)||'Someone')+' needs help · '+hm(t.help_at)+'</h3><b>'+tag(t)+esc(t.item)+'</b> '+qtyTxt(t)+(t.ready_by?' · ready by '+esc(t.ready_by):'')+'<div style="margin:6px 0">“'+esc(t.help_note||'')+'”</div>'+
      '<div class="form" style="margin-top:8px"><label>Who helps?<select id="hw_'+t.id+'"><option value="">Choose a person…</option><option value="__anyone">👥 Anyone (open for everyone)</option>'+ppl+'</select></label>'+(act(t)==='task'?'':'<label>Or give them part ('+esc(act(t)==='dressing'?'cups':t.unit||'')+')<input id="hq_'+t.id+'" type="number" step="any" inputmode="decimal" placeholder="e.g. '+fmtNum((+t.qty||0)/2)+'"></label>')+'</div>'+
      '<div class="row" style="margin-top:10px"><button class="pri" data-hs="'+t.id+'">Send help</button>'+(act(t)==='task'?'':'<button data-hsplit="'+t.id+'">Give part as own task</button>')+'<button data-hno="'+t.id+'">No help needed</button></div></div>'}).join('')}
function bindHelp(){const m=main();
  m.querySelectorAll('[data-hs]').forEach(b=>b.onclick=async()=>{const id=b.dataset.hs,w=$('#hw_'+id).value;if(!w){banner('Choose who helps first.','warn');return}banner('');
    if(w==='__anyone'){const t=st.tasks.find(x=>x.id===id),own=pName(t.worker||t.assignee)||'a colleague';
      try{const nw=await DB.insertTasks([{date:t.date,sort:(t.sort||0),item:'Help '+own+': '+t.item,qty:0,unit:'',action:'task',area:t.area||'prep',assignee:null,note:t.help_note||'',urgent:true,ready_by:t.ready_by}]);
        await upd(id,{help_status:'sent',helper:null});DB.notify({kind:'tasks',mode:'new',task_ids:nw.map(x=>x.id)});toast('Open for everyone – the first one free takes it.');refresh()}catch(e){err(e)}return}await upd(id,{help_status:'sent',helper:w});DB.notify({kind:'helper',task_id:id});toast(pName(w)+' is sent to help.')});
  m.querySelectorAll('[data-hno]').forEach(b=>b.onclick=()=>upd(b.dataset.hno,{help_status:'closed'}));
  m.querySelectorAll('[data-hsplit]').forEach(b=>b.onclick=async()=>{const id=b.dataset.hsplit,t=st.tasks.find(x=>x.id===id),w=$('#hw_'+id).value,q=parseFloat(String($('#hq_'+id).value).replace(',','.'));
    if(!w){banner('Choose who helps first.','warn');return}const any=w==='__anyone';if(!(q>0)||q>=+t.qty){banner('Enter a part smaller than '+fmtNum(t.qty)+' '+(t.unit||''),'warn');return}banner('');
    try{await DB.insertTasks([{date:t.date,sort:(t.sort||0),item:t.item,qty:q,unit:t.unit,action:t.action,assignee:any?null:w,area:t.area||'prep',note:'Help for '+pName(t.worker||t.assignee),urgent:any?true:t.urgent,ready_by:t.ready_by}]).then(nw=>{if(any)DB.notify({kind:'tasks',mode:'new',task_ids:nw.map(x=>x.id)});return nw});
      await upd(id,{qty:Math.round((+t.qty-q)*1000)/1000,help_status:'closed',helper:any?null:w});toast(fmtNum(q)+' '+(t.unit||'')+' moved to '+(any?'Anyone':pName(w))+'.');if(!any)DB.notify({kind:'helper',task_id:id});refresh()}catch(e){err(e)}})}
function helpAlert(){if(!isAdmin())return;if(!st.helpSeen){st.helpSeen=new Set()}
  const fresh=[];for(const t of helpOpen()){const k=t.id+(t.help_at||'');if(st.helpSeen.has(k))continue;st.helpSeen.add(k);fresh.push((pName(t.worker||t.assignee)||'Someone')+' needs help: '+t.item)}
  if(!fresh.length)return;toast('🆘 '+(fresh.length===1?fresh[0]:fresh.length+' help requests – see the red cards'));
  for(const msg of fresh){try{if('Notification' in window&&Notification.permission==='granted')new Notification('Kitchen Operations',{body:msg})}catch(e){}}}
// board sections, in the order the manager reads them
// in each section: in progress on top, then not started, done at the bottom (own order kept inside each)
const SRANK={doing:0,paused:0,todo:1,done:2};
function boardGroups(ts){ts=ts.map((t,i)=>[t,i]).sort((a,b)=>(SRANK[a[0].status]??1)-(SRANK[b[0].status]??1)||a[1]-b[1]).map(x=>x[0]);const cat=ts.filter(t=>t.area==='catering'),cl=ts.filter(t=>t.area==='cleaning'),pr=ts.filter(t=>t.area!=='catering'&&t.area!=='cleaning');
  const G=[['catering','🍽 Catering',cat],['dressing','🥗 Dressings',pr.filter(t=>act(t)==='dressing')],['cook','🔥 Cook',pr.filter(t=>act(t)==='cook')],['cut','🔪 Cut',pr.filter(t=>act(t)==='cut')],['tray','🧺 Trays',pr.filter(t=>act(t)==='tray')],['assemble','🥪 Assemble',pr.filter(t=>act(t)==='assemble')],['vacuum','🫙 Vacuum',pr.filter(t=>act(t)==='vacuum')],['clean','🧽 Clean',pr.filter(t=>act(t)==='clean')],['boil','♨️ Boil',pr.filter(t=>act(t)==='boil')],['open','🥫 Open',pr.filter(t=>act(t)==='open')],['defrost','❄️ Defrost',pr.filter(t=>act(t)==='defrost')],['other','📦 Pieces & other tasks',pr.filter(t=>!['dressing','cook','cut','tray','assemble','vacuum','clean','boil','open','defrost'].includes(act(t)))]];
  // cleaning goes to the end – it only moves to the top once everything else is done
  const rest=cat.concat(pr),C=['cleaning','🧽 Cleaning',cl];return rest.length&&rest.every(t=>t.status==='done')?[C].concat(G):G.concat([C])}
function adminDone(t){const dlg=$('#dlg'),isT=act(t)==='task'||t.area==='cleaning'||t.qty==null,isD=act(t)==='dressing',who=t.worker||t.assignee||'';
  dlg.innerHTML='<form class="in" method="dialog"><h2>Mark as done</h2><p style="margin-top:0"><b>'+esc(t.item)+'</b>'+(isT?'':' · planned '+fmtNum(t.qty)+' '+esc(isD?'cups':t.unit||''))+'</p><div class="form" style="grid-template-columns:1fr">'+
    (isT?'':'<label>'+(isD?'Cups filled':'How much was made? ('+esc(t.unit||'')+')')+'<input type="number" inputmode="decimal" step="any" id="ad_q" value="'+esc(t.qty)+'" required></label>')+
    '<label>Done by<select id="ad_w"><option value="">'+esc(st.me.name||'Me')+' (manager)</option>'+activePeople().map(p=>'<option value="'+p.id+'"'+(p.id===who?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label></div>'+
    (t.status==='todo'?'<p class="small mute">Not started in the app – no time is recorded for this task.</p>':'')+
    '<div class="row" style="margin-top:12px"><button class="go" value="ok">✓ Confirm done</button><button value="cancel" formnovalidate>Cancel</button></div></form>';
  dlg.onclose=async()=>{if(dlg.returnValue!=='ok')return;const q=isT?null:parseFloat(String($('#ad_q').value).replace(',','.'));if(!isT&&!(q>=0))return toast('Write the quantity.');
    const prev={status:t.status,segments:t.segments,finished_at:t.finished_at,minutes:t.minutes,done_qty:t.done_qty,worker:t.worker,started_at:t.started_at};
    const now=Date.now(),seg=(t.segments||[]).map(x=>({...x}));if(seg.length&&!seg[seg.length-1].e)seg[seg.length-1].e=now;const ms=seg.reduce((a,x)=>a+(x.e-x.s),0);
    await upd(t.id,{status:'done',segments:seg,finished_at:new Date(now).toISOString(),started_at:t.started_at||(seg.length?new Date(seg[0].s).toISOString():null),minutes:seg.length?Math.round(ms/600)/100:null,done_qty:q,worker:$('#ad_w').value||st.me.id});
    toast('Done: '+t.item,()=>upd(t.id,prev))};
  dlg.returnValue='';dlg.showModal()}
function renderBoard(){const d=st.day,ar=st.boardArea||'all',ts=ar==='all'?st.tasks:ar==='cooking'?[]:st.tasks.filter(t=>(t.area||'prep')===ar);
  const n=ts.length,done=ts.filter(t=>t.status==='done').length,doing=ts.filter(t=>t.status==='doing'||t.status==='paused').length,late=ts.filter(t=>['late','donelate'].includes(timing(t))).length;
  const mins=ts.reduce((a,t)=>a+elapsed(t),0)/60000;
  let h='<div class="band"><div class="dayer"><button data-aday="'+addDays(d,-1)+'" aria-label="Previous day">‹</button><b>'+(d===today()?'Today · ':'')+dayLabel(d)+'</b><button data-aday="'+addDays(d,1)+'" aria-label="Next day">›</button></div>';
  h+=(d===today()?thuCard():'')+carryCard(d)+'<div id="cookAlert"></div>'+missingCard()+leftAdminCard(st.tasks);
  if(C.FEATURES&&C.FEATURES.catering)h+='<div class="row" style="margin:6px 0">'+[['all','All'],['prep','Prep'],['catering','🍽 Catering'],['cleaning','🧽 Cleaning'],['cooking','🔥 Cooking']].map(([k,l])=>'<button data-area="'+k+'"'+(ar===k?' class="pri"':'')+'>'+l+'</button>').join('')+'</div>';
  // cooking: the night that belongs to this day (today → tonight's / this morning's night)
  const cookDate=d===today()&&window.PrepCooking?window.PrepCooking.planDate():addDays(d,1);
  if(ar==='cooking'){h+='<div id="cookBoard" data-date="'+cookDate+'"><p class="mute">Loading cooking…</p></div></div>';main().innerHTML=h;const m=main();m.querySelectorAll('[data-area]').forEach(b=>b.onclick=()=>{st.boardArea=b.dataset.area;render()});m.querySelectorAll('[data-aday]').forEach(b=>b.onclick=()=>go('#/admin/day/'+b.dataset.aday));if(typeof bindHelp==='function')bindHelp();if(window.PrepCooking)window.PrepCooking.summaryInto($('#cookBoard'),cookDate,false);return}
  if(ar==='all')h+='<div id="cookBoard" data-date="'+cookDate+'"></div>';
  h+='<div class="row between"><h1>Prep board</h1><input type="date" id="dpick" value="'+d+'" aria-label="Pick a day"></div>';
  h+='<div class="kpis">'+[['Tasks',n],['Done',done],['In progress',doing],['Late',late],['Complete',n?Math.round(done/n*100)+'%':'–'],['Minutes logged',Math.round(mins)]].map(k=>'<div class="kpi"><span class="small mute">'+k[0]+'</span><b>'+k[1]+'</b></div>').join('')+'</div>';
  h+='<div class="bar" aria-label="Progress">'+(n?'<span style="width:'+done/n*100+'%;background:var(--green)"></span><span style="width:'+doing/n*100+'%;background:var(--amber)"></span>':'')+'</div><p class="small mute" style="margin:6px 0 0"><span style="color:var(--green)">■</span> done &nbsp;<span style="color:var(--amber)">■</span> in progress &nbsp;■ not started</p>';
  const pp=activePeople().map(p=>{const m=ts.filter(t=>(t.worker||t.assignee)===p.id);if(!m.length)return'';const dn=m.filter(t=>t.status==='done').length,cur=m.find(t=>t.status==='doing');
    return '<div class="pp"><b>'+esc(p.name)+'</b> <span class="mute small">'+dn+'/'+m.length+'</span><div class="bar"><span style="width:'+dn/m.length*100+'%;background:var(--green)"></span></div><div class="small '+(cur?'':'mute')+'">'+(cur?'Now: '+esc(cur.item)+' · <span data-clock="'+cur.id+'">'+fmtDur(elapsed(cur))+'</span>':dn===m.length?'All done':'Idle')+'</div></div>'}).join('');
  const un=ts.filter(open).length;
  h+='<h2>By person</h2><div class="ppl">'+(pp+(un?'<div class="pp"><b>Open to anyone</b><div class="small mute">'+un+' task'+(un>1?'s':'')+' not taken</div></div>':'')||'<p class="mute">No tasks yet for this day.</p>')+'</div>';
  const nb=pushCard(true);
  h=h.replace('<div class="row between"><h1>Prep board</h1>',nb+helpCards()+'<div class="row between"><h1>Prep board</h1>');
  h+='<div class="row between" style="margin-top:22px"><h2 style="margin:0">Tasks</h2><div class="row"><button id="bx_all" class="sm">Open all</button><button id="bx_none" class="sm">Close all</button><button class="pri" id="newT">+ New task</button></div></div>';
  st.sel=st.sel||new Set();for(const id of [...st.sel])if(!st.tasks.some(x=>x.id===id))st.sel.delete(id);
  h+='<div id="selBar" class="card" style="position:sticky;top:0;z-index:5;margin:10px 0;'+(st.sel.size?'':'display:none;')+'"><div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><b id="selN">'+st.sel.size+' selected</b>'+
    '<select id="selWho" aria-label="Assign selected to"><option value="">Assign to…</option><option value="__anyone">Anyone</option>'+activePeople().map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('')+'</select>'+
    '<button id="selDel" style="color:var(--red)">🗑 Delete selected</button><button id="selNone" class="sm ghost">Clear selection</button></div></div>';
  const opts=id=>'<option value="">Anyone</option>'+activePeople().map(p=>'<option value="'+p.id+'"'+(p.id===id?' selected':'')+'>'+esc(p.name)+'</option>').join('');
  const row=(t,g)=>{const r=rate(t);const s={todo:'Not started',doing:'In progress',paused:'Paused',done:'Done'}[t.status];const k=g.indexOf(t),isD=act(t)==='dressing',u=isD?'cups':(t.unit||'');
    return '<tr draggable="true" data-row="'+t.id+'"'+(t.status==='done'?' style="opacity:.72"':'')+'><td data-l="Order"><div class="btns"><input type="checkbox" data-sel="'+t.id+'" aria-label="Select"'+(st.sel&&st.sel.has(t.id)?' checked':'')+' style="width:22px;height:22px"><span class="handle" title="Drag to reorder">⠿</span><button data-mv="'+t.id+'|-1" aria-label="Move up"'+(k?'':' disabled')+'>↑</button><button data-mv="'+t.id+'|1" aria-label="Move down"'+(k<g.length-1?'':' disabled')+'>↓</button></div></td>'+
    '<td data-l="Task"><select data-ty="'+t.id+'" aria-label="Type">'+Object.entries(ACT).map(([k,v])=>'<option value="'+k+'"'+(k===act(t)?' selected':'')+'>'+v+'</option>').join('')+'</select> <button class="ghost" data-edit="'+t.id+'" style="font-weight:800;text-align:left">'+esc(t.item)+'</button>'+
      '<div class="meta" style="display:flex;gap:4px;flex-wrap:wrap">'+(t.urgent?'<span class="pill urgent">Urgent</span>':'')+readyChip(t)+(t.recurring_id?'<span class="pill">Repeats</span>':'')+helpChip(t)+(t.note&&t.area!=='catering'?'<span class="small" style="font-weight:700">📋 '+esc(t.note)+'</span>':'')+(t.area==='cleaning'&&t.op_note?'<div class="small" style="flex-basis:100%;white-space:pre-line;'+(/NOT cleaned/.test(t.op_note)?'color:var(--red);font-weight:700':'')+'">'+esc(t.op_note)+'</div>':t.op_note?'<span class="pill" title="'+esc(t.op_note)+'">📝 note</span>':'')+((t.photos||[]).length?'<button class="ghost" data-open="'+t.id+'">📷 '+t.photos.length+'</button>':'')+(t.partner?'<span class="pill">with '+esc(pName(t.partner))+' ('+esc(t.partner_status)+')</span>':'')+'</div></td>'+
    '<td data-l="Qty" class="n">'+(askLeft(t)?'<span class="pill" style="background:#fef3c7;color:#92400e">⏳ leftovers?</span><div class="small mute">need '+esc(fmtNum(t.need_qty!=null?t.need_qty:t.qty))+' '+esc(u)+'</div><div class="btns" style="margin-top:4px;justify-content:flex-end"><input inputmode="decimal" id="alq_'+t.id+'" data-keep placeholder="left" style="width:70px;min-height:36px;padding:4px 8px;text-align:right" aria-label="Leftover"><button class="sm" data-als="'+t.id+'" title="Save the leftover">✓</button></div>':'')+(t.left_status==='done'?'<div class="small mute">need '+esc(fmtNum(t.need_qty))+' − left '+esc(fmtNum(t.left_qty))+(t.left_by&&t.left_by!==t.assignee?' ('+esc(pName(t.left_by))+')':'')+'</div>':'')+(askLeft(t)||act(t)==='task'||t.qty==null||t.area==='cleaning'?'':(isD?'<span class="small mute">min </span>':'')+esc(fmtNum(t.qty))+' '+esc(u)+(t.status==='done'&&t.done_qty!=null&&+t.done_qty!==+t.qty?'<div class="small"><b>'+(isD?'filled ':'made ')+esc(fmtNum(t.done_qty))+'</b>'+(+t.done_qty<+t.qty?' <span class="pill paused">below</span>':'')+'</div>':''))+'</td>'+
    '<td data-l="Assigned">'+(t.status==='doing'||t.status==='paused'?'<div class="small"><b>'+esc(pName(t.worker||t.assignee))+'</b> '+(t.status==='doing'?'working':'paused')+'</div><select data-ho="'+t.id+'" aria-label="Hand over to"><option value="">Hand over to…</option><option value="__anyone">Anyone</option>'+activePeople().filter(p=>p.id!==t.worker).map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join('')+'</select>':t.status==='todo'?(teamTxt(t)?'<div class="small"><b>👥 '+esc(teamTxt(t))+'</b></div>':'')+'<select data-as="'+t.id+'" aria-label="Assigned to">'+(teamTxt(t)?'<option value="__team" selected>Team</option>':'')+opts(teamTxt(t)?'__x':t.assignee)+'</select>':esc(pName(t.worker||t.assignee)))+'</td>'+
    '<td data-l="Status"><span class="pill '+t.status+'">'+s+'</span></td><td data-l="Started" class="n">'+hm(t.started_at)+'</td>'+
    '<td data-l="Time" class="n">'+(t.status==='todo'?'':t.status==='done'?fmtNum(t.minutes)+' min':'<span data-clock="'+t.id+'">'+fmtDur(elapsed(t))+'</span>')+'</td><td data-l="min/unit" class="n">'+(r?fmtNum(r):'')+'</td>'+
    '<td data-l=""><div class="btns">'+(t.status!=='done'?'<button class="go" data-fin="'+t.id+'" title="Mark as done" aria-label="Mark as done">✓ Done</button>':'<button data-reopen="'+t.id+'">Reopen</button>')+'<button data-dup="'+t.id+'" title="Duplicate" aria-label="Duplicate">⧉</button><button data-del="'+t.id+'" aria-label="Delete task">✕</button></div></td></tr>'};
  st.boardOpen=st.boardOpen||{};
  for(const [key,title,g] of boardGroups(ts)){if(!g.length)continue;const dn=g.filter(t=>t.status==='done').length,run=g.filter(t=>t.status==='doing'||t.status==='paused').length,op=st.boardOpen[key]!==false;
    let extra='';if(key==='dressing'){const made=g.filter(t=>t.status==='done').reduce((a,t)=>a+(+t.done_qty||0),0),min=g.reduce((a,t)=>a+(+t.qty||0),0);extra=' · '+fmtNum(made)+' / '+fmtNum(min)+' cups'}
    h+='<details class="grp" data-grp="'+key+'"'+(op?' open':'')+' style="margin-top:14px;border:1px solid var(--line,#ddd);border-radius:14px;background:var(--card,#fff)"><summary style="cursor:pointer;padding:12px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;list-style:none"><b style="font-size:19px">'+title+'</b><span class="pill'+(dn===g.length?' done':'')+'">'+dn+'/'+g.length+' done</span>'+(run?'<span class="pill doing">'+run+' in progress</span>':'')+'<span class="small mute">'+extra+'</span><label class="small" style="margin-left:auto" onclick="event.stopPropagation()"><input type="checkbox" data-selg="'+key+'" style="width:18px;height:18px;vertical-align:middle"> all</label><span class="bar" style="flex:1;min-width:80px;height:8px;margin:0"><span style="width:'+dn/g.length*100+'%;background:var(--green)"></span><span style="width:'+run/g.length*100+'%;background:var(--amber)"></span></span></summary>'+
      '<div class="scroll" style="padding:0 8px 8px"><table class="stack"><thead><tr><th>Order</th><th>Task</th><th class="n">Qty</th><th>Assigned</th><th>Status</th><th class="n">Started</th><th class="n">Time</th><th class="n">min/unit</th><th></th></tr></thead><tbody>'+g.map(t=>row(t,g)).join('')+'</tbody></table>'+
      (key==='dressing'?'<div class="row" style="margin-top:8px"><a href="#/admin/dressings" class="pill" style="text-decoration:none;padding:8px 14px">Dressing stock ›</a><span class="small mute">Cups filled go into the stock automatically.</span></div>':'')+'</div></details>'}
  if(!ts.length)h+='<div class="empty">No tasks for '+dayLabel(d)+' yet. Paste the prep below.</div>';
  h+='<h2>Paste the prep</h2><p class="small mute" style="margin-top:0">One task per line: <b>quantity · ingredient · person</b>. Paste from Excel (columns in that order, a unit column is fine), use <b>|</b> between fields, or type it: <i>8 kg Red pepper brunoise Ana</i>. From Excel (columns: quantity · ingredient · person · instructions) just copy and paste – the instructions show on the task (<i>Steam 35min</i> = Cook, <i>Cut</i> = Cut). Add <b>cook</b> for cooking tasks (<i>10 kg Red bell pepper cook Ana</i>). Unit <b>trays</b> = Trays (<i>6 trays Lasagna Ben</i>). Start with <b>Assemble</b> = Assemble (<i>40 Assemble panini Max</i>). The word <b>vacuum</b> (or vacum) = Vacuum (<i>6 kg Chicken vacuum Ana</i>). Start with <b>Clean</b> = Clean (<i>Clean slicer Ben</i>). The type word can also go at the end: <i>Broccoli cook</i>, <i>Chickpeas open</i>, <i>Peas boil</i>, <i>Bami Goreng hte</i>. Instructions with <b>Boil</b> = Boil, <b>Open</b> = Open, <b>Defrost</b> / <b>HTE</b> = Defrost. No unit or <b>pcs</b> = pieces. <b>cups</b>, the word <b>dressing</b> or a known dressing name = dressing in cups (minimum to fill). Add <b>!</b> for urgent and <b>@10:30</b> for ready-by. Person is optional: full name, first name, last name or initials.</p>'+
    '<textarea id="paste" data-keep placeholder="8 kg | Red pepper brunoise | Ana\n5 kg Red onion julienne Ben\n10 kg Red bell pepper cook Chen @10:30 !\n140 Peanut dressing Dara"></textarea><div class="row" style="margin-top:10px"><button class="pri" id="addBtn">Add to '+dayLabel(d)+'</button><span id="addMsg" class="small mute">'+esc(st.addMsg||'')+'</span></div>'+
    '<label class="chk" style="display:flex;gap:12px;align-items:center;margin-top:12px;padding:12px 14px;border-radius:12px;background:var(--card);color:var(--ink);border:2px solid '+(st.leftOn?'#f59e0b':'var(--line)')+'"><input type="checkbox" id="leftOn" style="width:26px;height:26px;flex:none"'+(st.leftOn?' checked':'')+'><span style="flex:1"><b style="font-size:17px">📦 Operators count leftovers first</b> <span class="pill" style="'+(st.leftOn?'background:#f59e0b;color:#111;border-color:#f59e0b':'')+'">'+(st.leftOn?'ON':'OFF')+'</span><br><span class="small" style="color:var(--mute)">When ON, what you paste is the <b style="color:var(--ink)">requirement</b>. Each operator enters the leftovers of their ingredients and the app takes them off: need − leftover = real prep. Not for dressings, cleaning or tasks without quantity.</span></span></label>'+
    '<details style="margin-top:14px;border:1px solid var(--line,#ddd);border-radius:12px;padding:6px 12px"><summary style="cursor:pointer;font-weight:800;padding:6px 0">❄️ Heat-to-eat dishes this week → Defrost <span class="badge">'+(st.hte||[]).length+'</span></summary><p class="small mute" style="margin:4px 0 8px">One dish per line. When you paste the prep, these dishes go to <b>Defrost</b> automatically. Change the list every week.'+(st.hteErr?' <b style="color:var(--red)">Run 19_settings.sql in Supabase first.</b>':'')+'</p><textarea id="hteBox" data-keep rows="6" placeholder="Chicken Tikka Masala with Pilau Rice\nBami Goreng">'+esc((st.hte||[]).join('\n'))+'</textarea><div class="row" style="margin-top:8px"><button id="hteSave">Save list</button></div></details>'+
    '<details style="margin-top:10px;border:1px solid var(--line,#ddd);border-radius:12px;padding:6px 12px"><summary style="cursor:pointer;font-weight:800;padding:6px 0">🇮🇹 Italian names for ingredients <span class="badge">'+Object.keys(st.itNames||{}).length+'</span></summary><p class="small mute" style="margin:4px 0 8px">For operators who use the app in Italian (they switch it on their own phone). Many ingredients are translated already; add or correct names here, one per line: <b>Red Bell Pepper = Peperone rosso</b>. They see the Italian name with the English one small below.</p><textarea id="itBox" data-keep rows="6" placeholder="Red Bell Pepper = Peperone rosso\nChickpeas = Ceci">'+esc(window.KO_I18N?KO_I18N.format(st.itNames):'')+'</textarea><div class="row" style="margin-top:8px"><button id="itSave">Save names</button></div></details></div>';
  main().innerHTML=h;bindBoard();if(ar==='all'&&window.PrepCooking&&$('#cookBoard'))window.PrepCooking.summaryInto($('#cookBoard'),cookDate,true)}

function dressBlock(){const ds=st.tasks.filter(t=>act(t)==='dressing');if(!ds.length)return'';
  const made=ds.filter(t=>t.status==='done').reduce((a,t)=>a+(+t.done_qty||0),0),min=ds.reduce((a,t)=>a+(+t.qty||0),0);
  return '<h2>Dressings <span class="small mute">'+fmtNum(made)+' cups filled · min '+fmtNum(min)+'</span></h2><div class="scroll"><table class="stack"><thead><tr><th>Dressing</th><th class="n">Min cups</th><th class="n">Cups filled</th><th>Status</th>'+''+'</tr></thead><tbody>'+
  ds.map(t=>{const d=t.status==='done',q=+t.done_qty||0;return '<tr><td data-l="Dressing"><b>'+esc(t.item)+'</b></td><td data-l="Min cups" class="n">'+fmtNum(t.qty)+'</td><td data-l="Cups filled" class="n">'+(d?'<b>'+fmtNum(q)+'</b>'+(q<+t.qty?' <span class="pill paused">below min</span>':''):'')+'</td><td data-l="Status"><span class="pill '+t.status+'">'+({todo:'Not started',doing:'In progress',paused:'Paused',done:'Done'})[t.status]+'</span></td>'+''+'</tr>'}).join('')+'</tbody></table></div>'+
  '<div class="row" style="margin-top:10px"><a href="#/admin/dressings" class="pill" style="text-decoration:none;padding:8px 14px">Dressing stock ›</a><span class="small mute">Cups filled go into the stock automatically.</span></div>'}

function bindBoard(){const m=main();m.querySelectorAll('[data-area]').forEach(b=>b.onclick=()=>{st.boardArea=b.dataset.area;render()});if($('#carryBtn'))$('#carryBtn').onclick=moveUnfinished;
  m.querySelectorAll('[data-cdone]').forEach(b=>b.onclick=()=>carryDone((st.carry||[]).find(x=>x.id===b.dataset.cdone)||st.tasks.find(x=>x.id===b.dataset.cdone)));
  m.querySelectorAll('[data-crm]').forEach(b=>b.onclick=async()=>{if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure?';setTimeout(()=>{b.textContent='✕ Remove';delete b.dataset.sure},3000);return}
    const x=(st.carry||[]).find(y=>y.id===b.dataset.crm);try{await DB.deleteTask(b.dataset.crm);st.carry=(st.carry||[]).filter(y=>y.id!==b.dataset.crm);toast('Removed'+(x?': '+x.item:''));render()}catch(e){err(e)}});bindHelp();bindPush();
  m.querySelectorAll('[data-aday]').forEach(b=>b.onclick=()=>go('#/admin/day/'+b.dataset.aday));
  $('#dpick').onchange=e=>{if(e.target.value)go('#/admin/day/'+e.target.value)};
  $('#newT').onclick=()=>taskDialog(null);
  m.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>taskDialog(st.tasks.find(t=>t.id===b.dataset.edit)));
  m.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>go('#/task/'+b.dataset.open));
  // admin enters the leftover too (the operator still sees the card until someone enters it)
  m.querySelectorAll('[data-als]').forEach(b=>b.onclick=async()=>{const t=st.tasks.find(x=>x.id===b.dataset.als),f=$('#alq_'+b.dataset.als);if(!t||!f)return;const q=parseFloat(String(f.value).replace(',','.'));
    if(!(q>=0)){f.focus();return toast('Enter the leftover (0 if nothing).')}b.disabled=true;
    try{const r=await DB.setLeftover(t.id,q);delete f.dataset.dirty;toast(r>0?t.item+': make '+fmtNum(r)+' '+(t.unit||''):t.item+': leftovers cover it ✓');await refresh()}catch(e){err(e);b.disabled=false}});
  m.querySelectorAll('[data-ho]').forEach(s=>s.onchange=async()=>{const t=st.tasks.find(x=>x.id===s.dataset.ho);if(!t||!s.value)return;const who=s.value==='__anyone'?null:s.value;
    await upd(t.id,handPatch(t,who));DB.notify({kind:'tasks',mode:'new',task_ids:[t.id]});toast(t.item+' handed over to '+(who?pName(who):'Anyone')+'.')});
  m.querySelectorAll('[data-as]').forEach(s=>s.onchange=()=>{const t=st.tasks.find(x=>x.id===s.dataset.as)||{};if(s.value==='__team')return;const p={assignee:s.value||null};if((t.team||[]).length)p.team=null;return upd(s.dataset.as,p).then(()=>DB.notify({kind:'tasks',mode:'new',task_ids:[s.dataset.as]}))});
  m.querySelectorAll('[data-ty]').forEach(s=>s.onchange=()=>setType(st.tasks.find(t=>t.id===s.dataset.ty),s.value));
  m.querySelectorAll('[data-dup]').forEach(b=>b.onclick=async()=>{const t=st.tasks.find(x=>x.id===b.dataset.dup);const max=Math.max(0,...st.tasks.map(x=>x.sort||0));
    try{const nw=await DB.insertTasks([{date:t.date,sort:max+1,item:t.item,qty:t.qty,unit:t.unit,action:t.action,assignee:t.assignee,note:t.note,urgent:t.urgent,ready_by:t.ready_by}]);toast('Duplicated: '+t.item);DB.notify({kind:'tasks',mode:'new',task_ids:nw.map(x=>x.id)});refresh()}catch(e){err(e)}});
  m.querySelectorAll('[data-reopen]').forEach(b=>b.onclick=()=>{const t=st.tasks.find(x=>x.id===b.dataset.reopen);upd(t.id,{status:'paused'}).then(()=>DB.notify({kind:'tasks',mode:'updated',task_ids:[t.id],detail:t.item+' was reopened'}))});
  const paintSel=()=>{const bar=$('#selBar');if(!bar)return;bar.style.display=st.sel.size?'':'none';$('#selN').textContent=st.sel.size+' selected'};
  m.querySelectorAll('[data-sel]').forEach(c=>c.onchange=()=>{c.checked?st.sel.add(c.dataset.sel):st.sel.delete(c.dataset.sel);paintSel()});
  m.querySelectorAll('[data-selg]').forEach(c=>c.onchange=()=>{const d=c.closest('details');d.querySelectorAll('[data-sel]').forEach(x=>{x.checked=c.checked;c.checked?st.sel.add(x.dataset.sel):st.sel.delete(x.dataset.sel)});paintSel()});
  if($('#selNone'))$('#selNone').onclick=()=>{st.sel.clear();m.querySelectorAll('[data-sel],[data-selg]').forEach(x=>x.checked=false);paintSel()};
  if($('#selDel'))$('#selDel').onclick=async e=>{const b=e.target,ids=[...st.sel];if(!ids.length)return;
    if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure? Delete '+ids.length+' task'+(ids.length>1?'s':'');setTimeout(()=>{if(b.isConnected){b.textContent='🗑 Delete selected';delete b.dataset.sure}},4000);return}
    b.disabled=true;let n=0;for(const id of ids){try{await DB.deleteTask(id);n++;st.sel.delete(id)}catch(x){err(x);break}}toast(n+' task'+(n===1?'':'s')+' deleted (kept in history)');refresh()};
  if($('#selWho'))$('#selWho').onchange=async e=>{const v=e.target.value;if(!v)return;const ids=[...st.sel].filter(id=>{const t=st.tasks.find(x=>x.id===id);return t&&t.status!=='done'});
    if(!ids.length){toast('Done tasks cannot be reassigned.');e.target.value='';return}const who=v==='__anyone'?null:v;let n=0;
    for(const id of ids){const t=st.tasks.find(x=>x.id===id),p=t.status==='todo'?{assignee:who}:handPatch(t,who);if(t.status==='todo'&&(t.team||[]).length)p.team=null;try{await DB.updateTask(id,p);n++}catch(x){err(x);break}}
    DB.notify({kind:'tasks',mode:'new',task_ids:ids.slice(0,n)});st.sel.clear();toast(n+' task'+(n===1?'':'s')+' assigned to '+(who?pName(who):'Anyone'));refresh()};
  m.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure?';setTimeout(()=>{b.textContent='✕';delete b.dataset.sure},3000);return}
    const t=st.tasks.find(x=>x.id===b.dataset.del);try{await DB.deleteTask(t.id);toast('Deleted: '+t.item+' (kept in history)');refresh()}catch(e){err(e)}});
  m.querySelectorAll('[data-mv]').forEach(b=>b.onclick=()=>{const [id,dir]=b.dataset.mv.split('|');const grp=b.closest('[data-grp]').dataset.grp;const g=(boardGroups(st.tasks).find(x=>x[0]===grp)||[,,[]])[2];
    const k=g.findIndex(t=>t.id===id),o=g[k+ +dir];if(!o)return;const arr=[...st.tasks],i=arr.findIndex(t=>t.id===id),j=arr.findIndex(t=>t.id===o.id);[arr[i],arr[j]]=[arr[j],arr[i]];reorder(arr)});
  m.querySelectorAll('[data-fin]').forEach(b=>b.onclick=()=>adminDone(st.tasks.find(x=>x.id===b.dataset.fin)));
  m.querySelectorAll('details[data-grp]').forEach(d=>d.addEventListener('toggle',()=>{st.boardOpen[d.dataset.grp]=d.open}));
  if($('#bx_all'))$('#bx_all').onclick=()=>m.querySelectorAll('details[data-grp]').forEach(d=>d.open=true);if($('#bx_none'))$('#bx_none').onclick=()=>m.querySelectorAll('details[data-grp]').forEach(d=>d.open=false);
  let drag=null;m.querySelectorAll('tr[data-row]').forEach(tr=>{
    tr.addEventListener('dragstart',e=>{drag=tr.dataset.row;tr.classList.add('dragging');e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',drag)}catch(x){}});
    tr.addEventListener('dragend',()=>{tr.classList.remove('dragging');m.querySelectorAll('tr.over').forEach(x=>x.classList.remove('over'))});
    tr.addEventListener('dragover',e=>{if(!drag)return;e.preventDefault();m.querySelectorAll('tr.over').forEach(x=>x.classList.remove('over'));tr.classList.add('over')});
    tr.addEventListener('drop',e=>{e.preventDefault();if(!drag||drag===tr.dataset.row)return;const arr=st.tasks.filter(t=>t.id!==drag);const at=arr.findIndex(t=>t.id===tr.dataset.row);arr.splice(at,0,st.tasks.find(t=>t.id===drag));drag=null;reorder(arr)})});

  $('#addBtn').onclick=addPaste;if($('#itSave'))$('#itSave').onclick=async()=>{const o=KO_I18N.parse($('#itBox').value);try{await DB.setSetting('it_names',{names:o,updated_at:new Date().toISOString()});st.itNames=o;KO_I18N.setNames(o);delete $('#itBox').dataset.dirty;toast('Saved: '+Object.keys(o).length+' Italian names');render()}catch(e){err(e)}};if($('#leftOn'))$('#leftOn').onchange=async e=>{const on=e.target.checked;try{await DB.setSetting('leftovers',{on,by:st.me.id,at:new Date().toISOString()});st.leftOn=on;toast(on?'Leftovers first: ON – operators count before they start.':'Leftovers first: OFF');render()}catch(x){e.target.checked=!on;err(/app_settings/.test(x.message||'')?new Error('Run 19_settings.sql in Supabase first.'):x)}};if($('#hteSave'))$('#hteSave').onclick=async()=>{const names=[...new Set($('#hteBox').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
    try{await DB.setSetting('hte',{names,updated_at:new Date().toISOString()});st.hte=names;st.hteErr=false;delete $('#hteBox').dataset.dirty;toast('Saved: '+names.length+' heat-to-eat dishes');render()}catch(e){err(/app_settings/.test(e.message||'')?new Error('Run 19_settings.sql in Supabase first.'):e)}};$('#paste').addEventListener('input',()=>{st.addMsg=''})}

async function reorder(arr){const ch=[];arr.forEach((t,i)=>{if(t.sort!==i+1){ch.push([t.id,i+1]);t.sort=i+1}});st.tasks=arr;render();
  try{for(const [id,s] of ch)await DB.updateTask(id,{sort:s})}catch(e){err(e)}refresh()}
async function setType(t,a){if(!t||a===act(t))return;const p={action:a},k=t.item.trim().toLowerCase();
  if(a==='dressing'){p.unit='cups';if(!isDress(k)){st.dress.push(k);DB.setDressingName(k,true).catch(err)}}
  else{if(act(t)==='dressing'){if(CUPS.test(t.unit||''))p.unit='pcs';st.dress=st.dress.filter(x=>x!==k);DB.setDressingName(k,false).catch(err)}if(a==='pcs'&&!t.unit)p.unit='pcs';if(a==='tray'&&(!t.unit||PCS.test(t.unit)))p.unit='trays';if(a==='assemble'&&!t.unit)p.unit='pcs';if(a==='task')p.unit=''}
  await upd(t.id,p)}

/* paste parser – same rules as the first Prep Tracker */
const keys=p=>{const n=(p.name||'').toLowerCase().trim(),parts=n.split(/\s+/);return [...new Set([n,parts[0],parts[parts.length-1],(p.initials||'').toLowerCase()].filter(Boolean))]};
const findP=s=>{s=s.toLowerCase().trim().replace(/\s+/g,' ');if(!s)return null;const ppl=activePeople(),hit=x=>ppl.find(p=>keys(p).includes(x));
  // "Nidhul Prague" also finds "Nidhul": full name first, then the first name
  return hit(s)||hit(s.split(' ')[0])||null};
/* type words at the end of a line ("Broccoli cook", "Chickpeas open", "Bami Goreng hte") or at the start ("Open chickpeas") */
const nrm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const TW=[['defrost',/^(defrost(ing|ed)?|thaw(ing|ed)?|auftauen|hte|heat to eat|heat & eat|heat n eat)$/i],['boil',/^boil(ing|ed)?$/i],['open',/^open$/i],['cook',/^(cook(ing|ed)?|steam(ing|ed)?|bake|roast|grill|fry|blanch|heat)$/i],['vacuum',/^(vacuum|vacum|vaccum|vakuum|vac)$/i],['cut',/^(cut|slice|dice|chop|peel)$/i]];
function typeWord(item){const w=item.split(/\s+/);if(w.length<2)return null;
  for(const n of [3,1]){const tail=w.slice(-n).join(' ');for(const [a,re] of TW)if(re.test(tail))return {action:a,item:a==='cut'?item:w.slice(0,-n).join(' ')}}
  const head=w[0];for(const [a,re] of TW)if(re.test(head))return {action:a,item:['open','defrost','boil'].includes(a)?w.slice(1).join(' '):item};return null}
// this week's heat-to-eat dishes (Admin → Today → paste box) always go to Defrost
const isHTE=item=>{const a=nrm(item);if(!a)return false;return (st.hte||[]).some(h=>{h=nrm(h);return h&&(a===h||a.includes(h)||(a.length>=6&&h.startsWith(a)))})};
function parseLine(l){let qty=0,unit='',item='',who='',nt='',action='',urgent=false,ready=null;
  const U2=/^(kg|g|gr|l|lt|ml|pcs|pc|uds|ud|stk|x|cups?|trays?|gn)$/i;
  l=l.replace(/@\s*(\d{1,2})[:.h](\d{2})/,(x,a,b)=>{ready=String(a).padStart(2,'0')+':'+b;return' '}).trim();
  if(/(^|\s)!(\s|$)|!$/.test(l)){urgent=true;l=l.replace(/(^|\s)!+(?=\s|$)/g,' ').replace(/!+$/,'').trim()}
  if(l.includes('|')||l.includes('\t')){let p=(l.includes('|')?l.split('|'):l.split('\t')).map(x=>x.trim());
    if(p.some(x=>/^cook$/i.test(x))){action='cook';p=p.filter(x=>!/^cook$/i.test(x))}
    // other column order: ingredient · quantity · who · instructions → quantity first
    let allQ=false;const QC=/^([\d.,]+\s*[a-zA-Z]*\s*\??|all|alle|tutto|todo)$/i;
    if(p[0]&&!/^[\d.,]/.test(p[0])&&p[1]&&QC.test(p[1])){const q=p[1];p.splice(1,1);if(/^(all|alle|tutto|todo)$/i.test(q)){allQ=true;while(p.length<3)p.push('');p.push('All of it');p.unshift('')}else p.unshift(q)}
    const m=(p[0]||'').match(/^([\d.,]+)\s*([a-zA-Z]+)?\s*(\?+)?$/);let unsure=false;
    if(m){qty=parseFloat(m[1].replace(',','.'))||0;unsure=!!m[3];if(m[2])unit=m[2];else if(U2.test(p[1]||'')){unit=p[1];p.splice(1,1)}}else if(!allQ)p.unshift('');
    item=p[1]||'';who=p[2]||'';if(!qty){const t=item.match(/^(.+?)\s*[:=]\s*([\d.,]+)\s*$/);if(t){item=t[1];qty=parseFloat(t[2].replace(',','.'))||0}}nt=p.slice(3).filter(Boolean).join(' · ');if(unsure)nt=(nt?nt+' · ':'')+'check quantity ??';
    if(/^(ta?r?a?ys?|tarys|treys?)$/i.test(unit))unit='trays';if(/^gr$/i.test(unit))unit='g';
    // instructions decide the type: steam / boil / heat … = Cook, cut / slice … = Cut
    if(!action&&/\b(defrost|thaw|auftauen|hte)\b|heat\s*(to|&|n)?\s*eat/i.test(nt))action='defrost';if(!action&&/\bboil/i.test(nt))action='boil';if(!action&&/^\s*open\b/i.test(nt))action='open';
    if(!action&&/\b(steam|heat|bake|roast|fry|grill|cook|blanch|sous.?vide)/i.test(nt))action='cook';
    if(!action&&/\b(cut|slice|dice|chop|julienne|peel|shred)/i.test(nt))action='cut';if(CK.test(item)){action='cook';item=item.replace(CK,' ')}}
  else{let s=l;if(CK.test(s)){action='cook';s=s.replace(CK,' ').replace(/\s+/g,' ').trim()}
    const m=s.match(/^([\d.,]+)\s*([a-zA-Z]+\b)?\s+(.+)$/);
    if(m&&(!m[2]||U2.test(m[2]))){qty=parseFloat(m[1].replace(',','.'))||0;if(m[2])unit=m[2];item=m[3]}
    else if(m){qty=parseFloat(m[1].replace(',','.'))||0;item=m[2]+' '+m[3]}
    else{const t=s.match(/^(.+?)\s*[:=]\s*([\d.,]+)(?:\s*(.+))?$/);if(t){item=t[1];qty=parseFloat(t[2].replace(',','.'))||0;let r=(t[3]||'').trim();const u=r.match(/^([a-zA-Z]+)\b\s*(.*)$/);if(u&&U2.test(u[1])){unit=u[1];r=u[2]}if(r)item=item+' '+r}else item=s}
    const low=item.toLowerCase();let hit=null;
    for(const p of activePeople())for(const k of keys(p))if(low.endsWith(' '+k)&&(!hit||k.length>hit.k.length))hit={p,k};
    if(hit){who=hit.p.name;item=item.slice(0,-hit.k.length).trim()}}
  item=item.replace(/\s+/g,' ').trim();
  if(!action){const tw=typeWord(item);if(tw&&tw.item){action=tw.action;item=tw.item}}
  if((!action||action==='cook')&&isHTE(item))action='defrost';
  if(!action&&TRAY.test(unit))action='tray';if(!action&&ASM.test(item))action='assemble';if(!action&&VAC.test(item))action='vacuum';if(!action&&CLN.test(item))action='clean';
  if(!action){if(CUPS.test(unit)||DR.test(item)||(!unit&&isDress(item)))action='dressing';else if(!qty&&!unit)action='task';else if(!unit||PCS.test(unit))action='pcs';else action='cut'}
  if(action==='dressing')unit='cups';else if(action==='pcs'&&!unit)unit='pcs';
  return {qty,unit,item,who,nt,action,urgent,ready}}
/* Iván's Excel prep sheet: two blocks side by side, 4 columns each (section · quantity · ingredient · person).
   Section labels (VEGETABLES, DRESSINGS, BASE, Cold, Defrost, Cleaning) set the type; rows without a quantity are skipped;
   a long text without quantity is a note for the rows of that section (e.g. the Defrost instruction). */
const SEC_ACT=s=>/dressing/i.test(s)?'dressing':/defrost|hte|heat/i.test(s)?'defrost':/^base/i.test(s)?'cook':'';
function blockPaste(raw){const L=raw.split(/\r?\n/);if(L.filter(l=>l.split('\t').length>=6).length<3)return null;
  const out=[],sec=['',''],note=['',''];
  for(const l of L){const c=l.split('\t');while(c.length<8)c.push('');
    for(const h of [0,1]){const [s0,q0,i0,w0]=c.slice(h*4,h*4+4).map(x=>String(x||'').replace(/\u00a0/g,' ').trim());
      if(s0&&!/^clean/i.test(s0)){sec[h]=s0;note[h]=''}
      if(/^(area|zone|bereich)\s*\w|^week\s*clean|^weekly\s*clean|^deep\s*clean/i.test(q0)){out.push({line:[q0,i0,w0].join('\t'),clean:true});continue}
      const qn=parseFloat(String(q0).replace(',','.'));
      if(!i0){if(q0&&!(qn>0)&&(q0.length>30||/[.!]/.test(q0)))note[h]=q0;continue}
      if(!(qn>0)){if(!q0&&(i0.length>30||/[.!]/.test(i0)))note[h]=i0;continue}   // no quantity → not shown
      out.push({line:[q0,i0,w0,note[h]].join('\t'),act:SEC_ACT(sec[h])})}}
  return out}
// header row ("Ingredient · Quantity · Who · Instructions") and a title row ("Prep 21/12 Salvatore") are not tasks
const isHeadRow=l=>{const c=l.split(/\t|\|/).map(x=>x.trim().toLowerCase());return c.some(x=>/^(ingredients?|item|product|zutat)$/.test(x))&&c.some(x=>/^(quantity|qty|amount|menge|who|person)$/.test(x))};
const isTitleRow=l=>{if(!/\t|\|/.test(l))return false;const c=l.split(/\t|\|/).map(x=>x.trim()).filter(Boolean);return c.length===1&&/\d{1,2}[\/.]\d{1,2}/.test(c[0])};
async function addPaste(){const raw=$('#paste').value,blk=blockPaste(raw);const lines=(blk?blk.map(b=>b.line):raw.split(/\r?\n/).filter(l=>!isHeadRow(l)&&!isTitleRow(l)).map(l=>l.trim())).filter(Boolean);if(!lines.length)return;
  $('#addBtn').disabled=true;const base=Math.max(0,...st.tasks.map(t=>t.sort||0));const rows=[],unknown=[];
  // cleaning plan lines: "Area A <tab> Fawad <tab> Daily and weekly" / "Week cleaning <tab> All <tab> Oven"
  const isClean=l=>{const c=l.split('\t').map(x=>x.trim());return c.length>=2&&!/^[\d.,]+\s*[a-z]*$/i.test(c[0])&&(/^(area|zone|bereich)\s*\w/i.test(c[0])||/clean|limpieza|reinigung/i.test(c[0]))};
  const cleanLines=lines.filter(isClean),pick=n=>findP(n)||findP(String(n).split(/\s+/)[0]);
  const cleaners=[...new Set(cleanLines.map(l=>l.split('\t')[1]).filter(n=>n&&!/^(all|everyone|todos|alle)$/i.test(n.trim())).map(n=>pick(n.trim())).filter(Boolean).map(p=>p.id))];
  for(const l of lines){if(isClean(l)){const c=l.split('\t').map(x=>x.trim());const who=c[1]||'',what=c.slice(2).filter(Boolean).join(' · ');
      const all=/^(all|everyone|todos|alle)$/i.test(who),p=all?null:pick(who);if(who&&!all&&!p)unknown.push(who);
      rows.push({date:st.day,sort:base+rows.length+1,item:c[0]+(what?' – '+what:''),qty:0,unit:'',action:'clean',area:'cleaning',assignee:all?(cleaners[0]||null):(p?p.id:null),team:all&&cleaners.length>1?cleaners:null,note:'',urgent:false,ready_by:null});continue}
    const x=parseLine(l);if(!x.item)continue;let assignee=null;
    const sa=blk&&(blk.find(b=>b.line===l)||{}).act;
    if(sa==='dressing'){x.action='dressing';x.unit='cups'}else if(sa==='defrost')x.action='defrost';else if(sa==='cook'&&['cut','tray','pcs','task'].includes(x.action))x.action='cook';
    if(x.who&&!/^(all|everyone|anyone|todos|alle)$/i.test(x.who.trim())){const p=findP(x.who);if(p)assignee=p.id;else unknown.push(x.who)}
    if(x.action==='dressing'&&!isDress(x.item)){st.dress.push(x.item.toLowerCase());DB.setDressingName(x.item,true).catch(console.warn)}
    rows.push({date:st.day,sort:base+rows.length+1,item:x.item,qty:x.qty,unit:x.unit,action:x.action,area:'prep',assignee,team:null,note:x.nt,urgent:x.urgent,ready_by:x.ready})}
  // duplicates: already on the day, or twice in this paste → replace / add up / skip
  const dup=await askDuplicates(rows);if(!dup){const b=$('#addBtn');if(b)b.disabled=false;return}
  const ins=rows.filter(r=>!r._skip);ins.forEach(r=>{delete r._skip});
  try{for(const [id,p] of dup.upd)await DB.updateTask(id,p)}catch(e){err(e)}
  if(!ins.length){$('#paste').value='';delete $('#paste').dataset.dirty;st.addMsg=dup.upd.length+' task'+(dup.upd.length===1?'':'s')+' updated.';await refresh();const b=$('#addBtn');if(b)b.disabled=false;return}
  // same columns for every row (the database fills missing ones with empty)
  if(!ins.some(r=>r.team))ins.forEach(r=>delete r.team);rows.length=0;rows.push(...ins);
  // leftovers first: what was pasted is the requirement – the operator enters the leftover before starting
  if(st.leftOn){const ok=r=>r.area==='prep'&&!LEFT_SKIP.includes(r.action)&&+r.qty>0;if(rows.some(ok))rows.forEach(r=>{r.need_qty=ok(r)?r.qty:null;r.left_status=ok(r)?'ask':null})}
  try{const nw=await DB.insertTasks(rows);DB.notify({kind:'tasks',mode:'new',task_ids:nw.map(x=>x.id)});$('#paste').value='';delete $('#paste').dataset.dirty;
    st.addMsg=rows.length+' task'+(rows.length===1?'':'s')+' added.'+(dup.upd.length?' '+dup.upd.length+' updated.':'')+(unknown.length?' Not in the team (left open to anyone): '+[...new Set(unknown)].join(', '):'');await refresh()}catch(e){err(e)}
  const b=$('#addBtn');if(b)b.disabled=false}

const sameU=(a,b)=>{const u=x=>String(x||'').toLowerCase().replace(/^gr$/,'g').replace(/^(pc|uds|ud|stk|x)$/,'pcs').replace(/^cup$/,'cups').replace(/^tray$/,'trays');return u(a)===u(b)};
function askDuplicates(rows){const pairs=[],seen=new Map();
  for(const r of rows){if(r.area==='cleaning')continue;const k=nrm(r.item)+'|'+(r.action||'');if(!nrm(r.item))continue;
    const ex=st.tasks.find(t=>t.area!=='cleaning'&&t.status!=='done'&&!t.deleted_at&&nrm(t.item)+'|'+(t.action||'')===k);
    if(ex)pairs.push({r,old:{item:ex.item,qty:+ex.qty||0,unit:ex.action==='dressing'?'cups':ex.unit,who:pName(ex.worker||ex.assignee),task:ex}});
    else if(seen.has(k)){const f=seen.get(k);pairs.push({r,old:{item:f.item,qty:+f.qty||0,unit:f.unit,who:f.assignee?pName(f.assignee):'',row:f}})}
    else seen.set(k,r)}
  if(!pairs.length)return Promise.resolve({upd:[]});
  const dlg=$('#dlg'),u=x=>esc(x.unit||'');
  dlg.innerHTML='<form class="in" method="dialog"><h2>⚠️ Duplicated ingredients</h2><p class="mute small" style="margin-top:0">These are already on '+esc(dayLabel(st.day))+' (or twice in what you pasted). Choose what to do with each one.</p>'+
    '<div class="row" style="gap:6px;margin-bottom:8px"><span class="small"><b>All:</b></span><button type="button" class="sm" data-all="rep">Replace</button><button type="button" class="sm" data-all="sum">Add up</button><button type="button" class="sm" data-all="skip">Skip</button></div>'+
    pairs.map((p,i)=>{const can=sameU(p.old.unit,p.r.unit);return '<div style="border-top:1px solid var(--line,#ddd);padding:10px 0"><b style="font-size:17px">'+esc(p.r.item)+'</b>'+
      '<div class="small" style="margin:4px 0 8px">'+(p.old.task?'Already on the prep':'Earlier in this paste')+': <b>'+fmtNum(p.old.qty)+' '+u(p.old)+'</b>'+(p.old.who?' · '+esc(p.old.who):'')+' &nbsp;→&nbsp; New: <b>'+fmtNum(p.r.qty)+' '+u(p.r)+'</b>'+(p.r.assignee?' · '+esc(pName(p.r.assignee)):'')+'</div>'+
      '<div class="row" style="gap:6px">'+[['rep','Replace → '+fmtNum(p.r.qty)+' '+u(p.r)],['sum',can?'Add up → '+fmtNum(Math.round((p.old.qty+p.r.qty)*100)/100)+' '+u(p.r):'Add up (different unit)'],['skip','Skip the new one']].map(([v,l])=>'<label class="pill" style="cursor:pointer;padding:8px 12px;font-size:14px;display:inline-flex;align-items:center;gap:6px;flex-direction:row'+(v==='sum'&&!can?';opacity:.45':'')+'"><input type="radio" style="width:20px;height:20px;margin:0;min-height:0;flex:none" name="d'+i+'" value="'+v+'"'+(v==='sum'&&!can?' disabled':'')+'> '+l+'</label>').join('')+'</div></div>'}).join('')+
    '<p id="dupErr" style="color:var(--red);font-weight:700"></p><div class="row" style="margin-top:8px"><button class="go" value="ok" id="dupOk">Continue</button><button value="cancel" formnovalidate>Cancel paste</button></div></form>';
  dlg.querySelectorAll('[data-all]').forEach(b=>b.onclick=()=>pairs.forEach((p,i)=>{const r=dlg.querySelector('input[name="d'+i+'"][value="'+b.dataset.all+'"]:not(:disabled)');if(r)r.checked=true}));
  dlg.querySelector('#dupOk').onclick=e=>{const miss=pairs.findIndex((p,i)=>!dlg.querySelector('input[name="d'+i+'"]:checked'));if(miss>=0){e.preventDefault();dlg.querySelector('#dupErr').textContent='Choose for: '+pairs[miss].r.item}};
  return new Promise(res=>{dlg.onclose=()=>{if(dlg.returnValue!=='ok')return res(null);const upd=[];
    pairs.forEach((p,i)=>{const v=dlg.querySelector('input[name="d'+i+'"]:checked').value;if(v==='skip'){p.r._skip=true;return}
      const q=v==='sum'?Math.round((p.old.qty+p.r.qty)*100)/100:p.r.qty;p.r._skip=true;
      if(p.old.task){const pt={qty:q};if(v==='rep'){pt.unit=p.r.unit;pt.action=p.r.action}if(p.r.assignee)pt.assignee=p.r.assignee;if(p.r.note)pt.note=p.r.note;if(p.r.urgent)pt.urgent=true;if(p.r.ready_by)pt.ready_by=p.r.ready_by;
        if(st.leftOn&&p.old.task.status==='todo'&&(p.r.area||'prep')==='prep'&&!LEFT_SKIP.includes(pt.action||p.old.task.action)&&q>0){pt.need_qty=q;pt.left_status='ask';pt.left_qty=null}upd.push([p.old.task.id,pt])}
      else{const f=p.old.row;f.qty=q;if(v==='rep'){f.unit=p.r.unit;f.action=p.r.action}if(p.r.assignee)f.assignee=p.r.assignee;if(p.r.note)f.note=f.note?f.note+' · '+p.r.note:p.r.note}});
    res({upd})};dlg.returnValue='';dlg.showModal()})}

/* what changed, in plain words, for the "Prep updated" notification */
function changeText(a,b){const u=x=>x.action==='dressing'?'cups':(x.unit||''),parts=[];
  if(b.item!==a.item)parts.push('now “'+b.item+'”');
  if(+b.qty!==+a.qty||u(b)!==u(a))parts.push('quantity '+fmtNum(a.qty)+' → '+fmtNum(b.qty)+' '+u(b));
  if((b.ready_by||'')!==(a.ready_by||''))parts.push(b.ready_by?'ready by '+b.ready_by:'no ready-by time');
  if(!!b.urgent!==!!a.urgent)parts.push(b.urgent?'now URGENT':'no longer urgent');
  if(b.date!==a.date)parts.push('moved to '+dayLabel(b.date));
  if((b.note||'')!==(a.note||''))parts.push('note: '+b.note);
  if(b.action!==a.action)parts.push('type '+ACT[b.action]);
  return parts.length?a.item+': '+parts.join(', '):''}

/* task + repeating dialog */
function taskDialog(t,rec){const dlg=$('#dlg');const isNew=!t;t=t||{item:'',qty:'',unit:'kg',action:'cut',assignee:null,ready_by:null,urgent:false,note:'',date:st.day,days:[...C.PREP_DAYS],active:true};
  const ppl='<option value="">Anyone</option>'+activePeople().map(p=>'<option value="'+p.id+'"'+(p.id===t.assignee?' selected':'')+'>'+esc(p.name)+'</option>').join('');
  dlg.innerHTML='<form class="in" method="dialog" id="tf"><h2>'+(rec?(isNew?'New repeating task':'Edit repeating task'):(isNew?'New task':'Edit task'))+'</h2><div class="form">'+
   '<label class="wide">Task<input id="f_item" required value="'+esc(t.item)+'"></label>'+
   '<label>Type<select id="f_act">'+Object.entries(ACT).map(([k,v])=>'<option value="'+k+'"'+(k===act(t)?' selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
   '<label>Quantity<input id="f_qty" type="number" step="any" inputmode="decimal" value="'+esc(t.qty)+'"></label>'+
   '<label>Unit<input id="f_unit" value="'+esc(t.unit||'')+'" placeholder="kg, l, pcs, cups"></label>'+
   '<label>Person<select id="f_who">'+ppl+'</select></label>'+
   '<label>Ready by<input id="f_rb" type="time" value="'+esc(t.ready_by||'')+'"></label>'+
   (rec?'':'<label>Day<input id="f_date" type="date" value="'+esc(t.date)+'"></label>')+
   '<label class="chk"><input type="checkbox" id="f_urg"'+(t.urgent?' checked':'')+'> Urgent</label>'+
   (rec?'<div class="wide"><b>Days</b><div class="row small" style="margin:6px 0"><button type="button" data-q="prep">Prep days</button><button type="button" data-q="all">Daily</button><button type="button" data-q="wk">Mon–Fri</button><button type="button" data-q="none">Clear</button></div><div class="days">'+[1,2,3,4,5,6,0].map(i=>'<label><input type="checkbox" value="'+i+'"'+((t.days||[]).includes(i)?' checked':'')+'>'+U.DOW[i]+'</label>').join('')+'</div></div><label class="chk"><input type="checkbox" id="f_on"'+(t.active!==false?' checked':'')+'> Active</label>':'')+
   '<label class="wide">Note for the operator<input id="f_note" value="'+esc(t.note||'')+'"></label></div>'+
   '<div class="row" style="margin-top:16px"><button class="pri" value="ok" id="f_ok">Save</button><button value="cancel" formnovalidate>Cancel</button></div></form>';
  dlg.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>{const q=b.dataset.q,set=q==='prep'?C.PREP_DAYS:q==='all'?[0,1,2,3,4,5,6]:q==='wk'?[1,2,3,4,5]:[];dlg.querySelectorAll('.days input').forEach(c=>c.checked=set.includes(+c.value))});
  $('#f_act').onchange=e=>{const v=e.target.value;if(v==='dressing')$('#f_unit').value='cups';else if(v==='pcs')$('#f_unit').value='pcs';else if(v==='task')$('#f_unit').value=''};
  dlg.onclose=async()=>{if(dlg.returnValue!=='ok')return;
    const o={item:$('#f_item').value.trim(),action:$('#f_act').value,qty:parseFloat(String($('#f_qty').value).replace(',','.'))||0,unit:$('#f_unit').value.trim(),assignee:$('#f_who').value||null,ready_by:$('#f_rb').value||null,urgent:$('#f_urg').checked,note:$('#f_note').value.trim()};
    if(!o.item)return;if(o.action==='dressing'){o.unit='cups';if(!isDress(o.item)){st.dress.push(o.item.toLowerCase());DB.setDressingName(o.item,true).catch(console.warn)}}
    try{if(rec){o.days=[...dlg.querySelectorAll('.days input:checked')].map(c=>+c.value);o.active=$('#f_on').checked;if(t.id)o.id=t.id;else o.sort=0;await DB.saveRecurring(o);toast('Repeating task saved. It appears on matching days from today.');renderRepeat()}
      else{o.date=$('#f_date').value||st.day;if(isNew){o.sort=Math.max(0,...st.tasks.map(x=>x.sort||0))+1;const nw=await DB.insertTasks([o]);DB.notify({kind:'tasks',mode:'new',task_ids:nw.map(x=>x.id)})}
        else{await DB.updateTask(t.id,o);const d=changeText(t,o);
          if(o.assignee&&o.assignee!==t.assignee)DB.notify({kind:'tasks',mode:'new',task_ids:[t.id]});else if(d)DB.notify({kind:'tasks',mode:'updated',task_ids:[t.id],detail:d})}toast(isNew?'Task added.':'Task saved.');refresh()}}catch(e){err(e)}};
  dlg.returnValue='';dlg.showModal();setTimeout(()=>$('#f_item').focus(),30)}

/* ---------------- dressing stock ---------------- */
// one name per dressing: "Peanut dressing" = "Peanut"; plus the manager's merges (same rule as dressing_key() in Supabase)
const dBase=n=>{const s=String(n||'').toLowerCase().replace(/\s+/g,' ').trim();return s.replace(/\bdressings?\b/g,' ').replace(/\s+/g,' ').trim()||s};
const dKey=n=>{const b=dBase(n);return (st.dAlias||{})[b]||b};
// a count is the truth: consumption of that day or earlier is already inside it
const lastCountOf=(moves,name,upto)=>{let d='';for(const m of moves)if(m.name===name&&m.kind==='count'&&m.date<=upto&&m.date>d)d=m.date;return d};
function stockCalc(moves,name,upto){const lc=lastCountOf(moves,name,upto);let v=0;for(const m of moves){if(m.name!==name||m.date>upto)continue;if(m.kind==='count')v=+m.qty;else if(m.kind==='produced')v+=+m.qty;else if(!(lc&&m.date<=lc))v-=+m.qty}return v}
function parseNeeds(txt){const out=[];for(let l of txt.split(/\r?\n/)){l=l.trim();if(!l)continue;let q=null,n='';
  let m=l.match(/^([\d.,]+)\s*(?:cups?|pcs|x)?\s+(.+)$/i);if(m){q=parseFloat(m[1].replace(',','.'));n=m[2]}else{m=l.match(/^(.+?)[\s|:\t]+([\d.,]+)\s*(?:cups?)?$/i);if(m){n=m[1];q=parseFloat(m[2].replace(',','.'))}}
  n=n.replace(/\|/g,' ').replace(/\s+/g,' ').trim();if(n&&q>=0)out.push({name:dKey(n),label:n,need:q})}return out}
let dPlan=null;
const DELIV=()=>C.DELIVERY_DAYS||[1,2,3,4,5];
function consMissing(moves){if(!moves.length)return[];const first=moves.reduce((a,m)=>m.date<a?m.date:a,moves[0].date),t=today(),out=[];
  for(let i=6;i>=0;i--){const d=addDays(t,-i);if(d<first||!DELIV().includes(U.dow(d)))continue;if(!moves.some(m=>(m.kind==='used'&&m.date===d)||(m.kind==='count'&&m.date>=d)))out.push(d)}return out}  // counted on/after that day → nothing to enter
async function loadMissing(force){if(!isAdmin())return;if(!force&&st.missAt&&Date.now()-st.missAt<60000)return;st.missAt=Date.now();
  try{const ms=await DB.dressingMoves();const m=consMissing(ms);const ch=JSON.stringify(m)!==JSON.stringify(st.missing||[]);st.missing=m;if(ch&&liveRoute())render()}catch(e){console.warn('dressing moves',e)}}
function missingCard(){const m=st.missing||[];if(!m.length||route().a==='dressings')return'';
  return '<div class="card alert"><h3>🥗 Dressing consumption missing</h3>Enter how many cups were really used on <b>'+m.map(dayLabel).join(', ')+'</b> – until then the stock is not confirmed.<div style="margin-top:10px"><a class="pill late" href="#/admin/dressings" style="text-decoration:none;padding:8px 14px;font-size:15px">Enter consumption ›</a></div></div>'}
async function renderDressings(){const keep={ctxt:$('#cs_txt')?.value};main().innerHTML='<div class="band"><p class="mute">Loading stock…</p></div>';
  let moves=[],labels=[];try{[moves,labels]=await Promise.all([DB.dressingMoves(),DB.dressingLabels()]);st.dAlias=await DB.dressingAliases().catch(()=>({}));for(const m of moves)if(!m.name.startsWith('__'))m.name=dKey(m.name);for(const l of labels)l.name=dKey(l.name)}catch(e){main().innerHTML='<div class="band"><div class="empty">Could not load: '+esc(e.message)+'. Did you run 05_dressing_stock.sql and 06_dressing_count.sql in Supabase?</div></div>';return}
  const t=today(),label={};for(const l of labels)label[l.name]=l.label;for(const m of moves)if(!m.name.startsWith('__')&&!label[m.name])label[m.name]=m.label||m.name;
  const all=Object.keys(label).sort((a,b)=>label[a].localeCompare(label[b]));const miss=consMissing(moves);st.missing=miss;st.missAt=Date.now();
  const sum=(n,k,f)=>moves.filter(m=>m.name===n&&m.kind===k&&f(m.date)).reduce((a,m)=>a+(+m.qty),0);
  const lastCount=n=>[...moves].reverse().find(m=>m.name===n&&m.kind==='count');
  const sign=v=>(v>0?'+':v<0?'−':'±')+fmtNum(Math.abs(v));
  let h='<div class="band"><h1>Dressing stock</h1><p class="mute" style="margin-top:0">1 · enter the needs · 2 · see what to make and add the tasks · 3 · check and count the stock.</p>';
  // same dressing under two names: "Black Balsamic: 14" (quantity stuck to the name), "Siracha" / "Sriracha", "Peanut" / "Peanut sauce"
  const lev=(a,b)=>{if(Math.abs(a.length-b.length)>2)return 9;const d=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){let p=d[0];d[0]=i;for(let j=1;j<=b.length;j++){const q=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,p+(a[i-1]===b[j-1]?0:1));p=q}}return d[b.length]};
  const strip=n=>n.replace(/\s*[:=x×#-]?\s*[\d.,]+\s*(cups?)?\s*$/i,'').trim();
  const sugg=[];const used=n=>moves.filter(m=>m.name===n).length;
  for(const a of all)for(const b of all){if(a===b||sugg.some(x=>x[0]===a))continue;
    const sa=strip(a);let hit=sa!==a&&sa===b;
    if(!hit&&(' '+a+' ').includes(' '+b+' ')&&a.length>b.length)hit=true;
    if(!hit&&a.length>=6&&b.length>=6&&lev(a,b)<=2&&(used(a)<used(b)||(used(a)===used(b)&&a>b)))hit=true;
    if(hit)sugg.push([a,b])}
  if(sugg.length)h+='<div class="card" style="border:2px solid var(--red,#dc2626)"><h3 style="margin-top:0">⚠️ Same dressing, two names? ('+sugg.length+')</h3><p class="small" style="margin:0 0 8px">Tap to join them: stock, counts and history go together under the right name.</p>'+
    sugg.map(([f,i])=>'<div class="row between" style="border-top:1px solid var(--line,#eee);padding:8px 0;gap:8px"><span><b>'+esc(label[f])+'</b> <span class="mute">→</span> <b>'+esc(label[i])+'</b></span><button class="sm" data-mg="'+esc(f)+'|'+esc(i)+'">Join</button></div>').join('')+
    (sugg.length>1?'<div class="row" style="margin-top:8px"><button class="pri" id="mgAll">Join all '+sugg.length+'</button></div>':'')+'<p class="small mute" style="margin:8px 0 0">After joining, do a <b>real count</b> of these dressings – the counts were split between the two names.</p></div>';
  // consumption
  // consumption is entered the day before, for the production day (the forecast is final then)
  const nextDel=d=>{let x=addDays(d,1);for(let i=0;i<7&&!DELIV().includes(U.dow(x));i++)x=addDays(x,1);return x};
  const usedOn=d=>moves.some(m=>m.kind==='used'&&m.date===d);
  let cDay=miss[0]||nextDel(t);for(let i=0;i<5&&!miss.length&&usedOn(cDay);i++)cDay=nextDel(cDay);
  // entries saved with the day they were typed instead of the production day → move them one production day later
  const early=[...new Set(moves.filter(m=>m.kind==='used'&&m.date>=addDays(t,-21)&&m.date<t).map(m=>m.date))].sort();
  const showFix=miss.includes(t)&&usedOn(addDays(t,-1))||miss.length&&early.length&&miss.every(d=>usedOn(addDays(d,-1))||d===t);
  h+='<h2 id="cons">1 · Needs for the production day'+(miss.length?' <span class="pill late">'+miss.length+' day'+(miss.length>1?'s':'')+' missing</span>':' <span class="pill done">up to date</span>')+'</h2>'+
    (miss.length?'<p style="margin-top:0">Missing: <b>'+miss.map(dayLabel).join(', ')+'</b></p>':'')+
    (showFix&&early.length?'<div class="card" style="border:2px solid #f59e0b;margin:8px 0"><b>Did you enter the consumption the day before, for the next production day?</b><div class="small" style="margin:4px 0 8px">Then it was saved with the wrong day. Move it to the production day: '+early.map(d=>dayLabel(d).split(' ')[0]+' '+dayLabel(d).split(' ')[1]+' → '+dayLabel(nextDel(d)).split(' ').slice(0,2).join(' ')).join(' · ')+'</div><button class="pri" id="cs_shift">Move to the production day</button></div>':'')+
    '<p class="small mute" style="margin:0 0 6px">The cups of each dressing the production day will use. Enter them the day before, as soon as the production forecast is final. Step 2 calculates what to make.</p>'+
    '<div class="form"><label>Production day<input type="date" id="cs_day" value="'+cDay+'"></label></div><label style="display:block;margin-top:10px">Cups needed – one dressing per line<textarea id="cs_txt" data-keep placeholder="118 Caesar dressing\n97 Peanut dressing">'+esc(keep.ctxt||'')+'</textarea></label>'+
    '<div class="row" style="margin-top:10px"><button class="pri" id="cs_save">Save needs</button><button id="cs_none">No dressings used this day</button></div><div id="cs_out" class="small mute"></div>';
  // 2 · what to make: needs saved in step 1 for the production day − stock before that day (+ extra)
  const futD=[...new Set(moves.filter(m=>m.kind==='used'&&m.date>t&&!m.name.startsWith('__')).map(m=>m.date))].sort();
  const D=(st.dpD&&st.dpD>t?st.dpD:null)||futD[0]||nextDel(t),before=addDays(D,-1);
  const P=st.dpP&&st.dpP<=D?st.dpP:(t<D?t:D);
  const bufP=st.dpBuf!=null?st.dpBuf:([4,5].includes(U.dow(P))?0:10);
  const need={};moves.filter(m=>m.kind==='used'&&m.date===D&&!m.name.startsWith('__')).forEach(m=>{need[m.name]=(need[m.name]||0)+(+m.qty)});
  // every dressing is listed (stock before the day); the ones with needs first
  const names=[...new Set([...Object.keys(need),...all])];
  const prowAll=names.map(n=>{const has=n in need,stock=stockCalc(moves,n,before),want=has?Math.ceil(need[n]*(1+bufP/100)):0,make=has?Math.max(0,want-stock):0;return {name:n,label:label[n]||n,has,need:need[n]||0,want,stock,make,lc:lastCountOf(moves,n,before)}})
    .sort((a,b)=>(b.has-a.has)||(b.make-a.make)||a.label.localeCompare(b.label));
  const prow=prowAll.filter(r=>r.has);
  dPlan=prow.length?{rows:prow,pd:P}:null;const nMake=prow.filter(r=>r.make>0).length;
  h+='<h2>2 · Dressings to make</h2><div class="card" style="border:2px solid var(--line)">'+
    '<div class="form" style="margin-bottom:6px"><label>For production on<input type="date" id="dp_D" value="'+D+'"></label><label>Make them on (prep day)<input type="date" id="dp_P" value="'+P+'"></label><label>Extra<select id="dp_buf"><option value="10"'+(bufP===10?' selected':'')+'>+10 %</option><option value="0"'+(bufP===0?' selected':'')+'>0 % (exact)</option></select></label></div>'+
    '<p style="margin:6px 0 10px;font-size:17px">'+(!prow.length?'<b>No needs saved for '+esc(dayLabel(D))+' yet</b> – paste them in step 1. Below: the stock each dressing will have before that day.':'<b>'+(nMake?nMake+' of '+prow.length+' dressings to make':'✓ Stock covers everything')+'</b> for '+esc(dayLabel(D))+'.')+'</p>'+
    '<div class="scroll"><table class="stack"><thead><tr><th>Dressing</th><th class="n">Needed '+esc(dayLabel(D).split(' ')[0])+'</th><th class="n">'+(bufP?'With +'+bufP+' %':'Exact')+'</th><th class="n">In stock before</th><th class="n">To make</th></tr></thead><tbody>'+
    prowAll.map(r=>'<tr'+(r.has?'':' style="opacity:.6"')+'><td data-l="Dressing"><b>'+esc(r.label)+'</b></td><td data-l="Needed" class="n">'+(r.has?fmtNum(r.need):'–')+'</td><td data-l="With extra" class="n">'+(r.has?fmtNum(r.want):'–')+'</td><td data-l="In stock before" class="n">'+(r.stock<0?'<b style="color:var(--red)">'+fmtNum(r.stock)+'</b>':fmtNum(r.stock))+(r.lc?'<div class="small mute">counted '+esc(dayLabel(r.lc).split(' ').slice(0,2).join(' '))+'</div>':'')+'</td><td data-l="To make" class="n">'+(!r.has?'<span class="mute">–</span>':'<b style="font-size:20px'+(r.make>0?';color:var(--red)':';color:var(--green)')+'">'+(r.make>0?fmtNum(r.make):'0 ✓')+'</b>')+'</td></tr>').join('')+'</tbody></table></div>'+
    (prow.length?'<p class="small mute" style="margin:8px 0">To make = needed'+(bufP?' + '+bufP+' %':'')+' − stock before '+esc(dayLabel(D))+' (stock already takes off the needs of the days before).</p>':'')+
    (nMake?'<button class="pri" id="dp_add" style="min-height:52px">Add '+nMake+' dressing tasks to '+esc(dayLabel(P))+'</button>':'')+'</div>';
  // 3 · stock
  h+='<h2>3 · Stock now</h2>'+(miss.length?'<p class="small" style="margin-top:0;color:var(--red)">Needs missing for '+miss.map(dayLabel).join(', ')+' – the stock may be too high.</p>':'')+(all.length?'<div class="scroll"><table class="stack"><thead><tr><th>Dressing</th><th class="n">In stock now</th><th>Last real count</th><th>Count now</th></tr></thead><tbody>'+
    all.map(n=>{const now=stockCalc(moves,n,t),lc=lastCount(n);const diff=lc&&lc.expected!=null?(+lc.qty)-(+lc.expected):null;
      return '<tr><td data-l="Dressing"><b>'+esc(label[n])+'</b></td><td data-l="In stock now" class="n"><b style="font-size:18px'+(now<0?';color:var(--red)':'')+'">'+fmtNum(now)+'</b></td>'+
      '<td data-l="Last real count">'+(lc?fmtNum(lc.qty)+' <span class="small mute">'+dayLabel(lc.date)+'</span>'+(diff!=null&&diff!==0?' <span class="pill '+(diff<0?'late':'done')+'" title="Counted minus expected">'+sign(diff)+'</span>':''):'<span class="mute">–</span>')+'</td>'+
      '<td data-l="Count now"><div class="btns"><input type="number" inputmode="numeric" min="0" step="1" data-cnt="'+esc(n)+'" placeholder="cups" style="width:86px" aria-label="Real count"><button data-cs="'+esc(n)+'">Set</button></div></td></tr>'}).join('')+'</tbody></table></div>'
    +'<p class="small mute">Stock = last real count + cups made (automatic when a dressing task is finished) − needs entered. The team can also count from their phones (“Count dressing stock”).</p>':'<div class="empty">No dressings yet. They appear when a dressing task is finished.</div>');
  // same dressing, two names → merge
  const dopt='<option value="">Choose…</option>'+all.map(n=>'<option value="'+esc(n)+'">'+esc(label[n])+'</option>').join('');
  h+='<h2>Same dressing, two names?</h2><p class="mute small" style="margin-top:0">“Peanut” and “Peanut dressing” are already the same. If two names are still the same dressing, merge them: stock, counts and history join, and new tasks with the old name go to the right stock.</p>'+
    '<div class="row"><select id="mg_f">'+dopt+'</select><span>into</span><select id="mg_i">'+dopt+'</select><button id="mg_go">Merge</button></div>';
  // history
  const hist=[...moves].filter(m=>m.kind!=='produced').reverse().slice(0,30);
  h+='<h2>Counts and consumption</h2>'+(hist.length?'<div class="scroll"><table class="stack"><thead><tr><th>Day</th><th>Dressing</th><th>What</th><th class="n">Cups</th><th class="n">Difference</th><th></th></tr></thead><tbody>'+hist.map(m=>{const df=m.kind==='count'&&m.expected!=null?(+m.qty)-(+m.expected):null;
    return '<tr><td data-l="Day">'+dayLabel(m.date)+'</td><td data-l="Dressing">'+(m.name==='__none__'?'<span class="mute">all</span>':esc(m.label||m.name))+'</td><td data-l="What">'+(m.kind==='count'?'Real count · '+esc(pName(m.created_by)||''):m.name==='__none__'?'No consumption':'Used')+'</td><td data-l="Cups" class="n">'+fmtNum(m.qty)+'</td><td data-l="Difference" class="n">'+(df!=null?'<span class="pill '+(df<0?'late':df>0?'done':'')+'">'+sign(df)+'</span> <span class="small mute">exp. '+fmtNum(m.expected)+'</span>':'')+'</td><td data-l=""><button data-dmv="'+m.id+'" aria-label="Delete">✕</button></td></tr>'}).join('')+'</tbody></table></div>':'<p class="mute">Nothing yet.</p>')+'</div>';
  main().innerHTML=h;
  // consumption actions
  if($('#cs_shift'))$('#cs_shift').onclick=async e=>{const b=e.target;if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure? Move '+early.length+' day'+(early.length>1?'s':'');return}b.disabled=true;
    try{const skip=[];for(const d of [...early].reverse())if(!await DB.moveUsedDate(d,nextDel(d)))skip.push(d);toast(skip.length?'Moved. Not moved (that day already had consumption): '+skip.map(dayLabel).join(', '):'Consumption moved to the production days.');st.missAt=0;renderDressings()}catch(x){err(x);renderDressings()}};
  const saveCons=async rows=>{const d=$('#cs_day').value;if(!d)return;try{await DB.setConsumption(d,rows);if(d>t){st.dpD=d;st.dpP=null;st.dpBuf=null}$('#cs_txt').value='';delete $('#cs_txt').dataset.dirty;toast('Needs saved for '+dayLabel(d)+'. See step 2.');st.missAt=0;renderDressings()}catch(e){err(e)}};
  $('#cs_save').onclick=()=>{const rows=parseNeeds($('#cs_txt').value);if(!rows.length){$('#cs_out').textContent='Write at least one line, e.g. 118 Caesar dressing';return}
    const unknown=rows.filter(r=>!label[r.name]).map(r=>r.label);if(unknown.length&&!$('#cs_save').dataset.sure){$('#cs_save').dataset.sure=1;$('#cs_out').innerHTML='<b style="color:var(--red)">Not known: '+esc(unknown.join(', '))+'</b> – check the spelling, or tap Save again to keep it.';return}
    saveCons(rows.map(r=>({date:$('#cs_day').value,name:r.name,label:r.label,kind:'used',qty:r.need})))};
  $('#cs_none').onclick=()=>saveCons([{date:$('#cs_day').value,name:'__none__',label:'none',kind:'used',qty:0}]);
  // plan actions
  $('#dp_D').onchange=e=>{st.dpD=e.target.value;st.dpP=null;st.dpBuf=null;renderDressings()};
  $('#dp_P').onchange=e=>{st.dpP=e.target.value;st.dpBuf=null;renderDressings()};
  $('#dp_buf').onchange=e=>{st.dpBuf=+e.target.value;renderDressings()};
  if($('#dp_add'))$('#dp_add').onclick=savePlan;
  main().querySelectorAll('[data-cs]').forEach(b=>b.onclick=async()=>{const n=b.dataset.cs,inp=main().querySelector('[data-cnt="'+CSS.escape(n)+'"]'),v=parseFloat(inp.value);if(!(v>=0)){inp.focus();return}
    try{const exp=await DB.countDressing(label[n]||n,v,t);toast('Stock set: '+(label[n]||n)+' = '+fmtNum(v)+' cups (expected '+fmtNum(exp)+')');renderDressings()}catch(e){err(e)}});
  const merge=async(f,i,b)=>{if(!f||!i||f===i){toast('Choose two different dressings.');return}if(!b.dataset.sure){b.dataset.sure=1;const o=b.textContent;b.textContent='Sure? '+label[f]+' becomes '+label[i];setTimeout(()=>{b.textContent=o;delete b.dataset.sure},4000);return}
    try{await DB.mergeDressing(f,i);toast(label[f]+' merged into '+label[i]+'.');renderDressings()}catch(e){err(/merge_dressing/.test(e.message||'')?new Error('Run 10_dressing_names.sql in Supabase first.'):e)}};
  main().querySelectorAll('[data-mg]').forEach(b=>b.onclick=()=>{const [f,i]=b.dataset.mg.split('|');merge(f,i,b)});
  if($('#mgAll'))$('#mgAll').onclick=async()=>{const b=$('#mgAll');if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure? Join all '+sugg.length;return}b.disabled=true;
    try{for(const [f,i] of sugg)await DB.mergeDressing(f,i);toast(sugg.length+' dressings joined. Now do a real count of them.');renderDressings()}catch(e){err(e);renderDressings()}};
  $('#mg_go').onclick=e=>merge($('#mg_f').value,$('#mg_i').value,e.target);
  main().querySelectorAll('[data-dmv]').forEach(b=>b.onclick=async()=>{if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure?';setTimeout(()=>{b.textContent='✕';delete b.dataset.sure},3000);return}try{await DB.deleteMove(b.dataset.dmv);st.missAt=0;renderDressings()}catch(e){err(e)}})}
async function savePlan(){if(!dPlan)return;const {rows,pd}=dPlan;
  try{const ts=await DB.tasks(pd);let base=Math.max(0,...ts.map(x=>x.sort||0));const ins=rows.filter(r=>r.make>0).map(r=>({date:pd,sort:++base,item:r.label,qty:r.make,unit:'cups',action:'dressing'}));
    for(const r of rows)if(!isDress(r.name)){st.dress.push(r.name);DB.setDressingName(r.label,true).catch(console.warn)}
    if(ins.length){const nw=await DB.insertTasks(ins);DB.notify({kind:'tasks',mode:'new',task_ids:nw.map(x=>x.id)})}
    toast(ins.length?ins.length+' dressing task'+(ins.length>1?'s':'')+' added to '+dayLabel(pd)+' – assign them on the Today board.':'Nothing to produce – stock covers it.');
    dPlan=null;renderDressings()}catch(e){err(e)}}

/* ---------------- dressing count (everyone) ---------------- */
async function renderCount(){main().innerHTML='<div class="band"><p class="mute">Loading…</p></div>';let labels=[],done={};try{labels=await DB.dressingLabels();st.dAlias=await DB.dressingAliases().catch(()=>({}));try{for(const c of await DB.countedToday())done[c.name]=c}catch(e){}}catch(e){main().innerHTML='<div class="band"><div class="empty">Could not load the dressings: '+esc(e.message)+'</div></div>';return}
  st.counted=st.counted||[];
  main().innerHTML='<div class="band"><h1>Count dressing stock</h1><p class="mute" style="margin-top:0">Count the full cups in the fridge, choose the dressing, write the number, Save. One dressing at a time.</p>'+
    '<div class="form" style="grid-template-columns:1fr"><label>Dressing<select id="ct_n"><option value="">Choose…</option>'+labels.map(l=>'<option value="'+esc(l.label)+'">'+esc(l.label)+'</option>').join('')+'<option value="__other">Other (not in the list)…</option></select></label>'+
    '<label id="ct_ow" hidden>Name of the dressing<input id="ct_o" placeholder="e.g. Teriyaki ponzu paper"></label>'+
    '<label>Full cups<input id="ct_q" type="number" inputmode="numeric" min="0" step="1" style="font-size:28px;min-height:64px;font-weight:800"></label></div>'+
    '<div id="ct_prev" class="card" style="margin:12px 0 0" hidden></div><div class="row" style="margin-top:12px" id="ct_btns"><button class="pri" id="ct_s" style="flex:1;min-height:60px;font-size:18px">Save count</button></div><p id="ct_m" class="small" role="status"></p>'+
    (st.counted.length?'<h2>Saved now</h2>'+st.counted.map(c=>'<div class="card" style="margin:6px 0">✓ <b>'+esc(c.l)+'</b> – '+fmtNum(c.q)+' cups <span class="mute small">'+c.at+'</span></div>').join(''):'')+'</div>';
  const prevOf=()=>{let n=$('#ct_n').value;if(n==='__other')n=$('#ct_o').value.trim();return n?done[dKey(n)]:null};
  const showPrev=()=>{const p=prevOf();$('#ct_prev').hidden=!p;$('#ct_btns').innerHTML=p?'<button class="pri" id="ct_add" style="flex:1;min-height:60px;font-size:16px">➕ Add to '+fmtNum(p.qty)+'<br><span class="small">another fridge / shelf</span></button><button id="ct_s" style="flex:1;min-height:60px;font-size:16px">Replace '+fmtNum(p.qty)+'<br><span class="small">new full count</span></button>':'<button class="pri" id="ct_s" style="flex:1;min-height:60px;font-size:18px">Save count</button>';
    if(p)$('#ct_prev').innerHTML='Already counted today: <b>'+fmtNum(p.qty)+' cups</b> at '+hm(p.at)+'.<br>Counting another place? Tap <b>Add</b>. Counting everything again? Tap <b>Replace</b>.';bindSave()};
  $('#ct_n').onchange=e=>{$('#ct_ow').hidden=e.target.value!=='__other';showPrev();if(e.target.value)$('#ct_q').focus()};$('#ct_o').oninput=showPrev;
  const save=async add=>{let n=$('#ct_n').value;if(n==='__other')n=$('#ct_o').value.trim();const q=parseFloat($('#ct_q').value);
    if(!n){$('#ct_m').textContent='Choose a dressing first.';return}if(!(q>=0)){$('#ct_m').textContent='Write the number of cups.';$('#ct_q').focus();return}
    const p=prevOf(),tot=add&&p?(+p.qty)+q:q;$('#ct_btns').querySelectorAll('button').forEach(b=>b.disabled=true);
    try{await DB.countDressing(n,q,today(),add);st.counted.unshift({l:n,q:tot,at:hm(Date.now())});toast(add&&p?'Added: '+n+' – now '+fmtNum(tot)+' cups':'Saved: '+n+' – '+fmtNum(q)+' cups');renderCount()}catch(e){err(e);$('#ct_btns').querySelectorAll('button').forEach(b=>b.disabled=false)}};
  const bindSave=()=>{$('#ct_s').onclick=()=>save(false);if($('#ct_add'))$('#ct_add').onclick=()=>save(true)};bindSave()}

/* ---------------- report: planned vs done (inventory) ---------------- */
async function renderReport(d,base){main().innerHTML='<div class="band"><p class="mute">Loading report…</p></div>';
  let ts=[];try{ts=await DB.tasks(d)}catch(e){main().innerHTML='<div class="band"><div class="empty">Could not load: '+esc(e.message)+'</div></div>';return}
  // section filter: Daily lunch (normal prep) or Catering (with the company)
  ts=ts.filter(x=>x.area!=='cleaning');
  const sec=st.repArea||'all',isCat=x=>(x.area||'prep')==='catering',comp=x=>isCat(x)?String(x.note||'').replace(/^Catering:\s*/,'').trim():'';
  const cnt={all:ts.length,prep:ts.filter(x=>!isCat(x)).length,catering:ts.filter(isCat).length};
  ts=ts.filter(x=>sec==='all'||(sec==='catering')===isCat(x));
  const g={};for(const x of ts){const a=act(x),u=a==='dressing'?'cups':(x.unit||'');const item=isCat(x)?x.item.trim().replace(new RegExp('\\s*\\('+comp(x).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\)$'),''):x.item.trim();
    const k=(isCat(x)?'c|'+comp(x)+'|':'p|')+item.toLowerCase()+'|'+u+'|'+a;
    const r=g[k]||(g[k]={item,section:isCat(x)?'Catering':'Daily lunch',company:comp(x),type:ACT[a],unit:u,plan:0,done:0,n:0,nd:0});r.plan+=+x.qty||0;r.n++;if(x.status==='done'){r.done+=+(x.done_qty??x.qty)||0;r.nd++}}
  const rows=Object.values(g).sort((a,b)=>a.section.localeCompare(b.section)*-1||a.company.localeCompare(b.company)||a.item.localeCompare(b.item));const t=today();
  const nf=v=>(Math.round((+v||0)*100)/100).toLocaleString(navigator.language||'en');
  let h='<div class="band"><div class="dayer"><button data-rd="'+addDays(d,-1)+'" aria-label="Previous day">‹</button><b>'+(d===t?'Today · ':'')+dayLabel(d)+'</b><button data-rd="'+addDays(d,1)+'" aria-label="Next day">›</button></div>'+
    '<div class="row between"><h1>Prep report</h1><button class="pri" id="repCsv">⬇ Download for Excel</button></div><div class="row" style="gap:6px;margin:4px 0 10px">'+[['all','All'],['prep','🍱 Daily lunch'],['catering','🍽 Catering']].map(([k,l])=>'<button data-rsec="'+k+'"'+(k===sec?' class="pri"':'')+'>'+l+' <span class="badge">'+cnt[k]+'</span></button>').join('')+'</div><p class="mute small" style="margin-top:0">Planned = what was asked. Done = what the team really made (as entered when they finished). Updated '+hm(Date.now())+'.</p>';
  if(!rows.length)h+='<div class="empty">No prep for this day.</div>';
  else h+='<div class="scroll"><table class="stack"><thead><tr><th>Product</th>'+(sec==='prep'?'':'<th>For</th>')+'<th>Type</th><th class="n">Planned</th><th class="n">Done</th><th class="n">Difference</th><th>Status</th></tr></thead><tbody>'+rows.map(r=>{const df=r.nd?r.done-r.plan:null;
    return '<tr><td data-l="Product"><b>'+esc(r.item)+'</b></td>'+(sec==='prep'?'':'<td data-l="For">'+(r.section==='Catering'?'🍽 '+esc(r.company||'Catering'):'<span class="mute">Daily lunch</span>')+'</td>')+'<td data-l="Type">'+esc(r.type)+'</td><td data-l="Planned" class="n">'+(r.type==='Task'?'':nf(r.plan)+' '+esc(r.unit))+'</td><td data-l="Done" class="n">'+(r.nd&&r.type!=='Task'?'<b>'+nf(r.done)+' '+esc(r.unit)+'</b>':'')+'</td><td data-l="Difference" class="n">'+(df!=null&&df!==0&&r.type!=='Task'?'<span class="pill '+(df<0?'late':'done')+'">'+(df>0?'+':'−')+nf(Math.abs(df))+'</span>':'')+'</td><td data-l="Status"><span class="pill '+(r.nd===r.n?'done':r.nd?'paused':'')+'">'+(r.nd===r.n?'Done':r.nd?r.nd+'/'+r.n+' done':'Not done')+'</span></td></tr>'}).join('')+'</tbody></table></div>';
  main().innerHTML=h+'</div>';
  main().querySelectorAll('[data-rd]').forEach(b=>b.onclick=()=>go(base+b.dataset.rd));
  main().querySelectorAll('[data-rsec]').forEach(b=>b.onclick=()=>{st.repArea=b.dataset.rsec;renderReport(d,base)});
  if($('#repCsv'))$('#repCsv').onclick=()=>{const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    const L=['sep=;',['Date','Section','Company','Product','Type','Unit','Planned','Done','Difference','Status'].join(';')].concat(rows.map(r=>[d,r.section,r.company,r.item,r.type,r.unit,r.type==='Task'?'':nf(r.plan),r.nd&&r.type!=='Task'?nf(r.done):'',r.nd&&r.type!=='Task'?nf(r.done-r.plan):'',r.nd===r.n?'Done':r.nd?r.nd+'/'+r.n+' done':'Not done'].map(q).join(';')));
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+L.join('\r\n')],{type:'text/csv'}));a.download='prep-report-'+(sec==='prep'?'daily-lunch-':sec==='catering'?'catering-':'')+d+'.csv';document.body.appendChild(a);a.click();a.remove()}}

/* ---------------- week ---------------- */
async function renderWeek(start){const t=today();if(!start){const d=new Date(t+'T12:00:00');d.setDate(d.getDate()-((d.getDay()+6)%7));start=U.ymd(d)}
  const days=[...Array(7)].map((_,i)=>addDays(start,i));main().innerHTML='<div class="band"><p class="mute">Loading week…</p></div>';
  let ts=[];try{ts=await DB.tasksRange(days[0],days[6])}catch(e){main().innerHTML='<div class="band"><div class="empty">Could not load: '+esc(e.message)+'</div></div>';return}
  const cell=arr=>{if(!arr.length)return'<span class="mute">–</span>';const dn=arr.filter(x=>x.status==='done').length,past=arr[0].date<t,miss=arr.length-dn;return past&&miss?'<span class="cell-miss" title="'+miss+' missed">'+dn+'/'+arr.length+'</span>':dn+'/'+arr.length};
  const rows=activePeople().map(p=>({name:p.name,f:x=>(x.worker||x.assignee)===p.id})).concat([{name:'Open to anyone',f:x=>!x.worker&&!x.assignee}]);
  let h='<div class="band"><div class="dayer"><button data-wk="'+addDays(start,-7)+'" aria-label="Previous week">‹</button><b>Week of '+dayLabel(start)+'</b><button data-wk="'+addDays(start,7)+'" aria-label="Next week">›</button></div><div class="row between"><h1>Week check</h1><button id="csvBtn">⬇ Download CSV</button></div><p class="mute small" style="margin-top:0">Done / total tasks per day. <span class=\"cell-miss\">Red</span> = something was not done on a past day.</p>';
  h+='<div class="scroll"><table class="grid-week"><thead><tr><th></th>'+days.map(d=>'<th>'+U.DOW[U.dow(d)]+'<br><span class="small">'+d.slice(8)+'.'+d.slice(5,7)+'</span></th>').join('')+'</tr></thead><tbody>'+
    rows.map(r=>{const any=ts.some(r.f);return any?'<tr><td><b>'+esc(r.name)+'</b></td>'+days.map(d=>'<td>'+cell(ts.filter(x=>x.date===d&&r.f(x)))+'</td>').join('')+'</tr>':''}).join('')+
    '<tr><td><b>All</b></td>'+days.map(d=>'<td><b>'+cell(ts.filter(x=>x.date===d))+'</b></td>').join('')+'</tr>'+
    '<tr><td>Late</td>'+days.map(d=>{const n=ts.filter(x=>x.date===d&&['late','donelate'].includes(timing(x))).length;return '<td>'+(n?'<span class="cell-miss">'+n+'</span>':'<span class="mute">0</span>')+'</td>'}).join('')+'</tr></tbody></table></div>';
  if(!ts.length)h+='<div class="empty">No tasks this week.</div>';
  main().innerHTML=h+'</div>';
  main().querySelectorAll('[data-wk]').forEach(b=>b.onclick=()=>go('#/admin/week/'+b.dataset.wk));
  $('#csvBtn').onclick=()=>{const head=['date','task','type','quantity','unit','assigned','done_by','done_with','with_status','status','ready_by','finished','late','minutes','done_qty','urgent','manager_note','operator_note'];
    const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    const lines=[head.join(',')].concat(ts.map(x=>[x.date,x.item,ACT[act(x)],x.qty,x.unit,pName(x.assignee),pName(x.worker),pName(x.partner),x.partner_status,x.status,x.ready_by,x.finished_at?x.finished_at.slice(0,16).replace('T',' '):'',['late','donelate'].includes(timing(x))?'yes':'',x.minutes,x.done_qty,x.urgent?'yes':'',x.note,x.op_note].map(q).join(',')));
    const blob=new Blob(['﻿'+lines.join('\n')],{type:'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='prep-week-'+days[0]+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}}

/* ---------------- repeating ---------------- */
async function renderRepeat(){let rs=[];try{rs=await DB.recurring()}catch(e){return err(e)}
  const dl=d=>{const s=[...d].sort().join(',');return s==='0,1,2,3,4,5,6'?'Daily':s===[...C.PREP_DAYS].sort().join(',')?'Prep days':s==='1,2,3,4,5'?'Mon–Fri':[1,2,3,4,5,6,0].filter(i=>d.includes(i)).map(i=>U.DOW[i]).join(' + ')||'No days'};
  main().innerHTML='<div class="band"><div class="row between"><h1>Repeating tasks</h1><button class="pri" id="newR">+ New repeating task</button></div><p class="mute" style="margin-top:0">Cleaning, checks and prep that come back on the same days. They are added to each matching day automatically (from today on). One-off tasks for a specific day and person: use <b>+ New task</b> on the Today board.</p>'+
   (rs.length?'<div class="scroll"><table class="stack"><thead><tr><th>Task</th><th>Days</th><th class="n">Qty</th><th>Person</th><th>Ready by</th><th></th></tr></thead><tbody>'+rs.map(r=>'<tr'+(r.active?'':' style="opacity:.5"')+'><td data-l="Task">'+tag(r)+'<b>'+esc(r.item)+'</b>'+(r.urgent?' <span class="pill urgent">Urgent</span>':'')+(r.active?'':' <span class="pill">Paused</span>')+'</td><td data-l="Days">'+dl(r.days||[])+'</td><td data-l="Qty" class="n">'+(act(r)==='task'?'':fmtNum(r.qty)+' '+esc(r.unit||''))+'</td><td data-l="Person">'+esc(pName(r.assignee)||'Anyone')+'</td><td data-l="Ready by">'+esc(r.ready_by||'')+'</td><td data-l=""><div class="btns"><button data-er="'+r.id+'">Edit</button><button data-dr="'+r.id+'" aria-label="Delete">✕</button></div></td></tr>').join('')+'</tbody></table></div>':'<div class="empty">No repeating tasks yet.</div>')+'</div>';
  $('#newR').onclick=()=>taskDialog(null,true);
  main().querySelectorAll('[data-er]').forEach(b=>b.onclick=()=>taskDialog(rs.find(r=>r.id===b.dataset.er),true));
  main().querySelectorAll('[data-dr]').forEach(b=>b.onclick=async()=>{if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure?';setTimeout(()=>{b.textContent='✕';delete b.dataset.sure},3000);return}try{await DB.deleteRecurring(b.dataset.dr);toast('Repeating task removed. Tasks already on the list stay.');renderRepeat()}catch(e){err(e)}})}

/* ---------------- messages ---------------- */
function renderMsgs(){const t=today();
  main().innerHTML='<div class="band"><h1>Team messages</h1><p class="mute" style="margin-top:0">Shown at the top of everyone’s screen until the date you pick.</p><textarea id="mb" data-keep placeholder="E.g. New menu starts Friday – check the new labels."></textarea><div class="row" style="margin-top:8px"><label class="row">Show until <input type="date" id="mu" value="'+addDays(t,2)+'"></label><button class="pri" id="ms">Post message</button></div>'+
   '<h2>Messages</h2>'+(st.msgs.length?st.msgs.map(m=>'<div class="card msg"><div class="row between"><span class="small mute">'+dayLabel(m.created_at.slice(0,10))+' · until '+(m.show_until?dayLabel(m.show_until):'–')+(m.show_until&&m.show_until<t?' · <b>ended</b>':'')+'</span><button data-dm="'+m.id+'" aria-label="Delete message">✕</button></div>'+esc(m.body).replace(/\n/g,'<br>')+'</div>').join(''):'<div class="empty">No messages.</div>')+'</div>';
  $('#ms').onclick=async()=>{const v=$('#mb').value.trim();if(!v)return;try{await DB.addMessage(v,$('#mu').value||null);DB.notify({kind:'message',text:v});$('#mb').value='';delete $('#mb').dataset.dirty;toast('Message posted.');await refresh()}catch(e){err(e)}};
  main().querySelectorAll('[data-dm]').forEach(b=>b.onclick=async()=>{try{await DB.deleteMessage(b.dataset.dm);await refresh()}catch(e){err(e)}})}

/* ---------------- people ---------------- */
function renderPeople(){const ps=[...st.people].sort((a,b)=>(a.active-b.active)||a.name.localeCompare(b.name));
  main().innerHTML='<div class="band"><h1>People</h1><p class="mute" style="margin-top:0">New accounts start <b>inactive</b> and see nothing until you activate them. '+(DB.mode==='demo'?'In the live app you add people in Supabase (Authentication → Users → Add user, any email works).':'To add someone: Supabase → Authentication → Users → <b>Add user</b> (any email, tick Auto confirm), then activate them here.')+'</p>'+
   (DB.mode==='demo'?'<div class="row"><input id="nn" placeholder="Name" data-keep><input id="ne" placeholder="Email" data-keep><button id="na">Add demo person</button></div>':'')+
   '<div class="scroll"><table class="stack"><thead><tr><th>Name</th><th>Initials</th><th>Email</th><th>Active</th><th>Admin</th><th>Report</th><th>Cooking</th><th></th></tr></thead><tbody>'+
   ps.map(p=>'<tr><td data-l="Name"><input id="pn_'+p.id+'" data-keep value="'+esc(p.name)+'" aria-label="Name"></td><td data-l="Initials"><input id="pi_'+p.id+'" data-keep value="'+esc(p.initials||'')+'" style="width:70px" aria-label="Initials"></td><td data-l="Email" class="small">'+esc(p.email||'')+'</td>'+
     '<td data-l="Active"><label class="chk"><input type="checkbox" data-pa="'+p.id+'"'+(p.active?' checked':'')+(p.id===st.me.id?' disabled':'')+'> '+(p.active?'Active':'<b style="color:var(--red)">Inactive</b>')+'</label></td>'+
     '<td data-l="Admin"><label class="chk"><input type="checkbox" data-pad="'+p.id+'"'+(p.is_admin?' checked':'')+(p.id===st.me.id?' disabled':'')+'> Admin</label></td><td data-l="Report"><label class="chk" title="Can see and download the whole prep (planned and done), cannot change anything"><input type="checkbox" data-prep="'+p.id+'"'+(p.can_report?' checked':'')+'> Report</label></td><td data-l="Cooking"><label class="chk" title="Can open and tick the Cooking section"><input type="checkbox" data-pck="'+p.id+'"'+(p.can_cook?' checked':'')+'> 🔥 Cooking</label></td><td data-l=""><button data-ps="'+p.id+'">Save</button></td></tr>').join('')+'</tbody></table></div></div>';
  const save=async(id,patch)=>{try{await DB.updateProfile(id,patch);toast('Saved.');await refresh()}catch(e){err(e)}};
  main().querySelectorAll('[data-pa]').forEach(c=>c.onchange=()=>save(c.dataset.pa,{active:c.checked}));
  main().querySelectorAll('[data-pad]').forEach(c=>c.onchange=()=>save(c.dataset.pad,{is_admin:c.checked}));
  main().querySelectorAll('[data-prep]').forEach(c=>c.onchange=()=>save(c.dataset.prep,{can_report:c.checked}));
  main().querySelectorAll('[data-pck]').forEach(c=>c.onchange=()=>save(c.dataset.pck,{can_cook:c.checked}));
  main().querySelectorAll('[data-ps]').forEach(b=>b.onclick=()=>{const id=b.dataset.ps;['pn_','pi_'].forEach(k=>{const el=$('#'+k+id);if(el)delete el.dataset.dirty});save(id,{name:$('#pn_'+id).value.trim(),initials:$('#pi_'+id).value.trim().toUpperCase()})});
  if($('#na'))$('#na').onclick=async()=>{const n=$('#nn').value.trim();if(!n)return;await DB.addDemoProfile(n,$('#ne').value.trim()||n.toLowerCase().replace(/\s+/g,'.')+'@example.com');['nn','ne'].forEach(i=>{$('#'+i).value='';delete $('#'+i).dataset.dirty});await refresh()}}

/* ---------------- times (admin only) ---------------- */
let statRows=[];
async function renderStats(){main().innerHTML='<div class="band"><h1>Who takes how long</h1><p class="mute" style="margin-top:0">Minutes per unit for each finished task, by person. Lower is faster. Paused time is not counted. Only admins can see this page.</p><div class="row"><select id="range"><option value="7">Last 7 days</option><option value="30" selected>Last 30 days</option><option value="90">Last 90 days</option></select><input id="q" placeholder="Filter task (e.g. pepper)" style="flex:1;max-width:300px"><button id="csv2">⬇ CSV</button></div><div id="statOut" style="margin-top:14px"><p class="mute">Loading…</p></div></div>';
  const load=async()=>{const days=+$('#range').value;let ts=[];try{ts=await DB.tasksRange(addDays(today(),-days),today())}catch(e){$('#statOut').innerHTML='<div class="empty">'+esc(e.message)+'</div>';return}
    const g={};for(const t of ts){if(t.status!=='done'||!(+t.done_qty>0)||!(t.minutes>0)||act(t)==='task')continue;const a=act(t);const k=t.item.trim().toLowerCase()+'|'+t.unit+'|'+a;const it=g[k]||(g[k]={item:t.item.trim(),unit:t.unit,a,by:{},q:0,m:0,n:0});
      const who=[t.worker];if(t.partner&&t.partner_status==='accepted')who.push(t.partner);
      for(const w of who){const p=it.by[w]||(it.by[w]={q:0,m:0,n:0});p.q+=+t.done_qty;p.m+=t.minutes;p.n++}it.q+=+t.done_qty;it.m+=t.minutes;it.n++}
    statRows=Object.values(g).sort((a,b)=>b.n-a.n);draw()};
  const draw=()=>{const q=$('#q').value.trim().toLowerCase();const rows=statRows.filter(r=>!q||r.item.toLowerCase().includes(q));
    if(!rows.length){$('#statOut').innerHTML='<div class="empty">No finished tasks in this range yet.</div>';return}
    $('#statOut').innerHTML=rows.map(r=>{const avg=r.m/r.q;const ppl=Object.entries(r.by).map(([w,p])=>({w,r:p.m/p.q,...p})).sort((a,b)=>a.r-b.r);const max=Math.max(...ppl.map(p=>p.r),avg);
      return '<h2>'+tag({action:r.a})+esc(r.item)+' <span class="mute small">team avg '+fmtNum(avg)+' min/'+esc(r.unit)+' · '+r.n+' runs</span></h2><table class="stack"><thead><tr><th>Person</th><th class="n">min/'+esc(r.unit)+'</th><th style="width:40%">vs team</th><th class="n">Total</th><th class="n">Runs</th></tr></thead><tbody>'+
      ppl.map((p,i)=>'<tr><td data-l="Person"><b>'+esc(pName(p.w)||'Unknown')+'</b>'+(i===0&&ppl.length>1?' <span class="pill done">fastest</span>':'')+'</td><td data-l="min/unit" class="n"><b>'+fmtNum(p.r)+'</b></td><td data-l="vs team"><div class="bar" style="height:10px"><span style="width:'+p.r/max*100+'%;background:'+(p.r<=avg?'var(--green)':'var(--amber)')+'"></span></div></td><td data-l="Total" class="n">'+fmtNum(p.q)+' '+esc(r.unit)+' in '+fmtNum(p.m)+' min</td><td data-l="Runs" class="n">'+p.n+'</td></tr>').join('')+'</tbody></table>'}).join('')};
  $('#range').onchange=load;$('#q').oninput=draw;
  $('#csv2').onclick=()=>{const L=['task,type,unit,person,quantity,minutes,min_per_unit,runs'];for(const r of statRows)for(const [w,p] of Object.entries(r.by))L.push([r.item,ACT[r.a],r.unit,pName(w),p.q,Math.round(p.m*10)/10,Math.round(p.m/p.q*100)/100,p.n].map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(','));
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+L.join('\n')],{type:'text/csv'}));a.download='prep-times.csv';document.body.appendChild(a);a.click();a.remove()};
  load()}

/* ---------------- QR ---------------- */
function renderQR(){const url=location.href.split('#')[0];
  main().innerHTML='<div class="band"><div class="qrbox"><h1>'+esc(C.KITCHEN_NAME)+' – Prep</h1><p style="font-size:20px;margin:0">Scan to open your prep list</p><div id="qr"></div><p class="small mute" style="word-break:break-all">'+esc(url)+'</p><button class="pri noprint" id="pr">🖨 Print</button><p class="small mute noprint">Print it and stick it in the kitchen. On the phone: open the link, then “Add to Home Screen”.</p></div></div>';
  $('#pr').onclick=()=>print();
  const draw=()=>{try{new window.QRCode($('#qr'),{text:url,width:260,height:260,correctLevel:window.QRCode.CorrectLevel.M})}catch(e){$('#qr').textContent='QR could not be drawn: '+e.message}};
  if(window.QRCode)draw();else{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';s.onload=draw;s.onerror=()=>{$('#qr').textContent='QR library could not load – check the internet.'};document.head.appendChild(s)}}

/* ---------------- timers ---------------- */
setInterval(()=>{document.querySelectorAll('[data-clock]').forEach(c=>{const t=st.tasks.find(x=>x.id===c.dataset.clock);if(t)c.textContent=fmtDur(elapsed(t))})},1000);
setInterval(()=>{if(!st.me||!st.me.active)return;const r=route();
  // new work day: jump the home screen to today
  if((r.name==='home')&&st.loadedDay&&st.loadedDay!==today()){render();return}
  // reminders
  if(st.loadedDay!==today())return;
  for(const t of st.tasks){if(t.status==='done'||!(mine(t)||open(t)))continue;const s=timing(t);if(s!=='soon'&&s!=='late')continue;const k=t.id+s;if(st.notified.has(k))continue;st.notified.add(k);
    const msg=(s==='late'?'Late: ':'Soon: ')+t.item+' – ready by '+t.ready_by;
    try{if('Notification' in window&&Notification.permission==='granted'&&document.visibilityState!=='visible')new Notification('Kitchen Operations',{body:msg,tag:k})}catch(e){}
    if(r.name==='home')render()}},30000);

/* ---------------- online / offline ---------------- */
function net(){if(!navigator.onLine)banner('⚠ No internet – ticks can’t be saved until the connection is back.','off');else if($('#note').classList.contains('off'))banner('')}
addEventListener('online',()=>{net();if(st.loadedDay)refresh()});addEventListener('offline',net);

/* ---------------- start ---------------- */
(async()=>{try{await DB.init();st.me=await DB.session()}catch(e){banner('Could not start: '+e.message,'warn')}
  net();
  render();
  if('serviceWorker' in navigator&&location.protocol==='https:'&&DB.mode==='live')navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
function catering(r,tries){if(!(C.FEATURES&&C.FEATURES.catering)){main().innerHTML='<div class="band"><div class="empty">Catering is switched off.</div></div>';return}
  if(!window.PrepCatering){if((tries||0)<40){main().innerHTML='<div class="band"><p class="mute">Loading catering…</p></div>';setTimeout(()=>{if(location.hash.includes('catering')||location.hash.includes('recipe')||location.hash.includes('cevent')||location.hash.startsWith('#/print'))catering(route(),(tries||0)+1)},250);return}
    main().innerHTML='<div class="band"><div class="empty">Catering could not load. Check the internet and refresh.</div></div>';return}
  try{return window.PrepCatering.render(r)}catch(e){console.error(e);main().innerHTML='<div class="band"><div class="empty">Catering could not open: '+esc(e.message)+'</div></div>'}}
function cooking(r,tries){if(!window.PrepCooking){if((tries||0)<40){main().innerHTML='<div class="band"><p class="mute">Loading cooking…</p></div>';setTimeout(()=>{if(location.hash.includes('cooking'))cooking(route(),(tries||0)+1)},250);return}
    main().innerHTML='<div class="band"><div class="empty">Cooking could not load. Check the internet and refresh.</div></div>';return}
  try{return window.PrepCooking.render(r)}catch(e){console.error(e);main().innerHTML='<div class="band"><div class="empty">Cooking could not open: '+esc(e.message)+'</div></div>'}}
// manager: cooking alert (missing items / tray under 75 °C) wherever the screen has a slot for it
new MutationObserver(()=>{const el=document.querySelector('#cookAlert:not([data-on])');if(el&&window.PrepCooking){el.dataset.on=1;const c=st.cookAlertHtml;if(c)el.innerHTML=c;
  if(!st.cookAlertAt||Date.now()-st.cookAlertAt>60000){st.cookAlertAt=Date.now();window.PrepCooking.alertInto(el).then(()=>{st.cookAlertHtml=el.innerHTML})}}}).observe(document.getElementById('main')||document.body,{childList:true,subtree:true});
window.PrepApp={state:st,parseLine};
window.PrepCore={route,st,DB,C,U,esc,fmtNum,hm,dayLabel,addDays,today,go,render,refresh,toast,err,banner,isAdmin,activePeople,pName,main,$,compress,act,ACT};
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-rcp]');if(!b)return;e.preventDefault();e.stopPropagation();const t=st.tasks.find(x=>x.id===b.dataset.rcp);if(t&&window.PrepCatering)window.PrepCatering.openFor(t)},true);
})();

