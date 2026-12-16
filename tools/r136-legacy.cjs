'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r136-legacy',async page=>{
  await page.evaluate(()=>{
    const {army,stage,tile}=battleFixture;
    const eq=(a,b,msg)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(msg+' '+JSON.stringify(a));};
    // Legacy snapshots can include a city no longer in the scenario's static map.
    const u=army('wei','张辽',2000);
    const old={...G.cities.chengdu,id:'old',name:'旧城'};
    G.cities.old=old;
    stage(u);
    aiDefenderDecision('shu');
    _aiTrySiege(u,old.id,'wei');
    eq([u.status,_battleReports.length],['halt',0],'no siege on missing map cell');
    const orphan=createUnit({fac:'wei',squads:u.squads});
    eq([orphan.hq,orphan.hr,orphan.movePath],[0,0,[]],'no phantom route');
    const wu=G.factions.wu;
    delete G.factions.wu;
    _aiInvalidateThreatCache();
    eq([G.factions.wei._aiThreatDirty,G.factions.shu._aiThreatDirty,G.factions.wu],[true,true,undefined],'only current factions');
    G.factions.wu=wu;
    const rebel=army('rebel',null,2500,{rebelOrigin:'old'});
    stage(rebel);
    runRebelAI();
    eq(rebel.hexPath,[],'missing original settlement');
    const ship=army('rebel',null,2500,{pos:tile('water'),status:'siege',siegeTarget:'xuchang',_siegeTurnCount:2});
    stage(ship);
    const city=G.cities.xuchang;
    const guards=city.garrison;
    runRebelAI();
    eq([_battleReports.length,_pendingBattleAnimations.length,city.garrison],[0,0,guards],'no phantom rebel siege');
    stage();
    delete G.cities.old;
    // Controlled invocation of a formerly queued event whose city disappeared.
    const name='张辽',fid='wei';
    const evt=EVENT_DEFS.find(e=>e.id==='reckless_trouble');
    G.genLoyalty[name]=70;
    const start=G.factions.wei.res.gold=1000;
    const choices=evt.choices({fid,cityId:'old',cityName:'旧城',genName:name});
    choices[0].effect();
    eq([G.factions.wei.res.gold,G.genLoyalty[name],G.cities.old],[start-200,65,undefined],'stale fine');
    choices[1].effect();
    eq([G.factions.wei.res.gold,G.genLoyalty[name],G.cities.old],[start-200,70,undefined],'stale pardon');
    // A 214 roster with no optional loyalty ledger must still choose exactly one heir.
    const king=getFactionRuler('wei');
    const roster=G.generals.wei.filter(g=>g.name!==king);
    G.generals.wei=roster;
    delete G.recruitableGens;delete G.loyaltyAccum;
    for(const g of roster)G.genLoyalty[g.name]=80;
    succeedRuler('wei',king);
    const heir=getFactionRuler('wei');
    eq([roster.filter(g=>g.role==='ruler').length,G.genLoyalty[heir]],[1,100],'legitimate successor');
    const rest=roster.filter(g=>g.name!==heir);
    if(!rest.length||!rest.every(g=>[75,70].includes(G.genLoyalty[g.name])))throw Error('succession loyalty');
    G.generals.shu=[];
    G.factions.shu._eliminated=true;
    const state=JSON.stringify(G.factions.shu);
    succeedRuler('shu','刘备');
    eq(JSON.stringify(G.factions.shu),state,'previously eliminated');
    // Retain a duplicated roster row only to verify membership lists contain no duplicate name.
    G.generals.wei.push({...rest[0]},{...roster.find(g=>g.name===heir),role:'general'});
    _facInfluenceCache={};
    const result=calcFactionInfluence('wei').factions;
    for(const entry of Object.values(result)){
      eq(entry.gens.includes(heir),false,'exclude ruler');
      eq(new Set(entry.gens).size,entry.gens.length,'unique names');
    }
  });
});
module.exports={run};
