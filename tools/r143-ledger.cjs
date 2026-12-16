'use strict';
// Join the five static reviews to the historical and current coverage records.
const fs=require('node:fs'),assert=require('node:assert/strict');
const before=require('../docs/memory/2026-12-16-r137-review.json');
const after=require('../docs/memory/2026-12-16-r141-review.json');
const core=([file])=>/^src\/(chains\/\w+|data\/events|core\/(claude_ai|hubs|main|persist|scenario_accessors|tick))\.js$/.test(file);
const old=before.remaining.filter(core),current=after.remaining.filter(core);
const reviewed=new Set(),pending=new Set(current.map(p=>p.join('|')));
let covered=0,guarded=0;
const open=[];
for(const group of ['ai','combat','core','economy','officers']){
  const doc=fs.readFileSync('docs/memory/2026-12-16-r142-'+group+'.md','utf8');
  let chain='military';
  for(const line of doc.split(/\r?\n/)){
    if(line.startsWith('## ')&&group==='economy')chain=line.match(/chains\/(\w+)\.js/)[1];
    const [,a,b,c]=line.split('|').map(x=>x.trim());
    if(!a||!line.startsWith('|')||!/\d/.test(group==='officers'?b:a))continue;
    const candidates=old.filter(([f,l,col])=>{
      if(group==='officers')return f==='src/chains/'+a&&l+':'+col===b;
      if(group==='core')return [f,l,col].join(':')===a.slice(1,-1);
      return f==='src/chains/'+chain+'.js'&&l===+a;
    });
    assert.equal(candidates.length,1,line);
    const [p]=candidates,[f,l,col,kind,mask]=p;
    assert.equal(group==='officers'?c:b,group==='officers'?['—','F','T'][mask]:
      group==='combat'?['','真','假'][mask]:['','true','false'][mask],line);
    assert(!reviewed.has(p));reviewed.add(p);
    // R141 inserted two net lines after the injury helpers, which had no old gaps.
    const key=[f,l+(f.endsWith('/general.js')&&l>2049?2:0),col,kind,mask].join('|');
    const sides=mask?1:2;
    if(!pending.delete(key))covered+=sides;
    else if(/不可达/.test(line))guarded+=sides;
    else open.push(f.split('/').pop()+':'+l);
  }
}
assert.equal(reviewed.size,old.length);
assert.equal(pending.size,0);
const gap=r=>r.totals.core[1]-r.totals.core[0];
assert.equal(guarded+open.length,gap(after));
assert.equal(covered+gap(after),gap(before));
console.log({reviewed:reviewed.size,covered,guarded,open});
