'use strict';
// Hold the current game fixed and isolate the movement and muster changes in memory.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const path=require('node:path');
const {fileURLToPath}=require('node:url');
const {ResourceLoader}=require('jsdom');
const {bootGame,captureState}=require('../tests/smoke');
const {inspect}=require('../tests/stress');
const file='src/chains/military.js';
const old=fs.readFileSync('../r82-ref/'+file,'utf8').replaceAll('\r\n','\n');
const source=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
const start='function processUnitMovement(){', next='function ';
const offset=old.indexOf(start);
assert(offset>0 && source.indexOf(start)===offset);
const end=old.indexOf(next,offset+start.length);
const tail=source.indexOf(next,offset+start.length);
assert(end>offset && tail>offset);
const muster='function processMuster()';
const first=old.indexOf(muster), last=old.indexOf(next,first+muster.length);
const a=source.indexOf(muster), b=source.indexOf(next,a+muster.length);
assert(first>end && last>first && a>tail && b>a);
const movementOnly=source.slice(0,a)+old.slice(first,last)+source.slice(b);
const reverted=movementOnly.slice(0,offset)+old.slice(offset,end)+movementOnly.slice(tail);
assert.equal(reverted,old);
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
  const errors=[],different=[],moves=[];
  const {window:w,G}=await bootGame('214',baseline.meta.seed,{resources:new Files(code),onError:e=>errors.push(String(e))});
  try{
    const move=w.processUnitMovement;
    w.processUnitMovement=function(){
      const sample=u=>[u.id,u.squads[0]?.genName,u.fac,u.hq,u.hr,u.status,u.siegeTarget,
        u.hexPath?.length,Array.from(u.movePath || []),u._transitCity,u._apRemaining];
      const before=G.units.map(sample);
      const r=move.call(this);
      if(G.turn<=11) G.units.forEach((u,i)=>{
        if(u._transitCity||before[i][9]||i===4) moves.push([G.turn,before[i],sample(u)]);
      });
      return r;
    };
    for(const {turn_index:i,state} of baseline.snapshots){
      if(i) await w.nextTurn();
      inspect(w,G);
      assert.equal(G.turn,i+1);
      if(json(captureState(G))!==json(state))different.push(G.turn);
    }
    assert.deepEqual(errors,[]);
    return {different,moves};
  } finally {w.close();}
}
async function main(){
  assert(process.permission&&!process.permission.has('child')&&!process.permission.has('fs.write'));
  require('node:net').Socket.prototype.connect=()=>{throw Error('Offline replay');};
  const baseline=JSON.parse(fs.readFileSync(process.argv[2] || 'tests/artifacts/accept81/current214.json','utf8'));
  const latest=JSON.parse(fs.readFileSync(process.argv[3] || 'tests/artifacts/accept88final/current214.json','utf8'));
  assert.equal(baseline.snapshots.length,51);
  assert.equal(latest.snapshots.length,51);
  assert.equal(latest.meta.seed,baseline.meta.seed);
  const current=await play(movementOnly,baseline);
  const control=await play(reverted,baseline);
  const beforeNotice=await play(movementOnly,latest);
  console.log(json({current,control,musterDifferences:beforeNotice.different}));
  assert.deepEqual(beforeNotice.different,[33]);
  const state=latest.snapshots[32].state;
  const unit=state.units.find(u=>u.squads[0]?.genName==='于禁');
  assert(unit.squads.some(s=>s.troops<s.maxTroops));
  assert(state.logs.some(l=>l.msg==='🔔 于禁部集结完毕'));
  assert.equal(current.different[0],11);
  assert.deepEqual(control.different,[]);
  const route = (run,turn)=>run.moves.find(([t,u])=>t===turn && u[1]==='关羽')[2];
  assert.deepEqual(route(current,10).slice(3,10),[45,33,'march',null,3,['nanyang'],'xiangyang']);
  assert.deepEqual(route(current,11).slice(3,8),[44,32,'siege','nanyang',0]);
  assert.deepEqual(route(control,11).slice(3,8),[45,33,'garrison',null,3]);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
