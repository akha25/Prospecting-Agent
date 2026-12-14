import {mountBatch} from './batch.mjs';
import {advanceWatch} from './watch.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
const link=(text,url)=>{const a=node('a',text);try{const u=new URL(url);if(u.protocol==='https:')a.href=u.href;}catch{}a.target='_blank';a.rel='noopener noreferrer';return a;};
const button=(text,handler)=>{const b=node('button',text);b.type='button';b.addEventListener('click',handler);return b;};
const storage='prospectx-verify-watch-v1';
let active=null,busy=false,cloud=false,watches=[];
function readLocal(){try{return JSON.parse(localStorage.getItem(storage)||'[]');}catch{return [];}}
function saveLocal(){try{localStorage.setItem(storage,JSON.stringify(watches));}catch{$('watch-mode').textContent='Browser storage is off. Watches will not survive a reload.';}}
function status(text,warning=false){$('status').textContent=text;$('status').classList.toggle('warning',warning);}
function human(date){try{return new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(date));}catch{return 'Not checked';}}
async function api(action,query) {
 const headers={'Content-Type':'application/json'};
 const secret=sessionStorage.getItem('prospectx-key');if(secret)headers['X-Access-Key']=secret;
 const r=await fetch('/api/lookup',{method:'POST',headers,body:JSON.stringify({action,query}),signal:AbortSignal.timeout(30000)});
 const payload=await r.json();
 if(!r.ok){if(payload.keyRequired)$('access').open=true;throw Error(payload.error||'Lookup could not complete.');}
 return payload;
}
function loading(value){busy=value;$('run').disabled=value;$('run').textContent=value?'Checking…':'Find school ↗';}
function reset(){active=null;$('output').replaceChildren();$('follow').hidden=true;$('export').hidden=true;}
function showCandidates(data){
 const {candidates,warning}=data;
 if(!candidates.length){status(warning||'No school website found for this name. Try a campus name and city, or paste its official HTTPS website.',true);return;}
 status(candidates.length>1?'More than one result. Choose the campus you want to check.':'Confirm this is the school you meant.');
 const box=node('div','','candidates');
 for(const c of candidates){
  const card=node('article','','item');
  card.append(node('h3',c.name),node('p',c.location),node('p',new URL(c.url).hostname),link(c.origin,c.authority),button('Check this campus ↗',()=>search(c.url,c.name)));
  box.append(card);
 }
 $('output').append(box);
}
function showReport(report,name){
 active={...report,name:name||new URL(report.site).hostname};
 $('follow').hidden=false;$('export').hidden=false;
 const count=report.roles.reduce((n,r)=>n+r.evidence.length,0);
 status(report.sources.length?count+' source-linked observations from '+report.sources.length+' checked pages. Not a guarantee of current staffing or mailbox delivery.':'No pages could be checked. No contacts were filled in.',!report.sources.length);
 const meta=node('p','','report-meta');
 meta.append(node('strong',active.name+' · '),link(new URL(report.site).hostname,report.site),document.createTextNode(' · Checked '+human(report.checked)));
 const grid=node('div','','roles');
 for(const r of report.roles){
  const card=node('article','','rolecard');
  const flag=r.state==='published'?'Published on source':r.state==='conflict'?'Conflicting names':'Not found';
  card.append(node('h3',r.role),node('span',flag,'state '+(r.state==='published'?'yes':r.state)));
  if(r.names.length)card.append(node('p',r.names.join(' / ')));
  if(!r.evidence.length)card.append(node('p','No matching field in the pages checked.'));
  else{
   const list=node('ul','','evidence');
   for(const e of r.evidence){
    const li=node('li');li.append(node('b',e.field+': '+e.value),link('Open source ↗',e.source));
    if(e.evidence)li.append(node('p',e.evidence));
    list.append(li);
   }
   card.append(list);
  }
  grid.append(card);
 }
 const pages=node('details','','sources');pages.append(node('summary','Pages checked and skipped'));
 const items=node('ul');
 for(const s of report.sources){const li=node('li');li.append(link(s,s));items.append(li);}
 for(const w of report.warnings){const li=node('li');li.append(link(w.url,w.url),document.createTextNode(' · '+w.note));items.append(li);}
 pages.append(items);$('output').replaceChildren(meta,grid,pages);
}
async function search(raw,name){
 if(busy)return;const q=raw.trim();if(!q)return;
 reset();loading(true);$('results').setAttribute('aria-busy','true');
 const looksUrl=/^https?:\/\//i.test(q)||/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/.*)?$/i.test(q);
 status(looksUrl?'Checking the school site for published contacts…':'Looking for matching campuses…');
 try{
  if(looksUrl)showReport(await api('scan',/^https?:/i.test(q)?q:'https://'+q),name);
  else showCandidates(await api('discover',q));
 }catch(e){status(e.message,true);}
 finally{loading(false);$('results').removeAttribute('aria-busy');}
}
$('search').addEventListener('submit',e=>{e.preventDefault();search($('query').value);});
for(const b of document.querySelectorAll('[data-example]'))b.addEventListener('click',()=>{$('query').value=b.dataset.example;search(b.dataset.example);});
$('use-key').addEventListener('click',async()=>{sessionStorage.setItem('prospectx-key',$('secret').value.trim());$('secret').value='';await init();if($('query').value)search($('query').value);});
$('export').addEventListener('click',()=>{
 if(!active)return;
 const cell=(v='')=>{const s=String(v);return '"'+(/^[\s\uFEFF]*[=+@\-＝＋＠－]|^[\r\n\t]/u.test(s)?"'":'')+s.replaceAll('"','""')+'"';};
 const rows=[['School','Role','Field','Value','State','Source URL','Published evidence','Checked UTC']];
 for(const r of active.roles){
  if(!r.evidence.length)rows.push([active.name,r.role,'','','Not found','','',active.checked]);
  for(const e of r.evidence)rows.push([active.name,r.role,e.field,e.value,r.state==='conflict'?'Conflicting sources':'Published on source',e.source,e.evidence,e.checked]);
 }
 const u=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=node('a');a.href=u;a.download='prospectx-school-evidence.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1500);
});
function showWatch(){
 $('watch-badge').textContent=String(watches.length);
 $('watch-mode').textContent=cloud?'Cloud watchlist · Scheduled checks run only if a host cron is configured. Change alerts appear here.':'This device · Rechecks while the site is open. It won’t run with the browser closed.';
 if(cloud)$('notify').hidden=true;else $('notify').hidden=!('Notification'in window);
 if(!watches.length){$('watches').replaceChildren(node('p','No schools watched. Run a lookup and select “Watch principal”.','report-meta'));return;}
 const cards=watches.map(w=>{
  const card=node('article','','item');
  card.append(node('h3',w.name||new URL(w.site).hostname),node('p',w.baseline?'Last published name: '+w.baseline.name:'No baseline confirmed.'),node('p',(w.checked?human(w.checked)+' · ':'')+(w.note??'')));
  for(const e of (w.events??[]).slice(0,3)){
   const alert=node('div','','alert');alert.append(document.createTextNode(e.previous+' → '+e.current+' · '+human(e.checked)+' '),link('Source ↗',e.source));card.append(alert);
  }
  const controls=node('div','','watch-actions');controls.append(button('Open school evidence',()=>search(w.entry,w.name)),button('Remove watch',async()=>{
   try{if(cloud){await api('watch-remove',w.site);await init();}else{watches=watches.filter(x=>x.site!==w.site);saveLocal();showWatch();}}catch(e){$('watch-mode').textContent=e.message;}
  }));card.append(controls);return card;
 });
 $('watches').replaceChildren(...cards);
}
$('follow').addEventListener('click',async()=>{
 if(!active)return;
 const snapshot=active;
 if(watches.some(w=>w.site===snapshot.site)){status('This school is already on the watchlist.');return;}
 try{
  if(cloud){await api('watch-add',snapshot.entry);await init();}
  else{
   if(watches.length>=10)throw Error('This device supports ten watches.');
   watches.push(advanceWatch({site:snapshot.site,entry:snapshot.entry,name:snapshot.name,events:[]},snapshot));saveLocal();showWatch();
  }
  status('School added to the watchlist.');
 }catch(e){status(e.message,true);}
});
$('notify').addEventListener('click',async()=>{
 const p=await Notification.requestPermission();
 $('notify').textContent=p==='granted'?'Browser alerts on':'Browser alerts unavailable';
});
let checking=false;
async function refresh(automatic=false){
 if(checking||!watches.length)return;
 checking=true;$('refresh-watch').disabled=true;
 try{
  if(cloud){await init();return;}
  const eligible=watches.filter(w=>!automatic||!w.checked||Date.now()-Date.parse(w.checked)>=20*3600000);
  for(const w of eligible){
   try{
    const latest=await api('scan',w.entry), next=advanceWatch(w,latest);
    const idx=watches.findIndex(x=>x.site===w.site);if(idx<0)continue;
    watches[idx]=next;saveLocal();
    if(next.events?.[0]?.checked!==w.events?.[0]?.checked&&('Notification'in window)&&Notification.permission==='granted'){
     try{new Notification('School principal update',{body:(w.name||w.site)+': '+next.baseline.name});}catch{}
    }
   }catch(e){const idx=watches.findIndex(x=>x.site===w.site);if(idx>=0){watches[idx]={...w,note:e.message};saveLocal();}}
  }
  showWatch();
 }finally{checking=false;$('refresh-watch').disabled=false;}
}
$('refresh-watch').addEventListener('click',()=>refresh(false));
async function init(){
 watches=readLocal();cloud=false;showWatch();
 try{const cfg=await api('config');if(cfg.cloudWatch){const r=await api('watches');cloud=true;watches=r.watches;showWatch();}}
 catch(e){if(sessionStorage.getItem('prospectx-key'))$('watch-mode').textContent=e.message;}
}
mountBatch({api,$,node,button,link});
await init();
void refresh(true);
setInterval(()=>{if(document.visibilityState==='visible')void refresh(true);},60*60*1000);
