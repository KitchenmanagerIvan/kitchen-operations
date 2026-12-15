/* Kitchen Operations · COOKING
   Night plan (time slots, colour per ingredient, tick "brought / done")
   + cooking mixes (dish letter, ingredients, core temperature of EVERY tray, min 75 °C).
   Works offline: ticks and temperatures are kept on the phone and sent when the internet is back. */
(function(){
const K=window.PrepCore;const {st,DB,esc,hm,dayLabel,addDays,go,toast,err,isAdmin,pName,main,$}=K;

// exact quantities – never rounded (22.95 kg stays 22.95 kg)
const fmtNum=v=>v==null||v===''?'':String(Math.round(+v*1000)/1000);
const qu=(q,u)=>fmtNum(q)+' '+(+q===1&&u==='trays'?'tray':u||'');
/* ---------- colours (strong, easy to tell apart) ---------- */
const CATS={
  sauce:  {l:'Sauces',          bg:'#8B3A12', fg:'#fff'},
  carb:   {l:'Carbs',           bg:'#F59E0B', fg:'#2B1600'},
  veg:    {l:'Veg',             bg:'#15A34A', fg:'#fff'},
  protein:{l:'Frozen protein',  bg:'#DB2777', fg:'#fff'},
  can:    {l:'Can / vacuum',    bg:'#1D4ED8', fg:'#fff'}};
const HEAD={bg:'#FACC15',fg:'#1D1400'};
// fixed colour per dish letter (same every week – the menu changes, the letters don't). 1–8 = A–H.
const LETTER={A:'#FFBF00',B:'#0700FF',C:'#19E8E8',D:'#FFFFFF',E:'#818100',F:'#DFA2CC',G:'#008200',H:'#00D1EF',J:'#5F0088',K:'#A8A8A8',L:'#03B803',M:'#FF00FF',N:'#0D0E6D',O:'#FFA400',P:'#FFC0CE',R:'#FF0000',S:'#C44C1F',T:'#008281',U:'#150CC9',V:'#BD00DC',X:'#DEDEDE',Y:'#FFFF00',Z:'#FFFFFF'};
const DARKTXT=new Set(['D','X','Y','Z']);
function letterStyle(letter){let k=String(letter||'').trim().toUpperCase().match(/^([A-Z]|\d)/);k=k?k[1]:'';if(/\d/.test(k)&&+k>=1&&+k<=8)k='ABCDEFGH'[+k-1];
  const bg=LETTER[k];if(!bg)return 'background:#374151;color:#fff';return 'background:'+bg+';color:'+(DARKTXT.has(k)?'#000':'#fff')+(bg==='#FFFFFF'?';box-shadow:inset 0 0 0 2px #111':'')}
const key=s=>String(s||'').toLowerCase().replace(/\s+/g,' ').trim();
function guessCat(item,instr,cats){const k=key(item);if(cats&&cats[k]&&CATS[cats[k]])return cats[k];const i=String(instr||'');
  if(/\bopen\b|\bvac(uum)?\b|\bcan\b/i.test(i))return 'can';
  if(/chicken|beef|pork|turkey|salmon|fish|gyros|kebab|meatball|burger(?!\s*bun)|tofu|falafel|lamb|shrimp|prawn|schnitzel|sausage/i.test(item))return 'protein';
  if(/sauce|curry|bolognese|ragout|ragu|soup|stew|lasagn|tortellini|makhani|phanaeng|panang|gravy|chili|masala|dal\b|pesto/i.test(item))return 'sauce';
  if(/rice|bulgur|penne|pasta|fusilli|noodle|barley|quinoa|couscous|\bbun\b|bread|potato|wedges|gnocchi|mash|wrap|tortilla|spaghetti/i.test(item))return 'carb';
  if(/chickpea|beans|corn|tuna|lentil|olive|jalape|pickled|frijoles|canned/i.test(item))return 'can';
  return 'veg'}
const normUnit=u=>{u=String(u||'').toLowerCase();if(/^(ta?r?a?ys?|tarys|treys?)$/.test(u))return 'trays';if(u==='gr')return 'g';if(u==='lt')return 'l';if(/^(boxe?s?)$/.test(u))return 'box';if(/^(pc|pcs|stk|uds?)$/.test(u))return 'pcs';if(/^(cans?)$/.test(u))return 'can';return u};
// cooking and serving the hot trays: 04:00 – 08:30 (end of her shift)
const MIX_FROM='04:00',MIX_END='08:30';
const cal=(d)=>{const x=d||new Date();return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
// the night plan belongs to the morning it is for: after 12:00 the phone already shows tomorrow's night
const planDate=()=>{const n=new Date();return n.getHours()<12?cal(n):cal(new Date(n.getTime()+864e5))};
const endMs=(date,end)=>{if(!end)return null;const [h,m]=end.split(':').map(Number);const d=new Date(date+'T00:00:00');d.setHours(h,m,0,0);if(h>=12)d.setDate(d.getDate()-1);return d.getTime()};

/* ---------- paste parsers ---------- */
function parsePlan(txt,cats){const out=[];let slot='',end=null,sort=0;
  for(const raw of String(txt).split(/\r?\n/)){if(!raw.trim()||/^\s*--/.test(raw))continue;if(/^\s*(time|hora|zeit|uhrzeit)\s*(\t|\|)/i.test(raw))continue;let c=(raw.includes('\t')?raw.split('\t'):raw.split('|')).map(x=>x.trim());
    if(c.length===1)c=['',c[0],'',''];
    let [t,it,q,ins]=[c[0]||'',c[1]||'',c[2]||'',c.slice(3).filter(Boolean).join(' · ')];
    if(t){slot=t.replace(/\s+/g,'');const m=slot.match(/(\d{1,2})[:.](\d{2})\s*$/);end=m?m[1].padStart(2,'0')+':'+m[2]:null}
    if(!it)continue;
    if(!q&&!ins){out.push({kind:'header',item:it,qty:null,unit:'',instr:'',slot,slot_end:end,sort:sort++,cat:''});continue}
    const unsure=/\?/.test(q);const m=q.replace(/\?+/g,'').trim().match(/^([\d.,]+)\s*([a-zA-Zäöü]*)/);
    const qty=m?parseFloat(m[1].replace(',','.')):null,unit=m?normUnit(m[2]):'';
    out.push({kind:'line',item:it,qty,unit,instr:ins+(unsure?(ins?' · ':'')+'check quantity ??':''),slot,slot_end:end,sort:sort++,cat:guessCat(it,ins,cats)})}
  return out}
function parseMixes(txt){const streams=[[],[]];
  for(const raw of String(txt).split(/\r?\n/)){if(!raw.trim())continue;const c=raw.split('\t').map(x=>x.trim());
    // two tables side by side in Excel: first 2 cells = left, the rest = right
    const L=c.slice(0,2).filter(Boolean),R=c.slice(2).filter(Boolean);if(L.length)streams[0].push(L);if(R.length)streams[1].push(R)}
  const out=[];let cur=null,sort=0;
  for(const rows of streams)for(const cells of rows){
    const title=cells.length===1&&cells[0].match(/^([A-Z]{1,2}\d?(?:\s*\([^)]*\))?)\s*[–—-]\s*(.+)$/);
    if(title){cur={letter:title[1].trim(),name:title[2].trim(),ingredients:[],instr:'',sort:sort++};out.push(cur);continue}
    if(!cur)continue;
    if(cells.length>=2){const m=cells[1].match(/^([\d.,]+)\s*([a-zA-Z]*)/);if(m){cur.ingredients.push({name:cells[0],qty:parseFloat(m[1].replace(',','.')),unit:normUnit(m[2])});continue}}
    cur.instr=(cur.instr?cur.instr+' ':'')+cells.join(' ')}
  return out}

/* ---------- offline: keep on the phone, send when back online ---------- */
const QK='ko.cookq',CK=d=>'ko.cook.'+d;
const getQ=()=>{try{return JSON.parse(localStorage.getItem(QK)||'[]')}catch(e){return[]}},setQ=a=>{try{localStorage.setItem(QK,JSON.stringify(a))}catch(e){}};
const isNet=e=>!navigator.onLine||/fetch|network|load failed|timeout|offline|internet/i.test(String(e&&e.message||e));
let flushing=false;
async function flush(){if(flushing||!getQ().length)return paintSync();flushing=true;let sentAny=false;
  try{while(getQ().length){const op=getQ()[0];
      try{if(op.t==='line')await DB.cookUpdLine(op.id,op.p);else if(op.t==='mix')await DB.cookUpdMix(op.id,op.p);else if(op.t==='temp'){await DB.cookAddTemp(op.r);if(op.r.temp<75&&DB.notify)DB.notify({kind:'cook_temp',temp_id:op.r.id}).catch(()=>{})}sentAny=true}
      catch(e){if(isNet(e))break;toast('Not saved: '+(e.message||e));sentAny=true}
      const a=getQ();a.shift();setQ(a)}}
  finally{flushing=false;paintSync();if(sentAny&&!getQ().length&&onCookPage()&&navigator.onLine)load(cur.date,true)}}
window.addEventListener('online',()=>flush());
// tell the manager's phone when a time slot is over with things not ticked (sent once, from the cook's phone)
setInterval(()=>{try{if(!cur.data||!onCookPage()||!navigator.onLine||isAdmin()||!DB.notify)return;const now=Date.now(),date=cur.date;if(date!==planDate())return;
  const sent=k=>{const key='ko.cookmiss.'+date+'.'+k;if(localStorage.getItem(key))return true;localStorage.setItem(key,'1');return false};
  const slots=[...new Set(cur.data.lines.map(l=>l.slot))];
  for(const sl of slots){const ls=cur.data.lines.filter(l=>l.slot===sl),e=endMs(date,(ls[0]||{}).slot_end);if(!e||now<e+5*60e3||now>e+4*3600e3)continue;
    if(ls.some(l=>l.status!=='done')&&!sent(sl))DB.notify({kind:'cook_missing',date,slot:sl}).catch(()=>{})}
  const me=endMs(date,MIX_END);if(now>me+5*60e3&&now<me+4*3600e3&&cur.data.mixes.some(m=>m.status!=='done')&&!sent('mixes'))DB.notify({kind:'cook_missing',date,mixes:true}).catch(()=>{})}catch(e){}},60000);setInterval(()=>{if(navigator.onLine)flush()},15000);
function paintSync(){const el=$('#ck_sync');if(!el)return;const n=getQ().length;
  el.innerHTML=!navigator.onLine?'<div class="card" style="background:#1f2937;color:#fff;margin:8px 0">📶 <b>No internet</b> – keep working. '+(n?n+' change'+(n>1?'s':'')+' saved on this phone, ':'')+'they are sent when the internet is back.</div>'
    :n?'<div class="card" style="margin:8px 0">⏳ Sending '+n+' change'+(n>1?'s':'')+'…</div>':''}
window.addEventListener('offline',paintSync);
function applyQ(d){for(const op of getQ()){if(op.t==='line'){const l=d.lines.find(x=>x.id===op.id);if(l)Object.assign(l,op.p)}else if(op.t==='mix'){const m=d.mixes.find(x=>x.id===op.id);if(m)Object.assign(m,op.p)}else if(op.t==='temp'&&!d.temps.some(t=>t.id===op.r.id))d.temps.push({...op.r})}return d}
function act(op){const a=getQ();a.push(op);setQ(a);applyQ(cur.data);try{localStorage.setItem(CK(cur.date),JSON.stringify(cur.data))}catch(e){}draw();flush()}
const uuid=()=>crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16)});

