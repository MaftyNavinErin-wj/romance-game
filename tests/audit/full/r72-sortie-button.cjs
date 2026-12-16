'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r72-sortie-button', async page => {
  const start = await page.evaluate(() => {
    const {army,stage,roll,at,tile} = battleFixture;
    const city = Object.assign(G.cities.shangyong,{fac:'wei',garrison:2500,siegeDecay:0});
    const {q:col,r:row} = CITY_MAP[city.id];
    const land = p => !HEX_CITY[hkey(...at(p))] && getTerrainAt(...at(p)) === 'plain';
    const field = tile('plain',p => hexDist(...at(p),col,row)>8 && hexNeighbors(...at(p)).every(land));
    const front = hexNeighbors(col,row).find(p => !HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p))
      && getHexMoveCost(...at(p),'heavy')<999);
    const ranger = army('wei','张辽',8100,{pos:field});
    const scout = army('shu','魏延',3400,{pos:hexNeighbors(...at(field))[0]});
    const guard = army('wei','曹仁',8200,{pos:{col,row},status:'garrison'});
    const enemy = army('shu','赵云',3800,{pos:front});
    stage(ranger,scout,guard,enemy);
    roll(.99);
    _playBattleCollisionAnim = async () => {};
    showNextBattleReport = () => {};
    _fastForward = false;
    if(!aiInitiateBattle(scout,ranger) || !aiInitiateBattle(enemy,guard)) throw Error('battle not queued');
    return {field:!!_currentBattleConfirm?.fieldContact, siege:!!_pendingBattleConfirms[0]?.siegeBattle};
  });
  assert.deepEqual(start,{field:true,siege:true});
  const second = page.locator('#bcBtnRetreat');
  assert.equal(await second.isDisabled(),true);
  await page.locator('#bcBtnFight').click({timeout:4000});
  await page.waitForFunction(()=>!!_currentBattleConfirm?.siegeBattle,null,{timeout:5000});
  assert.match(await second.innerText(),/出城迎战/);
  assert.equal(await second.isEnabled(),true,'field retreat prohibition must not block sortie');
  await second.click({timeout:4000});
  await page.waitForFunction(()=>_battleReports.length===2,null,{timeout:4000});
  assert.deepEqual(await page.evaluate(()=>({
    reports:_battleReports.map(r=>[r.type,r.atkFac,r.defFac]),city:G.cities.shangyong.fac,
    troops:G.cities.shangyong.garrison, pending:_pendingBattleConfirms.length, active:!!_currentBattleConfirm,
    guard:G.units.filter(u=>u.squads[0]?.genName==='曹仁').map(u=>[getUnitNodeId(u),u.status])
  })),{reports:[['battle','shu','wei'],['battle','shu','wei']],city:'wei',troops:2500,
    pending:0,active:false,guard:[['shangyong','garrison']]});
});
module.exports = { run };
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
