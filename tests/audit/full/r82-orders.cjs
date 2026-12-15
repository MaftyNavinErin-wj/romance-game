'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');

const run=battleCase('r82-orders',async page=>{
  const r=await page.evaluate(()=>{
    const {army}=battleFixture;
    const fid='wu', home='jianye', fac=G.factions[fid];
    const order=(type,amount)=>Object.assign(army(fid,'甘宁',amount,{type,status:'garrison',
      pos:{col:CITY_MAP[home].q,row:CITY_MAP[home].r}}),{_aiRole:'attack'});
    G.units=[];
    for(const c of Object.values(G.cities)) c.billetPool=[];
    G.diplo['wei-wu'].status=G.diplo['wu-wei'].status='enemy';
    Object.assign(fac.res,{gold:50000,food:50000,wood:50000,iron:50000,horses:50000});
    fac._aiPlan={targets:[]};
    fac._aiBudget={military:0};
    const ledger=()=>JSON.stringify([fac.res,fac._aiBudget,G.units,G.cities[home].billetPool]);
    const blocked=[];
    const check=(label,fn)=>{
      const before=ledger();
      fn(fid);
      if(before!==ledger()) throw Error('unexpected debit: '+label);
      blocked.push(label);
    };
    const base=order('light',2000);
    G.units=[base];
    check('no military budget',aiDoRecruit);
    fac._aiBudget.military=200;
    check('minimum budget expansion',aiDoExpand);
    check('minimum budget addition',aiDoAddSquad);
    fac._aiBudget.military=201;
    check('unaffordable addition',aiDoAddSquad);
    fac._aiBudget.military=50000;
    const gens=G.generals[fid];
    G.generals[fid]=gens.filter(g=>g.name==='甘宁');
    check('no general for extra squad',aiDoAddSquad);
    check('no general for recruitment',aiDoRecruit);
    G.generals[fid]=gens;
    base.squads=['甘宁','陆逊','吕蒙'].map(genName=>({...base.squads[0],genName,
      maxTroops:getSquadMax(fid),troops:getSquadMax(fid)}));
    check('full roster',aiDoExpand);
    G.units=base.squads.map(sq=>Object.assign(order('light',1000),{squads:[sq],_aiRole:'idle'}));
    check('three idle units',aiDoRecruit);
    G.units.forEach(u=>Object.assign(u,{_aiRole:'defend',_aiTarget:home}));
    const target=army('wei','张辽',500,{pos:{col:CITY_MAP[home].q,row:CITY_MAP[home].r}});
    G.units.push(target);
    check('defense already covered',aiDoRecruit);
    G.units=[];
    ensureCityNeighbors();
    const towns=Object.keys(G.cities).filter(id=>G.cities[id]?.fac===fid);
    const border=towns.find(id=>(ROAD_ADJ[id]||[]).some(n=>G.cities[n]?.fac==='wei'));
    const safe=towns.find(id=>!(ROAD_ADJ[id]||[]).some(n=>G.cities[n]?.fac==='wei'));
    if(!border||!safe)throw Error(JSON.stringify(towns.map(id=>[id,ROAD_ADJ[id]])));
    const picks=[];
    for(const threat of [2,.5]){
      G.units=[];
      for(const city of Object.values(G.cities))if(city.fac===fid)city.recruitedThisTurn=![safe,border].includes(city.id);
      _aiGetThreatMatrix=()=>({highestThreat:threat,threats:{wei:threat}});
      const gold=fac.res.gold;
      aiDoRecruit(fid);
      const unit=G.units[0];
      picks.push([unit && getUnitNodeId(unit),gold>fac.res.gold,G.units.length]);
    }
    return {blocked,picks,safe,border};
  });
  assert.equal(r.blocked.length,9);
  assert.deepEqual(r.picks,[[r.border,true,1],[r.safe,true,1]]);
  console.log(JSON.stringify(r));
});
module.exports={run};
