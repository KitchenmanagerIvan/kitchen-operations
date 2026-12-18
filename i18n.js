// Kitchen Operations – Italian for operators (chosen per phone, e.g. for Salvatore).
// Admin screens stay in English. Ingredient names: Italian on top, English small below.
// Built-in names + the admin's own list (Admin → Today → "Italian names").
(function(){
const KEY='ko.lang';
const lang=()=>{try{return localStorage.getItem(KEY)||'en'}catch(e){return 'en'}};
const on=()=>lang()==='it'&&!/^#\/(admin|login)/.test(location.hash||'');

/* ---------- screen texts ---------- */
const UI={
'Your tasks':'Le tue attività','In progress':'In corso','Urgent':'Urgente','Done':'Fatto','Start':'Inizia','▶ Start':'▶ Inizia','Pause':'Pausa','Resume':'Riprendi','Finish':'Fine','✓ Finish':'✓ Fine',
'Take it':'Prendila','Back':'Indietro','Save':'Salva','Add':'Aggiungi','Replace':'Sostituisci','Other':'Altro','Choose…':'Scegli…','Why?':'Perché?','Prep':'Prep','Catering':'Catering','Dressing':'Dressing','Cook':'Cuocere','Cut':'Tagliare','Open':'Aprire','Boil':'Bollire','Defrost':'Scongelare','Trays':'Teglie','Tray':'Teglia','Assemble':'Assemblare','Vacuum':'Sottovuoto','Clean':'Pulire','Task':'Compito',
'🍽 Catering':'🍽 Catering','🧽 Cleaning':'🧽 Pulizie','🔥 Cooking':'🔥 Cottura','👥 For everyone':'👥 Per tutti','👥 for everyone':'👥 per tutti','Home':'Home','Out':'Esci','Sign out':'Esci',
'Next day':'Giorno dopo','Previous day':'Giorno prima','Today':'Oggi','Recent':'Recenti',
'None of your tasks left':'Hai finito le tue attività','Your tasks are done 👏':'Le tue attività sono finite 👏','All done for today? 👏':'Tutto fatto per oggi? 👏',
'Nothing for you on this day yet.':'Ancora niente per te in questo giorno.','Check tomorrow’s prep and work ahead.':'Guarda la prep di domani e portati avanti.','See tomorrow’s prep ›':'Vedi la prep di domani ›',
'🆘 Help':'🆘 Aiuto','🆘 Help requested':'🆘 Aiuto richiesto','🆘 Send request':'🆘 Invia richiesta','Help sent':'Aiuto in arrivo','Ask for help with this task':'Chiedi aiuto per questa attività',
'Too much for one person':'Troppo per una persona','Won’t make the ready-by time':'Non arrivo in tempo','Missing ingredient or equipment':'Manca un ingrediente o un attrezzo',
'E.g. 4 kg left, need someone for 30 min':'Es. mancano 4 kg, serve qualcuno per 30 min','Help requested. Your manager gets a notification.':'Aiuto richiesto. Il responsabile riceve una notifica.',
'Confirm done':'Conferma fatto','Done with':'Fatto con','Just me':'Solo io','Did you do this together?':'L’avete fatto insieme?','Yes, confirm':'Sì, confermo','Confirmed – thanks!':'Confermato – grazie!',
'Note (optional)':'Nota (facoltativa)','Your note':'La tua nota','Save note':'Salva nota','Note saved.':'Nota salvata.','No note.':'Nessuna nota.','Notes and photos':'Note e foto','📷 Add photo':'📷 Aggiungi foto','Photo added.':'Foto aggiunta.','Uploading…':'Caricamento…',
'↩ Not started':'↩ Non iniziata','Sure? Back to not started':'Sicuro? Torna a non iniziata',
'▶ Start several at once':'▶ Inizia più attività insieme','▶ Start several at the same time':'▶ Inizia più attività insieme','✓ Finish several at once':'✓ Finisci più attività insieme','✓ Finish several':'✓ Finisci più attività',
'Tick everything you are starting now. Each one gets its own clock.':'Segna tutto quello che inizi adesso. Ognuna ha il suo orologio.','Tick what is ready and check the quantity you made.':'Segna quello che è pronto e controlla la quantità fatta.','Tick at least one.':'Segnane almeno una.',
'📦 Enter leftovers':'📦 Inserisci avanzi','First the leftovers, then Start':'Prima gli avanzi, poi Inizia','0 – none':'0 – niente','Needed:':'Servono:','left over':'avanzato','· How much is':'· Quanto è',
'Look in the fridges how much of each ingredient is already made. The app takes it off and gives you the real prep.':'Guarda nei frigoriferi quanto di ogni ingrediente è già pronto. L’app lo toglie e ti dà la prep reale.',
'Enter how much is left (0 if nothing).':'Scrivi quanto è avanzato (0 se niente).',
'🔒 After your own tasks':'🔒 Dopo le tue attività','minimum':'minimo',
'✍️ Write handover note':'✍️ Scrivi nota per il turno','Handover note':'Nota per il turno','Save handover':'Salva nota','For the next shift. It shows at the top of their screen.':'Per il turno successivo. Appare in alto sul loro schermo.',
'📣 Team message':'📣 Messaggio al team','From the manager':'Dal responsabile',
'🥗 Count dressing stock':'🥗 Conta i dressing','Count dressing stock':'Conta i dressing','Count the full cups in the fridge, choose the dressing, write the number, Save. One dressing at a time.':'Conta le coppette piene nel frigo, scegli il dressing, scrivi il numero, Salva. Un dressing alla volta.',
'Name of the dressing':'Nome del dressing','Full cups':'Coppette piene','Save count':'Salva conteggio','Other (not in the list)…':'Altro (non in lista)…','e.g. Teriyaki ponzu paper':'es. Teriyaki ponzu paper',
'🧽 Cleaning – required':'🧽 Pulizie – obbligatorio','What did you clean?':'Cosa hai pulito?','✓ Everything':'✓ Tutto','✗ Not everything':'✗ Non tutto','What was NOT cleaned, and why?':'Cosa NON è stato pulito, e perché?',
'Write what you cleaned.':'Scrivi cosa hai pulito.','Tap “Everything” or “Not everything”.':'Tocca “Tutto” o “Non tutto”.','Did you clean everything on your list?':'Hai pulito tutto quello della tua lista?',
'📖 Recipe':'📖 Ricetta','⏰ Ready-by times':'⏰ Orari di consegna','Loading…':'Caricamento…','Kitchen Ops':'Kitchen Ops','Undo':'Annulla','Close':'Chiudi',
'Get a message on this phone when your manager sends you to help someone.':'Ricevi un messaggio su questo telefono quando il responsabile ti manda ad aiutare qualcuno.',
'Turn on notifications':'Attiva le notifiche','cups':'coppette','tasks':'attività','free':'libere','open':'aperte','Daily lunch':'Pranzo'
};
const WD={Mon:'Lun',Tue:'Mar',Wed:'Mer',Thu:'Gio',Fri:'Ven',Sat:'Sab',Sun:'Dom'},MO={Jan:'gen',Feb:'feb',Mar:'mar',Apr:'apr',May:'mag',Jun:'giu',Jul:'lug',Aug:'ago',Sep:'set',Oct:'ott',Nov:'nov',Dec:'dic'};
const dates=s=>s.replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g,(m,a,b,c)=>WD[a]+' '+b+' '+MO[c]);
const RX=[
[/^(\d+) of your tasks to go$/,'$1 delle tue attività da fare'],[/^(\d+) of your tasks to go · (\d+) for everyone$/,'$1 delle tue attività da fare · $2 per tutti'],[/^None of your tasks left · (\d+) for everyone$/,'Hai finito le tue attività · $1 per tutti'],[/^Hi (.+)$/,'Ciao $1'],[/^Handover from (.+)$/,'Nota del turno da $1'],[/^Today · (.+)$/,'Oggi · $1'],[/^Paused at (.+)$/,'In pausa a $1'],[/^Done · (.+)$/,'Fatto · $1'],
[/^need (.+)$/,'servono $1'],[/^How much did you make\? \((.+)\)$/,'Quanto hai fatto? ($1)'],[/^How much did you make\?$/,'Quanto hai fatto?'],[/^📦 First: count the leftovers \((\d+)\)$/,'📦 Prima: conta gli avanzi ($1)'],
[/^Started (.+)$/,'Iniziata $1'],[/^Started (\d+) – each one has its own clock$/,'Iniziate $1 – ognuna ha il suo orologio'],[/^Done: (\d+) tasks$/,'Fatto: $1 attività'],[/^(.+) is back to not started\.$/,'$1 è di nuovo non iniziata.'],
[/^(.+): make (.+)$/,'$1: da fare $2'],[/^(.+): leftovers cover it – nothing to make ✓$/,'$1: gli avanzi bastano – niente da fare ✓'],[/^Check the quantity of (.+)\.$/,'Controlla la quantità di $1.'],
[/^Cleaning is done on its own\. Pause or finish first: (.+)$/,'Le pulizie si fanno da sole. Prima metti in pausa o finisci: $1'],[/^Finish or pause the cleaning first: (.+)$/,'Prima finisci o metti in pausa le pulizie: $1'],
[/^Saved: (.+)$/,'Salvato: $1'],[/^Added: (.+)$/,'Aggiunto: $1'],[/^Sure\? (.+)$/,'Sicuro? $1'],[/^Ready by (.+)$/,'Pronto per le $1'],[/^ready by (.+)$/,'pronto per le $1']
];
function tr(s){const t=s.trim();if(!t)return s;let o=UI[t];if(o==null)for(const [re,rep] of RX){if(re.test(t)){o=t.replace(re,rep);break}}
  if(o==null){const d=dates(t);if(d!==t)o=d}return o==null?s:s.replace(t,dates(o))}

/* ---------- ingredient names ---------- */
const BASE={'red bell pepper':'peperone rosso','red pepper':'peperone rosso','yellow pepper':'peperone giallo','green pepper':'peperone verde','bell pepper':'peperone','pepper':'peperone','zucchini':'zucchine','courgette':'zucchine','aubergine':'melanzane','aubergines':'melanzane','eggplant':'melanzane',
'broccoli':'broccoli','cauliflower':'cavolfiore','carrot':'carote','carrots':'carote','onion':'cipolla','onions':'cipolle','red onion':'cipolla rossa','spring onion':'cipollotto','spring onions':'cipollotti','leek':'porro','leeks':'porri','garlic':'aglio','ginger':'zenzero',
'cherry tomatoes':'pomodorini','cherry tomato':'pomodorini','tomato':'pomodoro','tomatoes':'pomodori','tomato - sun dried':'pomodori secchi','sun dried tomatoes':'pomodori secchi','cucumber':'cetriolo','cucumber pickled':'cetrioli sottaceto','iceberg lettuce':'lattuga iceberg','lettuce':'lattuga','radicchio':'radicchio','red cabbage':'cavolo rosso','white cabbage':'cavolo bianco','cabbage':'cavolo','spinach':'spinaci','rocket':'rucola','arugula':'rucola','kale':'cavolo riccio',
'champignons':'champignon','champignon':'champignon','mushrooms':'funghi','mushroom':'funghi','potato':'patate','potatoes':'patate','sweet potato':'patate dolci','sweet potatoes':'patate dolci','pumpkin':'zucca','butternut squash':'zucca butternut','red beets':'barbabietole rosse','beetroot':'barbabietola','beets':'barbabietole','celery':'sedano','fennel':'finocchio','asparagus':'asparagi','green beans':'fagiolini','peas':'piselli','corn':'mais','edamame':'edamame','avocado':'avocado','lemon':'limone','lime':'lime','orange':'arancia',
'parsley':'prezzemolo','coriander':'coriandolo','cilantro':'coriandolo','basil':'basilico','mint':'menta','dill':'aneto','chives':'erba cipollina','rosemary':'rosmarino','thyme':'timo','jalapeños':'jalapeños','jalapenos':'jalapeños','chili':'peperoncino','chilli':'peperoncino',
'chickpeas':'ceci','lentils':'lenticchie','lentils - green':'lenticchie verdi','green lentils':'lenticchie verdi','red lentils':'lenticchie rosse','black beans':'fagioli neri','black beans (frijoles)':'fagioli neri','kidney beans':'fagioli rossi','white beans':'fagioli bianchi','beans':'fagioli',
'rice':'riso','rice - white basmati':'riso basmati','basmati rice':'riso basmati','wild rice':'riso selvatico','quinoa':'quinoa','bulgur':'bulgur','couscous':'cous cous','pearled barley':'orzo perlato','barley':'orzo','penne whole wheat':'penne integrali','penne':'penne','fusilli':'fusilli','pasta':'pasta','glass noodles':'spaghetti di vetro','noodles':'noodles','polenta':'polenta',
'chicken breast':'petto di pollo','chicken':'pollo','chicken kebab':'kebab di pollo','beef':'manzo','pork':'maiale','turkey':'tacchino','salmon':'salmone','tuna':'tonno','hake':'nasello','fish':'pesce','shrimp':'gamberi','prawns':'gamberi','bacon':'pancetta','ham':'prosciutto cotto',
'eggs':'uova','eggs large':'uova grandi','egg':'uovo','goat cheese':'formaggio di capra','feta':'feta','mozzarella':'mozzarella','parmesan':'parmigiano','cheese':'formaggio','yogurt':'yogurt','cream':'panna','butter':'burro','milk':'latte',
'smoked tofu firm':'tofu affumicato','smoked tofu':'tofu affumicato','tofu':'tofu','falafel':'falafel','hummus':'hummus','olives':'olive','capers':'capperi','walnuts':'noci','almonds':'mandorle','pine nuts':'pinoli','sesame':'sesamo','seeds':'semi',
'dressing':'dressing','sauce':'salsa','tomato sauce':'salsa di pomodoro','mushroom sauce':'salsa ai funghi','curry':'curry','oil':'olio','olive oil':'olio d’oliva','vinegar':'aceto','salt':'sale','black pepper':'pepe nero','sugar':'zucchero','flour':'farina','bread':'pane','croutons':'crostini'};
let USER={};
const nk=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9()\- ]+/g,' ').replace(/\s+/g,' ').trim();
function itName(en){const k=nk(en);if(!k)return null;const dict=Object.assign({},BASE,USER);if(dict[k])return cap(dict[k]);
  // longest known part, the rest stays (e.g. "Red pepper brunoise" → "Peperone rosso brunoise")
  const keys=Object.keys(dict).sort((a,b)=>b.length-a.length);for(const p of keys){const re=new RegExp('(^| )'+p.replace(/[()\-]/g,'\\$&')+'( |$)');if(re.test(k)){const out=k.replace(re,'$1'+dict[p]+'$2');return cap(out)}}return null}
