// DEMO data layer: fake kitchen, saved in this browser only. Same functions as data-supabase.js.
(function(){
const KEY='kitchenOps.demo.v7';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const clone=o=>JSON.parse(JSON.stringify(o));
let S=null, me=null; const subs=new Set();
const store={get(){try{return localStorage.getItem(KEY)}catch(e){return null}},set(v){try{localStorage.setItem(KEY,v)}catch(e){}},del(){try{localStorage.removeItem(KEY)}catch(e){}}};
const save=()=>store.set(JSON.stringify(S));
const dK=n=>{const s=String(n||'').toLowerCase().replace(/\s+/g,' ').trim();const b=s.replace(/\bdressings?\b/g,' ').replace(/\s+/g,' ').trim()||s;return (S.alias||{})[b]||b};
const syncMoves=()=>{if(!S.moves)S.moves=[];for(const t of S.tasks){const i=S.moves.findIndex(m=>m.task_id===t.id);const want=t.action==='dressing'&&t.status==='done'&&!t.deleted_at&&+t.done_qty>0;
  if(want){const m={id:i>=0?S.moves[i].id:uid(),date:t.date,name:dK(t.item),label:t.item.trim(),kind:'produced',qty:+t.done_qty,task_id:t.id,created_at:i>=0?S.moves[i].created_at:(t.finished_at||new Date().toISOString())};if(i>=0)S.moves[i]=m;else S.moves.push(m)}else if(i>=0)S.moves.splice(i,1)}};
const emit=()=>{syncMoves();save();subs.forEach(f=>{try{f()}catch(e){console.warn(e)}})};

function seed(){
  const U=window.PrepUtil, today=U.workDay(), y=U.addDays(today,-1), t2=U.addDays(today,1);
  const P=[['Iván Demo','ID',true],['Ana Lima','AL'],['Ben Oslo','BO'],['Chen Tokyo','CT'],['Dara Cairo','DC'],['Eli Rome','ER'],['Max Catering','MX']];
  const profiles=P.map(([name,initials,admin],i)=>({id:'u'+i,email:name.split(' ')[0].toLowerCase()+'@example.com',name,initials,is_admin:!!admin,active:true}));
  profiles.push({id:'u9',email:'new.person@example.com',name:'new.person',initials:'',is_admin:false,active:false});
  const t=(date,sort,item,qty,unit,action,assignee,extra)=>Object.assign({id:uid(),date,sort,item,qty,unit,action,assignee:assignee||null,worker:null,partner:null,partner_status:null,status:'todo',segments:[],started_at:null,finished_at:null,minutes:null,done_qty:null,note:'',op_note:'',photos:[],urgent:false,ready_by:null,recurring_id:null,deleted_at:null,synced:null,sync_error:null,notion_date:null,help_status:null,help_note:'',help_at:null,helper:null,created_at:new Date().toISOString()},extra||{});
  const now=Date.now(), min=60000, iso=ms=>new Date(ms).toISOString();
  const doneX=(mins,qty,who,ago)=>({status:'done',worker:who,segments:[{s:now-ago*min-mins*min,e:now-ago*min}],started_at:iso(now-ago*min-mins*min),finished_at:iso(now-ago*min),minutes:mins,done_qty:qty});
  const hh=d=>{const x=new Date(now+d*min);return String(x.getHours()).padStart(2,'0')+':'+String(x.getMinutes()).padStart(2,'0')};
  const tasks=[
    t(today,1,'Red pepper brunoise',8,'kg','cut','u1',Object.assign(doneX(42,8,'u1',70),{})),
    t(today,2,'Red onion julienne',5,'kg','cut','u1',{status:'doing',worker:'u1',segments:[{s:now-11*min}],started_at:iso(now-11*min)}),
    t(today,3,'Red bell pepper',10,'kg','cook','u2',{ready_by:hh(20),urgent:true,note:'Oven RA2, 180 °C',status:'doing',worker:'u2',segments:[{s:now-25*min}],started_at:iso(now-25*min),help_status:'open',help_note:'Won’t make the ready-by time – 6 kg left',help_at:iso(now-3*min)}),
    t(today,4,'Basil pesto',3,'l','cut','u2'),
    t(today,5,'Caesar dressing',120,'cups','dressing','u3',doneX(35,124,'u3',30)),
    t(today,6,'Peanut dressing',140,'cups','dressing','u3'),
    t(today,7,'Eggs boiled',120,'pcs','pcs','u4',{ready_by:hh(-15)}),
    t(today,9,'Cucumber slices',6,'kg','cut','u4',Object.assign(doneX(30,6,'u4',100),{partner:'u5',partner_status:'pending'})),
    t(today,10,'Chicken thighs marinated',18,'kg','cook','u5'),
    t(y,1,'Red pepper brunoise',7,'kg','cut','u1',doneX(39,7,'u1',1500)),
    t(y,2,'Red pepper brunoise',6,'kg','cut','u2',doneX(45,6,'u2',1450)),
    t(y,3,'Caesar dressing',100,'cups','dressing','u3',Object.assign(doneX(30,100,'u3',1400),{})),
    t(y,4,'Cucumber slices',6,'kg','cut','u4',doneX(27,6,'u4',1420)),
    t(y,5,'Chicken thighs marinated',15,'kg','cook','u5'),
    t(t2,1,'Red pepper brunoise',9,'kg','cut','u1'),
    t(t2,2,'Honey mustard dressing',90,'cups','dressing','u3')
  ];
  return {profiles,tasks,
    recurring:[],
    messages:[{id:uid(),body:'New menu starts Friday – check the new dressing labels.',show_until:U.addDays(today,3),created_at:new Date().toISOString(),created_by:'u0'}],
    handovers:[{id:uid(),date:y,body:'Peanut dressing bags are on the 2nd shelf of KH2. Slicer blade is blunt – use slicer 2.',author:'u2',created_at:iso(now-9*60*min)}],
    recipes:[{id:'rc1',name:'Panini Prosciutto & Mozzarella',photo:null,ingredients:[{name:'Panini',code:'Pier 7',tool:'',net:80,gross:80,unit:'g'},{name:'Prosciutto cotto',code:'BB000470',tool:'',net:35,gross:35,unit:'g'},{name:'Mozzarella Solid',code:'BB000368',tool:'',net:40,gross:40,unit:'g'},{name:'Regular tomatoes',code:'BB000510',tool:'',net:30,gross:31.58,unit:'g'},{name:'Basil',code:'BB000045',tool:'',net:2,gross:2,unit:'g'}],allergens:['Gluten','Milk or lactose'],tags:[],instructions:'Slice the panini in half. Layer prosciutto, mozzarella, tomato slices and basil. Close, press lightly and wrap in paper. Keep chilled until dispatch.',deleted_at:null,created_at:new Date().toISOString()}],
    cevents:[{id:'ce1',company:'Allianz Arena offices',date:today,ready_time:'11:30',offer:null,offer_name:null,note:'Deliver to 3rd floor reception',created_at:new Date().toISOString(),items:[{id:'ci1',event_id:'ce1',recipe_id:'rc1',portions:40,sort:0}]},{id:'ce2',company:'BMW Welt team event',date:today,ready_time:'14:00',offer:null,offer_name:null,note:'',created_at:new Date().toISOString(),items:[{id:'ci2',event_id:'ce2',recipe_id:'rc1',portions:15,sort:0}]}],
    dressing_names:['caesar dressing','peanut dressing','honey mustard dressing'],
    moves:[{id:uid(),date:U.addDays(today,-2),name:'caesar dressing',label:'Caesar dressing',kind:'count',qty:40,task_id:null,created_at:iso(now-3000*min)},{id:uid(),date:y,name:'caesar dressing',label:'Caesar dressing',kind:'used',qty:20,task_id:null,created_at:iso(now-1200*min)}]};
}

window.PrepDB={
  mode:'demo',
  async init(){const raw=store.get();try{S=raw?JSON.parse(raw):null}catch(e){S=null}if(!S||!S.profiles){S=seed();save()}
    try{const m=sessionStorage.getItem(KEY+'.me');if(m)me=S.profiles.find(p=>p.id===m)||null}catch(e){}},
  resetDemo(){store.del();S=seed();save();emit()},
  demoPeople(){return S.profiles.filter(p=>p.active)},
  async demoLogin(id){me=S.profiles.find(p=>p.id===id)||null;try{sessionStorage.setItem(KEY+'.me',id)}catch(e){}return me},
  async session(){return me?clone(S.profiles.find(p=>p.id===me.id)):null},
  async signIn(){throw new Error('Demo mode: tap a name instead.')},
  async signOut(){me=null;try{sessionStorage.removeItem(KEY+'.me')}catch(e){}},
  async profiles(){return clone(S.profiles)},
  async updateProfile(id,patch){const p=S.profiles.find(x=>x.id===id);Object.assign(p,patch);emit();return clone(p)},
  async addDemoProfile(name,email){const p={id:uid(),email,name,initials:'',is_admin:false,active:false};S.profiles.push(p);emit();return p},
  async tasks(date){return clone(S.tasks.filter(t=>t.date===date&&!t.deleted_at))},
  async tasksRange(from,to){return clone(S.tasks.filter(t=>t.date>=from&&t.date<=to&&!t.deleted_at))},
  subscribe(date,cb){subs.add(cb);return()=>subs.delete(cb)},
  async insertTasks(arr){const out=arr.map(a=>Object.assign({id:uid(),help_status:null,help_note:'',help_at:null,helper:null,worker:null,partner:null,partner_status:null,status:'todo',segments:[],started_at:null,finished_at:null,minutes:null,done_qty:null,note:'',op_note:'',photos:[],urgent:false,ready_by:null,recurring_id:null,deleted_at:null,synced:null,sync_error:null,notion_date:null,created_at:new Date().toISOString()},a));S.tasks.push(...out);emit();return clone(out)},
  async setLeftover(id,left){const t=S.tasks.find(x=>x.id===id);if(!t)throw new Error('Task not found');if(t.left_status!=='ask')throw new Error('Leftovers for this task are already entered');
    const need=t.need_qty!=null?+t.need_qty:+t.qty,q=Math.max(0,Math.round((need-left)*1000)/1000);Object.assign(t,{need_qty:need,left_qty:left,left_status:'done',left_by:me&&me.id,left_at:new Date().toISOString(),qty:q});
    if(q===0)Object.assign(t,{status:'done',done_qty:0,finished_at:new Date().toISOString(),worker:me&&me.id,op_note:((t.op_note||'')+' Leftovers cover it – nothing to make.').trim()});save();return q},
  async moveUsedDate(from,to){if(S.moves.some(m=>m.kind==='used'&&m.date===to))return false;S.moves.forEach(m=>{if(m.kind==='used'&&m.date===from)m.date=to});save();return true},
  async updateTask(id,patch){const t=S.tasks.find(x=>x.id===id);if(!t)throw new Error('Task not found');
    const wasDone=t.status==='done';Object.assign(t,patch);
    if(t.action==='dressing'&&t.status==='done'&&(!wasDone||'done_qty' in patch)){t.synced=false;t.sync_error=null}
    emit();return clone(t)},
  async deleteTask(id){const t=S.tasks.find(x=>x.id===id);if(t){t.deleted_at=new Date().toISOString();emit()}},
  async recurring(){return clone(S.recurring.filter(r=>!r.deleted_at))},
  async saveRecurring(r){if(r.id){Object.assign(S.recurring.find(x=>x.id===r.id),r)}else{r.id=uid();S.recurring.push(r)}emit();return clone(r)},
  async deleteRecurring(id){const r=S.recurring.find(x=>x.id===id);if(r)r.deleted_at=new Date().toISOString();emit()},
  async ensureRecurring(date){if(date<window.PrepUtil.workDay())return;const dow=new Date(date+'T12:00:00').getDay();let n=0;
    for(const r of S.recurring){if(r.deleted_at||!r.active||!r.days.includes(dow))continue;if(S.tasks.some(t=>t.date===date&&t.recurring_id===r.id))continue;
      S.tasks.push({id:uid(),date,sort:r.sort||0,item:r.item,qty:r.qty,unit:r.unit,action:r.action,assignee:r.assignee,worker:null,partner:null,partner_status:null,status:'todo',segments:[],started_at:null,finished_at:null,minutes:null,done_qty:null,note:r.note||'',op_note:'',photos:[],urgent:r.urgent,ready_by:r.ready_by,recurring_id:r.id,deleted_at:null,synced:null,sync_error:null,notion_date:null,created_at:new Date().toISOString()});n++}
    if(n)emit()},
  async messages(){return clone(S.messages).sort((a,b)=>b.created_at.localeCompare(a.created_at))},
  async addMessage(body,show_until){S.messages.push({id:uid(),body,show_until,created_at:new Date().toISOString(),created_by:me&&me.id});emit()},
  async deleteMessage(id){S.messages=S.messages.filter(m=>m.id!==id);emit()},
  async handovers(limit){return clone(S.handovers).sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,limit||5)},
  async addHandover(body,date){S.handovers.push({id:uid(),date,body,author:me&&me.id,created_at:new Date().toISOString()});emit()},
  async getSetting(key){return clone((S.settings||{})[key]??null)},
  async setSetting(key,value){S.settings=S.settings||{};S.settings[key]=clone(value);save();return value},
  async dressingNames(){return clone(S.dressing_names)},
  async setDressingName(name,on){name=name.trim().toLowerCase();S.dressing_names=S.dressing_names.filter(n=>n!==name);if(on)S.dressing_names.push(name);save()},
  async dressingMoves(){syncMoves();return clone(S.moves).sort((a,b)=>a.date.localeCompare(b.date)||a.created_at.localeCompare(b.created_at))},
  async addMoves(rows){for(const r of rows)S.moves.push(Object.assign({id:uid(),task_id:null,created_at:new Date().toISOString()},r));emit()},
  async deleteMove(id){S.moves=S.moves.filter(m=>m.id!==id);emit()},
  async setConsumption(date,rows){S.moves=S.moves.filter(m=>!(m.kind==='used'&&m.date===date));return this.addMoves(rows)},
  async dressingLabels(){syncMoves();const m={};for(const x of [...S.moves].sort((a,b)=>a.created_at.localeCompare(b.created_at)))if(!x.name.startsWith('__'))m[x.name]=x.label;for(const n of S.dressing_names)if(!m[n])m[n]=n.replace(/\b\w/g,c=>c.toUpperCase());return Object.entries(m).map(([name,label])=>({name,label})).sort((a,b)=>a.label.localeCompare(b.label))},
  async countDressing(label,qty,date,add){syncMoves();const n=dK(label);if(add){const pv=[...S.moves].reverse().find(m=>m.name===n&&m.kind==='count'&&m.date===date);if(pv){pv.qty=+pv.qty+qty;emit();return pv.expected}}const ms=[...S.moves].sort((a,b)=>a.date.localeCompare(b.date)||a.created_at.localeCompare(b.created_at));let v=0;for(const x of ms){if(x.name!==n||x.date>date)continue;if(x.kind==='count')v=+x.qty;else if(x.kind==='produced')v+=+x.qty;else v-=+x.qty}
    S.moves.push({id:uid(),date,name:n,label:label.trim(),kind:'count',qty,expected:v,task_id:null,created_at:new Date().toISOString()});emit();return v},
  async countedToday(){const t=window.PrepUtil.workDay();const m={};for(const x of S.moves)if(x.kind==='count'&&x.date===t)m[x.name]={name:x.name,qty:x.qty,at:x.created_at};return Object.values(m)},
  async dressingAliases(){return clone(S.alias||{})},
  async mergeDressing(f,i){f=dK(f);i=dK(i);S.alias=S.alias||{};S.alias[f]=i;for(const k in S.alias)if(S.alias[k]===f)S.alias[k]=i;const lab=([...S.moves].reverse().find(m=>m.name===i)||{}).label;for(const m of S.moves)if(m.name===f){m.name=i;if(lab)m.label=lab}emit()},
  async replaceUsed(date,rows){const n=rows.map(r=>r.name);S.moves=S.moves.filter(m=>!(m.kind==='used'&&m.date===date&&n.includes(m.name)));return this.addMoves(rows)},
  // ---- cooking (demo) ----
  async cookDay(date){const c=S.cook=S.cook||{lines:[],mixes:[],temps:[],cats:{}};const M=c.mixes.filter(m=>m.date===date).sort((a,b)=>a.sort-b.sort);const ids=M.map(m=>m.id);
    return clone({lines:c.lines.filter(l=>l.date===date).sort((a,b)=>a.sort-b.sort),mixes:M,temps:c.temps.filter(t=>ids.includes(t.mix_id)),cats:c.cats})},
  async cookReplace(date,lines,mixes,what){const c=S.cook=S.cook||{lines:[],mixes:[],temps:[],cats:{}};
    if(what!=='mixes'){c.lines=c.lines.filter(l=>l.date!==date).concat(lines.map(l=>({id:uid(),status:'todo',done_qty:null,done_by:null,done_at:null,...l,date})))}
    if(what!=='lines'){c.mixes=c.mixes.filter(m=>m.date!==date).concat(mixes.map(m=>({id:uid(),status:'todo',done_by:null,done_at:null,...m,date})))}emit()},
  async cookUpdLine(id,p){const l=(S.cook.lines||[]).find(x=>x.id===id);if(l)Object.assign(l,p);emit()},
  async cookUpdMix(id,p){const m=(S.cook.mixes||[]).find(x=>x.id===id);if(!m)return;if(p.status==='done'&&me&&!me.is_admin){const last={};for(const t of S.cook.temps.filter(t=>t.mix_id===id))last[t.tray]=t.temp;const v=Object.values(last);if(!v.length)throw new Error('Measure the temperature of every tray first');if(v.some(x=>x<75))throw new Error('A tray is under 75 °C – keep cooking and measure again')}Object.assign(m,p);emit()},
  async cookAddTemp(r){if(!S.cook.temps.some(t=>t.id===r.id))S.cook.temps.push({by_id:me&&me.id,at:new Date().toISOString(),...r});emit()},
  async cookRange(from,to){const c=S.cook=S.cook||{lines:[],mixes:[],temps:[],cats:{}};const M=c.mixes.filter(m=>m.date>=from&&m.date<=to),ids=M.map(m=>m.id);
    return clone({lines:c.lines.filter(l=>l.date>=from&&l.date<=to),mixes:M,temps:c.temps.filter(t=>ids.includes(t.mix_id))})},
  async cookAddLine(r){S.cook.lines.push({id:uid(),status:'todo',done_qty:null,done_by:null,done_at:null,...r});emit()},
  async cookDelLine(id){S.cook.lines=S.cook.lines.filter(l=>l.id!==id);emit()},
  async cookAddMix(r){S.cook.mixes.push({id:uid(),status:'todo',done_by:null,done_at:null,...r});emit()},
  async cookDelMix(id){S.cook.mixes=S.cook.mixes.filter(m=>m.id!==id);S.cook.temps=S.cook.temps.filter(t=>t.mix_id!==id);emit()},
  async cookSetCat(name,cat){S.cook.cats[name]=cat;emit()},
  async recipes(){return clone((S.recipes||[]).filter(r=>!r.deleted_at)).sort((a,b)=>a.name.localeCompare(b.name))},
  async saveRecipe(r){S.recipes=S.recipes||[];if(r.id){const i=S.recipes.findIndex(x=>x.id===r.id);S.recipes[i]=Object.assign(S.recipes[i],r)}else{r=Object.assign({id:uid(),created_at:new Date().toISOString(),deleted_at:null},r);S.recipes.push(r)}emit();return clone(S.recipes.find(x=>x.id===r.id))},
  async deleteRecipe(id){const r=S.recipes.find(x=>x.id===id);if(r)r.deleted_at=new Date().toISOString();emit()},
  async cEvents(from,to){S.cevents=S.cevents||[];return clone(S.cevents.filter(e=>e.date>=from&&e.date<=to)).sort((a,b)=>a.date.localeCompare(b.date)||(a.ready_time||'99').localeCompare(b.ready_time||'99'))},
  async saveEvent(ev,items){S.cevents=S.cevents||[];let e=ev.id&&S.cevents.find(x=>x.id===ev.id);if(!e){e={id:uid(),created_at:new Date().toISOString()};S.cevents.push(e)}Object.assign(e,ev,{id:e.id,items:items.map((it,k)=>({id:uid(),event_id:e.id,recipe_id:it.recipe_id,portions:it.portions,sort:k}))});emit();return e.id},
  async deleteEvent(id){S.cevents=(S.cevents||[]).filter(e=>e.id!==id);emit()},
  async uploadFile(folder,file){return await new Promise((ok,bad)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=bad;r.readAsDataURL(file)})},
  async uploadPhoto(taskId,blob){return await new Promise((ok,bad)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=bad;r.readAsDataURL(blob)})},
  async photoUrl(path){return path},
  async notify(){return {message:'demo'}},
};
})();
