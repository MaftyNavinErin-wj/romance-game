'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r72-last-guard', async page => {
  const before = await page.evaluate(() => {
    const { army,stage,at,roll } = battleFixture;
    const { q:col,r:row } = CITY_MAP.shangyong;
    const land = p => !HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) && getHexMoveCost(...at(p),'heavy')<999;
    const front = hexNeighbors(col,row).find(p => land(p) && hexNeighbors(...at(p)).some(x => land(x) && hexDist(...at(x),col,row)===2));
    const dest = hexNeighbors(col,row).find(p=>land(p) && hexDist(...at(p),...at(front))===2);
    const lead = army('shu','赵云',12500,{pos:front,_aiRole:'defend',_aiTarget:'chengdu'});
    const guard = army('wei','张辽',1700,{pos:{col,row},status:'garrison',_apRemaining:0.25});
    stage(lead,guard);
    const city = Object.assign(G.cities.shangyong,{fac:'wei',garrison:1200,gentry:90});
    city.counties.forEach(c=>{c.loyalty=90;});
    _fastForward=false;
    if(!issueUnitMove(guard,...at(dest))) throw Error('guard march refused');
    updateFog('shu');
    roll(.99);
    runAI = async () => {
      window.guardAtOrders = [guard.hq,guard.hr,guard.status,lead.hq,lead.hr,unitsContact(lead,guard),G.fog.shu?.[hkey(guard.hq,guard.hr)]];
      aiExecuteOrders('shu');
      window.queuedGuard = _pendingBattleConfirms[0]?.playerSide.map(u=>u.id);
    };
    _playSiegeBattleAnim = _playBattleCollisionAnim = async()=>{};
    renderAll();
    return {id:guard.id,dest:at(dest)};
  });
  await page.locator('#btnTurn').click({timeout:6000});
  await page.waitForFunction(()=>!!_currentBattleConfirm,null,{timeout:15000}).catch(async e=>{
    console.log(await page.evaluate(()=>({turn:G.turn,queued:window.queuedGuard,pending:_pendingBattleConfirms.length, orders:window.guardAtOrders,
      units:G.units.map(u=>[u.fac,u.status,u.hq,u.hr,u._aiRole]),logs:G.logs.slice(-6).map(l=>l.msg)})));
    throw e;
  });
  const event = page.locator('#eventModal');
  if(await event.isVisible()){
    await event.getByText('③ 不搞',{exact:true}).click({timeout:5000});
    await event.waitFor({state:'hidden',timeout:5000});
  }
  const state=await page.evaluate(id=>{
    const guard=G.units.find(u=>u.id===id);
    return {pos:[guard.hq,guard.hr],queued:window.queuedGuard,
      now:_currentBattleConfirm.playerSide.length,siege:_currentBattleConfirm.siegeBattle,
      disabled:document.querySelector('#bcBtnRetreat').disabled,gar:G.cities.shangyong.garrison};
  },before.id);
  console.log(JSON.stringify({before,state}));
  assert.deepEqual(state.queued,[before.id]);
  assert.deepEqual(state.pos,before.dest);
  assert.equal(state.siege,true);
  assert.equal(state.now,0);
  assert.ok(state.gar>0);
  // A stale click must leave the current confirmation and the option to defend intact.
  await page.evaluate(()=>confirmSiegeDefend('sortie'));
  assert.equal(await page.evaluate(()=>!!_currentBattleConfirm && !_battleReports.length),true);
  assert.equal(state.disabled,true,'city militia cannot form an empty field army');
  await page.locator('#bcBtnFight').click({timeout:5000});
  await page.waitForFunction(()=>!!_currentBattleReport,null,{timeout:8000});
  const result=await page.evaluate(id=>({
    type:_currentBattleReport.type,defenders:_currentBattleReport.defTroops,
    absent:!_currentBattleReport._defUnitIds.includes(id),pending:_pendingBattleConfirms.length,
    won:_currentBattleReport.atkWins,owner:G.cities.shangyong.fac
  }),before.id);
  assert.deepEqual(result,{type:'siege',defenders:state.gar,absent:true,pending:0,won:true,owner:'shu'});
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
