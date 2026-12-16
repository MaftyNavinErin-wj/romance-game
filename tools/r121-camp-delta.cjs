'use strict';
// git diff -U0 5fac4f4 a8a1dd4 -- src | node --permission --allow-fs-read=. --allow-fs-read=../../node_modules --expose-internals tools/r121-camp-delta.cjs
// Only count probes starting on a changed line. Do not merge with historic totals.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {bootstrap,instrument}=require('../tests/flow-instrument.cjs');
const {isolated}=require('./local-dom.cjs');

async function main(){
  assert.ok(process.permission&&!process.permission.has('child')&&!process.permission.has('fs.write'));
  require('node:net').Socket.prototype.connect=()=>{throw Error('offline')};
  const files=['src/chains/military.js','src/render/battle_modals.js'];
  const changed=new Set();
  let file;
  for(const line of fs.readFileSync(0,'utf8').split(/\r?\n/)){
    if(line.startsWith('+++ b/'))file=line.slice(6);
    const match=line.match(/^@@ -[\d,]+ \+(\d+)(?:,(\d+))? @@/);
    if(!match||!files.includes(file))continue;
    const start=Number(match[1]),count=Number(match[2]??1);
    for(let i=0;i<count;i++)changed.add(file+':'+(start+i));
  }
  const points=[];
  const sources=new Map(files.map(file=>[file,Buffer.from(instrument(fs.readFileSync(file,'utf8'),file,points))]));
  const hits=Buffer.alloc(points.length);
  for(const name of ['r119-raid-morale','r120-camp-pursuit']){
    await require('../tests/audit/full/'+name+'.cjs').run(label=>isolated(label,{
      sources,bootstrap:bootstrap(points.length),capture(w){
        assert.equal(w.__romHits.length,hits.length);
        for(let i=0;i<hits.length;i++)hits[i]|=w.__romHits[i];
      }
    }));
  }
  const summary={},missed=[];
  points.forEach(({file,line,column,kind},i)=>{
    if(!changed.has(file+':'+line))return;
    const entry=summary[kind]??={hit:0,total:0};
    const expected=kind==='line'?1:3;
    entry.total+=expected===1?1:2;
    entry.hit+=(hits[i]&1)+((hits[i]>>1)&1);
    if(hits[i]!==expected)missed.push({file,line,column,kind,seen:hits[i]});
  });
  console.log(JSON.stringify({summary,missed}));
  assert.ok(summary.line?.total&&summary.decision?.total);
  assert.deepEqual(missed,[]);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
