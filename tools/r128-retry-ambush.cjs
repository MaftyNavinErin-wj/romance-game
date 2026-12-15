'use strict';
// Cross-check linked rulings with the existing R40 map corridor and actual turn button.
const assert = require('node:assert/strict');
const {stage,snapshot,advance,coords}=require('../tests/audit/full/r40-march-contact.cjs');
const {isolated}=require('./local-dom.cjs');
async function verify(scenario, cancel){
  const {page,browser,consoleCollector}=await isolated('r128-retry-'+scenario+'-'+cancel);
  try{
    const route=await stage(page,{scenario,queued:true,roll:.99});
    const {playerId,origin,first,second,landing,fullAP,costs}=route;
    const enemyId=await page.evaluate(({origin,first,second,landing,target})=>{
      const fac=G.playerFac;
      const home=Object.values(G.cities).find(c=>c.fac!==fac && G.factions[c.fac] &&
        G.diplo[fac+'-'+c.fac] && G.diplo[c.fac+'-'+fac] && getFactionRuler(c.fac));
      const foe=home.fac;
      const d=(a,b)=>hexDist(a.col,a.row,b.col,b.row);
      const flank=hexNeighbors(first.col,first.row).find(p=>!!HEX_TERRAIN[hkey(p.col,p.row)] &&
        !HEX_CITY[hkey(p.col,p.row)] && [origin,second,landing,target].every(q=>d(p,q)>0) &&
        d(p,origin)>1 && d(p,landing)>1);
      HEX_TERRAIN[hkey(flank.col,flank.row)]='forest';
      G.diplo[fac+'-'+foe].status=G.diplo[foe+'-'+fac].status='enemy';
      marchAudit.enemy=Object.assign(createUnit({fac:foe,spawnCityId:home.id,
        squads:[{genName:getFactionRuler(foe),troops:3500,maxTroops:3500,type:'archer',morale:80}]}),
        {hq:flank.col,hr:flank.row,status:'ambush',mobilizingTurns:0});
      return marchAudit.enemy.id;
    },route);
    assert.equal(await page.evaluate(dest=>{
      const {marcher}=marchAudit;
      _playAmbushBattleAnim=async()=>{};
      return issueUnitMove(marcher,dest.col,dest.row,null,false);
    },second),true);
    await page.waitForFunction(()=>!_marchAnimating);
    await advance(page);
    const waiting=await snapshot(page);
    assert.deepEqual([waiting.status,waiting.pos,waiting.path,waiting.ap,waiting.battlePositions],
      ['march',coords(origin),[first,second],fullAP,[]]);
    await page.evaluate(({cancel,landing})=>{
      const {marcher,friends,enemy,battlePositions}=marchAudit;
      if(!G.units.includes(enemy))G.units.push(enemy);
      // Only the second tile opens. The first still has a friendly army.
      Object.assign(friends[1],{hq:landing.col,hr:landing.row});
      if(cancel)cancelUnitMove(marcher.id);
      _deserializeG(_serializeG());
      const find=u=>G.units.find(v=>v.id===u.id);
      window.marchAudit={marcher:find(marcher),enemy:find(enemy),friends:friends.map(find),battlePositions};
      runAI=async()=>{};
      processReinforcement=()=>{};
    },{cancel,landing});
    await advance(page);
    const after=await snapshot(page);
    assert.deepEqual([after.status,after.pos,after.occupants],['halt',coords(origin),[playerId]]);
    if(cancel){
      assert.deepEqual([after.path,after.ap], [[],fullAP]);
      // The static check may target the friend remaining inside the ambush area.
      assert.ok(after.battlePositions.every(b=>b.victim!==playerId));
    }else{
      assert.deepEqual(after.battlePositions,[{ambusher:enemyId,victim:playerId,pos:coords(first),ap:fullAP-costs[0]}]);
      assert.deepEqual([after.ap,after.friends[0],after.path],[fullAP-costs[0],[...coords(first),1000],[first,second]]);
    }
    consoleCollector.assertClean();
    console.log('PASS',scenario,cancel?'cancel':'retry',after.battlePositions);
  }finally{await browser.close();}
}
async function main(){
  assert.ok(process.permission && !process.permission.has('child') && !process.permission.has('fs.write'));
  require('node:net').Socket.prototype.connect=()=>{throw Error('offline')};
  for(const s of ['214','190'])for(const cancel of [false,true])await verify(s,cancel);
}
main().catch(error=>{console.error(error);process.exitCode=1;});
