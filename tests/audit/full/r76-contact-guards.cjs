'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');

const run=battleCase('r76-contact-guards',async page=>{
  const result=await page.evaluate(async()=>{
    const {at,field,army,stage,roll}=battleFixture;
    const ring=hexNeighbors(...at(field));
    const trapped=army('wei','张辽',1000,{_apRemaining:0,squads:[
      {genName:'张辽',troops:601,maxTroops:601,type:'heavy',morale:80},
      {genName:'曹仁',troops:399,maxTroops:399,type:'light',morale:80}
    ]});
    const blockers=ring.map((pos,i)=>army('shu',['魏延','关羽','马谡','赵云','张飞','黄忠'][i],6000,{pos}));
    stage(trapped,...blockers);
    roll(.5);
    doRetreat([trapped],[blockers[0]],'partial');
    const loss={home:[...at(field)],pos:[trapped.hq,trapped.hr],troops:trapped.squads.map(s=>s.troops),
      morale:trapped.squads.map(s=>s.morale),pursuer:[blockers[0].hq,blockers[0].hr],start:at(ring[0])};

    const city=Object.assign(G.cities.shangyong,{fac:'wei',garrison:2500,siegeDecay:0});
    const {q:col,r:row}=CITY_MAP[city.id];
    const front=hexNeighbors(col,row).find(p=>!HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) &&
      getHexMoveCost(...at(p),'heavy')<999);
    const guard=army('wei','曹仁',6200,{pos:{col,row},status:'garrison'});
    const attacker=army('shu','赵云',3200,{pos:front});
    stage(guard,attacker);
    roll(.99);
    _fastForward=false;
    _playSiegeBattleAnim=async()=>{};
    showNextBattleReport=()=>{};
    if(!aiInitiateBattle(attacker,guard)||!_currentBattleConfirm?.siegeBattle)throw Error('no siege');
    const hover=['bcBtnFight','bcBtnRetreat'].map(id=>{
      const button=document.getElementById(id);
      const background=button.style.background;
      button.dispatchEvent(new MouseEvent('mouseover'));
      const highlight=button.style.background;
      button.dispatchEvent(new MouseEvent('mouseout'));
      return [highlight!==background,button.style.background===background];
    });
    await confirmSiegeDefend('defend');
    const state=()=>[_battleReports.map(r=>r.type),guard.squads[0].troops,attacker.squads[0].troops,
      city.fac,city.garrison,!!_currentBattleConfirm,_pendingBattleConfirms.length];
    const before=state();
    // Synthetic stale clicks on the two reset handlers while the modal is hidden.
    document.getElementById('bcBtnFight').click();
    document.getElementById('bcBtnRetreat').click();
    const after=state();
    const ceremony=EVENT_DEFS.find(e=>e.id==='general_ceremony');
    roll(.01);
    const context={...ceremony.condition('wei'),fid:'wei'};
    const choices=ceremony.choices(context);
    const merits=()=>context.allCands.map(n=>G.genMerit[n]);
    const initial=merits();
    const auto=ceremony.aiChoose(context);
    choices[1].effect();
    return {loss,hover,before,after,auto,initial,deferred:merits(),last:G.logs[0].msg};
  });
  const {loss,before,after}=result;
  assert.deepEqual(result.hover,[[true,true],[true,true]]);
  assert.equal(result.auto,0);
  assert.ok(result.initial.length>=5);
  assert.deepEqual(result.initial,result.deferred);
  assert.match(result.last,/暂缓册封/);
  assert.deepEqual(loss.pos,loss.home);
  assert.deepEqual(loss.pursuer,loss.start);
  // 1000 x 6% x 2 x 1.5 x 1.3 = 234. 140.634 and 93.366 round to 141 and 93.
  assert.deepEqual(loss.troops,[460,306]);
  assert.deepEqual(loss.morale,[72,72]);
  assert.deepEqual(before[0],['siege']);
  assert.deepEqual(before.slice(-2),[false,0]);
  assert.deepEqual(after,before);
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
