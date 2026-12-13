import {parseSchoolCsv,nextBatch,batchCsv} from './batch-core.mjs';
export function mountBatch({api,$,node,button,link}){
 const queueId='prospectx-bulk-v1';
 const load=()=>{try{return JSON.parse(localStorage.getItem(queueId)||'[]');}catch{return [];}};
 let queue=load(), running=false, stopping=false;
 const outcome=$('bulk-status');
 const report=s=>{outcome.textContent=s;};
 const save=()=>{
  try{localStorage.setItem(queueId,JSON.stringify(queue));return true;}
  catch{report('Browser storage is full. Export before closing this page.');return false;}
 };
 function render(){
  const pending=queue.filter(x=>x.state==='queued').length;
  $('bulk-count').textContent=queue.length?queue.length+' schools · '+pending+' queued':'';
  $('bulk-start').disabled=running||!pending;$('bulk-stop').disabled=!running||stopping;
  $('bulk-export').disabled=!queue.length;$('bulk-retry').disabled=running||!queue.some(x=>x.state==='unavailable');
  $('bulk-file').disabled=running;
  const list=$('bulk-list');list.replaceChildren();
  if(!queue.length)return;
  const show=queue.slice(0,10);const h=node('p',queue.length>10?'First 10 rows · export for the complete list':'Current queue','report-meta');list.append(h);
  for(const school of show){
   const row=node('div','','bulk-row');
   const name=node('div');name.append(node('strong',school.name),node('small',school.country||'Country not supplied'));
   const state=node('div');state.append(node('span',school.state==='partial'?'Checked with gaps':school.state,'state '+(school.state==='checked'?'yes':'')));
   if(school.note)state.append(node('small',school.note));
   row.append(name,state,link('School site ↗',school.url));list.append(row);
  }
 }
 $('bulk-file').addEventListener('change',async e=>{
  const f=e.target.files?.[0];if(!f)return;
  if(f.size>2_000_000){report('Use a CSV under 2 MB. Split larger national files first.');return;}
  try{
   const data=parseSchoolCsv(await f.text(),{defaultCountry:$('bulk-country').value,limit:300});
   if(!data.schools.length)throw Error('No distinct public HTTPS school websites were found.');
   if(queue.length&&!confirm('Replace the current batch? Export it first to keep previous results.'))return;
   queue=data.schools.map(s=>({...s,state:'queued'}));
   if(save())report('Imported '+queue.length+' schools. Skipped '+data.skipped+' missing/invalid rows, '+data.ambiguous+' shared-URL groups, '+data.duplicates+' duplicates and '+data.overflow+' beyond the 300-school limit.');
   render();
  }catch(err){report(err.message);}
  finally{e.target.value='';}
 });
 $('bulk-start').addEventListener('click',async()=>{
  if(running)return;
  running=true;stopping=false;render();
  const batch=nextBatch(queue,20);
  try{
   for(let i=0;i<batch.length&&!stopping;i++){
    const school=batch[i];report('Checking '+(i+1)+' of '+batch.length+': '+school.name);
    let unavailable=false;
    try{
     const r=await api('scan',school.url);
     const rows=r.roles.reduce((acc,x)=>acc+x.evidence.length,0);
     school.state=r.sources.length?(r.warnings.length?'partial':'checked'):'unavailable';
     school.note=r.sources.length?r.sources.length+' pages, '+rows+' source observations':(r.warnings[0]?.note??'No accessible sources');
     school.result={checked:r.checked,roles:r.roles.map(x=>({...x,evidence:x.evidence.slice(0,5)}))};
    }catch(e){
     school.state='unavailable';school.note=e.message;unavailable=true;
    }
    if(!save())return;
    render();
    if(unavailable)break;
    if(i+1<batch.length&&!stopping)await new Promise(resolve=>setTimeout(resolve,6500));
   }
   report((stopping?'Paused. ':'Batch finished. ')+queue.filter(p=>p.state==='queued').length+' still queued. Export CSV for the full list.');
  }finally{running=false;render();}
 });
 $('bulk-stop').addEventListener('click',()=>{stopping=true;report('Pausing after the current school check.');render();});
 $('bulk-retry').addEventListener('click',()=>{queue=queue.map(x=>x.state==='unavailable'?({name:x.name,country:x.country,url:x.url,state:'queued'}):x);if(save())report('Unavailable schools are queued for a retry.');render();});
 $('bulk-export').addEventListener('click',()=>{
  const u=URL.createObjectURL(new Blob([batchCsv(queue)],{type:'text/csv;charset=utf-8'}));
  const a=node('a');a.href=u;a.download='prospectx-bulk-evidence.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1200);
 });
 render();
}
