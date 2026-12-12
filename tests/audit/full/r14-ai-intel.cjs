'use strict';
const assert = require('node:assert/strict');
const {launchGame,start214ShuDirect} = require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r14-ai-intel');
  try {
    await start214ShuDirect(page);
    const data=await page.evaluate(async()=>{
      function check(ok,label){ if(!ok) throw Error(label); }
      const f='wei';
      G.turn=8;
      const targets=getGameState(f).schemes.scout_targets;
      check(targets?.length>=2,'scout targets');
      const [a,b]=targets;
      const snapshot=()=>[getGameState(f).schemes.scout_targets||[],_buildDeltaSnapshot(f).scout_targets||[]];
      G.scoutReveals=[{fid:f,cityId:a,expiresAt:9},{fid:f,cityId:b,expiresAt:8},{fid:'shu',cityId:b,expiresAt:9}];
      for(const list of snapshot()) check(!list.includes(a)&&list.includes(b),'scout isolation');
      (G.strategyCD[f]||={}).scout=1;
      for(const list of snapshot()) check(!list.length,'scout CD');
      G.strategyCD[f].scout=0;
      G.turn++;
      for(const list of snapshot()) check(list.includes(a),'expiry');
      _updateIntelHistory(f);
      const history=_claudeAI._intelHistory[f];
      history.lostCities=[{turn:8,city:'past'},{turn:9,city:'now'}];
      check(_buildDeltaSnapshot(f).since_last_turn.cities_lost.join(',')==='now','city lost filter');
      const unit=G.units.find(u=>u.fac===f);
      const source=Object.values(G.cities).find(c=>c.fac===f&&ROAD_ADJ[c.id]?.length>=2);
      const near=ROAD_ADJ[source.id].slice(0,2);
      for(const id of near) Object.assign(G.cities[id],{fac:'shu',garrison:0});
      Object.assign(G.diplo['wei-shu'],{status:'enemy',_warDeclaredTurn:G.turn});
      Object.assign(G.diplo['shu-wei'],{status:'enemy',_warDeclaredTurn:G.turn});
      Object.assign(unit,{status:'garrison',hq:CITY_MAP[source.id].q,hr:CITY_MAP[source.id].r});
      G.units=[unit];
      G.cities[source.id].buildings={farm:2};
      check(![...aiFrontierEnemyCities(f)].some(id=>near.includes(id)),'war delay');
      G.turn++;
      G.cities[near[1]].garrison=501;
      const state=getGameState(f);
      const cities=state.armies[0].targets||[];
      check(state.cities.find(c=>c.id===source.id).bld==='farm:2','buildings');
      check(near.every((id,i)=>cities.some(c=>c.id===id&&c.gar===i)),'targets '+JSON.stringify({near,cities}));
      check(cities.length<=3&&cities.every((c,i)=>!i||cities[i-1].t<=c.t),'ranking');
      return {a,b,cities};
    });
    console.log(data);
    assert.ok(data);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