const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);

/* ---------- apply to the page ---------- */
function apply(root){if(!on()||!root)return;
  root.querySelectorAll&&root.querySelectorAll('.it-name:not([data-it])').forEach(el=>{const en=el.textContent,it=itName(en);el.dataset.it=1;if(it&&nk(it)!==nk(en)){el.innerHTML='';el.appendChild(document.createTextNode(it));const sm=document.createElement('small');sm.className='it-en';sm.textContent=en;sm.style.cssText='display:block;font-size:12px;font-weight:500;opacity:.65;line-height:1.2';el.appendChild(sm)}});
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement&&(n.parentElement.closest('.it-name,script,style,textarea,.it-en')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT)});
  const list=[];let n;while(n=w.nextNode())list.push(n);
  list.forEach(n=>{const v=tr(n.nodeValue);if(v!==n.nodeValue)n.nodeValue=v});
  root.querySelectorAll&&root.querySelectorAll('[placeholder],[aria-label],[title]').forEach(e=>['placeholder','aria-label','title'].forEach(a=>{const v=e.getAttribute(a);if(v){const t=tr(v);if(t!==v)e.setAttribute(a,t)}}))}
let busy=false;
const mo=new MutationObserver(ms=>{if(busy||!on())return;busy=true;try{const seen=new Set();for(const m of ms){const t=m.type==='characterData'?m.target.parentElement:m.target;if(t&&!seen.has(t)){seen.add(t);apply(t)}}}finally{busy=false}});
function start(){mo.observe(document.body,{childList:true,subtree:true,characterData:true});apply(document.body)}
if(document.body)start();else document.addEventListener('DOMContentLoaded',start);

window.KO_I18N={lang,set(l){try{localStorage.setItem(KEY,l)}catch(e){}location.reload()},itName,setNames(obj){USER={};Object.entries(obj||{}).forEach(([k,v])=>{if(k&&v)USER[nk(k)]=String(v).trim()})},base:BASE,
  /* "Red Bell Pepper = Peperone rosso" lines ⇄ object */
  parse(txt){const o={};String(txt||'').split(/\r?\n/).forEach(l=>{const m=l.split(/\s*[=→]\s*/);if(m.length>=2&&m[0].trim()&&m[1].trim())o[m[0].trim()]=m[1].trim()});return o},
  format(o){return Object.entries(o||{}).map(([k,v])=>k+' = '+v).join('\n')}};
})();
