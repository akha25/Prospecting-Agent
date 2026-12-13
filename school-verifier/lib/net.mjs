import https from 'node:https';
import {lookup} from 'node:dns/promises';
import net from 'node:net';
import ipaddr from 'ipaddr.js';
import robotsParser from 'robots-parser';
export const agent = 'ProspectXVerify';
export function publicUrl(text) {
  const u = new URL(text);
  if(u.protocol !== 'https:' || u.port || u.username || u.password || !u.hostname.includes('.') || net.isIP(u.hostname.replace(/^\[|\]$/g,'')) || u.hostname.endsWith('.') || u.href.length>1500) throw Error('Use a public HTTPS school website.');
  if(/\.(local|internal|localhost|test|invalid|onion)$/i.test(u.hostname)) throw Error('Use a public HTTPS school website.');
  u.hash=''; return u;
}
const inRange = address => ipaddr.process(address).range() === 'unicast';
// Managed-network demo mode is restricted to an explicit, verified host set.
const demoHosts = new Set(['davvasantkunj.org','davrohini.org.in','davpushpanjali.in','exeter.edu','etoncollege.com','dpsrkp.net','mgs.vic.edu.au','earj.com.br','stjohnscollege.co.za']);
async function demoRequest(u,signal){
  const r=await fetch(u,{redirect:'manual',signal:AbortSignal.any([signal,AbortSignal.timeout(6500)]),headers:{'User-Agent':agent,'Accept':'text/html,text/plain,application/xhtml+xml'}});
  if(r.status!==200){await r.body?.cancel();return {status:r.status,location:r.headers.get('location')};}
  let size=0;const chunks=[];
  if(!r.body)throw Error('Page unavailable.');
  for await(const chunk of r.body){size+=chunk.byteLength;if(size>1_000_000)throw Error('Page exceeds size limit.');chunks.push(chunk);}
  return {status:r.status,type:r.headers.get('content-type')??'',body:Buffer.concat(chunks).toString('utf8')};
}
async function request(u, signal) {
  if(process.env.VERIFIER_KNOWN_SITES_FETCH==='1' && demoHosts.has(u.hostname.replace(/^www\./,'')))return demoRequest(u,signal);
  const records=await lookup(u.hostname,{all:true,verbatim:true}).catch(()=>{throw Error('Could not resolve the school website on this network.');});
  const address=records.find(r=>r.family===4);
  if(!address || records.some(r=>!inRange(r.address))) throw Error('Website address unavailable.');
  return await new Promise((resolve,reject)=>{
    const req=https.get(u,{family:4,agent:false,lookup:(_h,o,cb)=>o.all?cb(null,[address]):cb(null,address.address,4),signal:AbortSignal.any([signal,AbortSignal.timeout(6500)]),headers:{'User-Agent':agent,'Accept':'text/html,text/plain,application/xhtml+xml','Accept-Encoding':'identity'}},res=>{
      if(res.statusCode!==200){res.resume();resolve({status:res.statusCode,location:res.headers.location});return;}
      let size=0;const chunks=[];
      res.on('error',reject).on('data',chunk=>{size+=chunk.length;if(size>1_000_000)res.destroy(Error('Page exceeds size limit.'));else chunks.push(chunk);}).on('end',()=>resolve({status:200,type:res.headers['content-type']??'',body:Buffer.concat(chunks).toString('utf8')}));
    });
    req.on('error',reject);
  });
}
const redirect = new Set([301,302,303,307,308]);
export function schoolFetcher(signal) {
  const policies=new Map();
  async function policy(url) {
    if(!policies.has(url.origin))policies.set(url.origin,(async()=>{
      const target=new URL('/robots.txt',url);
      let r=await request(target,signal);
      if(redirect.has(r.status)&&r.location) {
        const next=publicUrl(new URL(r.location,target));
        if(next.hostname.replace(/^www\./,'')!==target.hostname.replace(/^www\./,'')) throw Error('School robots policy redirected outside the school domain.');
        r=await request(next,signal);
      }
      if([404,410].includes(r.status))return robotsParser(target.href,'');
      if(r.status!==200||!/^text\/plain\b/i.test(r.type))throw Error('Could not check the site’s robots policy.');
      return robotsParser(target.href,r.body);
    })());
    return policies.get(url.origin);
  }
  return async function get(input) {
    let u=publicUrl(input);const domain=u.hostname.replace(/^www\./,'');
    for(let n=0;n<3;n++){
      if((await policy(u)).isAllowed(u.href,agent)===false) throw Error('Page was excluded by the school’s robots policy.');
      const r=await request(u,signal);
      if(redirect.has(r.status)&&r.location){const next=publicUrl(new URL(r.location,u));if(next.hostname.replace(/^www\./,'')!==domain)throw Error('The school page redirects to a different domain.');u=next;continue;}
      if(r.status!==200||!/^text\/(?:html)\b|^application\/xhtml\+xml\b/i.test(r.type))throw Error('The page was unavailable or not public HTML.');
      return {...r,url:u.href};
    }
    throw Error('Too many school page redirects.');
  };
}
