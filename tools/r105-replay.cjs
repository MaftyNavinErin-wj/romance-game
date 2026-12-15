'use strict';
// Replay identical seeds. Swap one defense calculation in memory, leaving the checkout untouched.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const path=require('node:path');
const {fileURLToPath}=require('node:url');
const {ResourceLoader}=require('jsdom');
const {bootGame,captureState}=require('../tests/smoke');
const {inspect}=require('../tests/stress');
const read=file=>fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
const file='src/chains/military.js';
const previous=read('../r96-ref/'+file);
const current=read(file);
function mix(mode) {
  const code=new Map();
  const dedupLine=current.split('\n').find(line=>line.includes('!threat.currentDefenders.includes(u)'));
  assert(dedupLine);
  const dedupOnly=previous.replace('      u._aiTarget === threat.cityId &&\n','      u._aiTarget === threat.cityId &&\n'+dedupLine+'\n');
  assert.notEqual(previous,dedupOnly);
  if(mode==='old-defense')code.set(path.resolve(file),previous);
  if(mode==='dedup-only')code.set(path.resolve(file),dedupOnly);
  if(mode==='recall-only')code.set(path.resolve(file),current.replace(dedupLine+'\n',''));
  return code;
}
const json=JSON.stringify;
class Files extends ResourceLoader {
  constructor(code){super();this.code=code;}
  fetch(url){
    if(!url.startsWith('file:'))return null;
    const name=fileURLToPath(url);
    return Promise.resolve(this.code.has(name)?Buffer.from(this.code.get(name)):fs.readFileSync(name));
  }
}
async function main(){
  assert(process.permission&&!process.permission.has('child')&&!process.permission.has('fs.write'));
  require('node:net').Socket.prototype.connect=()=>{throw Error('Offline replay');};
  const baseline=JSON.parse(read('tests/artifacts/accept94/current214.json'));
  const latest=JSON.parse(read('tests/artifacts/accept105/current214.json'));
  assert.equal(baseline.snapshots.length,51);
  assert.equal(latest.snapshots.length,51);
  assert.equal(latest.meta.seed,baseline.meta.seed);
  const mode=process.argv[2] || 'final';
  assert(['old-defense','dedup-only','recall-only','final'].includes(mode));
  const errors=[],before=[],after=[],trace=[];
  const {window:w,G}=await bootGame('214',baseline.meta.seed,{resources:new Files(mix(mode)),onError:e=>errors.push(String(e))});
  try{
    const defend=w.aiDefendResponse, estimate=w.fuzzyEstimateWinRate;
    w.aiDefendResponse=function(fid){
      w.fuzzyEstimateWinRate=function(side,enemy,...args){
        const result=estimate(side,enemy,...args);
        if(G.turn===38)trace.push([fid,side.map(u=>u.squads[0]?.genName),enemy.map(u=>u.squads[0]?.genName),result]);
        return result;
      };
      try{return defend(fid);} finally{w.fuzzyEstimateWinRate=estimate;}
    };
    for(const {turn_index:i,state} of baseline.snapshots){
      if(i)await w.nextTurn();
      inspect(w,G);
      assert.equal(G.turn,i+1);
      const frame=json(captureState(G));
      if(frame!==json(state))before.push(G.turn);
      if(frame!==json(latest.snapshots[i].state))after.push(G.turn);
      if(G.turn===38)console.log(json({mode,trace,shouchun:G.cities.shouchun.fac}));
    }
    assert.deepEqual(errors,[]);
    console.log(json({mode,before,after}));
    const changed=Array.from({length:14},(_,i)=>38+i);
    const original=mode==='old-defense'||mode==='recall-only';
    assert.deepEqual(before,original?[]:changed);
    assert.deepEqual(after,original?changed:[]);
  }finally{w.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
