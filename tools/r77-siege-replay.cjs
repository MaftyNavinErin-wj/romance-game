'use strict';
// Compare the retained R72 snapshots (identical to R76) against this game and
// a single in-memory reversion of the siege commander change.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const path=require('node:path');
const {fileURLToPath}=require('node:url');
const {ResourceLoader}=require('jsdom');
const {bootGame,captureState}=require('../tests/smoke');
const {inspect}=require('../tests/stress');
const file='src/chains/military.js';
const old=fs.readFileSync('../r34/'+file,'utf8').replaceAll('\r\n','\n');
const source=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
const offset=old.indexOf('  // ★ v167: 武将四类 — 统帅buff（攻城战双方均适用）');
const end=old.indexOf('  const lejinActive',offset);
assert(offset>0 && end>offset && source.slice(0,offset)===old.slice(0,offset));
assert(source.slice(offset).startsWith('  const lejinActive'));
const reverted=old.slice(0,end)+source.slice(offset);
const json=JSON.stringify;
class Files extends ResourceLoader {
  constructor(code){super();this.code=code;}
  fetch(url){
    if(!url.startsWith('file:'))return null;
    const name=fileURLToPath(url);
    return Promise.resolve(name===path.resolve(file)?Buffer.from(this.code):fs.readFileSync(name));
  }
}
async function play(code,baseline){
  const errors=[],different=[],sieges=[];
  const {window:w,G}=await bootGame('214',baseline.meta.seed,{resources:new Files(code),onError:e=>errors.push(String(e))});
  try{
    const resolve=w.resolveSiegeBattle;
    w.resolveSiegeBattle=function(a,d,city,...args){
      const before=[...a,...d].flatMap(u=>u.squads).map(s=>[s,s.morale,s.troops]);
      const r=resolve.call(this,a,d,city,...args);
      if(G.turn<=10)sieges.push([G.turn,city.id,before.map(([s,m,t])=>[s.genName,m,s.morale,t,s.troops])]);
      return r;
    };
    for(const {turn_index:i,state} of baseline.snapshots){
      if(i) await w.nextTurn();
      inspect(w,G);
      assert.equal(G.turn,i+1);
      if(json(captureState(G))!==json(state))different.push(G.turn);
    }
    assert.deepEqual(errors,[]);
    return {different,sieges};
  } finally {w.close();}
}
async function main(){
  assert(process.permission&&!process.permission.has('child')&&!process.permission.has('fs.write'));
  require('node:net').Socket.prototype.connect=()=>{throw Error('Offline replay');};
  const baseline=JSON.parse(fs.readFileSync('../r34/tests/artifacts/accept72/current214.json','utf8'));
  assert.equal(baseline.snapshots.length,51);
  const current=await play(source,baseline);
  const control=await play(reverted,baseline);
  console.log(json({current,control}));
  assert.equal(current.different[0],10);
  assert.deepEqual(control.different,[]);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
