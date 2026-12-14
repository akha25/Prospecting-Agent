export function principalOf(report) {
 const r=report?.roles?.find(r=>r.role==='Principal');
 if(r?.state!=='published'||r.names.length!==1)return null;
 const name=r.names[0]; const sources=r.evidence.filter(e=>e.field==='name'&&e.value===name).map(e=>e.source);
 return sources.length?{name,sources}:null;
}
const key=s=>s.toLowerCase().normalize('NFKC').replace(/[.\s]+/g,' ').trim();
export function advanceWatch(item,report){
 const next=principalOf(report), checked=report.checked;
 if(!next)return {...item,checked,note:'No unambiguous name on the pages checked. Previous name kept.',pending:null};
 if(!item.baseline)return {...item,checked,baseline:next,note:'First published name recorded.',pending:null};
 if(key(item.baseline.name)===key(next.name))return {...item,checked,baseline:next,note:'No published change found.',pending:null};
 if(!item.pending||key(item.pending.name)!==key(next.name))return {...item,checked,pending:{...next,first:checked},note:'Possible change. Waiting for a second check at least 12 hours later.'};
 if(Date.parse(checked)-Date.parse(item.pending.first)<43200000)return {...item,checked,note:'Possible change. Waiting for a second check at least 12 hours later.'};
 const event={previous:item.baseline.name,current:next.name,source:next.sources[0],checked};
 return {...item,checked,baseline:next,pending:null,note:'Published principal name changed.',events:[event,...(item.events??[])].slice(0,20)};
}
