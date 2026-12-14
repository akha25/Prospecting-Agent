import {timingSafeEqual} from 'node:crypto';
import {discover,scan} from '../lib/lookup.mjs';
import {publicUrl} from '../lib/net.mjs';
import {cloudEnabled,watches,addWatch,removeWatch} from '../lib/store.mjs';
const calls=new Map();
function secretMatches(a,b) {
 if(typeof a!=='string'||!b||a.length>256)return false;
 const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
 const send=(code,body)=>{res.statusCode=code;res.end(JSON.stringify(body));};
 if(req.method!=='POST')return send(405,{error:'Use POST.'});
 if(!/^application\/json\b/i.test(req.headers['content-type']??''))return send(415,{error:'Expected JSON.'});
 const key=process.env.VERIFIER_ACCESS_KEY;
 if((key||process.env.VERCEL)&&!secretMatches(req.headers['x-access-key'],key))return send(401,{error:key?'Enter the workspace access key.':'Hosted scans are disabled until the owner configures an access key.',keyRequired:Boolean(key)});
 const ip=req.socket?.remoteAddress??'local', now=Date.now();
 for(const [k,t] of calls)if(t[1]<now)calls.delete(k);
 const record=calls.get(ip)??[0,now+60_000];
 if(record[0]>=12)return send(429,{error:'Too many checks. Try again in a minute.'});
 record[0]++;calls.set(ip,record);
 try{
   let input=req.body;
   if(input===undefined){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>2400)return send(413,{error:'Request too large.'});}input=JSON.parse(raw);}
   else if(typeof input==='string'){if(input.length>2400)return send(413,{error:'Request too large.'});input=JSON.parse(input);}
   if(!input||typeof input!=='object'||Array.isArray(input))return send(400,{error:'Invalid request.'});
   const {action,query}=input;
   if(action==='config')return send(200,{cloudWatch:cloudEnabled()});
   if(action==='watches')return send(200,{watches:await watches()});
   if(typeof query!=='string'||!query.trim()||query.length>1500)return send(400,{error:'Enter a school name or HTTPS URL.'});
   const q=query.trim();
   if(action==='discover'&&q.length<=160)return send(200,await discover(q));
   if(action==='scan'){try{publicUrl(q);}catch{return send(400,{error:'Enter the public HTTPS address of the school.'});}return send(200,await scan(q));}
   if(action==='watch-add')return send(200,{watch:await addWatch(q)});
   if(action==='watch-remove'){await removeWatch(q);return send(200,{removed:true});}
   return send(400,{error:'Unknown action.'});
 }catch(e){
   return send(400,{error:e instanceof SyntaxError?'Invalid JSON.':String(e.message??'The lookup could not complete.').slice(0,160)});
 }
}
