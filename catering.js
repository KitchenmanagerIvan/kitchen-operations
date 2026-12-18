// Kitchen Operations – CATERING module: recipes (pasted from Apicbase), caterings per company
// with deadline + offer, catering prep tasks, printable A4 recipe sheets.
// Own file on purpose: if anything here fails, the prep part of the app keeps working.
(function(){
const K=window.PrepCore;if(!K)return;
const {DB,esc,fmtNum,dayLabel,addDays,today,go,toast,err,isAdmin,main,$,compress}=K;
// the team list is not loaded yet when the app is opened straight on a catering page → load it here
async function team(){if(!K.st.people||!K.st.people.length){try{K.st.people=await DB.profiles()}catch(e){}}return (K.st.people||[]).filter(p=>p.active).sort((a,b)=>(a.name||'').localeCompare(b.name||''))}
const ALLERGENS=['Gluten','Crustaceans','Egg','Fish','Peanuts','Soy','Milk or lactose','Nuts','Celery','Mustard','Sesame','Sulphites','Lupin','Molluscs'];
const UNIT=/^(kg|g|gr|ml|l|cl|pcs|pc|stk|st|x)$/i;
const num=v=>{const n=parseFloat(String(v??'').replace(',','.'));return isNaN(n)?0:n};
const fmt=(n,d)=>(Math.round(n*10**d)/10**d).toLocaleString('en');
function amount(q,unit){unit=(unit||'').toLowerCase();
  if((unit==='g'||unit==='gr')&&q>=1000)return fmt(q/1000,2)+' kg';
  if(unit==='ml'&&q>=1000)return fmt(q/1000,2)+' l';
  return fmt(q,['g','gr','ml'].includes(unit)?0:2)+' '+unit}
const when=e=>dayLabel(e.date)+(e.ready_time?' · '+e.ready_time:'');

/* Paste from Apicbase. Handles:
   [Name](link) / code line / "80 g  80 g  0% (2%)"  and simple lines "Basil 2 g", "2 g Basil", "Name — 50 g". */
function parseIngredients(txt){
  const lines=String(txt||'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').split(/\r?\n/).map(l=>l.replace(/ /g,' ').trim()).filter(Boolean);
  const out=[];let pend=[];
  const qty=/^([\d.,]+)\s*([a-zA-Z]+)?(?:\s+([\d.,]+)\s*([a-zA-Z]+)?)?(?:\s+[\d.,]+\s*%.*)?$/;
  for(const l of lines){
    if(/(cant\.?\s*neta|cant\.?\s*bruta|merma|ingredientes y recetas|net qty|gross qty)/i.test(l))continue;
    const flat=l.split(/\t+/).map(x=>x.trim()).filter(Boolean).join(' ');
    const m=flat.match(qty);
    if(m&&(!m[2]||UNIT.test(m[2]))&&pend.length){const net=num(m[1]);out.push({name:pend[0],code:pend[1]||'',net,gross:m[3]?num(m[3]):net,unit:(m[2]||'g').toLowerCase()});pend=[];continue}
    const parts=l.split(/\s+[—|]\s+|\t+/).map(x=>x.trim()).filter(Boolean),last=(parts[parts.length-1]||'').match(/^([\d.,]+)\s*([a-zA-Z]+)$/);
    if(parts.length>1&&last&&UNIT.test(last[2])){out.push({name:parts[0],code:'',net:num(last[1]),gross:num(last[1]),unit:last[2].toLowerCase()});pend=[];continue}
    let mm=l.match(/^(.+?)\s+([\d.,]+)\s*([a-zA-Z]+)$/);if(mm&&UNIT.test(mm[3])){out.push({name:mm[1],code:'',net:num(mm[2]),gross:num(mm[2]),unit:mm[3].toLowerCase()});pend=[];continue}
    mm=l.match(/^([\d.,]+)\s*([a-zA-Z]+)\s+(.+)$/);if(mm&&UNIT.test(mm[2])){out.push({name:mm[3],code:'',net:num(mm[1]),gross:num(mm[1]),unit:mm[2].toLowerCase()});pend=[];continue}
    pend.push(l);if(pend.length>2)pend=pend.slice(-2);
  }
  return out}

let cache=null;
async function recipes(force){if(!cache||force)cache=await DB.recipes();return cache}
async function fileUrl(path){if(!path)return'';try{return await DB.photoUrl(path)}catch(e){return''}}

function render(r){
  if(r.name==='print')return r.a==='event'?printEvent(r.b):printSheets([{rid:r.a,portions:num(r.b)||1}],null);
  if(r.name==='catering')return renderList(false,false,r.a);
  if(r.a==='recipe')return renderRecipe(r.b);
  if(r.a==='cevent')return renderEvent(r.b);
  return renderList(true,false,r.b)}

/* ---------- list: caterings grouped by day + company, and recipes ---------- */
async function renderList(admin,silent,day){admin=admin&&isAdmin();const base=admin?'#/admin/catering/':'#/catering/';const all=day==='all';day=all?'':(/^\d{4}-\d{2}-\d{2}$/.test(day||'')?day:today());K.st.catLast=base+(all?'all':day);if(!silent)main().innerHTML='<div class="band"><p class="mute">Loading catering…</p></div>';const y=window.scrollY;
  let rs=[],es=[];try{[rs,es]=await Promise.all([recipes(true),DB.cEvents(day&&day<addDays(today(),-1)?day:addDays(today(),-1),day&&day>addDays(today(),30)?day:addDays(today(),30))])}catch(e){main().innerHTML='<div class="band"><div class="empty">Could not load catering: '+esc(e.message)+(admin?'. Did you run 08_catering.sql in Supabase?':'')+'</div></div>';return}
  const R=id=>rs.find(x=>x.id===id),t=today();
  // progress of each catering = its prep tasks (admin sees all of them)
  const tk={};if(admin){for(const d of [...new Set(es.filter(e=>all?e.date>=t:e.date===day).map(e=>e.date))]){try{tk[d]=(await DB.tasks(d)).filter(x=>x.area==='catering')}catch(x){tk[d]=[]}}}
  const tasksOf=e=>(tk[e.date]||[]).filter(x=>String(x.note||'').startsWith('Catering: '+e.company));
  // who is on this catering – shown big next to the company name
  const whoChip=e=>{if(!admin)return'';const ts=tasksOf(e);if(!ts.length)return'';
    const ids=[...new Set(ts.flatMap(x=>x.worker?[x.worker]:(x.team&&x.team.length?x.team:(x.assignee?[x.assignee]:[]))))],names=ids.map(K.pName).filter(Boolean),un=ts.filter(x=>!x.assignee&&!x.worker&&x.status!=='done').length;
    return (names.length?'<span class="pill" style="background:#1f2937;color:#fff;font-size:16px;font-weight:800;padding:6px 12px">👤 '+esc(names.join(', '))+'</span>':'')+(un?'<span class="pill late" style="font-size:15px;font-weight:800;padding:6px 12px">⚠️ '+(un===ts.length?'Not assigned':un+' not assigned')+'</span>':'')};
  const progress=e=>{const ts=tasksOf(e);if(!admin)return'';if(!ts.length)return '<div class="card" style="margin:8px 0 0;padding:8px 12px"><span class="pill">No prep tasks yet</span> <span class="small mute">Tap 📋 Prep tasks.</span></div>';
    const n=ts.length,dn=ts.filter(x=>x.status==='done').length,run=ts.filter(x=>x.status==='doing'||x.status==='paused'),open=ts.filter(x=>x.status==='todo'&&!x.assignee&&!x.worker).length,help=ts.filter(x=>x.help_status==='open'&&x.status!=='done');
    const dl=e.ready_time?K.U.readyMs(e.date,e.ready_time):null,late=dl&&Date.now()>dl&&dn<n,soon=dl&&!late&&dn<n&&dl-Date.now()<3600e3;
    const st=dn===n?'<span class="pill done">✓ Done</span>':late?'<span class="pill late">Late</span>':run.length||dn?'<span class="pill doing">In progress</span>':'<span class="pill">Not started</span>';
    const who=[...new Set(ts.flatMap(x=>x.worker?[x.worker]:(x.team&&x.team.length?x.team:[x.assignee])).map(K.pName).filter(Boolean))];
    return '<div style="margin-top:10px"><div class="row" style="gap:6px">'+st+(soon?'<span class="pill soon">⏰ less than 1 h left</span>':'')+(help.length?'<span class="pill late">🆘 '+help.length+' help</span>':'')+'<span class="small"><b>'+dn+'/'+n+'</b> done'+(run.length?' · '+run.length+' in progress':'')+(open?' · <b style="color:var(--red)">'+open+' not assigned</b>':'')+'</span></div>'+
      '<div class="bar" style="height:10px;margin:6px 0"><span style="width:'+dn/n*100+'%;background:var(--green)"></span><span style="width:'+run.length/n*100+'%;background:var(--amber)"></span></div>'+
      (run.length?'<div class="small">Now: '+run.map(x=>esc(K.pName(x.worker))+' – '+esc(x.item.replace(' ('+e.company+')',''))).join(' · ')+'</div>':'')+
'</div>'};
  // done caterings go to the bottom, the next ones to do on top
  const rank=e=>{const ts=tasksOf(e);if(admin&&ts.length&&ts.every(x=>x.status==='done'))return 2;if(admin&&ts.some(x=>x.status!=='todo'))return 0;return 1};
  const byWhen=(a,b)=>rank(a)-rank(b)||String(a.ready_time||'99').localeCompare(String(b.ready_time||'99'))||a.company.localeCompare(b.company);
  const counts={};for(const e of es)counts[e.date]=(counts[e.date]||0)+1;
  const strip=Object.keys(counts).filter(d=>d>=t).sort().slice(0,14);
  const nav='<div class="dayer" style="margin-top:10px">'+(all?'<span></span><b>Next 30 days</b><span></span>':'<button data-cday="'+addDays(day,-1)+'" aria-label="Previous day">‹</button><b>'+(day===t?'Today · ':'')+dayLabel(day)+'</b><button data-cday="'+addDays(day,1)+'" aria-label="Next day">›</button>')+'</div>'+
    '<div class="row" style="gap:6px;margin:8px 0 4px;flex-wrap:wrap">'+(all||day!==t?'<button class="sm" data-cday="'+t+'">Today</button>':'')+strip.map(d=>'<button class="sm'+(d===day?' pri':'')+'" data-cday="'+d+'">'+esc(dayLabel(d))+' · '+counts[d]+'</button>').join('')+(all?'':'<button class="sm ghost" data-cday="all">📅 All next 30 days</button>')+'</div>';
  es=(all?es.filter(e=>e.date>=t):es.filter(e=>e.date===day)).sort((a,b)=>a.date.localeCompare(b.date)||byWhen(a,b));
  let h='<div class="band"><div class="row between"><h1>🍽 Catering</h1>'+(admin?'<div class="row"><button id="rc_new_top">+ New recipe</button><button class="pri" id="ce_new">+ New catering</button></div>':'')+'</div>';
  h+=nav;if(!es.length)h+='<div class="empty">No caterings '+(all?'in the next 30 days':'on '+esc(dayLabel(day)))+'.</div>';
  const days=[...new Set(es.map(e=>e.date))];
  for(const d of days){const dayEs=es.filter(e=>e.date===d);
    const dn=admin?dayEs.filter(e=>rank(e)===2).length:0;
    h+='<div class="sec" style="margin-top:22px">'+(d===t?'Today · ':'')+dayLabel(d)+' · '+dayEs.length+' catering'+(dayEs.length>1?'s':'')+(dn?' · '+dn+' done':'')+'</div><div class="rail">'+dayEs.map(e=>{
      const items=(e.items||[]).filter(i=>R(i.recipe_id));
      return '<article class="tk"'+(rank(e)===2?' style="opacity:.6"':'')+'><div><h3>'+esc(e.company)+'</h3>'+(whoChip(e)?'<div class="row" style="gap:6px;margin:4px 0 6px">'+whoChip(e)+'</div>':'')+'<div class="meta"><span class="pill'+(d===t?' soon':'')+'">⏰ Ready by '+esc(when(e))+'</span>'+(e.offer?'<button class="sm ghost" data-of="'+esc(e.offer)+'" style="min-height:32px">📎 '+esc(e.offer_name||'Offer')+'</button>':'')+'</div>'+
        (e.note?'<div class="mute small" style="margin-top:4px">'+esc(e.note)+'</div>':'')+
        progress(e)+'<ul style="margin:8px 0 0;padding-left:18px">'+items.map(i=>'<li><b>'+esc(R(i.recipe_id).name)+'</b> × '+fmtNum(i.portions)+' <button class="sm ghost" style="min-height:30px;padding:0 6px" data-pr="'+i.recipe_id+'/'+i.portions+'/'+e.id+'">🖨</button></li>').join('')+'</ul></div>'+
        '<div class="qty">'+fmtNum(items.reduce((a,i)=>a+i.portions,0))+'<span class="sub">portions</span></div>'+
        '<div class="acts"><button class="sm pri" data-pe="'+e.id+'">🖨 All sheets</button>'+(admin?'<button class="sm" data-mk="'+e.id+'">📋 Prep tasks</button><button class="sm" data-as="'+e.id+'">👥 Assign</button><button class="sm" data-bd="'+e.date+'">📊 Tasks</button><button class="sm" data-ee="'+e.id+'">Edit</button><button class="sm" data-de="'+e.id+'" aria-label="Delete catering">✕</button>':'')+'</div></article>'}).join('')+'</div>'}
  h+='<div class="row between" style="margin-top:30px"><h2 style="margin:0">Recipes</h2>'+(admin?'<button id="rc_new">+ New recipe</button>':'')+'</div>';
  h+=rs.length?'<div class="ppl" style="margin-top:10px">'+rs.map(x=>'<div class="pp"><div data-ph="'+esc(x.photo||'')+'" style="aspect-ratio:4/3;border-radius:10px;background:#FEACCF center/cover no-repeat;margin-bottom:8px"></div><b>'+esc(x.name)+'</b><div class="small mute">'+(x.ingredients||[]).length+' ingredients</div><div class="row" style="margin-top:8px"><button data-pv="'+x.id+'">🖨 Sheet</button>'+(admin?'<button data-ed="'+x.id+'">Edit</button>':'')+'</div></div>').join('')+'</div>':'<div class="empty">No recipes yet.</div>';
  main().innerHTML=h+'</div>';if(silent)window.scrollTo(0,y);
  main().querySelectorAll('[data-ph]').forEach(async el=>{const s=await fileUrl(el.dataset.ph);if(s)el.style.backgroundImage='url("'+s+'")'});
  main().querySelectorAll('[data-of]').forEach(b=>b.onclick=async()=>{const u=await fileUrl(b.dataset.of);if(u)window.open(u,'_blank')});
  main().querySelectorAll('[data-pr]').forEach(b=>b.onclick=()=>go('#/print/'+b.dataset.pr));
  main().querySelectorAll('[data-pe]').forEach(b=>b.onclick=()=>go('#/print/event/'+b.dataset.pe));
  main().querySelectorAll('[data-pv]').forEach(b=>b.onclick=()=>go('#/print/'+b.dataset.pv+'/1'));
  main().querySelectorAll('[data-cday]').forEach(b=>b.onclick=()=>go(base+b.dataset.cday));
  if(!admin)return;
  $('#ce_new').onclick=()=>go('#/admin/cevent/new');$('#rc_new').onclick=$('#rc_new_top').onclick=()=>{back=null;go('#/admin/recipe/new')};
  main().querySelectorAll('[data-ed]').forEach(b=>b.onclick=()=>go('#/admin/recipe/'+b.dataset.ed));
  main().querySelectorAll('[data-ee]').forEach(b=>b.onclick=()=>go('#/admin/cevent/'+b.dataset.ee));
  main().querySelectorAll('[data-de]').forEach(b=>b.onclick=async()=>{if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure?';setTimeout(()=>{b.textContent='✕';delete b.dataset.sure},3000);return}try{await DB.deleteEvent(b.dataset.de);renderList(true)}catch(e){err(e)}});
  main().querySelectorAll('[data-mk]').forEach(b=>b.onclick=()=>makeTasks(es.find(e=>e.id===b.dataset.mk),R));
  main().querySelectorAll('[data-as]').forEach(b=>b.onclick=()=>assignTasks(es.find(e=>e.id===b.dataset.as)));
  main().querySelectorAll('[data-bd]').forEach(b=>b.onclick=()=>{K.st.boardArea='catering';go('#/admin/day/'+b.dataset.bd)});
  // live: refresh the progress every 30 s while this page is open
  clearTimeout(K.st.catTimer);K.st.catTimer=setTimeout(()=>{if(location.hash.startsWith('#/admin/catering')&&!document.querySelector('dialog[open]'))renderList(true,true,K.route().b)},30000)}

/* ---------- give the catering tasks to one or several people ---------- */
async function assignTasks(e){const dlg=$('#dlg');let ts=[];
  try{ts=(await DB.tasks(e.date)).filter(t=>t.area==='catering'&&String(t.note||'').startsWith('Catering: '+e.company))}catch(x){return err(x)}
  if(!ts.length){toast('No prep tasks for this catering yet – tap 📋 Prep tasks first.');return}
  const ppl=await team(),pn=id=>(ppl.find(p=>p.id===id)||{}).name||'';
  const isTeam=t=>(t.team||[]).length>1;
  let picked=[...new Set(ts.filter(isTeam).flatMap(t=>t.team))];
  if(!picked.length)picked=[...new Set(ts.map(t=>t.assignee).filter(Boolean))];
  const cur=t=>isTeam(t)?'team':(t.assignee||'');
  const opt=(sel)=>'<option value="">Not assigned</option>'+(picked.length>1?'<option value="team"'+(sel==='team'?' selected':'')+'>👥 Team ('+picked.length+')</option>':'')+ppl.map(p=>'<option value="'+p.id+'"'+(p.id===sel?' selected':'')+'>'+esc(p.name)+'</option>').join('');
  dlg.innerHTML='<form class="in" method="dialog" style="max-height:85vh;overflow:auto"><h2>Assign · '+esc(e.company)+'</h2><p class="mute small" style="margin-top:0">'+ts.length+' tasks · ready by '+esc(when(e))+'. Each person sees them in their <b>Catering</b> tab.</p>'+
   '<h3 style="margin:10px 0 6px">1 · Who works on it? <span class="small mute">(tick one or more)</span></h3><div class="row" id="as_ppl" style="gap:6px">'+ppl.map(p=>'<label style="display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border:1px solid var(--line,#ccc);border-radius:999px;font-size:15px;font-weight:700;cursor:pointer;white-space:nowrap"><input type="checkbox" value="'+p.id+'"'+(picked.includes(p.id)?' checked':'')+' style="width:20px;height:20px;margin:0"> '+esc(p.name)+'</label>').join('')+'</div>'+
   '<h3 style="margin:14px 0 6px">2 · How?</h3><div class="row" style="gap:6px"><button type="button" id="as_share" style="flex:1;min-height:52px;height:auto;white-space:normal;padding:8px">👥 Together<br><span class="small mute">anyone of them can start any task</span></button><button type="button" id="as_split" style="flex:1;min-height:52px;height:auto;white-space:normal;padding:8px">➗ Split<br><span class="small mute">one person per task, evenly</span></button></div>'+
   '<h3 style="margin:14px 0 0">3 · Check or change per task</h3>'+
   '<table style="margin-top:6px"><tbody>'+ts.map(t=>'<tr><td>'+esc(t.item.replace(' ('+e.company+')',''))+'<br><span class="small mute">'+(t.action==='task'?'':fmtNum(t.qty)+' '+esc(t.unit||''))+(t.status!=='todo'?' · '+esc(t.status):'')+'</span></td><td><select data-at="'+t.id+'"'+(t.status!=='todo'?' disabled title="Already started"':'')+'>'+opt(cur(t))+'</select></td></tr>').join('')+'</tbody></table>'+
   '<div class="row" style="margin-top:14px;position:sticky;bottom:0;background:var(--bg);padding:8px 0"><button class="pri" value="ok">Save</button><button value="cancel" formnovalidate>Cancel</button></div></form>';
  const sels=()=>[...dlg.querySelectorAll('[data-at]:not([disabled])')];
  const refresh=()=>{picked=[...dlg.querySelectorAll('#as_ppl input:checked')].map(i=>i.value);
    dlg.querySelectorAll('[data-at]').forEach(s=>{const v=s.value==='team'&&picked.length<2?(picked[0]||''):s.value;s.innerHTML=opt(v);s.value=v})};
  dlg.querySelectorAll('#as_ppl input').forEach(i=>i.onchange=refresh);
  dlg.querySelector('#as_share').onclick=()=>{refresh();if(!picked.length)return toast('Tick at least one person.');sels().forEach(s=>s.value=picked.length>1?'team':picked[0])};
  dlg.querySelector('#as_split').onclick=()=>{refresh();if(!picked.length)return toast('Tick at least one person.');
    const load={};picked.forEach(p=>load[p]=0);
    const rows=sels().map(s=>({s,t:ts.find(x=>x.id===s.dataset.at)})).sort((a,b)=>(+b.t.qty||0)-(+a.t.qty||0));
    // biggest tasks first, always to whoever has the fewest tasks so far
    rows.forEach(r=>{const p=picked.reduce((m,x)=>load[x]<load[m]?x:m,picked[0]);r.s.value=p;load[p]++});
    toast(picked.map(p=>pn(p).split(' ')[0]+': '+load[p]).join(' · '))};
  dlg.onclose=async()=>{if(dlg.returnValue!=='ok')return;const ch=[];
    sels().forEach(s=>{const t=ts.find(x=>x.id===s.dataset.at);let patch;
      if(s.value==='team')patch={assignee:picked[0],team:picked.slice()};else patch={assignee:s.value||null,team:null};
      const same=(t.assignee||null)===patch.assignee&&JSON.stringify(isTeam(t)?t.team:null)===JSON.stringify(patch.team);
      if(!same){if(!patch.team&&!(t.team||[]).length)delete patch.team;ch.push([t.id,patch])}});
    if(!ch.length)return;try{for(const [id,p] of ch)await DB.updateTask(id,p);DB.notify({kind:'tasks',mode:'new',task_ids:ch.filter(c=>c[1].assignee).map(c=>c[0])});toast(ch.length+' task'+(ch.length>1?'s':'')+' assigned.')}
    catch(x){err(/team/.test(x.message||'')?new Error('Run 09_team.sql in Supabase first.'):x)}};
  dlg.returnValue='';dlg.showModal()}

/* ---------- catering (company) editor ---------- */
let ev=null,back=null;
async function renderEvent(id){main().innerHTML='<div class="band"><p class="mute">Loading…</p></div>';
  const rs=await recipes(true).catch(()=>[]);
  if(!ev||ev._for!==id){let e=null;if(id!=='new'){const es=await DB.cEvents('2000-01-01','2100-01-01').catch(()=>[]);e=es.find(x=>x.id===id)}
    ev=e?JSON.parse(JSON.stringify(e)):{company:'',date:addDays(today(),1),ready_time:'11:00',offer:null,offer_name:null,note:'',items:[{recipe_id:'',portions:''}]};ev._for=id}
  const opts=sel=>'<option value="">Choose recipe…</option>'+rs.map(x=>'<option value="'+x.id+'"'+(x.id===sel?' selected':'')+'>'+esc(x.name)+'</option>').join('');
  main().innerHTML='<div class="band"><p class="small"><a href="'+(K.st.catLast&&K.st.catLast.startsWith('#/admin')?K.st.catLast:'#/admin/catering')+'">‹ Catering</a></p><h1>'+(id==='new'?'New catering':'Edit catering')+'</h1>'+
   '<div class="form"><label class="wide">Company (where it goes)<input id="ev_c" value="'+esc(ev.company)+'" placeholder="e.g. Allianz – 3rd floor"></label><label>Ready on (day)<input type="date" id="ev_d" value="'+esc(ev.date)+'"></label><label>Ready by (time)<input type="time" id="ev_t" value="'+esc(ev.ready_time||'')+'"></label><label class="wide">Note<input id="ev_n" value="'+esc(ev.note||'')+'" placeholder="Delivery address, contact, special requests…"></label></div>'+
   '<h2>Offer</h2><div class="row">'+(ev.offer?'<span class="pill">📎 '+esc(ev.offer_name||'Offer')+'</span><button id="ev_rmo" class="ghost">Remove</button>':'')+'<label><span class="pill" style="padding:10px 14px;font-size:15px;cursor:pointer">'+(ev.offer?'Replace offer':'📎 Attach offer (PDF or photo)')+'</span><input type="file" id="ev_o" accept="application/pdf,image/*" hidden></label><span id="ev_om" class="small mute"></span></div>'+
   '<h2>What to make</h2>'+(rs.length?'':'<p class="mute">First create the recipes (Catering → + New recipe).</p>')+
   '<div id="ev_items">'+ev.items.map((it,k)=>'<div class="row" style="margin-bottom:8px"><select data-ir="'+k+'" style="flex:1;min-width:200px">'+opts(it.recipe_id)+'</select><input type="number" min="1" step="1" inputmode="numeric" data-ip="'+k+'" value="'+esc(it.portions)+'" placeholder="Portions" style="width:110px"><button data-ix="'+k+'" aria-label="Remove">✕</button></div>').join('')+'</div>'+
   '<div class="row"><button id="ev_add">+ Add dish</button><button id="ev_newr">+ New recipe</button></div><p class="small mute">Dish not in the list? Tap <b>+ New recipe</b>, paste it from Apicbase, save – you come back here.</p>'+
   '<div class="row" style="margin-top:20px"><button class="pri" id="ev_s">Save catering</button></div></div>';
  const sync=()=>{ev.company=$('#ev_c').value;ev.date=$('#ev_d').value;ev.ready_time=$('#ev_t').value||null;ev.note=$('#ev_n').value;
    main().querySelectorAll('[data-ir]').forEach(s=>{ev.items[+s.dataset.ir].recipe_id=s.value});main().querySelectorAll('[data-ip]').forEach(s=>{ev.items[+s.dataset.ip].portions=s.value})};
  $('#ev_add').onclick=()=>{sync();ev.items.push({recipe_id:'',portions:''});renderEvent(id)};
  $('#ev_newr').onclick=()=>{sync();back='#/admin/cevent/'+id;draft=null;go('#/admin/recipe/new')};
  main().querySelectorAll('[data-ix]').forEach(b=>b.onclick=()=>{sync();ev.items.splice(+b.dataset.ix,1);renderEvent(id)});
  if($('#ev_rmo'))$('#ev_rmo').onclick=()=>{sync();ev.offer=null;ev.offer_name=null;renderEvent(id)};
  $('#ev_o').onchange=async e=>{const f=e.target.files[0];if(!f)return;sync();if(f.size>10*1024*1024){$('#ev_om').textContent='File too big (max 10 MB).';return}$('#ev_om').textContent='Uploading…';
    try{ev.offer=await DB.uploadFile('offers',f);ev.offer_name=f.name;renderEvent(id)}catch(x){$('#ev_om').textContent='Upload failed: '+x.message}};
  $('#ev_s').onclick=async()=>{sync();const items=ev.items.filter(i=>i.recipe_id&&num(i.portions)>0).map(i=>({recipe_id:i.recipe_id,portions:num(i.portions)}));
    if(!ev.company.trim()||!ev.date){toast('Write the company and the day.');return}if(!items.length){toast('Add at least one dish with portions.');return}
    try{await DB.saveEvent({id:id==='new'?undefined:id,company:ev.company.trim(),date:ev.date,ready_time:ev.ready_time,offer:ev.offer,offer_name:ev.offer_name,note:ev.note.trim()},items);const dd=ev.date;ev=null;toast('Catering saved.');go('#/admin/catering/'+dd)}catch(e){err(e)}}}

/* ---------- catering → prep tasks (shown in the person's "Catering" section) ---------- */
async function makeTasks(e,R){const dlg=$('#dlg'),items=(e.items||[]).filter(i=>R(i.recipe_id));const people=await team();
  const max=people.find(p=>/^max\b/i.test(p.name||''));
  // same ingredient in several dishes → one task with the total
  const tot={};for(const it of items){const x=R(it.recipe_id);for(const g of x.ingredients||[]){const k=g.name.trim().toLowerCase()+'|'+(g.unit||'g');(tot[k]=tot[k]||{name:g.name.trim(),unit:g.unit||'g',q:0}).q+=num(g.gross||g.net)*it.portions}}
  const ing=Object.values(tot);
  dlg.innerHTML='<form class="in" method="dialog"><h2>Prep for '+esc(e.company)+'</h2><p class="mute small" style="margin-top:0">Ready by <b>'+esc(when(e))+'</b>. Same ingredient in several dishes = one task with the total. Tasks go to the person’s <b>Catering</b> section.</p>'+
   '<label>Person<select id="mk_p"><option value="">Anyone</option>'+people.map(p=>'<option value="'+p.id+'"'+(max&&p.id===max.id?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label>'+
   '<label class="chk" style="margin-top:10px"><input type="checkbox" id="mk_i" checked> Ingredient prep ('+ing.length+' tasks)</label><label class="chk"><input type="checkbox" id="mk_a" checked> Assembly ('+items.length+' tasks)</label>'+
   '<div class="row" style="margin-top:16px"><button class="pri" value="ok">Create tasks</button><button value="cancel" formnovalidate>Cancel</button></div></form>';
  dlg.onclose=async()=>{if(dlg.returnValue!=='ok')return;const who=$('#mk_p').value||null;let base=0;
    try{const ex=await DB.tasks(e.date);base=Math.max(0,...ex.map(t=>t.sort||0))}catch(x){}
    const common={date:e.date,assignee:who,area:'catering',ready_by:e.ready_time||null,note:'Catering: '+e.company};const ins=[];
    if($('#mk_i').checked)for(const g of ing)ins.push({...common,sort:++base,item:g.name+' ('+e.company+')',qty:Math.round(g.q*100)/100,unit:g.unit,action:'cut'});
    if($('#mk_a').checked)for(const it of items)ins.push({...common,sort:++base,item:'Assemble '+R(it.recipe_id).name+' ('+e.company+')',qty:it.portions,unit:'pcs',action:'assemble'});
    if(!ins.length)return;try{const nw=await DB.insertTasks(ins);DB.notify({kind:'tasks',mode:'new',task_ids:nw.map(t=>t.id)});toast(ins.length+' catering tasks created for '+dayLabel(e.date)+'.')}catch(x){err(x)}};
  dlg.returnValue='';dlg.showModal()}

/* ---------- recipe editor: name, photo, paste, allergens, instructions ---------- */
let draft=null;
async function renderRecipe(id){main().innerHTML='<div class="band"><p class="mute">Loading…</p></div>';
  if(!draft||draft._for!==id){const rs=await recipes(true).catch(()=>[]);const x=id==='new'?null:rs.find(r=>r.id===id);
    draft=x?JSON.parse(JSON.stringify(x)):{name:'',photo:null,ingredients:[],allergens:[],tags:[],instructions:''};draft._for=id}
  const d=draft,src=await fileUrl(d.photo);
  main().innerHTML='<div class="band"><p class="small"><a href="'+(back||K.st.catLast||'#/admin/catering')+'">‹ '+(back?'Back to the catering':'Catering')+'</a></p><h1>'+(id==='new'?'New recipe':'Edit recipe')+'</h1>'+
   '<div class="form"><label class="wide">Name<input id="re_n" value="'+esc(d.name)+'" placeholder="e.g. Mediterranean Lentil Bowl"></label></div>'+
   '<h2>Ingredients <span class="small mute">per portion</span></h2>'+
   '<p class="small mute" style="margin-top:0">In Apicbase select the ingredient table of the recipe, copy it and paste it here. That’s all.</p>'+
   '<textarea id="re_paste" style="min-height:140px" placeholder="Paste here from Apicbase"></textarea>'+
   '<div class="row" style="margin-top:8px"><button class="pri" id="re_parse">'+(d.ingredients.length?'Replace with pasted':'Read ingredients')+'</button>'+(d.ingredients.length?'<button id="re_parse_add">Add to the list</button>':'')+'<span id="re_pm2" class="small mute"></span></div>'+
   (d.ingredients.length?'<div class="scroll" style="margin-top:12px"><table><thead><tr><th>#</th><th>Ingredient</th><th class="n">Per portion</th><th></th></tr></thead><tbody>'+d.ingredients.map((i,k)=>'<tr><td>'+(k+1)+'</td><td>'+esc(i.name)+(num(i.gross)>num(i.net)?' <span class="small mute">(waste: prep '+amount(num(i.gross),i.unit)+')</span>':'')+'</td><td class="n"><b>'+amount(num(i.net),i.unit)+'</b></td><td><button data-rm="'+k+'" aria-label="Remove">✕</button></td></tr>').join('')+'</tbody></table></div>':'')+
   '<h2>Photo</h2><div class="row"><div style="width:160px;aspect-ratio:4/3;border-radius:12px;background:#FEACCF '+(src?'url(&quot;'+esc(src)+'&quot;)':'')+' center/cover no-repeat"></div><label><span class="pill" style="padding:10px 14px;font-size:15px;cursor:pointer">📷 '+(d.photo?'Change photo':'Add photo')+'</span><input type="file" accept="image/*" id="re_ph" hidden></label><span id="re_pm" class="small mute"></span></div>'+
   '<h2>Allergens</h2><div class="days">'+ALLERGENS.map(a=>'<label><input type="checkbox" data-al="'+esc(a)+'"'+(d.allergens.includes(a)?' checked':'')+'>'+esc(a)+'</label>').join('')+'</div>'+
   '<div class="form" style="margin-top:12px"><label class="wide">Labels (optional, comma separated)<input id="re_t" value="'+esc((d.tags||[]).join(', '))+'" placeholder="Vegetarian, Halal…"></label></div>'+
   '<h2>Instructions <span class="small mute">optional – one step per line</span></h2><textarea id="re_i" style="min-height:120px">'+esc(d.instructions||'')+'</textarea>'+
   '<div class="row" style="margin-top:16px"><button class="pri" id="re_s">Save recipe</button>'+(id!=='new'?'<button id="re_del" class="ghost">Delete recipe</button>':'')+'</div></div>';
  const sync=()=>{d.name=$('#re_n').value;d.instructions=$('#re_i').value;d.tags=$('#re_t').value.split(',').map(s=>s.trim()).filter(Boolean);d.allergens=[...main().querySelectorAll('[data-al]:checked')].map(c=>c.dataset.al)};
  const doParse=replace=>{sync();const add=parseIngredients($('#re_paste').value);if(!add.length){$('#re_pm2').textContent='Nothing recognised – copy the whole ingredient table from Apicbase.';return}
    d.ingredients=replace?add:d.ingredients.concat(add);toast(add.length+' ingredients read.');renderRecipe(id)};
  $('#re_parse').onclick=()=>doParse(true);if($('#re_parse_add'))$('#re_parse_add').onclick=()=>doParse(false);
  main().querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{sync();d.ingredients.splice(+b.dataset.rm,1);renderRecipe(id)});
  $('#re_ph').onchange=async e=>{const f=e.target.files[0];if(!f)return;sync();$('#re_pm').textContent='Uploading…';
    try{d.photo=await DB.uploadPhoto('catering',await compress(f));renderRecipe(id)}catch(x){$('#re_pm').textContent='Upload failed: '+x.message}};
  $('#re_s').onclick=async()=>{sync();if(!d.name.trim()){toast('Give the recipe a name.');return}if(!d.ingredients.length){toast('Paste the ingredients first.');return}
    const o={name:d.name.trim(),photo:d.photo,ingredients:d.ingredients,allergens:d.allergens,tags:d.tags,instructions:d.instructions};if(id!=='new')o.id=id;
    try{const sv=await DB.saveRecipe(o);cache=null;draft=null;toast('Recipe saved.');
      if(back&&ev){const empty=ev.items.find(i=>!i.recipe_id);if(empty)empty.recipe_id=sv.id;else ev.items.push({recipe_id:sv.id,portions:''})}
      const to=back||'#/admin/catering';back=null;go(to)}catch(e){err(e)}};
  if($('#re_del'))$('#re_del').onclick=async e=>{const b=e.target;if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure? Tap again';return}try{await DB.deleteRecipe(id);draft=null;cache=null;go('#/admin/catering')}catch(x){err(x)}}}

/* ---------- printable A4 sheets ---------- */
async function printEvent(eid){main().innerHTML='<div class="band"><p class="mute">Loading…</p></div>';
  const es=await DB.cEvents('2000-01-01','2100-01-01').catch(()=>[]);const e=es.find(x=>x.id===eid);
  if(!e){main().innerHTML='<div class="band"><div class="empty">Catering not found.</div></div>';return}
  printSheets((e.items||[]).map(i=>({rid:i.recipe_id,portions:i.portions})),e)}
async function printSheets(list,e){main().innerHTML='<div class="band"><p class="mute">Loading…</p></div>';
  const rs=await recipes(true).catch(()=>[]);const pages=[];
  for(const it of list){const x=rs.find(r=>r.id===it.rid);if(!x)continue;const src=await fileUrl(x.photo);pages.push(sheet(x,it.portions,e,src))}
  if(!pages.length){main().innerHTML='<div class="band"><div class="empty">Recipe not found.</div></div>';return}
  main().innerHTML='<div class="band noprint row" style="padding-bottom:0"><button onclick="history.back()">‹ Back</button><button class="pri" id="pp_pdf">📄 Open PDF</button><button id="pp_p">🖨 Print</button><span class="small mute" id="pp_m">'+pages.length+' page'+(pages.length>1?'s':'')+' · A4</span></div>'+pages.join('');
  const title=((e?e.company+' ':'')+(list.length===1?(rs.find(r=>r.id===list[0].rid)||{}).name||'':'catering')).replace(/[^\w\s-]+/g,'').trim().replace(/\s+/g,'-')||'recipe';
  $('#pp_p').onclick=()=>window.print();
  let ready=null;
  $('#pp_pdf').onclick=async()=>{const b=$('#pp_pdf');
    if(ready){deliverPdf(ready,title+'.pdf');return}   // second tap: open / share straight away (phones need a fresh tap)
    b.disabled=true;$('#pp_m').textContent='Making PDF…';
    try{ready=await makePdf([...main().querySelectorAll('.sheet')]);b.textContent='📤 Open / share PDF';$('#pp_m').textContent='PDF ready – tap the button again.'}
    catch(x){console.error(x);$('#pp_m').textContent='Could not make the PDF: '+x.message}b.disabled=false}}

/* ---------- PDF made in the phone (works where printing doesn't) ---------- */
const libs={};
function lib(url,name){return libs[name]||(libs[name]=new Promise((ok,bad)=>{if(window[name])return ok(window[name]);const s=document.createElement('script');s.src=url;s.onload=()=>ok(window[name]);s.onerror=()=>{delete libs[name];bad(new Error('PDF tool could not load – check the internet'))};document.head.appendChild(s)}))}
async function makePdf(sheets){
  const h2c=await lib('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js','html2canvas');
  await lib('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','jspdf');
  const {jsPDF}=window.jspdf;const pdf=new jsPDF({unit:'mm',format:'a4',orientation:'portrait'});
  const box=document.createElement('div');box.style.cssText='position:fixed;left:-10000px;top:0;width:794px;background:#fff';document.body.appendChild(box);
  try{for(const [k,sh] of sheets.entries()){const c=sh.cloneNode(true);c.classList.add('pdfmode');box.innerHTML='';box.appendChild(c);
      await new Promise(r=>setTimeout(r,60));
      const cv=await h2c(c,{scale:2,useCORS:true,backgroundColor:'#ffffff',windowWidth:794});
      const img=cv.toDataURL('image/jpeg',0.92);let w=210,h=cv.height*w/cv.width;if(h>297){h=297;w=cv.width*h/cv.height}
      if(k)pdf.addPage();pdf.addImage(img,'JPEG',(210-w)/2,0,w,h)}}
  finally{box.remove()}
  return pdf.output('blob')}
async function deliverPdf(blob,name){const file=new File([blob],name,{type:'application/pdf'});
  if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:name});return}catch(e){if(e&&e.name==='AbortError')return}}
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';
  if(!/iPhone|iPad|iPod/.test(navigator.userAgent))a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
function sheet(x,portions,e,src){const ing=x.ingredients||[],waste=ing.some(i=>num(i.gross)>num(i.net)),steps=String(x.instructions||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  return '<article class="sheet"><header class="sh-top"><span>'+(e?esc(e.company):esc((window.PREP_CONFIG||{}).KITCHEN_NAME||'Bella&amp;Bona')+' · Catering')+'</span><span>'+(e?'Ready by '+esc(when(e)):'Printed '+dayLabel(today()))+'</span></header>'+
  '<div class="sh-main"><div class="sh-left"><div class="sh-photo"'+(src?' style="background-image:url(&quot;'+esc(src)+'&quot;)"':'')+'>'+(src?'':'<span>No photo yet</span>')+'</div>'+
    ((x.tags||[]).length?'<div class="sh-tags">'+x.tags.map(t=>'<span>'+esc(t)+'</span>').join('')+'</div>':'')+
    '<div class="sh-big"><b>'+fmtNum(portions)+'</b><span>portions</span></div>'+(e&&e.note?'<p class="sh-note">'+esc(e.note)+'</p>':'')+'</div>'+
  '<div class="sh-right"><h1>'+esc(x.name)+'</h1>'+
    '<table class="sh-ing"><thead><tr><th>#</th><th>Ingredient</th><th class="n">Per portion</th><th class="n">Total ×'+fmtNum(portions)+'</th>'+(waste?'<th class="n">To prep (incl. waste)</th>':'')+'</tr></thead><tbody>'+
    ing.map((i,k)=>'<tr><td>'+(k+1)+'</td><td><b>'+esc(i.name)+'</b></td><td class="n">'+amount(num(i.net),i.unit)+'</td><td class="n"><b>'+amount(num(i.net)*portions,i.unit)+'</b></td>'+(waste?'<td class="n">'+(num(i.gross)>num(i.net)?amount(num(i.gross)*portions,i.unit):'–')+'</td>':'')+'</tr>').join('')+'</tbody></table>'+
    ((x.allergens||[]).length?'<h3>Allergens | Contains</h3><div class="sh-al">'+x.allergens.map(a=>'<span>'+esc(a)+'</span>').join('')+'</div>':'')+
    (steps.length?'<h3>Instructions</h3><ol class="sh-steps">'+steps.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ol>':'')+
  '</div></div><footer class="sh-foot"><span>Station ready ☐</span><span>Made by: ____________________</span><span>Time: ______</span></footer></article>'}

const css=document.createElement('style');css.textContent=`
.sheet{--pk:#FEACCF;--pkl:#FFF0ED;--pki:#1D0505;--pkr:#9A0103;background:#fff;color:var(--pki);max-width:210mm;margin:12px auto 30px;padding:12mm;box-shadow:0 2px 20px #0002;border-radius:6px}
.sh-top{display:flex;justify-content:space-between;gap:10px;font-size:13px;font-weight:800;letter-spacing:.03em;text-transform:uppercase;color:var(--pkr);border-bottom:2px solid var(--pk);padding-bottom:6px;margin-bottom:8mm}
.sh-main{display:grid;grid-template-columns:62mm minmax(0,1fr);gap:9mm;align-items:start}
.sh-photo{aspect-ratio:1;border-radius:6mm;background:var(--pk) center/cover no-repeat;display:grid;place-items:center;font-weight:700}
.sh-tags,.sh-al{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.sh-tags span{background:var(--pkl);border-radius:99px;padding:3px 12px;font-weight:600;font-size:13px}
.sh-al span{border:1.5px solid var(--pkr);color:var(--pkr);border-radius:8px;padding:2px 10px;font-size:13px;font-weight:600}
.sh-big{margin-top:8mm;background:var(--pkl);border-radius:5mm;padding:5mm;text-align:center}.sh-big b{display:block;font-size:40px;line-height:1}.sh-big span{font-weight:600}
.sh-note{font-size:13px;margin-top:5mm}
.sheet h1{font-size:30px;line-height:1.1;margin:0 0 5mm;color:var(--pki)}.sheet h3{font-size:16px;margin:7mm 0 2mm}
.sh-ing{width:100%;border-collapse:collapse;font-size:14px}.sh-ing th{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--pkr);border-bottom:2px solid var(--pk);text-align:left;padding:4px 6px}
.sh-ing td{border-bottom:1px solid #f1d6dc;padding:6px;vertical-align:top}.sh-ing .n{text-align:right;white-space:nowrap}
.sh-steps{padding-left:20px;margin:0;font-size:14px;line-height:1.45}
.sheet.pdfmode{width:794px;max-width:none;margin:0;box-shadow:none;border-radius:0;padding:45px}.pdfmode .sh-main{grid-template-columns:234px minmax(0,1fr)!important}.pdfmode .sh-photo{max-width:none!important}
.sh-foot{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:10mm;padding-top:5mm;border-top:2px solid var(--pk);font-size:13px;font-weight:600}
@media(max-width:700px){.sheet{padding:16px;margin:8px}.sh-main{grid-template-columns:1fr}.sh-photo{max-width:260px}}
@media print{@page{size:A4;margin:10mm}body{background:#fff}#toast,#note,#main>.band.noprint{display:none!important}.sheet{box-shadow:none;margin:0;max-width:none;padding:0;border-radius:0;page-break-after:always;break-after:page}.sheet:last-child{page-break-after:auto;break-after:auto}.sh-main{grid-template-columns:62mm minmax(0,1fr)}.sh-photo,.sh-big,.sh-tags span{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;document.head.appendChild(css);


/* ---------- operators: open the recipes of their catering ---------- */
async function eventsOn(d){try{return await DB.cEvents(d,d)}catch(e){return []}}
const compOf=t=>String(t.note||'').replace(/^Catering:\s*/,'').trim();
async function dayCards(d,el,ts){if(!el)return;const comps=[...new Set((ts||[]).filter(t=>t.area==='catering').map(compOf).filter(Boolean))];
  const es=(await eventsOn(d)).filter(e=>!comps.length||comps.includes(e.company));if(!es.length){el.innerHTML='';return}
  const rs=await recipes().catch(()=>[]),R=id=>rs.find(x=>x.id===id);
  el.innerHTML=es.map(e=>{const items=(e.items||[]).filter(i=>R(i.recipe_id));
    return '<div class="card" style="margin:10px 0"><h3 style="margin:0 0 4px">🍽 '+esc(e.company)+'</h3><div class="row" style="gap:6px"><span class="pill soon">⏰ Ready by '+esc(when(e))+'</span>'+(e.offer?'<button class="sm ghost" data-of="'+esc(e.offer)+'">📎 '+esc(e.offer_name||'Offer')+'</button>':'')+'</div>'+
      (e.note?'<div class="small mute" style="margin-top:4px">'+esc(e.note)+'</div>':'')+
      '<div style="margin-top:8px">'+items.map(i=>'<div class="row between" style="padding:6px 0;border-bottom:1px solid #0001"><span><b>'+esc(R(i.recipe_id).name)+'</b> × '+fmtNum(i.portions)+'</span><button class="sm" data-gopr="#/print/'+i.recipe_id+'/'+i.portions+'/'+e.id+'">📖 Recipe</button></div>').join('')+'</div>'+
      '<div class="row" style="margin-top:10px"><button class="pri" data-gopr="#/print/event/'+e.id+'" style="flex:1;min-height:50px">📖 All recipes · 🖨 Print / PDF</button></div></div>'}).join('');
  el.querySelectorAll('[data-gopr]').forEach(b=>b.onclick=()=>go(b.dataset.gopr));
  el.querySelectorAll('[data-of]').forEach(b=>b.onclick=async()=>{const u=await fileUrl(b.dataset.of);if(u)window.open(u,'_blank')})}
async function openFor(t){const c=compOf(t);const e=(await eventsOn(t.date)).find(x=>x.company===c);
  if(!e){toast('Catering not found – ask the manager.');return}
  const rs=await recipes().catch(()=>[]);const item=String(t.item||'').toLowerCase();
  const hit=(e.items||[]).map(i=>({i,r:rs.find(x=>x.id===i.recipe_id)})).filter(o=>o.r&&item.includes(o.r.name.toLowerCase()));
  go(hit.length===1?'#/print/'+hit[0].r.id+'/'+hit[0].i.portions+'/'+e.id:'#/print/event/'+e.id)}
window.PrepCatering={render,parseIngredients,makePdf,dayCards,openFor};
})();
