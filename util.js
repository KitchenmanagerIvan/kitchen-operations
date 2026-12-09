// Small shared helpers
(function(){
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const H=()=>+(window.PREP_CONFIG.DAY_START_HOUR||0);
window.PrepUtil={
  pad,ymd,
  esc:v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  workDay:(d)=>ymd(new Date((d||new Date()).getTime()-H()*3600e3)),
  addDays:(s,n)=>{const d=new Date(s+'T12:00:00');d.setDate(d.getDate()+n);return ymd(d)},
  dow:s=>new Date(s+'T12:00:00').getDay(),
  nextWorkDay:s=>{const x=new Date(s+'T12:00:00');do{x.setDate(x.getDate()+1)}while(x.getDay()===0||x.getDay()===6);return ymd(x)},
  // "ready by" time on a work day; hours before the day start belong to the next calendar day
  readyMs:(date,hhmm)=>{if(!hhmm)return null;const [h,m]=hhmm.split(':').map(Number);const d=new Date(date+'T00:00:00');d.setHours(h,m,0,0);if(h<H())d.setDate(d.getDate()+1);return d.getTime()},
  hm:t=>{if(!t)return'';const d=new Date(t);return pad(d.getHours())+':'+pad(d.getMinutes())},
  fmtDur:ms=>{const s=Math.max(0,Math.floor(ms/1000));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return h?h+':'+pad(m)+':'+pad(x):m+':'+pad(x)},
  fmtNum:n=>(Math.round((+n||0)*10)/10).toLocaleString('en'),
  dayLabel:s=>new Date(s+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}),
  DOW:['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
};
})();
