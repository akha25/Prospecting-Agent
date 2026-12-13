import http from 'node:http';
import {readFile} from 'node:fs/promises';
import lookup from './api/lookup.js';
import cron from './api/cron.js';
const files={'/':['index.html','text/html'], '/style.css':['style.css','text/css'], '/app.js':['app.js','text/javascript'], '/watch.mjs':['watch.mjs','text/javascript'], '/batch.mjs':['batch.mjs','text/javascript'], '/batch-core.mjs':['batch-core.mjs','text/javascript'], '/international-sample.csv':['international-sample.csv','text/csv']};
const port=Number(process.env.PORT||4174);
http.createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/api/lookup')return lookup(req,res);
 if(pathname==='/api/cron')return cron(req,res);
 const match=files[pathname];if(!match){res.statusCode=404;res.end();return;}
 try{
  res.setHeader('Content-Type',match[1]+'; charset=utf-8');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.end(await readFile(new URL('./public/'+match[0],import.meta.url)));
 }catch{res.statusCode=500;res.end();}
}).listen(port,process.env.HOST||'127.0.0.1',()=>console.log('ProspectX Verify on port '+port));
