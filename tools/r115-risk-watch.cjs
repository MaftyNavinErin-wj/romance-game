'use strict';
// Diagnostic only. Observe previously missed outcomes without changing the coverage checkpoint.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {fileURLToPath}=require('node:url');
const {createHash}=require('node:crypto');
const {parse}=require('internal/deps/acorn/acorn/dist/acorn');
const {ResourceLoader}=require('jsdom');
const {bootGame,captureState}=require('../tests/smoke');
const {inspect,checkSave}=require('../tests/stress');
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n');
// Use the checkpoint belonging to the game source under test. Arg 5 is an optional smoke file.
const round=process.argv[6]||'r117';
assert(['r110','r117','r124'].includes(round));
const dir='docs/memory/'+(round==='r124'?'2026-12-16-':'2026-12-15-')+round;
const rows=read(dir+'-core-risks.tsv').trimEnd().split('\n').slice(1).map(s=>s.split('\t'));
const record=JSON.parse(read(dir+'dom-coverage.json'));
const hashes=new Map(record.inputs);
const labels=rows.map(r=>r.slice(0,5).join(':'));
assert.equal(new Set(labels).size,rows.length);
assert.equal(rows.length,record.core.total-record.core.hit);
const byFile=new Map();
for(const f of new Set(rows.map(r=>r[0]))){
  const s=read(f);
  assert.equal(createHash('sha256').update(s).digest('hex'),hashes.get(f));
  const edits=[],keys=new Map();
  rows.forEach(([file,line,col,type],i)=>{
    if(file!==f)return;
    const key=[line,col,type].join(':');
    if(!keys.has(key))keys.set(key,[]);
    keys.get(key).push(i);
  });
  function visit(n){
    if(n.test){
      const k=[n.test.loc.start.line,n.test.loc.start.column+1,n.type].join(':');
      if(keys.has(k)){
        for(const id of keys.get(k)){
          edits.push([n.test.start,'window.__romRisk('+id+',('],[n.test.end,'))']);
        }
        keys.delete(k);
      }
    }
    for(const child of Object.values(n)){
      if(Array.isArray(child)){for(const c of child)if(c?.type)visit(c);}
      else if(child?.type)visit(child);
    }
  }
  visit(parse(s,{ecmaVersion:'latest',locations:true}));
  assert.equal(keys.size,0,f);
  let code=s;
  for(const [at,t] of edits.sort((a,b)=>b[0]-a[0]))code=code.slice(0,at)+t+code.slice(at);
  parse(code,{ecmaVersion:'latest'});
  byFile.set(path.resolve(f),Buffer.from(code));
}
class Watch extends ResourceLoader {
  fetch(url,opts){
    if(!url.startsWith('file:'))return null;
    const source=byFile.get(fileURLToPath(url));
    if(!source)return super.fetch(url,opts);
    opts.element.ownerDocument.defaultView.__romRisk=observe;
    return Promise.resolve(source);
  }
}
const seen=new Set(),hits=new Set();
let turn=0;
function observe(id,v){
  seen.add(id);
  if(String(Boolean(v))===rows[id][4]&&!hits.has(id)){
    hits.add(id);
    console.log(JSON.stringify({turn,hit:labels[id]}));
  }
  return v;
}
async function main(){
  assert(process.permission&&!process.permission.has('child')&&!process.permission.has('fs.write'));
  require('node:net').Socket.prototype.connect=()=>{throw Error('offline');};
  const [scenario,idx='smoke',count='50',ref]=process.argv.slice(2);
  assert(Number.isInteger(+count)&&+count>0&&+count<=300);
  const seed=idx==='smoke'?'project_romance_test_seed_001':'project_romance_stress_'+idx;
  const baseline=ref?JSON.parse(read(ref)):null;
  if(baseline){
    assert.equal(baseline.meta.seed,seed);
    assert.equal(baseline.meta.scenario,scenario);
    assert.equal(baseline.snapshots.length,+count+1);
  }
  const errors=[];
  const {window:w,G}=await bootGame(scenario,seed,{resources:new Watch(),onError:e=>errors.push(String(e))});
  try{
    for(turn=1;turn<=+count+1;turn++){
      if(turn>1)await w.nextTurn();
      assert.equal(G.turn,turn);
      assert.deepEqual(errors,[]);
      inspect(w,G);
      if(baseline)assert.deepEqual(JSON.parse(JSON.stringify(captureState(G))),baseline.snapshots[turn-1].state);
    }
    checkSave(w,G);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({scenario,seed,turns:+count,frames:baseline?.snapshots.length,seen:[...seen].sort((a,b)=>a-b),hits:[...hits]}));
  }finally{w.close();}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
