/* Atemschutz Blaufelden, Handy-App */
(()=>{
'use strict';
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const CARS=['1/42-1','1/42-2'],SITZE={'1/42-1':['ATF','ATM','G3'],'1/42-2':['ATM','STM','STF','ATF','G3','G5']};
const FELD={monat:'Monatliche Prüfung',halb:'Halbjährliche Prüfung',zwei:'2-Jahres-Prüfung',zaw:'ZAW Crailsheim'};
const NAME={...FELD,nr:'Interne Nr',art:'Art',qr:'QR-/Gerätenummer',ort:'Lagerort',geraet:'Montiert an Gerät',kurz:'Letzte Einsatzkurzprüfung',druck:'Flaschendruck (bar)',rwe:'Restwarneinrichtung (bar)',totmann:'Totmannmelder',taschen:'Taschen vorhanden',herst:'Herstellungsdatum',serial:'Serial No',part:'Part No',notiz:'Notizen'};
const DAT=['kurz','monat','halb','zwei','zaw'];
const FOR={'Gerät':['qr','ort','druck','rwe','totmann','taschen','kurz','monat','halb','zaw','herst','serial','part','notiz'],Maske:['qr','ort','halb','zwei','zaw','notiz'],Flasche:['qr','geraet','ort','zaw','notiz'],Filter:['qr','ort','zaw','notiz']};
let S={v:'uebersicht',tm:'plan',q:'',fart:'',fort:'',dlg:null},items=new Map(),logs=[],undo=null,ready=false,stream=null,scanFor=null,swap={},sel=new Set(),tt=0;

/* Hilfen */
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const pd=s=>{const[a,b,c]=s.split('-');return new Date(+a,b-1,+c)};
const de=s=>/^\d{4}-\d\d-\d\d$/.test(s||'')?s.split('-').reverse().join('.'):(s||'');
const days=s=>Math.round((pd(s)-pd(iso(new Date())))/864e5);
const all=()=>[...items.values()];
const byNr=n=>all().find(x=>x.nr===n);
const ort=x=>x.geraet&&byNr(x.geraet)?byNr(x.geraet).ort||'':x.ort||'';
const car=o=>CARS.find(c=>o===c||o.startsWith(c+' '));
/* Im 1/42-1 liegen nur Filter ohne festen Platz */
const frei=(c,x)=>c!=='1/42-1'||x.art==='Filter';
const BR='Brillenmaske',istBR=(a,o)=>a==='Maske'&&o.trim().toLowerCase()===BR.toLowerCase();
const place=o=>car(o)||o||'Ohne Ort';
const show=(f,v)=>DAT.includes(f)?de(v):v||'';
const due=x=>Object.keys(FELD).filter(f=>x[f]&&FOR[x.art]?.includes(f)).map(f=>({x,f,d:x[f],n:days(x[f])})).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:0);
const tag=n=>n<0?'late':n<=30?'soon':'';
const srt=(a,b)=>['Gerät','Maske','Flasche','Filter'].indexOf(a.art)-['Gerät','Maske','Flasche','Filter'].indexOf(b.art)||a.nr.localeCompare(b.nr,'de',{numeric:true});
const norm=s=>String(s).toUpperCase().trim().replace(/M(Ü|UE|Ã.|\uFFFD+|[^A-Z0-9\s-]{1,2})D/g,'MUD').split(/[^A-Z0-9]+/).filter(Boolean).join('-').replace(/([A-Z])(?=\d)|(\d)(?=[A-Z])/g,'$&-').split('-').map(t=>/^\d+$/.test(t)?t.replace(/^0+(?=\d)/,''):t).join('-');
function find(code){const n=norm(code);if(!n)return[];const a=all().filter(x=>norm(x.nr)===n);return a.length?a:all().filter(x=>x.qr&&norm(x.qr)===n)}
const slug=n=>n.toLowerCase().replace(/ü/g,'ue').replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
function toast(t,u,l){undo=u||null;const e=$('toast');e.firstChild.textContent=t;e.lastChild.hidden=!u;e.lastChild.textContent=l||'Rückgängig';const p='showPopover'in e;if(p){try{e.hidePopover()}catch{}try{e.showPopover()}catch{}}else e.style.display='flex';clearTimeout(tt);tt=setTimeout(tzu,u?9000:4500)}
function tzu(){const e=$('toast');if('hidePopover'in e){try{e.hidePopover()}catch{}}else e.style.display='none'}
const net=t=>{$('net').hidden=!t;$('net').textContent=t||''};

/* Datenhaltung: Stand der Tabelle + eigene Änderungen, die noch auf Netz warten. Beides liegt auf dem Handy. */
const ls={get(k,d){try{return JSON.parse(localStorage.getItem('asb.'+k))??d}catch{return d}},set(k,v){localStorage.setItem('asb.'+k,JSON.stringify(v))}};
let st=ls.get('stand',{items:[],log:[],ts:0,name:'',token:''}),queue=ls.get('warte',[]),lauft=false,nochmal=false,offline=false,serverText='';
const uuid=()=>crypto.randomUUID?crypto.randomUUID():[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');
function rebuild(){
  items=new Map(st.items.filter(x=>x.nr&&FOR[x.art]).map(x=>[x.id,{...x}]));logs=st.log;ready=st.ts>0;
  for(const o of queue){if(o.konflikt||o.fehler)continue;
    if(o.typ==='loeschen')items.delete(o.id);
    else if(o.typ==='neu'){if(!items.has(o.id))items.set(o.id,{id:o.id,nr:o.nr,art:o.art,...Object.fromEntries(o.felder.map(f=>[f.f,f.neu])),von:st.name,am:o.ts})}
    else{const x=items.get(o.id);if(x){o.felder.forEach(f=>x[f.f]=f.neu);x.von=st.name;x.am=o.ts}}}}
/* Erst auf dem Handy sichern, dann senden */
function push(ops){
  const q=ls.get('warte',[]).concat(ops.map(o=>({oid:uuid(),ts:Date.now(),wer:st.name,...o})));
  try{ls.set('warte',q)}catch(e){console.error(e);toast('Nicht gespeichert: Der Speicher des Handys ist voll.');return false}
  queue=q;rebuild();draw();status();sync();return true}
function save(id,patch,txt,was,basis){
  if(!ready){toast('Die Daten sind noch nicht geladen.');return false}
  const x=items.get(id);if(!x){toast('Dieser Eintrag wurde inzwischen gelöscht.');return false}
  const b=basis||x;
  /* Verlässt eine Maske den Ort Brillenmaske, wird der Name gelöscht. Eine dabei neu geschriebene Notiz bleibt. */
  if(was!=='Rückgängig'&&b.art==='Maske'&&b.ort===BR&&patch.ort!==undefined&&patch.ort!==BR&&(patch.notiz??b.notiz??'')===(b.notiz??''))patch={...patch,notiz:''};
  const f=Object.keys(patch).filter(k=>(b[k]??'')!==patch[k]);if(!f.length){toast('Keine Änderung.');return true}
  const old={};f.forEach(k=>old[k]=x[k]??'');
  if(!push([{typ:'aendern',id,nr:x.nr,was:was||'',felder:f.map(k=>({f:k,alt:b[k]??'',neu:patch[k]}))}]))return false;
  toast(txt||x.nr+' gespeichert',was==='Rückgängig'?null:()=>save(id,old,x.nr+' zurückgesetzt','Rückgängig'));return true}

async function api(q){
  const url=(self.ATEMSCHUTZ||{}).server||'';if(!/^https:\/\/script\.google\.com\/|^http:\/\/localhost/.test(url))throw{code:'config'};
  const c=new AbortController(),t=setTimeout(()=>c.abort(),45000);
  try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(q),signal:c.signal,redirect:'follow',credentials:'omit'});
    const t=await r.text();let j;try{j=JSON.parse(t)}catch{throw{code:'antwort'}}return j}finally{clearTimeout(t)}}