/* ---------- page ---------- */
let cur={date:null,admin:false,data:null,at:0};
const onCookPage=()=>/^#\/(admin\/)?cooking/.test(location.hash);
async function load(date,silent){let d=null;
  try{d=await DB.cookDay(date);try{localStorage.setItem(CK(date),JSON.stringify(d))}catch(e){}}
  catch(e){try{d=JSON.parse(localStorage.getItem(CK(date))||'null')}catch(x){}if(!d){if(!silent)main().innerHTML='<div class="band"><div class="empty">'+(isNet(e)?'No internet and this night’s plan is not saved on this phone yet. Open the Cooking page once with internet.':'Could not load cooking: '+esc(e.message)+(isAdmin()?'. Did you run 13_cooking.sql in Supabase?':''))+'</div></div>';return}}
  if(cur.date!==date)return;cur.data=applyQ(d);cur.at=Date.now();if(!(silent&&document.querySelector('dialog[open]')))draw()}
function render(r){const admin=r.name==='admin'&&isAdmin();if(admin&&r.b==='week')return weekReport(r.c);const day=(admin?r.b:r.a);const date=/^\d{4}-\d{2}-\d{2}$/.test(day||'')?day:planDate();
  cur={date,admin,data:null,at:0};main().innerHTML='<div class="band"><p class="mute">Loading cooking…</p></div>';
  try{const c=JSON.parse(localStorage.getItem(CK(date))||'null');if(c){cur.data=applyQ(c);draw()}}catch(e){}
  if(admin&&!(st.people&&st.people.length))DB.profiles().then(p=>{st.people=p;if(cur.data)draw()}).catch(()=>{});
  load(date);clearInterval(K.st.cookTimer);K.st.cookTimer=setInterval(()=>{if(!onCookPage()){clearInterval(K.st.cookTimer);return}if(navigator.onLine&&!getQ().length&&!document.activeElement.matches('textarea,input'))load(cur.date,true)},30000)}

const pill=(c,txt)=>'<span style="display:inline-block;background:'+c.bg+';color:'+c.fg+';border-radius:8px;padding:3px 10px;font-weight:800;font-size:13px">'+esc(txt)+'</span>';
const lastTemps=(temps,mid)=>{const m={};for(const t of temps.filter(x=>x.mix_id===mid).sort((a,b)=>String(a.at).localeCompare(String(b.at))))m[t.tray]=t;return Object.values(m).sort((a,b)=>a.tray-b.tray)};
const tcol=v=>v<75?{bg:'#DC2626',fg:'#fff'}:v<80?{bg:'#F59E0B',fg:'#2B1600'}:{bg:'#15A34A',fg:'#fff'};

function nightLog(d){const ev=[];
  for(const l of d.lines)if(l.status==='done'&&l.done_at){const diff=l.done_qty!=null&&l.qty!=null&&+l.done_qty!==+l.qty;
    ev.push({at:l.done_at,by:l.done_by,what:(l.kind==='header'?'':'✓ ')+l.item+(l.qty!=null?' – '+(diff?fmtNum(l.done_qty)+' of ':'')+qu(l.qty,l.unit):''),flag:diff?['paused',+l.done_qty<+l.qty?'less':'more']:(l.slot_end&&new Date(l.done_at).getTime()>endMs(cur.date,l.slot_end)?['late','after '+l.slot_end]:null)})}
  for(const t of d.temps){const m=d.mixes.find(x=>x.id===t.mix_id);ev.push({at:t.at,by:t.by_id,what:'🌡 '+(m?m.letter+' – ':'')+'tray '+t.tray+': '+fmtNum(t.temp)+' °C',flag:t.temp<75?['late','under 75']:t.temp<80?['paused','75–79']:['done','OK']})}
  for(const m of d.mixes)if(m.actual&&m.actual.at)ev.push({at:m.actual.at,by:m.actual.by,what:'± Mix '+m.letter+': '+m.actual.note,flag:['paused','changed']});
  for(const m of d.mixes)if(m.status==='done'&&m.done_at)ev.push({at:m.done_at,by:m.done_by,what:'✓ Mix '+m.letter+' – '+m.name+' finished',flag:null});
  return ev.sort((a,b)=>String(a.at).localeCompare(String(b.at)))}
function missing(d,date,now){const late=[];for(const l of d.lines){if(l.status==='done')continue;const e=endMs(date,l.slot_end);if(e&&now>e)late.push(l)}return late}

