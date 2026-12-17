// LIVE data layer: Supabase (database + login + photo storage). Same functions as data-demo.js.
(function(){
const C=window.PREP_CONFIG; let sb=null, me=null;
const fixT=t=>{if(!t)return t;t.qty=t.qty==null?0:+t.qty;t.done_qty=t.done_qty==null?null:+t.done_qty;t.minutes=t.minutes==null?null:+t.minutes;t.ready_by=t.ready_by?String(t.ready_by).slice(0,5):null;t.segments=t.segments||[];t.photos=t.photos||[];return t};
const chk=({data,error})=>{if(error)throw new Error(error.message||String(error));return data};
const BUCKET='task-photos';

window.PrepDB={
  mode:'live',
  async init(){sb=window.supabase.createClient(C.SUPABASE_URL,C.SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true}})},
  async session(){const {data}=await sb.auth.getSession();if(!data.session)return null;
    const p=chk(await sb.from('profiles').select('*').eq('id',data.session.user.id).maybeSingle());me=p;return p||{id:data.session.user.id,email:data.session.user.email,name:data.session.user.email,active:false,is_admin:false}},
  async signIn(email,password){chk(await sb.auth.signInWithPassword({email,password}));return this.session()},
  async signOut(){await sb.auth.signOut();me=null},
  async profiles(){return chk(await sb.from('profiles').select('*').order('name'))},
  async updateProfile(id,patch){return chk(await sb.from('profiles').update(patch).eq('id',id).select().single())},
  async tasks(date){return chk(await sb.from('tasks').select('*').eq('date',date).is('deleted_at',null).order('sort')).map(fixT)},
  async tasksRange(from,to){const out=[];for(let i=0;;i+=1000){const d=chk(await sb.from('tasks').select('*').gte('date',from).lte('date',to).is('deleted_at',null).order('date').range(i,i+999));out.push(...d);if(d.length<1000)break}return out.map(fixT)},
  subscribe(date,cb){let t=null;const fire=()=>{clearTimeout(t);t=setTimeout(cb,250)};
    const ch=sb.channel('tasks-'+date+'-'+Math.random().toString(36).slice(2)).on('postgres_changes',{event:'*',schema:'public',table:'tasks',filter:'date=eq.'+date},fire)
      .on('postgres_changes',{event:'*',schema:'public',table:'messages'},fire).on('postgres_changes',{event:'*',schema:'public',table:'handovers'},fire).subscribe();
    const poll=setInterval(cb,60000);return()=>{clearInterval(poll);sb.removeChannel(ch)}},
  async insertTasks(arr){return chk(await sb.from('tasks').insert(arr).select()).map(fixT)},
  async updateTask(id,patch){return fixT(chk(await sb.from('tasks').update(patch).eq('id',id).select().single()))},
  async deleteTask(id){chk(await sb.from('tasks').update({deleted_at:new Date().toISOString()}).eq('id',id))},
  async recurring(){return chk(await sb.from('recurring').select('*').is('deleted_at',null).order('sort')).map(r=>(r.ready_by=r.ready_by?String(r.ready_by).slice(0,5):null,r.qty=+r.qty,r))},
  async saveRecurring(r){const x=Object.assign({},r);if(x.id){const id=x.id;delete x.id;return chk(await sb.from('recurring').update(x).eq('id',id).select().single())}delete x.id;return chk(await sb.from('recurring').insert(x).select().single())},
  async deleteRecurring(id){chk(await sb.from('recurring').update({deleted_at:new Date().toISOString()}).eq('id',id))},
  async ensureRecurring(date){chk(await sb.rpc('ensure_recurring',{d:date}))},
  async messages(){return chk(await sb.from('messages').select('*').order('created_at',{ascending:false}).limit(50))},
  async addMessage(body,show_until){chk(await sb.from('messages').insert({body,show_until,created_by:me&&me.id}))},
  async deleteMessage(id){chk(await sb.from('messages').delete().eq('id',id))},
  async handovers(limit){return chk(await sb.from('handovers').select('*').order('created_at',{ascending:false}).limit(limit||5))},
  async addHandover(body,date){chk(await sb.from('handovers').insert({body,date,author:me&&me.id}))},
  async setLeftover(id,left){const r=await sb.rpc('set_leftover',{p_task:id,p_left:left});if(r.error&&/set_leftover/.test(r.error.message||''))throw new Error('Run 20_leftovers.sql in Supabase first.');return +chk(r)},
  async getSetting(key){const r=chk(await sb.from('app_settings').select('value').eq('key',key).maybeSingle());return r?r.value:null},
  async setSetting(key,value){chk(await sb.from('app_settings').upsert({key,value,updated_at:new Date().toISOString()}));return value},
  async dressingNames(){return chk(await sb.from('dressing_names').select('name')).map(r=>r.name)},
  async setDressingName(name,on){name=name.trim().toLowerCase().replace(/\s+/g,' ');name=name.replace(/\bdressings?\b/g,' ').replace(/\s+/g,' ').trim()||name;if(on)chk(await sb.from('dressing_names').upsert({name}));else chk(await sb.from('dressing_names').delete().eq('name',name))},
  async dressingMoves(){const out=[];for(let i=0;;i+=1000){const d=chk(await sb.from('dressing_moves').select('*').order('date').order('created_at').range(i,i+999));out.push(...d);if(d.length<1000)break}return out.map(m=>(m.qty=+m.qty,m))},
  async addMoves(rows){if(rows.length)chk(await sb.from('dressing_moves').insert(rows))},
  async moveUsedDate(from,to){const ex=chk(await sb.from('dressing_moves').select('id').eq('kind','used').eq('date',to));if(ex.length)return false;chk(await sb.from('dressing_moves').update({date:to}).eq('kind','used').eq('date',from));return true},
  async deleteMove(id){chk(await sb.from('dressing_moves').delete().eq('id',id))},
  async setConsumption(date,rows){chk(await sb.from('dressing_moves').delete().eq('kind','used').eq('date',date));if(rows.length)chk(await sb.from('dressing_moves').insert(rows))},
  async dressingLabels(){return chk(await sb.rpc('dressing_labels'))},
  async countDressing(label,qty,date,add){const a={p_label:label,p_qty:qty,p_date:date};if(add)a.p_add=true;return chk(await sb.rpc('add_dressing_count',a))},
  async countedToday(){return chk(await sb.rpc('dressing_counted_today'))},
  async dressingAliases(){const r=await sb.from('dressing_alias').select('alias,into_name');if(r.error)return {};const m={};for(const x of r.data)m[x.alias]=x.into_name;return m},
  async mergeDressing(from,into){chk(await sb.rpc('merge_dressing',{p_from:from,p_into:into}))},
  async replaceUsed(date,rows){const names=rows.map(r=>r.name);if(names.length)chk(await sb.from('dressing_moves').delete().eq('kind','used').eq('date',date).in('name',names));if(rows.length)chk(await sb.from('dressing_moves').insert(rows))},
  // ---- cooking (night plan + mixes) ----
  async cookDay(date){const [lines,mixes,cats]=await Promise.all([sb.from('cook_lines').select('*').eq('date',date).order('sort'),sb.from('cook_mixes').select('*').eq('date',date).order('sort'),sb.from('cook_cats').select('*')]);
    const L=chk(lines),M=chk(mixes),ids=M.map(m=>m.id);const T=ids.length?chk(await sb.from('cook_temps').select('*').in('mix_id',ids).order('at')):[];
    const c={};for(const x of chk(cats))c[x.name]=x.cat;return {lines:L.map(l=>(l.qty=l.qty==null?null:+l.qty,l.done_qty=l.done_qty==null?null:+l.done_qty,l)),mixes:M,temps:T.map(t=>(t.temp=+t.temp,t)),cats:c}},
  async cookReplace(date,lines,mixes,what){if(what!=='mixes'){chk(await sb.from('cook_lines').delete().eq('date',date));if(lines.length)chk(await sb.from('cook_lines').insert(lines.map(l=>({...l,date}))))}
    if(what!=='lines'){chk(await sb.from('cook_mixes').delete().eq('date',date));if(mixes.length)chk(await sb.from('cook_mixes').insert(mixes.map(m=>({...m,date}))))}},
  async cookUpdLine(id,p){chk(await sb.from('cook_lines').update(p).eq('id',id))},
  async cookUpdMix(id,p){chk(await sb.from('cook_mixes').update(p).eq('id',id))},
  async cookAddTemp(r){chk(await sb.from('cook_temps').upsert(r,{onConflict:'id',ignoreDuplicates:true}))},
  async cookRange(from,to){const [L,M]=await Promise.all([sb.from('cook_lines').select('*').gte('date',from).lte('date',to),sb.from('cook_mixes').select('*').gte('date',from).lte('date',to)]);
    const lines=chk(L),mixes=chk(M),ids=mixes.map(m=>m.id);const temps=ids.length?chk(await sb.from('cook_temps').select('*').in('mix_id',ids)):[];
    return {lines:lines.map(l=>(l.qty=l.qty==null?null:+l.qty,l.done_qty=l.done_qty==null?null:+l.done_qty,l)),mixes,temps:temps.map(t=>(t.temp=+t.temp,t))}},
  async cookAddLine(r){chk(await sb.from('cook_lines').insert(r))},
  async cookDelLine(id){chk(await sb.from('cook_lines').delete().eq('id',id))},
  async cookAddMix(r){chk(await sb.from('cook_mixes').insert(r))},
  async cookDelMix(id){chk(await sb.from('cook_mixes').delete().eq('id',id))},
  async cookSetCat(name,cat){chk(await sb.from('cook_cats').upsert({name,cat}))},
  async recipes(){return chk(await sb.from('catering_recipes').select('*').is('deleted_at',null).order('name'))},
  async saveRecipe(r){const x=Object.assign({},r,{updated_at:new Date().toISOString()});if(x.id){const id=x.id;delete x.id;delete x.created_at;delete x.created_by;return chk(await sb.from('catering_recipes').update(x).eq('id',id).select().single())}delete x.id;return chk(await sb.from('catering_recipes').insert(x).select().single())},
  async deleteRecipe(id){chk(await sb.from('catering_recipes').update({deleted_at:new Date().toISOString()}).eq('id',id))},
  async cEvents(from,to){return chk(await sb.from('catering_events').select('*, items:catering_items(*)').gte('date',from).lte('date',to).order('date').order('ready_time')).map(e=>(e.ready_time=e.ready_time?String(e.ready_time).slice(0,5):null,e.items=(e.items||[]).map(i=>(i.portions=+i.portions,i)).sort((a,b)=>a.sort-b.sort),e))},
  async saveEvent(ev,items){const x=Object.assign({},ev);let id=x.id;delete x.id;delete x.items;delete x.created_at;delete x.created_by;
    if(id)chk(await sb.from('catering_events').update(x).eq('id',id));else id=chk(await sb.from('catering_events').insert(x).select('id').single()).id;
    chk(await sb.from('catering_items').delete().eq('event_id',id));if(items.length)chk(await sb.from('catering_items').insert(items.map((it,k)=>({event_id:id,recipe_id:it.recipe_id,portions:it.portions,sort:k}))));return id},
  async deleteEvent(id){chk(await sb.from('catering_events').delete().eq('id',id))},
  async uploadFile(folder,file){const ext=(file.name||'').split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'')||'bin';const path=folder+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,6)+'.'+ext;
    chk(await sb.storage.from(BUCKET).upload(path,file,{contentType:file.type||'application/octet-stream',upsert:false}));return path},
  async uploadPhoto(taskId,blob){const path=taskId+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,6)+'.jpg';
    chk(await sb.storage.from(BUCKET).upload(path,blob,{contentType:'image/jpeg',upsert:false}));return path},
  async photoUrl(path){if(/^data:/.test(path))return path;const d=chk(await sb.storage.from(BUCKET).createSignedUrl(path,3600));return d.signedUrl},
  async savePush(sub){const j=sub.toJSON();chk(await sb.from('push_subscriptions').upsert({endpoint:j.endpoint,user_id:me.id,p256dh:j.keys.p256dh,auth:j.keys.auth,device:navigator.userAgent.slice(0,120)}))},
  async removePush(endpoint){chk(await sb.from('push_subscriptions').delete().eq('endpoint',endpoint))},
  async notify(payload){const {data,error}=await sb.functions.invoke('swift-service',{body:payload});if(error)console.warn('notify',error.message);return data}
};
})();
