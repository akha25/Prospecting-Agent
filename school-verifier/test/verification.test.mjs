import test from 'node:test';
import assert from 'node:assert/strict';
import {scan,extract,groupEvidence,findCampuses,publicPhone} from '../lib/lookup.mjs';
import {advanceWatch} from '../public/watch.mjs';
import {publicUrl} from '../lib/net.mjs';
const source='https://sample-school.edu/principal-message';
const time='2026-12-13T00:00:00.000Z';
test('Delhi DAV query does not conflate campuses',()=>{
 const schools=findCampuses('DAV Public School Delhi');assert.equal(schools.length,3);
 assert.equal(new Set(schools.map(x=>x.url)).size,3);
 assert.equal(findCampuses('DAV Rohini').length,1);
});
test('keeps source/date for explicit signed name, never turns admissions instructions into a person',()=>{
 const obs=extract('<main><p>Alice Kumar<br>Principal</p><table><tr><td>Admission Test</td><td>Applicants will appear for a written Admission Test.</td></tr></table></main>',source,time);
 assert.deepEqual(obs.map(({value,role,source,checked})=>({value,role,source,checked})),[{value:'Alice Kumar',role:'Principal',source,checked:time}]);
 assert.equal(groupEvidence(obs).find(x=>x.role==='HR Manager').state,'not_found');
});
test('former leader page is not attributed to the current role',()=>{
 const obs=extract('<title>Former Principals</title><main><p>Principal: Alice Kumar</p></main>',source,time);
 assert.equal(obs.length,0);
});
test('does not promote a generic inbox to leadership or copy personal email',()=>{
 const obs=extract('<p>Email: <a href="mailto:office@sample-school.edu">office@sample-school.edu</a></p><p>Email: <a href="mailto:principal.private@gmail.com">principal.private@gmail.com</a></p><p>Telephone: +91 11 2345 6789</p>','https://sample-school.edu/contact',time);
 assert.equal(obs.filter(x=>x.role==='Principal').length,0);
 assert.deepEqual(obs.map(x=>x.value),['office@sample-school.edu','+91 11 2345 6789']);
 assert.equal(publicPhone('2026-12-13'),'');
});
test('distinguishes conflicts, empty fields and source-linked changes',()=>{
 const a=extract('<p>Principal: Alice Kumar</p>',source,time);
 const b=extract('<p>Principal: Beena Singh</p>',source,time);
 assert.equal(groupEvidence([...a,...b])[0].state,'conflict');
 const report=(obs,checked)=>({roles:groupEvidence(obs),checked});
 let w=advanceWatch({events:[]},report(a,time));
 assert.equal(w.baseline.name,'Alice Kumar');
 w=advanceWatch(w,report([...a,...b],time));assert.equal(w.baseline.name,'Alice Kumar');
 w=advanceWatch(w,report(b,'2026-12-14T00:00:00Z'));assert.equal(w.events.length,0);
 w=advanceWatch(w,report(b,'2026-12-14T01:00:00Z'));assert.equal(w.events.length,0);
 w=advanceWatch(w,report(b,'2026-12-14T12:01:00Z'));assert.equal(w.events[0].current,'Beena Singh');
});
test('scope only includes same school pages and skips excluded formats',async()=>{
 const source='https://sample-school.edu/';
 const requested=[];
 const r=await scan(source,{now:new Date(time),fetchPage:async url=>{
  requested.push(url);return {url,body:url===source?'<a href="/principal-message">Principal</a><a href="https://other-school.edu/contact">Contact</a><a href="/faculty.pdf">Faculty</a>':'<p>Principal: Alice Kumar</p>'};
 }});
 assert.deepEqual(requested,[source,source+'principal-message']);assert.equal(r.roles[0].names[0],'Alice Kumar');
});
test('requires a public HTTPS domain as the starting point',()=>{
 assert.equal(publicUrl('https://sample-school.edu/info#page').href,'https://sample-school.edu/info');
 assert.throws(()=>publicUrl('http://sample-school.edu/'));
 assert.throws(()=>publicUrl('https://127.0.0.1/'));
});
