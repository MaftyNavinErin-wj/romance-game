'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r143-camp',async page=>{
  await page.evaluate(()=>{
    const {army,stage,roll,at}=battleFixture;
    const check=(ok,label)=>{if(!ok)throw Error(label);};
    const city=G.cities.chengdu,{q,r}=CITY_MAP[city.id];
    const gate=hexNeighbors(q,r).find(p=>!isWaterHex(...at(p))&&getHexMoveCost(...at(p),'heavy')<999);
    // A halted unit on a city tile is not in the garrison state. Inject the starting state only.
    const camper=army('shu','魏延',8000,{pos:{col:q,row:r},movePath:[]});
    const raider=army('wei','张辽',1000,{pos:gate});
    stage(raider,camper);
    const res=G.factions.shu.res,cost=getCampCost('shu');
    res.gold=10000;res.wood=10000;
    check(_execSetCamp('shu',{leader:'魏延'})&&camper.status==='camp','halted camp');
    check(res.gold===10000-cost.gold&&res.wood===10000-cost.wood,'camp cost');
    check(!_execSetCamp('shu',{leader:'魏延'})&&res.gold===10000-cost.gold&&res.wood===10000-cost.wood,'no duplicate cost');
    roll(.5);
    const report=resolveCampBattle([raider],[camper],'assault',city.name,false);
    check(!report.atkWins&&camper.status==='camp'&&camper.movePath.length===1&&camper.movePath[0]===city.id,'camp retained');
    // A malformed roster listing the same general twice must not duplicate the skill row.
    const a=army('shu','张飞',4000),b=army('wei','张飞',4000);
    stage(a,b);
    const logs=resolveBattle([a],[b],'plain').skillLogs;
    check(logs.filter(s=>s.gen==='张飞'&&s.name==='喝阵').length===1,'duplicate skill logs');
  });
});
module.exports={run};