async function sync(laut){
  if(!st.token)return;if(lauft){nochmal=true;return}lauft=true;
  try{let voll;do{nochmal=false;
      const zu=new Set(),q=queue.filter(o=>{if(o.konflikt||o.fehler)zu.add(o.id);return!zu.has(o.id)}).slice(0,25);
      const tok=st.token,r=await api({a:'sync',token:tok,ops:q.map(({wer,...o})=>o)});
      if(st.token!==tok)return;
      if(r.fehler==='anmeldung'){offline=false;st.token='';ls.set('stand',st);zeigLogin('Bitte melde dich neu an. Deine wartenden Änderungen bleiben erhalten.');return}
      if(!r.ok)throw{code:r.fehler,text:r.text};
      const e=new Map((r.ergebnisse||[]).map(x=>[x.oid,x]));
      queue=ls.get('warte',[]).filter(o=>!e.get(o.oid)?.ok).map(o=>{const x=e.get(o.oid);return x?.konflikt?{...o,konflikt:true}:x?.fehler?{...o,fehler:x.fehler}:o});
      /* Neuen Stand zuerst sichern: Erledigtes doppelt zu senden schadet nicht, es zu verlieren schon */
      st={...st,items:r.items,log:r.log,name:r.name,ts:Date.now()};ls.set('stand',st);ls.set('warte',queue);offline=false;serverText='';rebuild();draw();
      const zu2=new Set(queue.filter(o=>o.konflikt||o.fehler).map(o=>o.id));voll=q.length&&[...e.values()].some(x=>x.ok)&&queue.some(o=>!zu2.has(o.id))}while(nochmal||voll);
    if(laut)toast(queue.length?'Abgeglichen. Es sind noch Fragen offen.':'Alles ist auf dem neuesten Stand.')}
  catch(e){console.warn(e);offline=true;serverText=e?.code==='config'?'In der Datei config.js fehlt die Server-Adresse.':e?.code==='server'?'Fehler in der Google-Tabelle: '+(e.text||''):e?.code==='antwort'?'Der Google-Server antwortet nicht richtig. Prüfe die Bereitstellung.':'';if(laut)toast(serverText||'Kein Netz. Deine Änderungen bleiben auf dem Handy gespeichert.')}
  finally{lauft=false;status()}}
