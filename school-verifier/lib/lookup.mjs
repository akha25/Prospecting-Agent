import {load} from 'cheerio';
import {publicUrl,schoolFetcher} from './net.mjs';
export const roles = ['Principal','Vice Principal','HR Manager','Point of Contact','School Office'];
const authority='https://davcmc.net.in/File/5/Performance_Analysis_2026.pdf#page=195';
export const campuses=[
 ['DAV Public School, Vasant Kunj','Vasant Kunj, New Delhi, India','https://davvasantkunj.org/'],
 ['DAV Public School, Sector 7 Rohini','Rohini, Delhi, India','https://davrohini.org.in/'],
 ['DAV Public School, Pushpanjali Enclave','Pitampura, Delhi, India','https://davpushpanjali.in/']
].map(([name,location,url])=>({name,location,url,authority,origin:'DAV school network'}));
const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
const norm=s=>clean(s).normalize('NFKC').toLocaleLowerCase('en');
const words=s=>norm(s).replace(/[^\p{L}\p{N} ]/gu,' ').split(/\s+/).filter(Boolean);
const email=/^[\w.+%\-]+@(?:[\w-]+\.)+[a-z]{2,63}$/i;
const inbox=/^(?:info|contact|comms|communications?|enquiries|enquiry|office|school|admissions?|admit|registrar|reception|principal|hr|humanresources)(?:[._-][\w-]+)?@/i;
const personalDomain=/@(?:gmail\.com|yahoo\.[a-z.]+|hotmail\.com|outlook\.com|icloud\.com)$/i;
const namePattern=/^(?:[\p{Lu}\p{Lt}][\p{L}\p{M}.'’\-]*)(?:\s+[\p{Lu}\p{Lt}][\p{L}\p{M}.'’\-]*){1,6}$/u;
const shape=s=>clean(s).replace(/^(?:name\s*[:–-]\s*)?(?:(?:mrs|mister|mr|ms|dr|prof|smt|shri)\.?\s+)+/i,'');
function person(s){
 const v=shape(s);return v.length<=75&&namePattern.test(v)&&! /\b(?:School|College|Admission|Test|Document|Verification|Contact|Office|Principal|Staff|Teacher|Assessment|Examination|Message|Management|Welcome|Public|General|Enquiries|Board|Information|Policy)\b/i.test(v)?v:'';
}
export function roleOf(text) {
 const t=norm(text).replace(/[-–]/gu,' ').replace(/\s+/g,' ').replace(/\s*[.:]$/,'');
 if(/^(?:acting |officiating |interim |former |ex )/.test(t))return '';
 if(/^(vice principal|deputy principal|assistant principal)$/.test(t))return 'Vice Principal';
 if(/^(principal|school principal|head of school|headteacher|head teacher|headmaster|headmistress)$/.test(t))return 'Principal';
 if(/^(hr manager|human resources manager|head of hr|head of human resources|human resources director|hr director)$/.test(t))return 'HR Manager';
 if(/^(point of contact|contact person|public information officer|admissions officer|school secretary|front office manager)$/.test(t))return 'Point of Contact';
 return '';
}
export function publicPhone(v) {
 const s=clean(v);
 if(!/^[+()\d .-]{7,28}$/.test(s) || /^\d{4}[- .]\d{1,2}[- .]\d{1,2}$/.test(s) || /^\d{1,2}[- .]\d{1,2}[- .]\d{4}$/.test(s))return '';
 const n=s.replace(/\D/g,'').length;
 return n>=7&&n<=15?s:'';
}
const host=s=>new URL(s).hostname.replace(/^www\./,'');
function makeEvidence(rows,role,field,value,source,text,checked) {
 if(!value||rows.length>=90)return;
 if(rows.some(r=>r.role===role&&r.field===field&&norm(r.value)===norm(value)&&r.source===source))return;
 rows.push({role,field,value,source,evidence:clean(text).slice(0,180),checked});
}
const historical=/\b(?:former|retired|past principals?|previous principal|alumni|obituary|tribute|archive)\b/i;
export function extract(html,source,checked) {
 const $=load(html);
 $('script,style,noscript,template,header,nav,[role=navigation],[hidden],[aria-hidden=true]').remove();
 const rawPath=decodeURI(new URL(source).pathname).replace(/[_–’'-]/g,' ');
 const title=clean($('title').first().text());
 const leadership=/\b(?:principal|vice principal|leadership|administration|management|staff|faculty|disclosure|contact|about|team)\b/i.test(rawPath);
 const contact=/\b(?:contact(?:us)?|enquiries|school details|public disclosure)\b/i.test(rawPath);
 const rows=[];
 const add=(role,field,value,text)=>makeEvidence(rows,role,field,value,source,text,checked);
 // Separate line breaks before pairing labels with nearby names.
 $('br').replaceWith('\n');
 const roleLinks=new Set();
 function pair(role,t,context) {
   const p=person(t);if(role&&p&&!historical.test(context))add(role,'name',p,context);
 }
 const content=$('main, [role=main], article, #content').first();
 const root=content.length?content:$('body');
 for(const el of root.find('[itemtype$="/Person"],.staff-card,.faculty-card,.team-member,.staff-member,.leadership-card').toArray().slice(0,130)){
   const node=$(el), role=roleOf(node.find('[itemprop=jobTitle],.role,.position,.title').first().text());
   const name=person(node.find('[itemprop=name],.name,h2,h3,h4').first().text());
   if(!role||!name||historical.test(node.text()))continue;
   add(role,'name',name,node.text());
   node.find('a[href^="mailto:"],a[href^="tel:"]').each((_i,a)=>{
     roleLinks.add(a);const href=$(a).attr('href');const v=href.slice(href.indexOf(':')+1).split('?')[0];
     if(href.startsWith('mailto:')&&email.test(v)&&!personalDomain.test(v)&&v.toLowerCase().endsWith('@'+host(source)))add(role,'work email',v.toLowerCase(),name+' · '+role+' · '+v);
     if(href.startsWith('tel:'))add(role,'work phone',publicPhone(v),name+' · '+role+' · '+v);
   });
 }
 if(leadership&&!historical.test(rawPath+' '+title)) {
   let lines=[];
   for(const el of root.find('p,h1,h2,h3,h4,h5,td,dt,dd,li,div').toArray().slice(0,3500)){
     const node=$(el);
     if(node.find('p,h1,h2,h3,h4,h5,td,dt,dd,li,div').length)continue;
     const text=node.text();if(!clean(text)||text.length>1300)continue;
     lines.push(...text.split(/\n+/).map(clean).filter(Boolean));
   }
   lines=lines.slice(0,1300);
   for(let i=0;i<lines.length;i++){
     const line=lines[i];
     const m=line.match(/^(?:name of (?:the )?)?(.{2,45}?)\s*[:–]\s*(.{2,84})$/u);
     if(m)pair(roleOf(m[1]),m[2],line);
     const exact=roleOf(line.replace(/^name of (?:the )?/i,''));
     if(!exact)continue;
     const before=lines[i-1]??'',after=lines[i+1]??'';
     // A signed principal message normally puts the name directly before the role.
     if(/\bprincipal\b/i.test(rawPath)&&/\bmessage\b/i.test(rawPath)&&person(before))pair(exact,before,before+' · '+line);
     else if(person(after))pair(exact,after,line+' · '+after);
     else if(person(before))pair(exact,before,before+' · '+line);
   }
 }
 $('a[href^="mailto:"],a[href^="tel:"]').each((_i,a)=>{
   if(roleLinks.has(a))return;
   const href=$(a).attr('href');let v=href.slice(href.indexOf(':')+1).split('?')[0];try{v=decodeURIComponent(v);}catch{return;}
   const node=$(a), context=clean(node.parent().text());
   if(href.startsWith('mailto:')&&email.test(v)&&(inbox.test(v)||contact&&/\b(?:e-?mail|office|enquiries|reception)\b/i.test(context)&&v.toLowerCase().endsWith('@'+host(source)))&&!personalDomain.test(v)) add('School Office','work email',v.toLowerCase(),context||v);
   if(href.startsWith('tel:')&&(contact||node.closest('footer,address').length)&&! /emergency|safeguarding|fax/i.test(context))add('School Office','work phone',publicPhone(v),context||v);
 });
 if(contact) for(const el of $('p,li,td,address').toArray().slice(0,600)) {
   for(const line of $(el).text().split(/\n+/)){
   const t=clean(line);
   if(t.length>180||/emergency|safeguarding|fax/i.test(t))continue;
   const m=t.match(/^(?:office phone|phone|ph\.?\s*(?:no\.?)?|tel(?:ephone)?|school office|reception)\s*[:.–]?\s*([+()\d .-]{7,28})(?:\s*\((?:main school|school office|reception)\))?$/i);
   if(m)add('School Office','work phone',publicPhone(m[1]),t);
   else if(/^(?:\(\+\d{1,3}\)|\+\d{1,3})\s+\d[\d .-]{6,22}\d$/.test(t))add('School Office','work phone',publicPhone(t),t);
   const e=t.match(/^(?:school |office )?(?:e-?mail|general enquiries)\s*[:.–]?\s*([\w.+%-]+@[\w.-]+\.[a-z]{2,63})$/i);
   if(e&&email.test(e[1])&&!personalDomain.test(e[1]))add('School Office','work email',e[1].toLowerCase(),t);
   }
 }
 return rows;
}
export function groupEvidence(rows) {
 return roles.map(role=>{
   const r=rows.filter(x=>x.role===role);
   const names=[...new Map(r.filter(x=>x.field==='name').map(x=>[norm(x.value.replace(/[.]/g,'')),x.value])).values()];
   return {role,state:names.length>1?'conflict':r.length?'published':'not_found',names,evidence:r};
 });
}
function links(html,from) {
 const $=load(html), pages=new Map();
 $('a[href]').each((_i,a)=>{
   let u;try{u=publicUrl(new URL($(a).attr('href'),from));}catch{return;}
   u.pathname=u.pathname.replace(/%[0-9a-f]{2}/gi,m=>m.toUpperCase());
   if(host(u.href)!==host(from)||u.search||/\.(pdf|zip|docx?|jpe?g|png|xlsx?)$/i.test(u.pathname))return;
   const label=(clean($(a).text())+' '+decodeURI(u.pathname)).replace(/[_–’'\-]/g,' ');
   if(/\b(?:awards?|photos?|news|events?|application form|privacy|terms|archives?|registration|downloads?|fee|admission notice)\b/i.test(label))return;
   const p=/\b(?:principal|headteacher|leadership)\b/i.test(label)?0:/\b(?:contact(?:us)?|enquiries|disclosure|school details)\b/i.test(label)?1:/\b(?:staff|faculty|team|administration|about school|management)\b/i.test(label)?2:99;
   if(p!==99&&!pages.has(u.href))pages.set(u.href,p);
 });
 return [...pages].sort((a,b)=>a[1]-b[1]).map(([u])=>u);
}
export function findCampuses(query) {
 const sought=words(query);if(!sought.length)return [];
 return campuses.filter(c=>{const values=words(c.name+' '+c.location);return sought.every(t=>values.includes(t));});
}
export async function discover(query) {
 const local=findCampuses(query);
 if(local.length)return {candidates:local};
 const u=new URL('https://www.wikidata.org/w/api.php');
 const headers={'User-Agent':'ProspectXVerify/0.1 (school official-source lookup; https://github.com/akha25/Prospecting-Agent)'};
 const get=async params=>{u.search=new URLSearchParams({...params,format:'json',formatversion:'2',maxlag:'5'});const r=await fetch(u,{headers,signal:AbortSignal.timeout(4500)});if(!r.ok)throw Error('School name lookup is temporarily unavailable. Enter the school website instead.');return r.json();};
 let hits;try{hits=(await get({action:'wbsearchentities',language:'en',search:query,type:'item',limit:'8'})).search??[];}catch{return {candidates:[],warning:'Name lookup is temporarily unavailable. Enter the school’s website instead.'};}
 hits=hits.filter(h=>/\b(?:school|academy|college|lyceum|gymnasium)\b/i.test(h.label+' '+h.description)&&/^Q\d+$/.test(h.id)).slice(0,6);
 if(!hits.length)return {candidates:[]};
 let details;try{details=(await get({action:'wbgetentities',ids:hits.map(h=>h.id).join('|'),props:'claims'})).entities??{};}catch{return {candidates:[],warning:'Name lookup is temporarily unavailable. Enter the school’s website instead.'};}
 const candidates=[];
 for(const h of hits)for(const v of details[h.id]?.claims?.P856??[]){
   if(v.rank==='deprecated')continue;
   let url;try{url=publicUrl(v.mainsnak.datavalue.value).href;}catch{continue;}
   candidates.push({name:h.label,location:h.description??'',url,authority:'https://www.wikidata.org/wiki/'+h.id,origin:'Wikidata suggestion • confirm the website'});
 }
 return {candidates:[...new Map(candidates.map(c=>[c.url,c])).values()].slice(0,8)};
}
export async function scan(input,{fetchPage,now=new Date()}={}){
 const u=publicUrl(input);
 const checked=now.toISOString();
 const get=fetchPage??schoolFetcher(AbortSignal.timeout(22000));
 const records=[],sources=[],warnings=[];
 const see=new Set();
 async function page(url){
   if(see.has(url))return null;see.add(url);
   try{const p=await get(url);sources.push(p.url);records.push(...extract(p.body,p.url,checked));return p;}
   catch(e){warnings.push({url,note:e.message});return null;}
 }
 const first=await page(u.href);
 if(first){
   const toVisit=links(first.body,first.url).filter(v=>v!==first.url).slice(0,5);
   for(let i=0;i<toVisit.length;i+=2)await Promise.all(toVisit.slice(i,i+2).map(page));
 }
 return {site:u.origin,entry:u.href,checked,sources:[...new Set(sources)].sort(),warnings,roles:groupEvidence(records)};
}
