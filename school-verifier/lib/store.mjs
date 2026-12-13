import {publicUrl} from './net.mjs';
import {advanceWatch} from '../public/watch.mjs';
import {scan} from './lookup.mjs';
const configured=()=>Boolean(process.env.SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY);
export const cloudEnabled=()=>configured()&&Boolean(process.env.VERIFIER_ACCESS_KEY);
async function db(method,query='',data) {
 if(!cloudEnabled())throw Error('Cloud watch storage is not enabled.');
 const base=new URL(process.env.SUPABASE_URL);
 if(base.protocol!=='https:'||!base.hostname.endsWith('.supabase.co'))throw Error('Invalid cloud database configuration.');
 const url=new URL('/rest/v1/school_watches'+query,base);
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 const r=await fetch(url,{method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:'return=representation'},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(5500)});
 if(!r.ok)throw Error('Watch storage is temporarily unavailable.');
 return await r.json();
}
const bySite=site=>'?site=eq.'+encodeURIComponent(site);
export async function watches(){return (await db('GET','?order=next_check.asc&limit=20')).map(row=>row.state);}
export async function addWatch(url){
 const entry=publicUrl(url);
 const old=(await db('GET',bySite(entry.origin)))[0];if(old)return old.state;
 if((await watches()).length>=20)throw Error('This prototype supports up to 20 cloud school watches.');
 const item={site:entry.origin,entry:entry.href,baseline:null,checked:null,note:'Waiting for first scheduled check.',events:[]};
 return (await db('POST','',{site:item.site,entry:item.entry,state:item}))[0].state;
}
export async function removeWatch(site){await db('DELETE',bySite(publicUrl(site).origin));}
export async function runDue() {
 const due=encodeURIComponent(new Date().toISOString());
 const batch=await db('GET','?next_check=lte.'+due+'&order=next_check.asc&limit=4');
 await Promise.all(batch.map(async row=>{
   const report=await scan(row.entry);
   const state=advanceWatch(row.state,report);
   await db('PATCH',bySite(row.site)+ '&next_check=eq.'+encodeURIComponent(row.next_check),{state,next_check:new Date(Date.now()+20*3600000).toISOString()});
 }));
 return batch.length;
}
