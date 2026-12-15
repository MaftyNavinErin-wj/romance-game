'use strict';
// Single-process, read-only comparison with the snapshots retained during R72.
// Run from the repository using the restricted Node options in the R75 notes.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {fileURLToPath}=require('node:url');
const {ResourceLoader}=require('jsdom');
const {bootGame,captureState}=require('../tests/smoke');
const {inspect}=require('../tests/stress');
class Local extends ResourceLoader {
  fetch(url){
    if(!url.startsWith('file:')) return null;
    return Promise.resolve(fs.readFileSync(fileURLToPath(url)));
  }
}
async function run(){
  assert.ok(process.permission && !process.permission.has('child') && !process.permission.has('fs.write'));
  require('node:net').Socket.prototype.connect=()=>{ throw Error('network disabled'); };
  const id=process.argv[2];
  assert.ok(['190','214'].includes(id));
  const base=JSON.parse(fs.readFileSync('tests/artifacts/accept72/current'+id+'.json','utf8'));
  assert.equal(base.snapshots.length,51);
  assert.equal(base.meta.scenario,id);
  const errors=[];
  const {window:w,G}=await bootGame(id,base.meta.seed,{resources:new Local(),onError:e=>errors.push(String(e))});
  const changed=[];
  try {
    for(const {state,turn_index:i} of base.snapshots){
      if(i) await w.nextTurn();
      assert.equal(G.turn,i+1);
      inspect(w,G);
      const current=JSON.parse(JSON.stringify(captureState(G)));
      if(JSON.stringify(current)!==JSON.stringify(state)){
        changed.push(i);
        if(changed.length===1) console.log('first diff',i,Object.keys(state).filter(k=>JSON.stringify(state[k])!==JSON.stringify(current[k])));
      }
    }
    assert.deepEqual(errors,[]);
    console.log(id,'frames',51,'changed',changed);
    assert.deepEqual(changed,[]);
  } finally{w.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
