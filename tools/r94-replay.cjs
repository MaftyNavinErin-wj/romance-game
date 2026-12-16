'use strict';
// R90–96. Toggle groups in memory: 90 includes blocked orders, 92 includes rebel release.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const path=require('node:path');
const {fileURLToPath}=require('node:url');
const {ResourceLoader}=require('jsdom');
const {bootGame,captureState}=require('../tests/smoke');
const {inspect}=require('../tests/stress');
const military='src/chains/military.js', tick='src/core/tick.js';
const read=file=>fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
const current=[read(military),read(tick)];
const old=[read('../r89-ref/'+military),read('../r89-ref/'+tick)];
function mix(mode) {
  // R90, R93, R94 occupy disjoint source ranges. R92 is confined to tick.
  const sections = code => {
    const start=code.indexOf('function aiDefendResponse(');
    const end=code.indexOf('\n}',start)+2;
    const claim=code.indexOf('    if(_warStr === \'strong\') city._yibingBuff');
    const afterClaim=code.indexOf('    city.prefect = null;',claim);
    const siege=code.indexOf('    // ',code.indexOf('u._apRemaining = 0;',afterClaim));
    const afterSiege=code.indexOf('    // 其他攻方',siege);
    const offsets=[0,start,end,claim,afterClaim,siege,afterSiege,code.length];
    return offsets.slice(1).map((v,i)=>{assert(v>offsets[i]);return code.slice(offsets[i],v);});
  };
  const prior=sections(old[0]), newer=sections(current[0]);
  const changes={1:'90',3:'94',5:'93'};
  const code=prior.map((part,i)=>{
    if(!changes[i])assert.equal(part,newer[i]);
    return changes[i] && mode.includes(changes[i]) ? newer[i] : part;
  }).join('');
  return new Map([[path.resolve(military),code],[path.resolve(tick),mode.includes('92')?current[1]:old[1]]]);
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
  const baseline=JSON.parse(read('tests/artifacts/accept88final/current214.json'));
  const latest=JSON.parse(read('tests/artifacts/accept94/current214.json'));
  assert.equal(baseline.snapshots.length,51);
  assert.equal(latest.snapshots.length,51);
  assert.equal(latest.meta.seed,baseline.meta.seed);
  const mode=process.argv[2] || '90929394';
  assert(['old','90','9092','929394','90929394'].includes(mode));
  const errors=[],before=[],after=[];
  const {window:w,G}=await bootGame('214',baseline.meta.seed,{resources:new Files(mix(mode)),onError:e=>errors.push(String(e))});
  try {
    const rebels=w.runRebelAI;
    w.runRebelAI=function(){
      const sample=()=>G.units.filter(u=>u.fac==='rebel').map(u=>[u.id,u.status,u.hq,u.hr,u.hexPath?.length]);
      const units=sample();
      const result=rebels();
      if(units.length && G.turn<=25) console.log(json({turn:G.turn,units,next:sample()}));
      return result;
    };
    const defend=w.aiDefendResponse;
    w.aiDefendResponse=function(fid){
      const lost=G.units.filter(u=>u.fac===fid && u._aiRole==='defend' && G.cities[u._aiTarget]?.fac!==fid);
      const info=u=>[G.turn,u.fac,u.squads[0]?.genName,u.status,u._aiTarget,u.hexPath?.length,u.movePath?.at(-1)];
      const state=lost.map(info);
      const result=defend(fid);
      if(lost.length)console.log(json({state,next:lost.map(info)}));
      return result;
    };
    for(const {turn_index:i,state} of baseline.snapshots){
      if(i) await w.nextTurn();
      inspect(w,G);
      assert.equal(G.turn,i+1);
      const current=json(captureState(G));
      if(current!==json(state))before.push(G.turn);
      if(current!==json(latest.snapshots[i].state))after.push(G.turn);
      if(G.turn===10 || G.turn===23)console.log(json(G.logs.slice(-8).map(l=>l.msg)));
    }
    assert.deepEqual(errors,[]);
    console.log(json({mode,before,after}));
    if(mode==='old' || mode==='929394')assert.deepEqual(before,[]);
    if(mode==='9092' || mode==='90929394')assert.deepEqual(after,[]);
    if(mode.includes('90')) assert.equal(before[0],10);
    if(mode==='90') assert.equal(after[0],23);
  } finally {w.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