const offen=()=>queue.filter(o=>o.konflikt||o.fehler),wartend=()=>queue.filter(o=>!o.konflikt&&!o.fehler);
function status(){
  const k=offen().length,w=wartend().length;
  net(!st.token?'':k?(k===1?'1 Änderung braucht':k+' Änderungen brauchen')+' deine Entscheidung. Hier tippen.':serverText?serverText:w&&(offline||!navigator.onLine)?(w===1?'1 Änderung wartet':w+' Änderungen warten')+' auf Netz':w&&lauft?'Wird gespeichert …':offline||!navigator.onLine?'Offline'+(st.ts?', Stand von '+new Date(st.ts).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'}):''):'')}
function netz(){
  const o=offen()[0];if(!o)return sync(true);
  const x=st.items.find(i=>i.id===o.id)||{};
  sheet(o.nr,o.fehler?`<p>${esc(o.fehler)}</p><p class="mut">Betroffen: ${esc(o.was||'Änderung')} vom ${esc(new Date(o.ts).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'}))}</p><button class="btn pri full" data-a="deren" data-v="${esc(o.oid)}">Meine Änderung verwerfen</button>`
    :`<p>Jemand hat diesen Eintrag geändert, bevor deine Änderung ankam. Was stimmt?</p><div class="vgl">${o.felder.filter(f=>(x[f.f]??'')!==f.neu).map(f=>`<div><b>${esc(NAME[f.f])}</b>Du (${esc(new Date(o.ts).toLocaleTimeString('de-DE',{timeStyle:'short'}))}): ${esc(show(f.f,f.neu)||'leer')}<br>${esc(x.von||'Tabelle')}${x.am?' ('+esc(new Date(x.am).toLocaleTimeString('de-DE',{timeStyle:'short'}))+')':''}: ${esc(show(f.f,x[f.f])||'leer')}</div>`).join('')}</div>
    <button class="btn pri full" data-a="mein" data-v="${esc(o.oid)}">Meine Änderung übernehmen</button><button class="btn full" data-a="deren" data-v="${esc(o.oid)}">Stand in der Tabelle behalten</button>`)}
function loesen(oid,mein){
  queue=ls.get('warte',[]);queue=mein?queue.map(o=>{if(o.oid!==oid)return o;const{konflikt,fehler,...r}=o;return{...r,force:true}}):queue.filter(o=>o.oid!==oid);
  ls.set('warte',queue);rebuild();draw();shut();status();if(offen().length)netz();sync()}

/* Anmeldung */
const standalone=()=>matchMedia('(display-mode:standalone)').matches||navigator.standalone===true;
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
let instEv=null;
function zeigLogin(t){
  shut();document.body.classList.add('aus');$('login').hidden=false;$('le').textContent=t||'';if(st.name)$('l-name').value=st.name;$('l-pin').value='';
  $('lhint').hidden=!(ios&&!standalone());$('lhint').textContent='iPhone: Tippe zuerst auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Öffne die App danach über das neue Symbol und melde dich dort an.';status()}
async function login(){
  const name=$('l-name').value.trim(),pin=$('l-pin').value,b=$('lf').querySelector('.pri');$('le').textContent='';
  if(queue.length&&st.name&&name.toLowerCase()!==st.name.toLowerCase()){$('le').textContent='Auf diesem Handy warten noch Änderungen von '+st.name+'. Bitte zuerst als '+st.name+' anmelden.';return}
  b.disabled=true;b.textContent='Einen Moment …';
  try{const r=await api({a:'login',name,pin});
    if(!r.ok){$('le').textContent=r.fehler==='gesperrt'?`Zu viele Fehlversuche. Versuche es in ${r.minuten} Minuten wieder.`:r.fehler==='pin'?'Name oder PIN stimmt nicht.':r.fehler==='server'?r.text:'Das hat nicht geklappt. Versuche es noch einmal.';return}
    st={...st,token:r.token,name:r.name};ls.set('stand',st);$('login').hidden=true;document.body.classList.remove('aus');navigator.storage?.persist?.().catch(()=>{});rebuild();draw();sync()}
  catch(e){$('le').textContent=e?.code==='config'?'In der Datei config.js fehlt die Server-Adresse.':e?.code==='antwort'?'Der Google-Server antwortet nicht richtig. Prüfe die Bereitstellung.':'Zum Anmelden brauchst du Internet.'}
  finally{b.disabled=false;b.textContent='Anmelden'}}
async function logout(){
  if(queue.length){toast('Es warten noch Änderungen. Gleiche sie zuerst ab.');return}
  const t=st.token;st={items:[],log:[],ts:0,name:'',token:''};ls.set('stand',st);rebuild();draw();zeigLogin();$('l-name').value='';api({a:'logout',token:t}).catch(()=>{})}
async function install(){if(!instEv)return;instEv.prompt();await instEv.userChoice;instEv=null;$('inst').hidden=true}

const move=(id,o,w)=>{const x=items.get(id);return save(id,x.geraet?{ort:o,geraet:''}:{ort:o},x.nr+' ist jetzt: '+o,w)};

/* Ansichten */
const row=(x,t,cls,sub)=>`<button class="item" data-a="open" data-id="${esc(x.id)}"><span><b>${esc(x.nr)}</b><small>${esc(sub||x.art+', '+(ort(x)||'ohne Ort')+(ort(x)==='Brillenmaske'&&x.notiz?', '+x.notiz:'')+(x.geraet?', an '+x.geraet:''))}</small></span><span class="tag ${cls}">${esc(t)}</span></button>`;
function truck(c){
  const on=all().filter(x=>car(ort(x))===c),n=a=>on.filter(x=>x.art===a).length,iv=c===CARS[0];
  const R='#d3141e',D='#a30e17',W='#ebe8e4',B='#1c1a1b',G='#2f3a42',ink='#1d1716';
  /* Rollläden mit Bestand */
  const f=(x0,y,h)=>[['Geräte','Gerät'],['Masken','Maske'],['Flaschen','Flasche']].map(([l,a],i)=>{const x=x0+i*61;return`<rect x="${x}" y="${y}" width="58" height="${h}" fill="#e3e5e5"/>${[...Array(Math.floor(h/7))].map((_,k)=>`<path d="M${x} ${y+5+k*7}h58" stroke="#cfd3d4"/>`).join('')}<path d="M${x+55} ${y}h3v${h}h-3z" fill="#bfc4c6"/>${i===1?'':`<path d="M${x+20} ${y+h-3}h16" stroke="${B}" stroke-width="2"/>`}<text x="${x+28}" y="${y+31}" text-anchor="middle" font-size="31" fill="${ink}">${n(a)}</text><text x="${x+28}" y="${y+47}" text-anchor="middle" font-size="13" fill="${ink}">${l}</text>`}).join('');
  /* Rad mit weißem Radlauf */
  const arch=(x,y,r)=>`<path d="M${x-r-7} ${y}a${r+7} ${r+7} 0 0 1 ${2*r+14} 0z" fill="${W}"/><path d="M${x-r-2} ${y}a${r+2} ${r+2} 0 0 1 ${2*r+4} 0z" fill="${B}"/>`;
  const wheel=(x,y,r,g)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="#262223"/>${g?`<circle cx="${x}" cy="${y}" r="${r-1}" fill="none" stroke="#100e0f" stroke-width="4" stroke-dasharray="4 3"/>`:''}<circle cx="${x}" cy="${y}" r="${r*.56}" fill="#d6d9da"/><circle cx="${x}" cy="${y}" r="${r*.4}" fill="#aeb4b6"/><circle cx="${x}" cy="${y}" r="${r*.18}" fill="#5c6366"/>`;
  const wappen=(x,y)=>`<path d="M${x} ${y}h11v8q0 5-5.500 7q-5.500-2-5.500-7z" fill="#2568b8" stroke="#fff"/>`;
  const zeit=iv?`
  <path d="M40 43l5-7h70v7M130 43v-5h40v5" fill="#a9b0b3"/><path d="M50 39h60" stroke="#7d8588" stroke-width="2"/>
  <path d="M10 43h188v95H10z" fill="${R}"/><path d="M190 43h8v95h-8z" fill="${D}"/><path d="M10 124h180v14H10z" fill="${D}"/>
  ${[31,92,153].map(x=>`<rect x="${x-4}" y="48" width="26" height="6" rx="1" fill="${W}"/>`).join('')}${f(13,59,65)}
  <path d="M198 60h8v70h-8z" fill="#3a3435"/><path d="M196 138h60v8h-60z" fill="${W}"/><path d="M202 142h48" stroke="#a9b0b3" stroke-width="2" stroke-dasharray="3 3"/>
  <path d="M206 40q0-6 6-6h125q9 0 12 9l14 45q4 5 5 12l2 22v14H206z" fill="${R}"/><path d="M206 118h164v18H206z" fill="${D}"/>
  <path d="M345 46l5 0 13 42h-9z" fill="${G}"/><path d="M214 46h27v36h-27zM251 46h27v36h-27zM290 46h42q5 0 7 5l9 31h-58z" fill="${G}"/><path d="M219 46h9l-14 27v-17zM259 46h9l-17 33v-16zM302 46h11l-19 36h-4v-13z" fill="#5b6d78"/>
  <path d="M246 38v92M284 38v92" stroke="${D}" stroke-width="2"/><path d="M214 92h9M273 92h9M289 92h9" stroke="${B}" stroke-width="4" stroke-linecap="round"/>
  <rect x="338" y="50" width="9" height="25" rx="3" fill="${B}"/><path d="M336 47h8" stroke="${B}" stroke-width="3"/>
  <path d="M354 100h14l1 14h-13z" fill="${D}"/><path d="M344 122h27q5 0 5 5v15q0 5-6 5h-26z" fill="${W}"/><rect x="361" y="125" width="13" height="8" rx="2" fill="#ffe9a3" stroke="#8c9294"/><path d="M356 151h16" style="stroke:var(--korb)" stroke-width="3"/>
  <path d="M294 33v-14h56l4 14M294 26h58" fill="none" style="stroke:var(--korb)" stroke-width="2"/><rect x="299" y="23" width="48" height="10" rx="3" fill="#1558b8"/><path d="M303 26h15" stroke="#8fc0f7" stroke-width="3"/>
  ${wappen(352-41,101)}<text x="245" y="114" text-anchor="middle" font-size="22" fill="#fff" stroke="${R}" stroke-width="5" paint-order="stroke">${c}</text>
  ${arch(88,143,19)}${arch(318,143,20)}${wheel(88,145,19,1)}${wheel(318,144,20,1)}`:`
  <path d="M22 38l8-10h188v10z" fill="#c9cdce"/><path d="M34 32h176" stroke="#8d9497" stroke-width="2"/><path d="M46 28v10M66 28v10M86 28v10M106 28v10M126 28v10" stroke="#8d9497" stroke-width="2"/><rect x="140" y="20" width="84" height="16" rx="2" fill="#e4e6e6"/><path d="M144 25h76M144 31h76" stroke="#b9bfc1" stroke-width="2"/>
  <path d="M10 46q0-8 8-8h240v104H10z" fill="${R}"/><path d="M10 122h248v20H10z" fill="${D}"/><path d="M10 134h248" stroke="${W}" stroke-width="3"/><path d="M12 38h16v9H10z" fill="#1558b8"/><path d="M34 45h190" stroke="${W}" stroke-width="2" stroke-dasharray="26 8"/>
  ${f(13,54,65)}
  <rect x="200" y="50" width="32" height="76" rx="2" fill="${B}"/><path d="M204 54h24v30h-24z" fill="${G}"/><path d="M210 54h8l-14 24v-13z" fill="#5b6d78"/><path d="M200 50h32" stroke="${W}" stroke-width="2"/><path d="M228 92v28" stroke="${W}" stroke-width="2"/>
  <path d="M242 58v48M247 58v48" stroke="${D}" stroke-width="2" stroke-dasharray="5 2"/>
  <path d="M254 40q0-8 9-8h74q12 0 16 12l13 42q4 8 4 18v34H254z" fill="${R}"/><path d="M254 118h116v18H254z" fill="${D}"/>
  <path d="M322 32h17q10 1 14 12l14 44h-9l-13-40h-19z" fill="${B}"/><path d="M349 52l5 0 11 34h-6z" fill="#5b6d78"/>
  <path d="M268 50h62q5 0 7 5l10 31h-79z" fill="${G}"/><path d="M282 50h13l-23 36h-4v-14z" fill="#5b6d78"/><path d="M262 40v84M352 92v26" stroke="${D}" stroke-width="2"/><path d="M267 91h9" stroke="${B}" stroke-width="5" stroke-linecap="round"/>
  <rect x="331" y="52" width="10" height="29" rx="3" fill="${B}"/><rect x="284" y="25" width="50" height="8" rx="3" fill="#1558b8"/><path d="M289 28h15" stroke="#8fc0f7" stroke-width="3"/><circle cx="341" cy="28" r="3.500" fill="#d6d9da" stroke="${B}"/><circle cx="349" cy="31" r="3.500" fill="#d6d9da" stroke="${B}"/>
  <path d="M359 98h11v18h-13z" fill="${B}"/><path d="M328 118h43q6 0 6 6v18q0 6-7 6h-42z" fill="${W}"/><path d="M356 123h19v8h-15z" fill="${B}"/><path d="M362 126h12" stroke="#ffe9a3" stroke-width="3"/><path d="M340 141h36" stroke="#a9b0b3" stroke-width="2"/>
  ${wappen(341,99)}<text x="302" y="114" text-anchor="middle" font-size="22" fill="#fff">${c}</text>
  ${arch(80,144,18)}${arch(290,144,19)}${wheel(80,146,18)}${wheel(290,146,18)}`;
  return`<button class="truck" data-a="ortf" data-v="${c}" aria-label="Fahrzeug ${c}: ${n('Gerät')} Geräte, ${n('Maske')} Masken, ${n('Flasche')} Flaschen"><svg viewBox="0 12 386 158" aria-hidden="true"><rect x="4" y="160" width="378" height="8" rx="4" fill="var(--soft)"/>${zeit}</svg></button>`}
function drawHome(){
  $('trucks').innerHTML=CARS.map(truck).join('');
  const m={};all().forEach(x=>{const p=place(ort(x));if(!CARS.includes(p))m[p]=(m[p]||0)+1});
  $('places').innerHTML=Object.entries(m).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`<button data-a="ortf" data-v="${esc(k)}"><b>${n}</b>${esc(k)}</button>`).join('');
  if(!ready)return;
  const d=all().flatMap(due).filter(t=>t.n<=30).sort((a,b)=>a.n-b.n);
  const miss=all().filter(x=>x.art==='Gerät'&&car(ort(x))&&!x.monat);
  $('todo').innerHTML=!items.size?'<p>Noch keine Geräte erfasst. Lege im Bestand das erste an.</p>':d.map(t=>row(t.x,t.n<0?'überfällig':t.n?'in '+t.n+(t.n===1?' Tag':' Tagen'):'heute',tag(t.n),FELD[t.f]+' am '+de(t.d)+', '+ort(t.x))).join('')+miss.map(x=>row(x,'Termin fehlt','soon','Auf dem Fahrzeug ohne monatliche Prüfung, '+ort(x))).join('')||'<p>In den nächsten 30 Tagen ist nichts fällig.</p>'}
function orteSel(el,v){const o=[...new Set(all().map(x=>place(ort(x))))].sort((a,b)=>a.localeCompare(b,'de'));if(v&&!o.includes(v))o.push(v);el.innerHTML='<option value="">Alle Orte</option>'+o.map(k=>`<option${k===v?' selected':''}>${esc(k)}</option>`).join('')}
function drawList(){
  if(document.activeElement!==$('fort'))orteSel($('fort'),S.fort);
  const q=S.q.toLowerCase().trim(),k=q.replace(/[\s-]/g,'');
  const r=all().filter(x=>(!S.fart||x.art===S.fart)&&(!S.fort||place(ort(x))===S.fort)&&(!q||[x.nr,x.qr,ort(x),x.notiz,x.serial,x.geraet].some(v=>v&&(v.toLowerCase().includes(q)||k&&v.toLowerCase().replace(/[\s-]/g,'').includes(k))))).sort(srt);
  $('cnt').textContent=ready?r.length+' von '+items.size+' Einträgen':'Daten werden geladen …';
  $('list').innerHTML=r.map(x=>{const t=due(x)[0];return row(x,t?(t.n<0?'überfällig':de(t.d)):'kein Termin',t?tag(t.n):'')}).join('')||(ready?'<p>Kein Treffer. Ändere Suche oder Filter.</p>':'')}
function drawPlan(){
  const f=$('tfeld').value,g={};
  all().flatMap(due).filter(t=>!f||t.f===f).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:srt(a.x,b.x)).forEach(t=>{const k=t.n<0?'Überfällig':pd(t.d).toLocaleDateString('de-DE',{month:'long',year:'numeric'});(g[k]??=[]).push(t)});
  $('tlist').innerHTML=Object.entries(g).map(([k,a])=>`<h2 class="month">${esc(k)} (${a.length})</h2><div class="cols">${a.map(t=>row(t.x,de(t.d),tag(t.n),FELD[t.f]+', '+(ort(t.x)||'ohne Ort'))).join('')}</div>`).join('')||'<p style="padding-top:16px">Keine Termine eingetragen.</p>'}
const bset=()=>all().filter(x=>x.art===$('bart').value&&(!$('bort').value||place(ort(x))===$('bort').value)).sort(srt);
function drawBulk(){
  const a=$('bart').value,fs=Object.keys(FELD).filter(f=>FOR[a].includes(f)),cur=$('bfeld').value;
  if(document.activeElement!==$('bfeld'))$('bfeld').innerHTML=fs.slice().reverse().map(f=>`<option value="${f}"${f===cur?' selected':''}>${FELD[f]}</option>`).join('');
  if(document.activeElement!==$('bort'))orteSel($('bort'),$('bort').value);
  const f=$('bfeld').value,r=bset();[...sel].forEach(i=>r.some(x=>x.id===i)||sel.delete(i));
  $('blist').innerHTML=r.map(x=>`<label class="pick"><input type="checkbox" data-sel="${esc(x.id)}"${sel.has(x.id)?' checked':''}><span><b>${esc(x.nr)}</b>${esc(ort(x)||'ohne Ort')}</span><span class="tag" style="flex:none">${esc(de(x[f])||'kein Termin')}</span></label>`).join('')||'<p>Hier gibt es keine Einträge.</p>';bcount()}
const bcount=()=>{$('bcnt').textContent=sel.size+' ausgewählt';$('bgo').textContent=sel.size?'Termin für '+sel.size+' eintragen':'Termin eintragen'};
function drawLog(){
  const w=queue.filter(o=>!o.konflikt&&!o.fehler).map(o=>({ts:o.ts,wer:st.name,nr:o.nr,was:o.was,offen:true,text:(o.felder||[]).map(f=>`${NAME[f.f]||f.f}: ${show(f.f,f.alt)||'leer'} → ${show(f.f,f.neu)||'leer'}`).join(', ')}));
  const a=w.concat(logs).sort((x,y)=>y.ts-x.ts);
  $('log').innerHTML=a.map(l=>`<div class="item"><span><b>${esc(l.nr)}</b>${l.was?esc(l.was)+(l.text?': ':''):''}${esc(l.text||(l.was?'':'Eintrag geändert'))}<small>${l.ts?esc(new Date(l.ts).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'}))+', ':''}${esc(l.wer||'Unbekannt')}</small></span>${l.offen?'<span class="tag soon">wartet</span>':''}</div>`).join('')||'<p>Noch keine Änderungen.</p>';
  $('ich').textContent='Angemeldet als '+(st.name||'')+'.';$('stand').textContent=st.ts?'Letzter Abgleich: '+new Date(st.ts).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'}):'Noch kein Abgleich.'}
function draw(){
  for(const v of['uebersicht','bestand','termine','protokoll'])$('v-'+v).hidden=v!==S.v;
  document.querySelectorAll('nav [data-v]').forEach(b=>b.dataset.v===S.v?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
  if(S.v==='uebersicht')drawHome();if(S.v==='bestand')drawList();if(S.v==='protokoll')drawLog();
  if(S.v==='termine'){$('tplan').hidden=S.tm!=='plan';$('tbulk').hidden=S.tm!=='bulk';document.querySelectorAll('.seg button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===S.tm));S.tm==='plan'?drawPlan():drawBulk()}}
const nav=v=>{S.v=v;draw();scrollTo(0,0);try{history.replaceState(null,'','#'+v)}catch{}};

/* Dialoge */
function sheet(t,h,d){stopCam();S.dlg=d||null;$('dt').textContent=t;$('dbody').innerHTML=h;if(!$('dlg').open)$('dlg').showModal();$('dlg').scrollTop=0}
function shut(){stopCam();S.dlg=null;scanFor=null;if($('dlg').open)$('dlg').close()}
const orte=(id,o)=>`<div class="orte">${['Lager','Lager Halle','ZAW CR',...CARS].map(k=>`<button data-a="${CARS.includes(k)?'sitz':'move'}" data-id="${id}" data-v="${k}" class="${place(o)===k?'on':CARS.includes(k)?'car':k==='ZAW CR'?'zaw':''}">${k}</button>`).join('')}${items.get(id).art==='Maske'?`<button data-a="brille" data-id="${id}" class="${o===BR?'on':''}">${BR}</button>`:''}</div><button class="btn full" data-a="andort" data-id="${id}">Anderer Ort</button>`;
/* Frühere Lagerorte aus dem Protokoll. Eine montierte Flasche folgt dem Ort ihres Geräts. */
const tagD=t=>new Date(t).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'});
function wechsel(x){
  const n=norm(x.nr),platt=s=>{s=String(s||'').replace(/\s+/g,' ').trim();return s==='leer'?'':s},aus=[];
  const teile=t=>{const f=[];for(const[,k,a,b]of t.matchAll(/(?:^|, )(Lagerort|Montiert an|Zugeordnetes Gerät):\s*(.*?)\s*→\s*(.*?)\s*(?=, [^,:→]+:|$)/g))f.push({f:k==='Lagerort'?'ort':'geraet',alt:platt(a),neu:platt(b)});return f};
  for(const l of logs){if(!l.ts||norm(l.nr)!==n)continue;const t=platt(l.text),art=t.match(/(?:^|, )Art:.*?→ ?(Gerät|Maske|Flasche|Filter)/)?.[1];
    if(art&&art!==x.art)continue; /* dieselbe Nummer war früher einmal bei einem anderen Teil eingetragen */
    const f=teile(t);if(f.length)aus.push({ts:l.ts,was:l.was,f})}
  for(const o of queue){if(o.id!==x.id||o.konflikt||o.fehler)continue;const f=(o.felder||[]).filter(f=>f.f==='ort'||f.f==='geraet').map(f=>({f:f.f,alt:platt(f.alt),neu:platt(f.neu)}));if(f.length)aus.push({ts:o.ts,was:o.was,f})}
  aus.sort((a,b)=>a.ts-b.ts);const r=[];
  for(const e of aus){const v=r[r.length-1]; /* Zurückgenommenes zählt nicht als Aufenthalt */
    if(e.was==='Rückgängig'&&v&&e.f.length===v.f.length&&e.f.every(a=>v.f.some(b=>b.f===a.f&&b.alt===a.neu&&b.neu===a.alt)))r.pop();else r.push(e)}
  return r}
function verlauf(x){
  const ev=wechsel(x),jetzt={ort:x.ort||'',geraet:x.geraet||''},erst=f=>{for(const e of ev){const a=e.f.find(a=>a.f===f);if(a)return a.alt}return jetzt[f]};
  let c={ort:erst('ort'),geraet:erst('geraet')},von=null;const roh=[],zu=bis=>roh.push({...c,von,bis});
  for(const e of ev){const a={...c},b={...c};e.f.forEach(f=>{a[f.f]=f.alt;b[f.f]=f.neu});
    if(a.ort!==c.ort||a.geraet!==c.geraet){zu(null);c=a;von=null} /* Lücke im Protokoll */
    zu(e.ts);c=b;von=e.ts}
  if(c.ort!==jetzt.ort||c.geraet!==jetzt.geraet){zu(null);c=jetzt;von=null}zu(null);
  const r=[];for(const s of roh){const g=s.geraet&&byNr(s.geraet);
    const t=g&&g.id!==x.id&&!g.geraet?verlauf(g).filter(d=>(d.bis??1/0)>(s.von??-1/0)&&(d.von??-1/0)<(s.bis??1/0)).map(d=>({ort:d.ort,von:s.von===null?d.von:d.von===null?s.von:Math.max(s.von,d.von),bis:s.bis===null?d.bis:d.bis===null?s.bis:Math.min(s.bis,d.bis)})):[{ort:s.ort,von:s.von,bis:s.bis}];
    for(const e of t){const v=r[r.length-1];if(v&&v.ort===e.ort)v.bis=e.bis;else r.push({...e})}}
  return r.filter((s,i)=>s.ort||i===r.length-1)}
const spanne=s=>{const a=s.von&&tagD(s.von),b=s.bis&&tagD(s.bis);return a&&b?a===b?'am '+a:a+' bis '+b:b?'bis '+b:a?'ab '+a:'Datum unbekannt'};
function zawInfo(v){
  const i=v.findLastIndex?v.findLastIndex(s=>/^ZAW/i.test(s.ort)):v.map(s=>/^ZAW/i.test(s.ort)).lastIndexOf(true),s=v[i],t=Math.min(...logs.filter(l=>l.ts).map(l=>l.ts));
  return!s?'Nicht bei ZAW CR'+(isFinite(t)?', seit das Protokoll am '+tagD(t)+' beginnt.':' laut Protokoll.'):i===v.length-1?'Steht jetzt bei ZAW CR'+(s.von?', seit '+tagD(s.von):'')+'.':'Zuletzt bei ZAW CR: '+spanne(s)+'.'}
function detail(id){
  const x=items.get(id);if(!x)return shut();const o=ort(x),fl=all().filter(y=>y.geraet===x.nr),v=verlauf(x),vor=v.slice(0,-1).slice(-2).reverse(),seit=v[v.length-1].von,zi=zawInfo(v),ab=due(x).filter(t=>t.n<0&&t.f!=='monat');
  sheet(x.nr,`<div><p class="mut">${esc(x.art)}${x.geraet?', montiert an '+esc(x.geraet):''}</p><h2>${esc(o||'Ohne Lagerort')}${o===BR&&x.notiz?', '+esc(x.notiz):''}</h2>${seit?`<p class="mut">seit ${tagD(seit)}</p>`:''}</div>
  ${ab.length?`<div style="border:2px solid var(--red);border-radius:10px;padding:12px 14px">${ab.map(t=>`<p class="err">${FELD[t.f]}: Termin am ${de(t.d)} überschritten</p>`).join('')}<p>${esc(zi)}</p></div>`:''}
  <div><h3 style="margin-bottom:8px">Umlagern nach</h3><div style="display:grid;gap:8px">${orte(id,o)}</div></div>
  <div class="row">${x.art==='Gerät'?`<button class="btn pri" data-a="kurz" data-id="${id}">Kurzprüfung eintragen</button>`:''}<button class="btn" data-a="tauschmit" data-id="${id}">Tauschen</button><button class="btn" data-a="edit" data-id="${id}">Bearbeiten</button></div>
  <div><h3>Vorherige Lagerorte</h3>${vor.length?`<dl>${vor.map(s=>`<dt style="color:inherit">${esc(s.ort)}</dt><dd>${spanne(s)}</dd>`).join('')}</dl>`:'<p style="padding-top:6px">Noch kein Ortswechsel im Protokoll.</p>'}${ab.length?'':`<p class="mut" style="padding-top:8px">${esc(zi)}</p>`}</div>
  <dl>${FOR[x.art].filter(f=>f!=='ort').map(f=>{const c=FELD[f]&&x[f]?tag(days(x[f])):'';return`<dt>${NAME[f]}</dt><dd>${c?`<span class="tag ${c}">`:''}${esc(show(f,x[f])||'–')}${c?'</span>':''}</dd>`}).join('')}</dl>
  ${fl.length?`<div><h3>Montierte Flasche</h3>${fl.map(y=>row(y,de(y.zaw)||'kein Termin',y.zaw?tag(days(y.zaw)):'','Flasche')).join('')}</div>`:''}
  <p class="mut">Zuletzt geändert ${x.am?esc(new Date(x.am).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})):''}${x.von?' von '+esc(x.von):''}</p>`,{t:'detail',id})}
function form(id){
  const x=id?items.get(id):{art:S.fart||'Gerät'};
  const inp=f=>{const v=x[f]??'';if(f==='geraet')return`<label>${NAME[f]}<select id="f-geraet"><option value="">Nicht montiert</option>${all().filter(y=>y.art==='Gerät').sort(srt).map(y=>`<option${y.nr===v?' selected':''}>${esc(y.nr)}</option>`).join('')}</select></label>`;
    if(f==='notiz')return`<label style="grid-column:1/-1">${NAME[f]}<textarea id="f-notiz" rows="2">${esc(v)}</textarea></label>`;
    return`<label>${NAME[f]}<input id="f-${f}" ${DAT.includes(f)?'type="date"':f==='druck'||f==='rwe'?'inputmode="numeric"':f==='ort'?'list="orte"':''} value="${esc(v)}"></label>`};
  sheet(id?x.nr+' bearbeiten':'Neu anlegen',`<form id="fm" data-id="${id||''}" style="display:grid;gap:16px">${id?'':`<div class="grid2"><label>Art<select id="f-art">${Object.keys(FOR).map(a=>`<option${a===x.art?' selected':''}>${a}</option>`).join('')}</select></label><label>Interne Nr<input id="f-nr" required placeholder="CR-7-050" autocomplete="off"></label></div>`}
  <div class="grid2" id="ff">${FOR[x.art].map(inp).join('')}</div><datalist id="orte">${[...new Set(['Lager','Lager Halle','ZAW CR',...(x.art==='Maske'?[BR]:[]),...CARS.flatMap(c=>[...frei(c,x)?[c]:[],...SITZE[c].map(s=>c+' '+s)]),...all().map(ort).filter(o=>!car(o)&&o!=='HiCafs'&&o!==BR)])].filter(Boolean).map(o=>`<option value="${esc(o)}">`).join('')}</datalist>
  <p class="err" id="fe" role="alert"></p><button class="btn pri full">Speichern</button>${id?`<button type="button" class="btn full" data-a="del" data-id="${id}">Eintrag löschen</button>`:''}</form>`,{t:id?'edit':'neu',id,basis:id?{...x}:null});
  $('f-art')?.addEventListener('change',e=>{x.art=e.target.value;$('ff').innerHTML=FOR[x.art].map(inp).join('')})}
async function submit(e){
  e.preventDefault();if(e.target.id==='lf')return login();const id=$('fm').dataset.id;
  if(id&&S.dlg?.t==='kurz'){const ok=await save(id,{kurz:$('f-kurz').value,druck:gew('druck'),rwe:gew('rwe'),totmann:$('f-tot').checked?'Vorhanden und geht!':'',taschen:$('f-tas').checked?'Ja':'',monat:$('f-monat').value},items.get(id).nr+': Kurzprüfung eingetragen','Einsatzkurzprüfung',S.dlg.basis);if(ok)shut();return}
  if(S.dlg?.t==='andort'){const o=$('f-ziel').value.trim();if(istBR(items.get(id).art,o))return ACT.brille({dataset:{id}});if(o&&await move(id,o))shut();return}
  if(S.dlg?.t==='brille'){const n=$('f-name').value.trim();if(!n){$('fe').textContent='Bitte den Namen eintragen.';return}if(await save(id,{ort:'Brillenmaske',notiz:n},items.get(id).nr+' ist jetzt Brillenmaske von '+n))shut();return}
  const art=id?items.get(id).art:$('f-art').value,p={};FOR[art].forEach(f=>p[f]=$('f-'+f).value.trim());
  if(istBR(art,p.ort)){p.ort=BR;if(!p.notiz||p.notiz===BR){$('fe').textContent='Bitte den Namen des Trägers in die Notizen eintragen.';$('f-notiz').focus();return}}
  if(id){if(await save(id,p,'','',S.dlg?.basis))detail(id);return}
  const nr=$('f-nr').value.trim(),nid=slug(nr);if(!nid)return;
  if(!ready){$('fe').textContent='Die Daten sind noch nicht geladen.';return}
  if(items.has(nid)||find(nr).length){$('fe').textContent='Diese Nummer gibt es schon: '+(items.get(nid)||find(nr)[0]).nr;return}
  if(push([{typ:'neu',id:nid,nr,art,was:'Neu angelegt',felder:Object.keys(p).filter(k=>p[k]).map(k=>({f:k,alt:'',neu:p[k]}))}])){detail(nid);toast(nr+' angelegt')}}
const wahl=(f,t,w,x,req)=>`<fieldset class="chips"><legend>${t}${x[f]?`<span class="mut"> zuletzt ${esc(x[f])}</span>`:''}</legend>${w.map(v=>`<label><input type="radio" name="${f}" id="f-${f}-${v}" value="${v}"${req?' required':''}><span>${v}</span></label>`).join('')}</fieldset>`;
const gew=f=>document.querySelector(`#fm input[name=${f}]:checked`)?.value||'';
function kurz(id){const x=items.get(id),n=new Date();n.setDate(n.getDate()+28);
  sheet('Kurzprüfung '+x.nr,`<form id="fm" data-id="${id}" style="display:grid;gap:18px">${wahl('druck','Flaschenfülldruck (bar)',[280,290,300],x,true)}${wahl('rwe','RWE (bar)',[50,55,60],x,!!x.rwe)}
  <div><label class="chk"><input type="checkbox" id="f-tot">Totmannmelder vorhanden und geht</label><label class="chk"><input type="checkbox" id="f-tas">Taschen vorhanden</label></div>
  <div class="grid2"><label>Geprüft am<input type="date" id="f-kurz" value="${iso(new Date())}" required></label><label>Nächste monatliche Prüfung<input type="date" id="f-monat" value="${iso(n)}"></label></div><p class="mut">Der nächste Termin ist mit vier Wochen vorbelegt und lässt sich ändern.</p><button class="btn pri full">Prüfung speichern</button></form>`,{t:'kurz',id,basis:{...x}})}

/* Tausch: das neue Gerät übernimmt den Platz des alten */
function tausch(){
  const a=items.get(swap.alt),n=items.get(swap.neu);
  if(!a)return scan('alt');if(!n)return scan('neu');
  if(a.id===n.id||a.art!==n.art){swap.neu=null;scan('neu');$('ce').textContent=a.id===n.id?'Das ist dasselbe Gerät. Scanne das neue.':`${n.nr} ist: ${n.art}. Gesucht wird: ${a.art}.`;return}
  const o=ort(a),l=due(n).filter(t=>t.n<0);
  sheet('Tausch bestätigen',`<div class="swap"><div><p class="mut">Benutzt</p><b>${esc(a.nr)}</b>${esc(o||'ohne Ort')} → ZAW CR</div><div><p class="mut">Neu</p><b>${esc(n.nr)}</b>${esc(ort(n)||'ohne Ort')} → ${esc(a.geraet?'an '+a.geraet:o)}</div></div>
  ${o?'':`<p class="err">${esc(a.nr)} hat keinen Lagerort, den das neue übernehmen kann.</p>`}${o==='ZAW CR'?`<p class="err">${esc(a.nr)} steht schon auf ZAW CR. Lagere das neue Gerät einzeln um.</p>`:''}${o===BR?`<label>Name des Trägers (Pflichtfeld)<input id="f-traeger" autocomplete="off" value="${esc(a.notiz===BR?'':a.notiz)}"></label><p class="mut">Der Name geht auf die neue Maske über und wird bei ${esc(a.nr)} gelöscht.${n.notiz&&n.notiz!==BR?' Die bisherige Notiz der neuen Maske („'+esc(n.notiz)+'“) wird ersetzt.':''}</p><p class="err" id="fe" role="alert"></p>`:''}${l.map(t=>`<p class="err">Achtung: ${FELD[t.f]} von ${esc(n.nr)} war am ${de(t.d)} fällig.</p>`).join('')}${place(ort(n))==='ZAW CR'?`<p class="err">Achtung: ${esc(n.nr)} steht noch auf ZAW CR.</p>`:''}
  <button class="btn pri full" data-a="tauschok"${!o||o==='ZAW CR'?' disabled style="opacity:.45"':''}>Tausch speichern</button><button class="btn full" data-a="tausch">Neu beginnen</button>`)}
async function tauschok(){
  const a={...items.get(swap.alt)},n={...items.get(swap.neu)},o=ort(a),br=o===BR,wer=br?$('f-traeger').value.trim():'';
  if(br&&!wer){$('fe').textContent='Bitte den Namen eintragen.';$('f-traeger').focus();return}
  if(!await move(a.id,'ZAW CR','Tausch'))return;
  if(!await(a.geraet?save(n.id,{geraet:a.geraet,ort:''},'','Tausch'):br?save(n.id,{ort:BR,notiz:wer},'','Tausch'):move(n.id,o,'Tausch'))){toast(a.nr+' steht auf ZAW CR, '+n.nr+' wurde nicht umgelagert. Bitte einzeln umlagern.');return}
  shut();swap={};
  toast(n.nr+' ersetzt '+a.nr+(a.geraet?' an '+a.geraet:br?' bei '+wer:' auf '+o),async()=>{const b=await save(n.id,{ort:n.ort||'',geraet:n.geraet||'',...(br?{notiz:n.notiz||''}:{})},'','Rückgängig')&&await save(a.id,{ort:a.ort||'',geraet:a.geraet||'',...(br?{notiz:a.notiz||''}:{})},'','Rückgängig');if(b)toast('Tausch zurückgenommen')})}

/* Scannen: Livebild, Foto oder Nummer */
function stopCam(){stream?.getTracks().forEach(t=>t.stop());stream=null}
function scan(f){
  const t={open:'QR-Code scannen',alt:'Benutztes Teil scannen',neu:'Neues Teil scannen'}[f];
  sheet(t,`${f==='neu'?`<p>Ersatz für <b>${esc(items.get(swap.alt).nr)}</b> auf ${esc(ort(items.get(swap.alt))||'ohne Ort')}</p>`:''}<div id="cam" hidden><video id="vid" playsinline muted></video><i></i></div><p id="ce" class="err" role="alert"></p>
  <label class="btn lime file">Foto vom QR-Code machen<input type="file" id="foto" accept="image/*" capture="environment"></label>
  <form id="man" class="row" style="align-items:end;flex-wrap:nowrap"><label style="flex:1">Oder Nummer eintippen<input id="code" autocomplete="off" placeholder="CR-7-049"></label><button class="btn pri" style="flex:none;min-height:48px">Öffnen</button></form>`);
  scanFor=f;cam()}
async function cam(){
  const my=scanFor,box=$('cam');let s;
  if(!navigator.mediaDevices?.getUserMedia){$('ce').textContent='Das Livebild geht hier nicht. Mach stattdessen ein Foto vom Code.';return}
  try{s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1280}}})}catch{if(box.isConnected&&!$('ce').textContent)$('ce').textContent='Das Livebild geht hier nicht. Mach stattdessen ein Foto vom Code.';return}
  if(!box.isConnected||scanFor!==my||stream){s.getTracks().forEach(t=>t.stop());return}
  stream=s;box.hidden=false;const v=$('vid');v.srcObject=s;try{await v.play()}catch{}
  const c=document.createElement('canvas');let last=0,no='';
  const tick=async now=>{if(stream!==s||!v.isConnected)return;
    if(now-last>160&&v.videoWidth){last=now;const r=await read(c,v,v.videoWidth,v.videoHeight,800);if(stream!==s)return;if(r&&r!==no){no=r;if(hit(r))return}}
    requestAnimationFrame(tick)};requestAnimationFrame(tick)}
let bd;
async function read(c,src,w,h,max){
  const k=Math.min(1,max/Math.max(w,h));c.width=w*k;c.height=h*k;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(src,0,0,c.width,c.height);
  if(self.BarcodeDetector){try{bd??=new BarcodeDetector();const r=await bd.detect(c);if(r[0])return r[0].rawValue}catch{}}
  if(!self.jsQR)return null;const d=g.getImageData(0,0,c.width,c.height);return jsQR(d.data,d.width,d.height,{inversionAttempts:'attemptBoth'})?.data||null}
async function foto(file){
  $('ce').textContent='Code wird gelesen …';
  try{const u=URL.createObjectURL(file),i=new Image();i.src=u;await i.decode();const c=document.createElement('canvas');let r;for(const m of[1000,1600,600,2400])if(r=await read(c,i,i.naturalWidth,i.naturalHeight,m))break;URL.revokeObjectURL(u);
    if(!r)$('ce').textContent='Kein Code erkannt. Geh näher heran und fotografiere ihn gerade und scharf.';else hit(r)}
  catch{if($('ce'))$('ce').textContent='Das Foto konnte nicht gelesen werden. Versuch es noch einmal.'}}
function hit(code){
  const f=find(code),m=scanFor;
  if(!f.length){$('ce').textContent=ready?'„'+String(code).slice(0,60)+'“ ist nicht erfasst.':'Die Daten sind noch nicht geladen.';return false}
  navigator.vibrate?.(60);
  if(f.length>1){sheet('Welches Teil ist es?',f.map(x=>`<button class="item" data-a="wahl" data-v="${m}" data-id="${esc(x.id)}"><span><b>${esc(x.nr)}</b><small>${esc(x.art)}, ${esc(ort(x))}</small></span></button>`).join(''));return true}
  took(m,f[0].id);return true}
function took(m,id){scanFor=null;if(m==='open')return detail(id);swap[m]=id;tausch()}

/* Listen */
async function pdf(){
  toast('PDF wird erstellt …');
  const load=u=>new Promise((r,j)=>{const s=document.createElement('script');s.crossOrigin='anonymous';s.src=u;s.onload=r;s.onerror=j;document.head.append(s)});
  try{if(!self.jspdf){await load('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');await load('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js')}
    const d=new jspdf.jsPDF({orientation:'landscape'}),r=all().filter(x=>car(ort(x))).sort((a,b)=>ort(a).localeCompare(ort(b),'de')||srt(a,b));
    d.setFontSize(16);d.text('Fahrzeugliste Atemschutz, Stand '+de(iso(new Date())),14,15);
    d.autoTable({startY:21,head:[['Interne Nr','Art','Lagerort','Kurzprüfung am','Druck','RWE','Totmannmelder','Taschen','Nächster Termin']],body:r.map(x=>[x.nr,x.art,ort(x),de(x.kurz),x.druck?x.druck+' bar':'',x.rwe?x.rwe+' bar':'',x.totmann||'',x.taschen||'',due(x)[0]?de(due(x)[0].d):'']),styles:{fontSize:9},headStyles:{fillColor:[179,18,29]}});
    await datei('Fahrzeugliste_'+iso(new Date())+'.pdf',d.output('blob'))}catch(e){dlErr(e)}}
const dlErr=e=>{console.error(e);toast('Die Datei konnte nicht erstellt werden. Beim ersten Mal brauchst du dafür Internet.')};
/* Am Handy über "Teilen" sichern oder verschicken, am PC herunterladen */
async function datei(name,blob){
  const f=new File([blob],name,{type:blob.type});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]})){try{await navigator.share({files:[f],title:name});return}catch(e){if(e.name==='AbortError')return;
    toast('Die Datei ist fertig.',()=>navigator.share({files:[f],title:name}).catch(()=>{}),'Öffnen');return}}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);toast('Datei gespeichert')}
async function csv(){
  const k=['nr','art','qr','geraet','ort','kurz','druck','rwe','totmann','taschen','monat','halb','zwei','zaw','herst','serial','part','notiz'],q=v=>{v=String(v??'');if(/^[=+@-]/.test(v))v="'"+v;return'"'+v.replace(/"/g,'""')+'"'};
  try{await datei('Atemschutz_'+iso(new Date())+'.csv',new Blob(['\ufeff'+[k.map(f=>q(NAME[f])),...all().sort(srt).map(x=>k.map(f=>q(show(f,x[f]))))].map(r=>r.join(';')).join('\r\n')],{type:'text/csv'}))}catch(e){dlErr(e)}}
async function bulk(){
  const f=$('bfeld').value,d=$('bdat').value,ids=[...sel];if(!ids.length)return toast('Wähle zuerst Einträge aus.');if(!d)return toast('Trage zuerst den neuen Termin ein.');if(!ready)return toast('Die Daten sind noch nicht geladen.');
  const old=ids.map(i=>[i,items.get(i)[f]??'']).filter(([,v])=>v!==d);if(!old.length)return toast('Dieser Termin steht dort schon.');
  sel.clear();const mk=(a,w)=>a.map(([i,v])=>({typ:'aendern',id:i,nr:items.get(i).nr,was:w,felder:[{f,alt:items.get(i)[f]??'',neu:v}]}));
  if(push(mk(old.map(([i])=>[i,d]),'Termin eingetragen')))toast(FELD[f]+' für '+old.length+' eingetragen',()=>push(mk(old.filter(([i])=>items.has(i)),'Rückgängig'))&&toast('Termine zurückgesetzt'))}

/* Bedienung */
const ACT={nav:b=>nav(b.dataset.v),scan:()=>scan('open'),tausch:()=>{swap={};scan('alt')},tauschmit:b=>{swap={alt:b.dataset.id};scan('neu')},tauschok,close:shut,open:b=>detail(b.dataset.id),wahl:b=>took(b.dataset.v,b.dataset.id),
  ortf:b=>{S.fort=b.dataset.v;S.fart='';S.q='';$('q').value='';$('fart').value='';nav('bestand')},
  move:async b=>{if(await move(b.dataset.id,b.dataset.v))shut()},
  sitz:b=>{const c=b.dataset.v,id=b.dataset.id,o=ort(items.get(id));sheet(items.get(id).nr+' auf '+c,`<h3>Welcher Platz?</h3><div class="orte">${SITZE[c].map(s=>`<button data-a="move" data-id="${id}" data-v="${c} ${s}" class="${o===c+' '+s?'on':''}">${s}</button>`).join('')}</div>${frei(c,items.get(id))?`<button class="btn full" data-a="move" data-id="${id}" data-v="${c}">Ohne festen Platz</button>`:''}`)},
  andort:b=>{sheet('Anderer Ort',`<form id="fm" data-id="${b.dataset.id}" style="display:grid;gap:16px"><label>Lagerort<input id="f-ziel" required autocomplete="off"></label><button class="btn pri full">Umlagern</button></form>`,{t:'andort',id:b.dataset.id});$('f-ziel').focus()},
  brille:b=>{const x=items.get(b.dataset.id);sheet('Brillenmaske '+x.nr,`<form id="fm" data-id="${esc(x.id)}" style="display:grid;gap:16px"><label>Name des Trägers (Pflichtfeld)<input id="f-name" required autocomplete="off" value="${esc(x.notiz===BR?'':x.notiz)}"></label><p class="mut">Der Name steht danach in den Notizen.</p><p class="err" id="fe" role="alert"></p><button class="btn pri full">Speichern</button></form>`,{t:'brille',id:x.id});$('f-name').focus()},
  kurz:b=>kurz(b.dataset.id),edit:b=>form(b.dataset.id),neu:()=>form(),
  del:b=>{b.textContent='Wirklich endgültig löschen?';b.className='btn pri full';b.dataset.a='del2'},
  del2:b=>{const id=b.dataset.id,x=items.get(id);if(push([{typ:'loeschen',id,nr:x.nr,was:'Gelöscht',felder:[]}])){shut();toast(x.nr+' gelöscht')}},
  netz:netz,jetzt:()=>{sync(true)},logout,install,mein:b=>loesen(b.dataset.v,true),deren:b=>loesen(b.dataset.v,false),
  tmode:b=>{S.tm=b.dataset.v;draw()},ball:()=>{const r=bset();r.every(x=>sel.has(x.id))?sel.clear():r.forEach(x=>sel.add(x.id));drawBulk()},bgo:bulk,pdf,csv,undo:()=>{const u=undo;undo=null;tzu();u?.()}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b&&!b.disabled)ACT[b.dataset.a]?.(b);else if(e.target===$('dlg'))shut()});
document.addEventListener('submit',e=>{if(e.target.id==='man'){e.preventDefault();$('code').value.trim()&&hit($('code').value)}else submit(e)});
document.addEventListener('change',e=>{const t=e.target;if(t.id==='foto'&&t.files[0]){foto(t.files[0]);t.value=''}else if(t.dataset.sel){t.checked?sel.add(t.dataset.sel):sel.delete(t.dataset.sel);bcount()}else if(['fart','fort'].includes(t.id)){S[t.id]=t.value;t.blur();drawList()}else if(t.id==='tfeld')drawPlan();else if(['bfeld','bart','bort'].includes(t.id)){t.blur();drawBulk()}});
$('q').addEventListener('input',e=>{S.q=e.target.value;drawList()});
$('dlg').addEventListener('close',()=>{stopCam();S.dlg=null;scanFor=null});
addEventListener('hashchange',()=>{const v=location.hash.slice(1);if($('v-'+v)&&v!==S.v){S.v=v;draw()}});
$('tfeld').innerHTML='<option value="">Alle Prüfungen</option>'+Object.entries(FELD).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');

/* Start */
addEventListener('beforeinstallprompt',e=>{e.preventDefault();instEv=e;$('inst').hidden=false});
addEventListener('appinstalled',()=>{$('inst').hidden=true});
addEventListener('online',()=>sync());addEventListener('offline',()=>status());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();else stopCam()});
setInterval(()=>{if(!document.hidden)sync()},60000);
addEventListener('storage',e=>{if(e.key==='asb.warte'||e.key==='asb.stand'){queue=ls.get('warte',[]);st=ls.get('stand',st);rebuild();draw();status()}});
if('serviceWorker'in navigator){
  const hatte=!!navigator.serviceWorker.controller;let neu=false;
  navigator.serviceWorker.register('sw.js').catch(e=>console.warn(e));
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!hatte||neu)return;neu=true;if(!$('dlg').open)location.reload();else toast('Eine neue Version ist da.',()=>location.reload(),'Neu laden')})}
{const v=location.hash.slice(1);if(v&&$('v-'+v))S.v=v}
rebuild();draw();status();if(st.token)sync();else zeigLogin();

})();
