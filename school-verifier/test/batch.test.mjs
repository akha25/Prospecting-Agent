import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSchoolCsv,batchCsv,nextBatch} from '../public/batch-core.mjs';
test('bulk accepts government-style headers, clean CSV quotes, and imported country',()=>{
 const rows=parseSchoolCsv('\uFEFFOrg_Name,URL,Country\r\n"School, One",school.example.edu,NZ\r\n"École ""Nord""",https://nord.example.fr,France');
 assert.deepEqual(rows.schools.map(x=>[x.name,x.country]),[['School, One','NZ'],['École "Nord"','France']]);
});
test('shared website across schools is ambiguous; blanks and invalid rows do not become contacts',()=>{
 const x=parseSchoolCsv('school_name,website,country\nSchool A,https://example.edu,IN\nSchool B,https://www.example.edu,IN\nSchool C,,US\nSchool D,https://other.edu,ZA');
 assert.equal(x.ambiguous,1);assert.equal(x.skipped,1);assert.deepEqual(x.schools.map(s=>s.name),['School D']);
});
test('batch limits, preserves not-found states and escapes formula-like cells',()=>{
 const q=[{state:'queued',name:'=Untrusted input',url:'https://example.edu',country:'IN'},{state:'checked',name:'School B',url:'https://some.edu',result:{checked:'2026-12-14',roles:[{role:'HR Manager',state:'not_found',evidence:[]}]}}];
 assert.equal(nextBatch(q,20).length,1);assert.match(batchCsv(q),/"'=Untrusted input"/);assert.match(batchCsv(q),/"HR Manager","","","Not found"/);
});
