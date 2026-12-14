function csvRows(input){
 const text=String(input).replace(/^\uFEFF/,'');const rows=[];let row=[],value='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){
   if(c==='"'){if(text[i+1]==='"'){value+='"';i++;}else quoted=false;}
   else value+=c;
  }else if(c==='"'&&!value)quoted=true;
  else if(c===','){row.push(value);value='';}
  else if(c==='\n'||c==='\r'){row.push(value);rows.push(row);row=[];value='';if(c==='\r'&&text[i+1]==='\n')i++;}
  else value+=c;
 }
 if(quoted)throw Error('Unclosed CSV quotes.');
 if(value||row.length){row.push(value);rows.push(row);}
 return rows.filter(row=>row.some(c=>c.trim()));
}
const header=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
const clean=s=>String(s??'').trim();
export const aliases={
 name:['schoolname','school','institution','institutionname','name','establishmentname','orgname','schoolnm'],
 website:['officialwebsite','website','schoolwebsite','schoolwebaddress','websiteurl','webaddress','site','url','websitelink'],
 country:['country','countrycode','nation']
};
export function parseSchoolCsv(input,{defaultCountry='',limit=300}={}){
 const rows=csvRows(input);if(!rows.length)throw Error('Choose a CSV with school names and website URLs.');
 const h=rows.shift().map(header);
 const index=label=>h.findIndex(v=>aliases[label].includes(v));
 const n=index('name'),u=index('website'),c=index('country');
 if(n<0||u<0)throw Error('CSV needs school_name and website columns. Country is optional.');
 const byUrl=new Map();const collisions=new Set();let invalid=0;let duplicates=0;
 for(const row of rows){
  let url;const name=clean(row[n]),country=clean(row[c])||clean(defaultCountry);let value=clean(row[u]);
  if(!name||!value){invalid++;continue;}
  if(!/^\w+:\/\//i.test(value))value='https://'+value;
  try{
   const parsed=new URL(value);
   if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.port||!parsed.hostname.includes('.')||value.length>1500)throw Error();
   parsed.hash='';url=parsed.href;
  }catch{invalid++;continue;}
  const key=url.replace(/^https:\/\/www\./i,'https://');
  const info={name:name.slice(0,200),country:country.slice(0,60),url};
  const old=byUrl.get(key);
  if(old){
   if(old.name.toLowerCase()!==info.name.toLowerCase()||old.country.toLowerCase()!==info.country.toLowerCase())collisions.add(key);else duplicates++;
   continue;
  }
  byUrl.set(key,info);
 }
 const eligible=[...byUrl].filter(([k])=>!collisions.has(k)).map(([,v])=>v);
 return {schools:eligible.slice(0,limit),skipped:invalid,ambiguous:collisions.size,duplicates,overflow:Math.max(0,eligible.length-limit)};
}
export function nextBatch(queue,limit=20){return queue.filter(x=>x.state==='queued').slice(0,limit);}
const cell=(v='')=>{const s=String(v);return '"'+(/^[\s\uFEFF]*[=+@\-＝＋＠－]|^[\r\n\t]/u.test(s)?"'":'')+s.replaceAll('"','""')+'"';};
export function batchCsv(queue){
 const rows=[['School (from input)','Country (from input)','School website','Scan status','Role','Field','Value','Evidence state','Source URL','Source excerpt','Checked UTC','Note']];
 for(const item of queue){
  const {result}=item;
  const lead=[item.name,item.country,item.url,item.state];
  if(!result){rows.push([...lead,'','','','','','','',item.note||'']);continue;}
  for(const role of result.roles){
   const status=role.state==='published'?'Published on source':role.state==='conflict'?'Conflicting sources':'Not found';
   if(!role.evidence.length)rows.push([...lead,role.role,'','',status,'','',result.checked,item.note||'']);
   else for(const e of role.evidence)rows.push([...lead,role.role,e.field,e.value,status,e.source,e.evidence,e.checked,'']);
  }
 }
 return '\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
