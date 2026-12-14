import {timingSafeEqual} from 'node:crypto';
import {cloudEnabled,runDue} from '../lib/store.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
 const expected=Buffer.from('Bearer '+(process.env.CRON_SECRET??''));
 const got=Buffer.from(String(req.headers.authorization??''));
 if(req.method!=='GET'||!process.env.CRON_SECRET||got.length!==expected.length||!timingSafeEqual(got,expected)){
  res.statusCode=401;res.end('{"error":"Unauthorized"}');return;
 }
 if(!cloudEnabled()){res.statusCode=503;res.end('{"error":"Watch storage is not configured"}');return;}
 try{res.end(JSON.stringify({processed:await runDue()}));}catch{res.statusCode=500;res.end('{"error":"Scheduled check did not complete"}');}
}