function draw(){const d=cur.data;if(!d)return;const {date,admin}=cur,now=Date.now(),me=st.me&&st.me.id;
  const base=admin?'#/admin/cooking/':'#/cooking/';
  let h='<div class="band"><div class="row between"><h1 style="margin:0">🔥 Cooking</h1>'+(admin?'':'<button id="ck_home">‹ Prep</button>')+'</div>'+
    (admin?'<div class="row" style="margin-top:6px"><button id="ck_week">📊 Week report</button></div>':'')+'<div class="dayer" style="margin-top:8px"><button data-ckd="'+addDays(date,-1)+'" aria-label="Previous night">‹</button><b>Night to '+esc(dayLabel(date))+'</b><button data-ckd="'+addDays(date,1)+'" aria-label="Next night">›</button></div>'+
    (date!==planDate()?'<div class="viewonly row between"><span>Another night.</span><button data-ckd="'+planDate()+'">Back to tonight</button></div>':'')+'<div id="ck_sync"></div>';
  const lines=d.lines,done=lines.filter(l=>l.status==='done').length,late=missing(d,date,now);
  if(late.length)h+='<div class="card alert"><h3>⚠️ '+late.length+' not ticked in time</h3>'+late.map(l=>'<b>'+esc(l.item)+'</b>'+(l.qty!=null?' '+fmtNum(l.qty)+' '+esc(l.unit):'')+' <span class="small">('+esc(l.slot)+')</span>').join(' · ')+'</div>';
  // ---- manager: select several lines / mixes to delete at once
  if(admin){K.st.ckSel=K.st.ckSel||new Set();for(const id of [...K.st.ckSel])if(!d.lines.some(l=>l.id===id)&&!d.mixes.some(m=>m.id===id))K.st.ckSel.delete(id);
    h+='<div id="ckSelBar" class="card" style="position:sticky;top:0;z-index:5;margin:10px 0;'+(K.st.ckSel.size?'':'display:none;')+'"><div class="row" style="gap:8px;align-items:center"><b id="ckSelN">'+K.st.ckSel.size+' selected</b><button id="ckSelDel" style="color:var(--red)">🗑 Delete selected</button><button id="ckSelNone" class="sm ghost">Clear selection</button></div></div>'}
  const box=(id,extra)=>admin?'<input type="checkbox" data-cks="'+id+'"'+(K.st.ckSel.has(id)?' checked':'')+' aria-label="Select" style="flex:none;width:26px;height:26px;align-self:center'+(extra||'')+'">':'';
  // ---- 1 · night plan
  h+='<h2 style="margin-top:16px">Night plan <span class="pill'+(lines.length&&done===lines.length?' done':'')+'">'+done+'/'+lines.length+'</span></h2>';
  if(!lines.length)h+='<div class="empty">'+(admin?'No night plan yet – paste it below.':'No night plan for this night yet.')+'</div>';
  const slots=[];for(const l of lines){let g=slots.find(s=>s.slot===l.slot);if(!g){g={slot:l.slot,end:l.slot_end,ls:[]};slots.push(g)}g.ls.push(l)}
  for(const g of slots){const n=g.ls.length,dn=g.ls.filter(l=>l.status==='done').length,e=endMs(date,g.end),over=e&&now>e&&dn<n;
    h+='<div class="row between" style="margin:16px 0 6px;padding:8px 12px;border-radius:10px;background:'+(over?'#DC2626':'#111827')+';color:#fff"><b style="font-size:17px">'+(admin?'<input type="checkbox" data-cksg="'+esc(g.slot)+'" aria-label="Select all in this slot" style="width:20px;height:20px;vertical-align:middle;margin-right:8px">':'')+'🕒 '+esc(g.slot||'No time')+'</b><b>'+dn+'/'+n+(dn===n?' ✓':over?' · late':'')+'</b></div>';
    for(const l of g.ls){const isH=l.kind==='header',c=isH?HEAD:(CATS[l.cat]||CATS.veg),ok=l.status==='done',diff=ok&&l.done_qty!=null&&l.qty!=null&&+l.done_qty!==+l.qty;
      h+='<div style="display:flex;gap:8px;align-items:stretch;margin:6px 0" data-slot="'+esc(l.slot)+'">'+box(l.id)+
        '<button data-ln="'+l.id+'" style="flex:1;display:flex;gap:12px;align-items:center;text-align:left;border:0;border-radius:12px;padding:12px 14px;min-height:62px;background:'+c.bg+';color:'+c.fg+';'+(ok?'opacity:.6;':'')+'">'+
        '<span style="flex:none;width:34px;height:34px;border-radius:50%;border:3px solid '+c.fg+';display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:900">'+(ok?'✓':'')+'</span>'+
        '<span style="flex:1;min-width:0"><b style="font-size:18px;'+(ok?'text-decoration:line-through;':'')+'">'+esc(l.item)+'</b>'+(l.instr?'<div style="font-size:14px;font-weight:600;margin-top:2px">'+esc(l.instr)+'</div>':'')+
        (ok?'<div style="font-size:14px;margin-top:3px"><b style="font-size:16px">✓ '+hm(l.done_at)+'</b> · '+esc(pName(l.done_by)||'')+(diff?' · <b>Brought '+fmtNum(l.done_qty)+' of '+esc(qu(l.qty,l.unit))+'</b>':'')+'</div>':'')+'</span>'+
        (l.qty!=null?'<b style="font-size:20px;white-space:nowrap">'+esc(qu(l.qty,l.unit))+'</b>':'')+'</button>'+
        (!isH&&!ok&&l.qty!=null?'<button data-lq="'+l.id+'" aria-label="Brought a different amount" style="flex:none;width:56px;border-radius:12px;font-size:20px;font-weight:900">±</button>':'')+
        (admin?'<button data-le="'+l.id+'" aria-label="Edit or delete" style="flex:none;width:52px;border-radius:12px;font-size:20px">✎</button>':'')+'</div>'}}
  if(admin)h+='<div class="row" style="margin-top:10px"><button id="ck_addl">+ Add ingredient</button></div>';
  if(lines.length)h+='<div class="row" style="gap:6px;margin-top:10px">'+Object.values(CATS).map(c=>pill(c,c.l)).join('')+'</div>';
  // ---- 2 · mixes
  const mixes=[...d.mixes].sort((a,b)=>(a.status==='done')-(b.status==='done')||String(a.letter).localeCompare(String(b.letter),undefined,{numeric:true})||a.sort-b.sort);const mEnd=endMs(date,MIX_END),mLate=now>mEnd&&mixes.some(m=>m.status!=='done');
  h+='<div class="row between" style="margin:26px 0 6px;padding:8px 12px;border-radius:10px;background:'+(mLate?'#DC2626':'#111827')+';color:#fff"><b style="font-size:17px">🕒 '+MIX_FROM+' – '+MIX_END+' · cook and serve</b><b>'+mixes.filter(m=>m.status==='done').length+'/'+mixes.length+(mLate?' · late':'')+'</b></div>';
  h+='<h2 style="margin-top:8px">Cooking mixes <span class="pill'+(mixes.length&&mixes.every(m=>m.status==='done')?' done':'')+'">'+mixes.filter(m=>m.status==='done').length+'/'+mixes.length+'</span></h2><p class="small mute" style="margin-top:0">Core temperature of <b>every tray</b>: at least <b>75 °C</b>, ideally 80 °C.</p>';
  if(!mixes.length)h+='<div class="empty">'+(admin?'No mixes yet – paste them below.':'No mixes for this night yet.')+'</div>';
  for(const m of mixes){const tr=lastTemps(d.temps,m.id),bad=tr.filter(t=>t.temp<75),ok=m.status==='done',next=(tr.reduce((a,t)=>Math.max(a,t.tray),0))+1;
    h+='<div class="card" style="margin:10px 0;'+(ok?'opacity:.6;':'')+'border:3px solid '+(ok?'#15A34A':bad.length?'#DC2626':'transparent')+'"><div class="row" style="gap:10px;align-items:center">'+box(m.id)+'<span style="'+letterStyle(m.letter)+';font-weight:900;font-size:26px;border-radius:10px;padding:6px 14px;min-width:56px;text-align:center">'+esc(m.letter||'·')+'</span><b style="font-size:18px;flex:1">'+esc(m.name)+'</b>'+(ok?'<span class="pill done">✓ Done</span>':'')+(admin?'<button data-me="'+m.id+'" aria-label="Edit or delete" style="min-width:52px;font-size:20px">✎</button>':'')+'</div>'+
      '<table style="margin:8px 0;width:100%"><tbody>'+(m.ingredients||[]).map((i,k)=>{const a=m.actual&&m.actual.ing&&m.actual.ing[k],ch=a&&+a.qty!==+i.qty;
        return '<tr><td style="font-size:16px">'+esc(i.name)+'</td><td class="n" style="font-size:18px">'+(ch?'<s class="mute" style="font-size:14px">'+fmtNum(i.qty)+'</s> <b style="color:#B45309">'+fmtNum(a.qty)+' '+esc(i.unit||'')+'</b>':'<b>'+fmtNum(i.qty)+' '+esc(i.unit||'')+'</b>')+'</td></tr>'}).join('')+'</tbody></table>'+
      (m.actual&&m.actual.note?'<div class="small" style="color:#B45309;font-weight:700;margin:-4px 0 8px">± '+esc(m.actual.note)+' · '+esc(pName(m.actual.by)||'')+' '+hm(m.actual.at)+'</div>':'')+
      (m.instr?'<div style="font-weight:700;margin-bottom:8px">'+esc(m.instr)+'</div>':'')+
      '<div class="row" style="gap:6px;flex-wrap:wrap">'+tr.map(t=>{const c=tcol(t.temp);return '<button data-tt="'+m.id+'|'+t.tray+'" title="Measure this tray again" style="background:'+c.bg+';color:'+c.fg+';border:0;border-radius:10px;padding:8px 12px;font-weight:800">Tray '+t.tray+' · '+fmtNum(t.temp)+' °C · '+hm(t.at)+'</button>'}).join('')+'</div>'+
      (bad.length?'<div style="color:#DC2626;font-weight:800;margin-top:6px">Under 75 °C: keep cooking, then tap the red tray to measure again.</div>':'')+
      (ok?'<div style="margin-top:6px"><b>✓ '+hm(m.done_at)+'</b> · '+esc(pName(m.done_by)||'')+(admin?' · <button class="sm ghost" data-mreopen="'+m.id+'">Reopen</button>':'')+'</div>':
       '<div class="row" style="gap:8px;margin-top:10px"><button data-adj="'+m.id+'" style="min-height:58px;font-size:18px;border-radius:12px;padding:0 14px" aria-label="Change amount">± Amount</button><button data-tt="'+m.id+'|'+next+'" style="flex:1;min-height:58px;font-size:18px;background:#111827;color:#fff;border:0;border-radius:12px">🌡 Tray '+next+' temperature</button>'+(tr.length&&!bad.length?'<button class="go" data-mdone="'+m.id+'" style="flex:1;min-height:58px;font-size:18px">✓ All trays done</button>':'')+'</div>')+'</div>'}
  if(admin)h+='<div class="row" style="margin-top:10px"><button id="ck_addm">+ Add mix</button></div>';
  if(admin){const ev=nightLog(d);h+='<div class="row between" style="margin-top:30px"><h2 style="margin:0">🕒 What happened, hour by hour</h2>'+(ev.length?'<button id="ck_csv">⬇ CSV</button>':'')+'</div>'+
    (ev.length?'<div class="scroll" style="margin-top:8px"><table class="stack"><thead><tr><th>Time</th><th>What</th><th>Who</th><th></th></tr></thead><tbody>'+ev.map(e=>'<tr><td data-l="Time"><b>'+hm(e.at)+'</b></td><td data-l="What">'+esc(e.what)+'</td><td data-l="Who">'+esc(pName(e.by)||'')+'</td><td data-l="">'+(e.flag?'<span class="pill '+e.flag[0]+'">'+esc(e.flag[1])+'</span>':'')+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty">Nothing ticked yet this night.</div>')}
  // ---- admin: who can open Cooking
  if(admin){const ppl=(st.people||[]).filter(p=>p.active&&!p.is_admin);
    h+='<h2 style="margin-top:30px">🔒 Who can open Cooking</h2><p class="small mute" style="margin-top:0">Only the people ticked here (and admins) see Cooking. Tap a name to give or take away access – e.g. when the cook is off.</p><div class="row" style="gap:6px">'+
      ppl.map(p=>'<button data-acc="'+p.id+'" class="'+(p.can_cook?'pri':'')+'" style="min-height:44px">'+(p.can_cook?'🔥 ':'')+esc(p.name)+'</button>').join('')+'</div>'}
  // ---- admin: paste the plan
  if(admin)h+='<h2 style="margin-top:30px">Paste the plan for '+esc(dayLabel(date))+'</h2><p class="small mute" style="margin-top:0">Copy from Excel and paste. Night plan columns: <b>Time · Ingredient · Quantity · Instructions</b> (rows without quantity = yellow title rows). Mixes: the title row “C – Dish name”, then ingredient + quantity rows, then the instruction row. Pasting replaces that part of the plan.</p>'+
    '<div class="form" style="grid-template-columns:1fr 1fr;gap:12px"><label>Night plan<textarea id="ck_pl" data-keep rows="8" placeholder="00:15-01:00\tMakhani Sauce\t64kg\tDefrost"></textarea><button id="ck_pl_go" style="margin-top:6px">Replace night plan</button></label>'+
    '<label>Cooking mixes<textarea id="ck_mx" data-keep rows="8" placeholder="F – Chicken in mushroom sauce\nMushroom Sauce\t22.95 kg\nMix everything together and cook at 180C until it reaches 80C."></textarea><button id="ck_mx_go" style="margin-top:6px">Replace mixes</button></label></div><div id="ck_prev"></div>';
  h+='</div>';
  const keep={pl:$('#ck_pl')?.value,mx:$('#ck_mx')?.value,y:window.scrollY};
  main().innerHTML=h;if(keep.pl&&$('#ck_pl'))$('#ck_pl').value=keep.pl;if(keep.mx&&$('#ck_mx'))$('#ck_mx').value=keep.mx;window.scrollTo(0,keep.y);paintSync();
  // ---- actions
  main().querySelectorAll('[data-ckd]').forEach(b=>b.onclick=()=>go(base+b.dataset.ckd));
  if($('#ck_home'))$('#ck_home').onclick=()=>go('#/');if($('#ck_week'))$('#ck_week').onclick=()=>go('#/admin/cooking/week/'+date);
  main().querySelectorAll('[data-ln]').forEach(b=>b.onclick=()=>{const l=d.lines.find(x=>x.id===b.dataset.ln);if(!l)return;
    if(l.status==='done'){act({t:'line',id:l.id,p:{status:'todo',done_qty:null,done_by:null,done_at:null}});return}
    act({t:'line',id:l.id,p:{status:'done',done_qty:null,done_by:me,done_at:new Date().toISOString()}});
    toast('✓ '+l.item,()=>act({t:'line',id:l.id,p:{status:'todo',done_qty:null,done_by:null,done_at:null}}))});
  main().querySelectorAll('[data-lq]').forEach(b=>b.onclick=()=>qtyDialog(d.lines.find(x=>x.id===b.dataset.lq)));
  main().querySelectorAll('[data-adj]').forEach(b=>b.onclick=()=>adjustDialog(d.mixes.find(x=>x.id===b.dataset.adj)));
  main().querySelectorAll('[data-tt]').forEach(b=>b.onclick=()=>{const [id,tray]=b.dataset.tt.split('|');tempDialog(d.mixes.find(x=>x.id===id),+tray)});
  main().querySelectorAll('[data-mdone]').forEach(b=>b.onclick=()=>{const m=d.mixes.find(x=>x.id===b.dataset.mdone);act({t:'mix',id:m.id,p:{status:'done',done_by:me,done_at:new Date().toISOString()}});toast('✓ '+m.letter+' – '+m.name)});
  main().querySelectorAll('[data-mreopen]').forEach(b=>b.onclick=()=>act({t:'mix',id:b.dataset.mreopen,p:{status:'todo',done_by:null,done_at:null}}));
  if(!admin)return;
  if($('#ck_csv'))$('#ck_csv').onclick=()=>{const ev=nightLog(d),q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
    const csv='Date,Time,What,Who,Note\n'+ev.map(e=>[date,hm(e.at),e.what,pName(e.by)||'',e.flag?e.flag[1]:''].map(q).join(',')).join('\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));a.download='cooking-night-'+date+'.csv';document.body.appendChild(a);a.click();a.remove()};
  const paint=()=>{const b=$('#ckSelBar');if(!b)return;b.style.display=K.st.ckSel.size?'':'none';$('#ckSelN').textContent=K.st.ckSel.size+' selected'};
  main().querySelectorAll('[data-cks]').forEach(c=>c.onchange=()=>{c.checked?K.st.ckSel.add(c.dataset.cks):K.st.ckSel.delete(c.dataset.cks);paint()});
  main().querySelectorAll('[data-cksg]').forEach(c=>c.onchange=()=>{main().querySelectorAll('[data-slot]').forEach(row=>{if(row.dataset.slot!==c.dataset.cksg)return;const x=row.querySelector('[data-cks]');if(!x)return;x.checked=c.checked;c.checked?K.st.ckSel.add(x.dataset.cks):K.st.ckSel.delete(x.dataset.cks)});paint()});
  $('#ckSelNone').onclick=()=>{K.st.ckSel.clear();main().querySelectorAll('[data-cks],[data-cksg]').forEach(x=>x.checked=false);paint()};
  $('#ckSelDel').onclick=async e=>{const b=e.target,ids=[...K.st.ckSel];if(!ids.length)return;
    const nm=ids.filter(id=>d.mixes.some(m=>m.id===id)).length;
    if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure? Delete '+ids.length+(nm?' (incl. '+nm+' mix'+(nm>1?'es':'')+' + temperatures)':'');setTimeout(()=>{if(b.isConnected){b.textContent='🗑 Delete selected';delete b.dataset.sure}},4000);return}
    b.disabled=true;let n=0;for(const id of ids){try{if(d.mixes.some(m=>m.id===id))await DB.cookDelMix(id);else await DB.cookDelLine(id);n++;K.st.ckSel.delete(id)}catch(x){err(x);break}}
    toast(n+' deleted');load(cur.date)};
  main().querySelectorAll('[data-le]').forEach(b=>b.onclick=()=>lineDialog(d.lines.find(x=>x.id===b.dataset.le)));
  main().querySelectorAll('[data-me]').forEach(b=>b.onclick=()=>mixDialog(d.mixes.find(x=>x.id===b.dataset.me)));
  $('#ck_addl').onclick=()=>lineDialog(null);$('#ck_addm').onclick=()=>mixDialog(null);
  main().querySelectorAll('[data-acc]').forEach(b=>b.onclick=async()=>{const p=st.people.find(x=>x.id===b.dataset.acc);if(!p)return;const on=!p.can_cook;
    try{await DB.updateProfile(p.id,{can_cook:on});p.can_cook=on;toast(on?'🔥 '+p.name+' can open Cooking.':p.name+' can no longer open Cooking.');draw()}catch(e){err(/can_cook/.test(e.message||'')?new Error('Run 14_cooking_access.sql in Supabase first.'):e)}});
  const prev=(kind)=>{const t=$(kind==='lines'?'#ck_pl':'#ck_mx').value;const rows=kind==='lines'?parsePlan(t,d.cats):parseMixes(t);
    $('#ck_prev').innerHTML=rows.length?'<div class="card" style="margin-top:10px">Will '+(kind==='lines'?'create <b>'+rows.filter(r=>r.kind==='line').length+' ingredients</b> in <b>'+new Set(rows.map(r=>r.slot)).size+' time slots</b>':'create <b>'+rows.length+' mixes</b>: '+rows.map(m=>esc(m.letter)).join(', '))+'.</div>':'';return rows};
  $('#ck_pl').oninput=()=>prev('lines');$('#ck_mx').oninput=()=>prev('mixes');
  const save=async(kind,btn)=>{const rows=prev(kind);if(!rows.length||(kind==='lines'&&!rows.some(r=>r.kind==='line')))return toast('No ingredients with a quantity found – copy the table from Excel (Time · Ingredient · Quantity · Instructions).');
    const started=kind==='lines'?d.lines.some(l=>l.status==='done'):d.mixes.some(m=>m.status==='done'||d.temps.some(t=>t.mix_id===m.id));
    if(started&&!btn.dataset.sure){btn.dataset.sure=1;btn.textContent='Ticks already made – tap again to replace';return}
    btn.disabled=true;try{await DB.cookReplace(date,kind==='lines'?rows:[],kind==='mixes'?rows:[],kind);$(kind==='lines'?'#ck_pl':'#ck_mx').value='';$('#ck_prev').innerHTML='';toast(kind==='lines'?'Night plan saved.':'Mixes saved.');load(date)}catch(e){err(e);btn.disabled=false}};
  $('#ck_pl_go').onclick=e=>save('lines',e.target);$('#ck_mx_go').onclick=e=>save('mixes',e.target)}

/* ---------- manager: edit / delete / add ---------- */
const slotEnd=slot=>{const m=String(slot||'').match(/(\d{1,2})[:.](\d{2})\s*$/);return m?m[1].padStart(2,'0')+':'+m[2]:null};
function lineDialog(l){const d=cur.data,dlg=$('#dlg'),isNew=!l;l=l||{kind:'line',item:'',qty:null,unit:'kg',instr:'',slot:(d.lines[d.lines.length-1]||{}).slot||'',cat:'veg'};
  const slots=[...new Set(d.lines.map(x=>x.slot).filter(Boolean))];
  dlg.innerHTML='<form class="in" method="dialog"><h2 style="margin-top:0">'+(isNew?'Add ingredient':'Edit')+'</h2><div class="form" style="grid-template-columns:1fr">'+
    '<label>Ingredient (or title)<input id="le_i" value="'+esc(l.item)+'" required></label>'+
    (l.kind==='header'?'':'<div class="row" style="gap:8px"><label style="flex:1">Quantity<input id="le_q" type="number" inputmode="decimal" step="any" value="'+(l.qty==null?'':l.qty)+'"></label><label style="flex:1">Unit<input id="le_u" value="'+esc(l.unit||'')+'" list="le_ul"></label><datalist id="le_ul"><option>kg</option><option>g</option><option>trays</option><option>pcs</option><option>box</option><option>l</option><option>can</option></datalist></div>'+
      '<label>Instructions<input id="le_n" value="'+esc(l.instr||'')+'"></label>'+
      '<label>Colour<select id="le_c">'+Object.entries(CATS).map(([k,v])=>'<option value="'+k+'"'+(k===l.cat?' selected':'')+'>'+v.l+'</option>').join('')+'</select></label>')+
    '<label>Time slot<input id="le_s" value="'+esc(l.slot||'')+'" list="le_sl" placeholder="01:00-04:00"></label><datalist id="le_sl">'+slots.map(x=>'<option>'+esc(x)+'</option>').join('')+'</datalist></div>'+
    '<div class="row" style="margin-top:12px"><button class="pri" value="ok">Save</button><button value="cancel" formnovalidate>Cancel</button>'+(isNew?'':'<button type="button" id="le_del" style="margin-left:auto;color:var(--red)">🗑 Delete</button>')+'</div></form>';
  if(!isNew)dlg.querySelector('#le_del').onclick=async e=>{const b=e.target;if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure? Tap again';return}
    try{await DB.cookDelLine(l.id);dlg.close();toast('Deleted: '+l.item);load(cur.date)}catch(x){err(x)}};
  dlg.onclose=async()=>{if(dlg.returnValue!=='ok')return;const g=id=>dlg.querySelector(id);const slot=g('#le_s').value.replace(/\s+/g,'');
    const p={item:g('#le_i').value.trim(),slot,slot_end:slotEnd(slot)};if(!p.item)return;
    if(l.kind!=='header'){const q=String(g('#le_q').value).replace(',','.');p.qty=q===''?null:parseFloat(q);p.unit=normUnit(g('#le_u').value.trim());p.instr=g('#le_n').value.trim();p.cat=g('#le_c').value}
    try{if(isNew){p.kind='line';p.sort=d.lines.reduce((a,x)=>Math.max(a,x.sort||0),0)+1;p.date=cur.date;await DB.cookAddLine(p)}else await DB.cookUpdLine(l.id,p);
      if(p.cat&&p.cat!==l.cat){await DB.cookSetCat(key(p.item),p.cat).catch(()=>{})}
      toast(isNew?'Added: '+p.item:'Saved: '+p.item);load(cur.date)}catch(x){err(x)}};
  dlg.returnValue='';dlg.showModal()}
function mixDialog(m){const d=cur.data,dlg=$('#dlg'),isNew=!m;m=m||{letter:'',name:'',ingredients:[],instr:''};
  const ing=(m.ingredients||[]).map(i=>i.name+' | '+fmtNum(i.qty)+' '+(i.unit||'')).join('\n');
  dlg.innerHTML='<form class="in" method="dialog" style="max-height:85vh;overflow:auto"><h2 style="margin-top:0">'+(isNew?'Add mix':'Edit mix')+'</h2><div class="form" style="grid-template-columns:1fr">'+
    '<div class="row" style="gap:8px"><label style="width:90px">Letter<input id="me_l" value="'+esc(m.letter)+'"></label><label style="flex:1">Dish<input id="me_n" value="'+esc(m.name)+'" required></label></div>'+
    '<label>Ingredients – one per line: name | quantity unit<textarea id="me_i" rows="6">'+esc(ing)+'</textarea></label>'+
    '<label>Instructions<textarea id="me_x" rows="3">'+esc(m.instr||'')+'</textarea></label></div>'+
    '<div class="row" style="margin-top:12px"><button class="pri" value="ok">Save</button><button value="cancel" formnovalidate>Cancel</button>'+(isNew?'':'<button type="button" id="me_del" style="margin-left:auto;color:var(--red)">🗑 Delete</button>')+'</div></form>';
  if(!isNew)dlg.querySelector('#me_del').onclick=async e=>{const b=e.target;if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure? Temperatures go too';return}
    try{await DB.cookDelMix(m.id);dlg.close();toast('Deleted: '+m.letter+' – '+m.name);load(cur.date)}catch(x){err(x)}};
  dlg.onclose=async()=>{if(dlg.returnValue!=='ok')return;const g=id=>dlg.querySelector(id);
    const ingredients=g('#me_i').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(x=>{const parts=x.split(/\s*[|\t]\s*/);let name=parts[0],q=parts[1]||'';
      if(parts.length<2){const mm=x.match(/^(.*?)\s+([\d.,]+)\s*([a-zA-Z]*)$/);if(mm){name=mm[1];q=mm[2]+' '+mm[3]}}
      const qm=q.match(/([\d.,]+)\s*([a-zA-Z]*)/);return {name:name.trim(),qty:qm?parseFloat(qm[1].replace(',','.')):null,unit:qm?normUnit(qm[2]):''}});
    const p={letter:g('#me_l').value.trim(),name:g('#me_n').value.trim(),ingredients,instr:g('#me_x').value.trim()};if(!p.name)return;
    try{if(isNew){p.sort=d.mixes.reduce((a,x)=>Math.max(a,x.sort||0),0)+1;p.date=cur.date;await DB.cookAddMix(p)}else await DB.cookUpdMix(m.id,p);toast('Saved: '+p.letter+' – '+p.name);load(cur.date)}catch(x){err(x)}};
  dlg.returnValue='';dlg.showModal()}

/* ---------- cook: change the amount of a mix – the app does the maths ---------- */
// pack size of frozen / bagged products (kg). Changes go in whole packs. Tomato Sauce = 10 kg bags, used loose → normal steps.
const PACK={'makhani sauce':2,'mushroom sauce':1.5,'phanaeng curry':1.5,'panang curry':1.5,'vegan bolognese':0.41,'yellow thai curry':1.5};
const packOf=(name,unit)=>/^(kg|)$/i.test(unit||'')?PACK[key(name)]||null:null;
const round=(v,u)=>/^(pcs|stk|can|box)$/i.test(u||'')?Math.round(v):Math.round(v*20)/20;   // pieces whole, kg / l to 50 g
function adjustDialog(m){if(!m)return;const d=cur.data,dlg=$('#dlg'),base=(m.ingredients||[]).map(i=>({...i,qty:+i.qty}));
  const prev=m.actual&&m.actual.ing?m.actual.ing.map(i=>+i.qty):base.map(i=>i.qty);let pick=0,newQ=prev[0];
  const lineOf=name=>d.lines.find(l=>l.kind!=='header'&&key(l.item)===key(name));
  const draw2=()=>{const f=base[pick].qty?newQ/base[pick].qty:1,res=base.map((i,k)=>k===pick?newQ:round(i.qty*f,i.unit));
    const deltas=base.map((i,k)=>round(res[k]-prev[k],i.unit));
    dlg.querySelector('#ad_tab').innerHTML=base.map((i,k)=>{const dd=round(res[k]-i.qty,i.unit);return '<tr><td>'+esc(i.name)+'</td><td class="n mute">'+fmtNum(i.qty)+'</td><td class="n"><b style="font-size:18px'+(dd?';color:#B45309':'')+'">'+fmtNum(res[k])+' '+esc(i.unit||'')+'</b>'+(dd?' <span class="small">('+(dd>0?'+':'')+fmtNum(dd)+')</span>':'')+'</td></tr>'}).join('');
    const links=base.map((i,k)=>({k,l:lineOf(i.name),dd:deltas[k]})).filter(x=>x.l&&x.dd);
    dlg.querySelector('#ad_links').innerHTML=links.length?'<div style="font-weight:800;margin:10px 0 4px">Night plan – did you also defrost / bring a different amount?</div>'+links.map(x=>{const now=x.l.done_qty!=null?+x.l.done_qty:+x.l.qty,to=round(now+x.dd,x.l.unit);
      return '<label class="chk" style="display:flex;gap:8px;align-items:center;padding:6px 0"><input type="checkbox" data-adl="'+x.l.id+'|'+to+'" style="width:24px;height:24px"> Yes: <b>'+esc(x.l.item)+'</b> '+fmtNum(now)+' → <b>'+fmtNum(to)+' '+esc(x.l.unit||'')+'</b></label>'}).join('')+'<div class="small mute">Leave empty if the night plan amount stays the same.</div>':'';
    dlg._res=res};
  dlg.innerHTML='<form class="in" method="dialog" style="max-height:88vh;overflow:auto"><h2 style="margin-top:0"><span style="'+letterStyle(m.letter)+';border-radius:8px;padding:2px 10px">'+esc(m.letter)+'</span> '+esc(m.name)+'</h2>'+
    '<div style="font-weight:800;margin-bottom:4px">1 · What changes?</div><div class="row" style="gap:6px;flex-wrap:wrap">'+base.map((i,k)=>'<button type="button" data-adi="'+k+'"'+(k===0?' class="pri"':'')+'>'+esc(i.name)+'</button>').join('')+'</div>'+
    '<div style="font-weight:800;margin:12px 0 4px">2 · How much?</div><div class="row" id="ad_chips" style="gap:6px;flex-wrap:wrap"></div>'+
    '<div class="row" style="gap:8px;align-items:center;margin-top:8px"><span>New amount:</span><input id="ad_q" type="number" inputmode="decimal" step="any" style="width:120px;font-size:22px;text-align:center"><b id="ad_u"></b></div>'+
    '<div style="font-weight:800;margin:12px 0 4px">3 · The app calculates the rest</div><table style="width:100%"><thead><tr><th></th><th class="n">Plan</th><th class="n">Now</th></tr></thead><tbody id="ad_tab"></tbody></table><div id="ad_links"></div>'+
    '<div class="row" style="margin-top:12px"><button class="go" value="ok" style="flex:1;min-height:56px;font-size:18px">✓ Save</button><button value="cancel" formnovalidate style="min-height:56px">Cancel</button>'+(m.actual?'<button type="button" id="ad_reset" style="min-height:56px">Back to plan</button>':'')+'</div></form>';
  const chips=()=>{const pk=packOf(base[pick].name,base[pick].unit),el=dlg.querySelector('#ad_chips');
    const vals=pk?[-3,-2,-1,1,2,3].map(n=>[n*pk,(n>0?'+':'')+n+' bag'+(Math.abs(n)>1?'s':'')+'<br><span class="small">'+(n>0?'+':'')+fmtNum(Math.round(n*pk*1000)/1000)+' kg</span>']):[-2,-1.5,-1,-0.5,0.5,1,1.5,2].map(v=>[v,(v>0?'+':'')+v]);
    el.innerHTML=(pk?'<div class="small mute" style="flex-basis:100%">Bags of '+fmtNum(pk)+' kg</div>':'')+vals.map(([v,l])=>'<button type="button" data-adv="'+v+'" style="min-width:64px;min-height:50px;font-size:16px;font-weight:800;line-height:1.1">'+l+'</button>').join('');
    el.querySelectorAll('[data-adv]').forEach(b=>b.onclick=()=>{newQ=Math.max(0,Math.round((newQ+ +b.dataset.adv)*1000)/1000);q.value=fmtNum(newQ);draw2()})};
  const q=dlg.querySelector('#ad_q'),setPick=k=>{pick=k;newQ=prev[k];q.value=fmtNum(newQ);dlg.querySelector('#ad_u').textContent=base[k].unit||'';dlg.querySelectorAll('[data-adi]').forEach(b=>b.classList.toggle('pri',+b.dataset.adi===k));chips();draw2()};
  dlg.querySelectorAll('[data-adi]').forEach(b=>b.onclick=()=>setPick(+b.dataset.adi));
  q.oninput=()=>{const v=parseFloat(String(q.value).replace(',','.'));if(v>=0){newQ=v;draw2()}};
  if(dlg.querySelector('#ad_reset'))dlg.querySelector('#ad_reset').onclick=()=>{dlg.close();act({t:'mix',id:m.id,p:{actual:null}});toast('Back to the planned amounts')};
  setPick(0);
  dlg.onclose=()=>{if(dlg.returnValue!=='ok')return;const res=dlg._res;const ch=base.map((i,k)=>({i,k,dd:round(res[k]-i.qty,i.unit)})).filter(x=>x.dd);
    if(!ch.length){act({t:'mix',id:m.id,p:{actual:null}});return}
    const note=ch.map(x=>x.i.name+' '+(x.dd>0?'+':'')+fmtNum(x.dd)+' '+(x.i.unit||'')).join(', ');
    act({t:'mix',id:m.id,p:{actual:{ing:base.map((i,k)=>({name:i.name,qty:res[k],unit:i.unit})),note,by:st.me.id,at:new Date().toISOString()}}});
    dlg.querySelectorAll('[data-adl]:checked').forEach(c=>{const [id,to]=c.dataset.adl.split('|'),l=d.lines.find(x=>x.id===id);if(!l)return;
      act({t:'line',id,p:{status:'done',done_qty:+to,done_by:l.done_by||st.me.id,done_at:l.done_at||new Date().toISOString()}})});
    toast('± '+m.letter+': '+note)};
  dlg.returnValue='';dlg.showModal()}

/* ---------- dialogs: big buttons, few taps ---------- */
function qtyDialog(l){if(!l)return;const dlg=$('#dlg');let v=+l.qty;const pk=packOf(l.item,l.unit),step=pk||(v>=20?1:v>=5?0.5:v>=1?0.1:1);
  dlg.innerHTML='<form class="in" method="dialog"><h2 style="margin-top:0">'+esc(l.item)+'</h2><p class="mute" style="margin-top:0">Planned '+fmtNum(l.qty)+' '+esc(l.unit)+'. How much did you bring?'+(pk?' <b>− / + = one bag of '+fmtNum(pk)+' kg</b>':'')+'</p>'+
    '<div class="row" style="gap:8px;align-items:center"><button type="button" id="qm" style="width:70px;min-height:64px;font-size:28px">−</button><input id="qv" type="number" inputmode="decimal" step="any" value="'+fmtNum(v)+'" style="flex:1;font-size:28px;text-align:center;min-height:64px"><button type="button" id="qp" style="width:70px;min-height:64px;font-size:28px">+</button></div><p class="mute" style="text-align:center">'+esc(l.unit)+'</p>'+
    '<div class="row" style="margin-top:8px"><button class="go" value="ok" style="flex:1;min-height:58px;font-size:18px">✓ Save</button><button value="cancel" formnovalidate style="min-height:58px">Cancel</button></div></form>';
  const r=x=>Math.round(x*1000)/1000;dlg.querySelector('#qm').onclick=()=>{const i=dlg.querySelector('#qv');i.value=r(Math.max(0,(parseFloat(i.value)||0)-step))};dlg.querySelector('#qp').onclick=()=>{const i=dlg.querySelector('#qv');i.value=r((parseFloat(i.value)||0)+step)};
  dlg.onclose=()=>{if(dlg.returnValue!=='ok')return;const q=parseFloat(String(dlg.querySelector('#qv').value).replace(',','.'));if(!(q>=0))return;
    act({t:'line',id:l.id,p:{status:'done',done_qty:q,done_by:st.me.id,done_at:new Date().toISOString()}});toast('✓ '+l.item+' – '+fmtNum(q)+' '+l.unit)};
  dlg.returnValue='';dlg.showModal();setTimeout(()=>dlg.querySelector('#qv').select(),50)}
function tempDialog(m,tray){if(!m)return;const dlg=$('#dlg');
  dlg.innerHTML='<form class="in" method="dialog"><h2 style="margin-top:0">'+esc(m.letter)+' – Tray '+tray+'</h2><p class="mute" style="margin-top:0">'+esc(m.name)+'. Core temperature:</p>'+
    '<div class="row" style="gap:8px;align-items:center"><input id="tv" type="number" inputmode="decimal" step="0.1" min="0" max="150" placeholder="°C" style="flex:1;font-size:34px;text-align:center;min-height:72px"><b style="font-size:26px">°C</b></div><p id="tmsg" style="font-weight:800;min-height:22px;text-align:center"></p>'+
    '<div class="row"><button class="go" value="ok" style="flex:1;min-height:58px;font-size:18px">Save</button><button value="cancel" formnovalidate style="min-height:58px">Cancel</button></div></form>';
  const i=dlg.querySelector('#tv'),msg=dlg.querySelector('#tmsg');
  i.oninput=()=>{const v=parseFloat(String(i.value).replace(',','.'));if(!(v>=0)){msg.textContent='';return}const c=tcol(v);msg.style.color=c.bg;msg.textContent=v<75?'Under 75 °C – keep cooking':v<80?'OK – ideally 80 °C':'Perfect'};
  dlg.onclose=()=>{if(dlg.returnValue!=='ok')return;const v=parseFloat(String(i.value).replace(',','.'));if(!(v>=0&&v<=150))return toast('Write the temperature.');
    act({t:'temp',r:{id:uuid(),mix_id:m.id,tray,temp:v,by_id:st.me.id,at:new Date().toISOString()}});
    toast(v<75?'🔴 Tray '+tray+': '+fmtNum(v)+' °C – keep cooking and measure again':'🟢 Tray '+tray+': '+fmtNum(v)+' °C')};
  dlg.returnValue='';dlg.showModal();setTimeout(()=>i.focus(),50)}

/* ---------- manager alert on the admin screen ---------- */
async function alertInto(el){if(!el||!isAdmin())return;const date=planDate();let d=null;
  try{d=await DB.cookDay(date)}catch(e){return}const now=Date.now(),late=missing(d,date,now);
  const lowMix=d.mixes.filter(m=>lastTemps(d.temps,m.id).some(t=>t.temp<75)&&m.status!=='done');const openMix=now>endMs(date,MIX_END)?d.mixes.filter(m=>m.status!=='done'):[];
  if(!late.length&&!lowMix.length&&!openMix.length){el.innerHTML='';return}
  el.innerHTML='<div class="card alert"><h3>🔥 Cooking – night to '+esc(dayLabel(date))+'</h3>'+(late.length?'<div><b>'+late.length+' not brought / done in time:</b> '+late.map(l=>esc(l.item)).join(', ')+'</div>':'')+(openMix.length?'<div style="margin-top:4px"><b>Not finished by '+MIX_END+':</b> '+openMix.map(m=>esc(m.letter+' – '+m.name)).join(', ')+'</div>':'')+(lowMix.length?'<div style="margin-top:4px"><b>Under 75 °C:</b> '+lowMix.map(m=>esc(m.letter+' – '+m.name)).join(', ')+'</div>':'')+
    '<div style="margin-top:8px"><a class="pill late" href="#/admin/cooking/'+date+'" style="text-decoration:none;padding:8px 14px">Open cooking ›</a></div></div>'}

/* ---------- manager: week report (for meetings) ---------- */
async function weekReport(day){const t=/^\d{4}-\d{2}-\d{2}$/.test(day||'')?day:planDate();const dw=new Date(t+'T12:00:00').getDay(),from=addDays(t,-((dw+6)%7)),to=addDays(from,6);
  main().innerHTML='<div class="band"><p class="mute">Loading week…</p></div>';let d;try{d=await DB.cookRange(from,to)}catch(e){main().innerHTML='<div class="band"><div class="empty">Could not load: '+esc(e.message)+'</div></div>';return}
  if(!(st.people&&st.people.length))try{st.people=await DB.profiles()}catch(e){}
  const nights=[],per={},P=id=>per[id]=per[id]||{ticks:0,late:0,diff:0,trays:0,low:0};
  for(let i=0;i<7;i++){const dt=addDays(from,i),L=d.lines.filter(l=>l.date===dt&&l.kind!=='header'),M=d.mixes.filter(m=>m.date===dt);if(!L.length&&!M.length)continue;
    const T=d.temps.filter(x=>M.some(m=>m.id===x.mix_id));const late=L.filter(l=>l.slot_end&&(l.status!=='done'||new Date(l.done_at).getTime()>endMs(dt,l.slot_end)));
    const diff=L.filter(l=>l.status==='done'&&l.done_qty!=null&&l.qty!=null&&+l.done_qty!==+l.qty);
    nights.push({dt,items:L.length,done:L.filter(l=>l.status==='done').length,miss:L.filter(l=>l.status!=='done'),late:late.filter(l=>l.status==='done'),diff,mix:M.length,mixDone:M.filter(m=>m.status==='done').length,trays:T.length,low:T.filter(x=>x.temp<75),lastMix:M.filter(m=>m.done_at).map(m=>m.done_at).sort().pop(),M});
    for(const l of L)if(l.status==='done'&&l.done_by){const p=P(l.done_by);p.ticks++;if(late.includes(l))p.late++;if(diff.includes(l))p.diff++}
    for(const x of T){const p=P(x.by_id);p.trays++;if(x.temp<75)p.low++}}
  const pill=(n,c)=>n?'<span class="pill '+c+'">'+n+'</span>':'<span class="mute">0</span>';
  let h='<div class="band"><p class="small"><a href="#/admin/cooking/'+t+'">‹ Cooking</a></p><h1>📊 Cooking · week report</h1><div class="dayer"><button data-wk="'+addDays(from,-7)+'" aria-label="Previous week">‹</button><b>'+esc(dayLabel(from))+' – '+esc(dayLabel(to))+'</b><button data-wk="'+addDays(from,7)+'" aria-label="Next week">›</button></div>';
  if(!nights.length)h+='<div class="empty">No cooking plans this week.</div>';
  else{const sum=k=>nights.reduce((a,n)=>a+(Array.isArray(n[k])?n[k].length:n[k]),0);
    h+='<div class="row" style="gap:8px;margin:12px 0;flex-wrap:wrap">'+[['Nights',nights.length],['Ingredients ticked',sum('done')+'/'+sum('items')],['Not ticked',sum('miss')],['Ticked late',sum('late')],['Other quantity',sum('diff')],['Trays measured',sum('trays')],['Under 75 °C',sum('low')],['Mixes finished',sum('mixDone')+'/'+sum('mix')]].map(([l,v])=>'<div class="card" style="margin:0;padding:10px 14px;min-width:120px"><div class="small mute">'+l+'</div><b style="font-size:22px">'+v+'</b></div>').join('')+'</div>';
    h+='<h2>Night by night</h2><div class="scroll"><table class="stack"><thead><tr><th>Night to</th><th class="n">Ticked</th><th>Not ticked</th><th>Late</th><th>Other qty</th><th class="n">Trays</th><th>Under 75 °C</th><th class="n">Mixes</th><th>Last mix</th></tr></thead><tbody>'+
      nights.map(n=>'<tr><td data-l="Night to"><a href="#/admin/cooking/'+n.dt+'">'+esc(dayLabel(n.dt))+'</a></td><td data-l="Ticked" class="n">'+n.done+'/'+n.items+'</td><td data-l="Not ticked">'+(n.miss.length?'<span class="pill late">'+n.miss.length+'</span> <span class="small">'+n.miss.slice(0,3).map(l=>esc(l.item)).join(', ')+'</span>':'<span class="mute">0</span>')+'</td><td data-l="Late">'+pill(n.late.length,'paused')+'</td>'+
        '<td data-l="Other qty">'+(n.diff.length?'<span class="small">'+n.diff.slice(0,3).map(l=>esc(l.item)+' '+fmtNum(l.done_qty)+'/'+fmtNum(l.qty)).join(', ')+'</span>':'<span class="mute">0</span>')+'</td><td data-l="Trays" class="n">'+n.trays+'</td>'+
        '<td data-l="Under 75 °C">'+(n.low.length?'<span class="pill late">'+n.low.length+'</span> <span class="small">'+n.low.slice(0,3).map(x=>{const m=n.M.find(y=>y.id===x.mix_id);return esc((m?m.letter:'')+' '+fmtNum(x.temp)+'°')}).join(', ')+'</span>':'<span class="mute">0</span>')+'</td><td data-l="Mixes" class="n">'+n.mixDone+'/'+n.mix+'</td><td data-l="Last mix">'+(n.lastMix?hm(n.lastMix):'')+'</td></tr>').join('')+'</tbody></table></div>';
    const ids=Object.keys(per);if(ids.length)h+='<h2>Per person</h2><div class="scroll"><table class="stack"><thead><tr><th>Person</th><th class="n">Ticked</th><th>Late</th><th>Other qty</th><th class="n">Trays measured</th><th>Under 75 °C</th></tr></thead><tbody>'+
      ids.map(id=>{const p=per[id];return '<tr><td data-l="Person"><b>'+esc(pName(id)||'?')+'</b></td><td data-l="Ticked" class="n">'+p.ticks+'</td><td data-l="Late">'+pill(p.late,'paused')+'</td><td data-l="Other qty">'+pill(p.diff,'paused')+'</td><td data-l="Trays" class="n">'+p.trays+'</td><td data-l="Under 75 °C">'+pill(p.low,'late')+'</td></tr>'}).join('')+'</tbody></table></div>';
    h+='<p class="small mute">“Under 75 °C” counts every reading under 75 °C, also trays that were cooked more and measured again. “Late” = ticked after the end of its time slot.</p><div class="row"><button id="wk_csv">⬇ CSV</button></div>'}
  main().innerHTML=h+'</div>';
  main().querySelectorAll('[data-wk]').forEach(b=>b.onclick=()=>go('#/admin/cooking/week/'+b.dataset.wk));
  if($('#wk_csv'))$('#wk_csv').onclick=()=>{const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
    const rows=[['Night to','Ingredients','Ticked','Not ticked','Ticked late','Other quantity','Trays measured','Under 75 °C','Mixes','Mixes finished','Last mix']].concat(nights.map(n=>[n.dt,n.items,n.done,n.miss.map(l=>l.item).join('; '),n.late.length,n.diff.map(l=>l.item+' '+l.done_qty+'/'+l.qty).join('; '),n.trays,n.low.length,n.mix,n.mixDone,n.lastMix?hm(n.lastMix):'']));
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(q).join(',')).join('\n')],{type:'text/csv'}));a.download='cooking-week-'+from+'.csv';document.body.appendChild(a);a.click();a.remove()}}

/* ---------- manager: what is happening in Cooking (on the Prep board) ---------- */
async function summaryInto(el,date,compact){if(!el)return;let d=null;
  try{d=await DB.cookDay(date)}catch(e){el.innerHTML=compact?'':'<div class="empty">Could not load cooking: '+esc(e.message)+'</div>';return}
  if(!el.isConnected)return;const now=Date.now(),L=d.lines,M=d.mixes;
  if(!L.length&&!M.length){el.innerHTML=compact?'':'<div class="empty">No cooking plan for the night to '+esc(dayLabel(date))+'. <a href="#/admin/cooking/'+date+'">Add it ›</a></div>';return}
  const dl=L.filter(l=>l.status==='done').length,late=missing(d,date,now),dm=M.filter(m=>m.status==='done').length;
  const lastAt=[...L.map(l=>l.done_at),...d.temps.map(t=>t.at),...M.map(m=>m.done_at)].filter(Boolean).sort().pop();
  const low=M.filter(m=>m.status!=='done'&&lastTemps(d.temps,m.id).some(t=>t.temp<75));
  const bar=(a,n,c)=>'<span class="bar" style="display:block;height:10px;margin:6px 0"><span style="width:'+(n?a/n*100:0)+'%;background:'+c+'"></span></span>';
  let h='<details '+(compact?'':'open ')+'style="margin-top:14px;border:1px solid var(--line,#ddd);border-radius:14px;background:var(--card,#fff)"><summary style="cursor:pointer;padding:12px 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;list-style:none">'+
    '<b style="font-size:19px">🔥 Cooking · night to '+esc(dayLabel(date))+'</b><span class="pill'+(dl===L.length&&L.length?' done':'')+'">Night plan '+dl+'/'+L.length+'</span><span class="pill'+(dm===M.length&&M.length?' done':'')+'">Mixes '+dm+'/'+M.length+'</span>'+
    (late.length?'<span class="pill late">⚠️ '+late.length+' late</span>':'')+(low.length?'<span class="pill late">🌡 '+low.length+' under 75 °C</span>':'')+'<span class="small mute">'+(lastAt?'last activity '+hm(lastAt):'nothing ticked yet')+'</span></summary><div style="padding:0 14px 14px">';
  // night plan per slot
  const slots=[];for(const l of L){let g=slots.find(x=>x.slot===l.slot);if(!g){g={slot:l.slot,end:l.slot_end,ls:[]};slots.push(g)}g.ls.push(l)}
  h+='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px">'+slots.map(g=>{const n=g.ls.length,a=g.ls.filter(l=>l.status==='done').length,e=endMs(date,g.end),over=e&&now>e&&a<n;
    return '<div class="card" style="margin:0;padding:10px"><div class="row between"><b>🕒 '+esc(g.slot||'No time')+'</b><b style="color:'+(over?'#DC2626':a===n?'#15A34A':'inherit')+'">'+a+'/'+n+'</b></div>'+bar(a,n,over?'#DC2626':'#15A34A')+
      (a<n?'<div class="small">'+(over?'<b style="color:#DC2626">Missing:</b> ':'To do: ')+g.ls.filter(l=>l.status!=='done').slice(0,6).map(l=>esc(l.item)).join(', ')+(n-a>6?' +'+(n-a-6):'')+'</div>':'<div class="small" style="color:#15A34A">✓ all done</div>')+'</div>'}).join('')+'</div>';
  // mixes
  if(M.length)h+='<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px">'+[...M].sort((a,b)=>String(a.letter).localeCompare(String(b.letter),undefined,{numeric:true})).map(m=>{const tr=lastTemps(d.temps,m.id),bad=tr.some(t=>t.temp<75);
    return '<div style="display:flex;align-items:center;gap:6px;border:2px solid '+(m.status==='done'?'#15A34A':bad?'#DC2626':'var(--line,#ddd)')+';border-radius:10px;padding:4px 8px 4px 4px"><span style="'+letterStyle(m.letter)+';font-weight:900;border-radius:7px;padding:2px 8px">'+esc(m.letter)+'</span><span class="small">'+(m.status==='done'?'✓ '+hm(m.done_at):tr.length?tr.map(t=>'<b style="color:'+tcol(t.temp).bg+'">'+fmtNum(t.temp)+'°</b>').join(' '):'<span class="mute">not started</span>')+'</span></div>'}).join('')+'</div>';
  h+='<div style="margin-top:10px"><a class="pill" href="#/admin/cooking/'+date+'" style="text-decoration:none;padding:8px 14px">Open Cooking – details and hour by hour ›</a></div></div></details>';
  el.innerHTML=h}
window.PrepCooking={render,alertInto,summaryInto,parsePlan,parseMixes,planDate,flush};
flush();
})();
