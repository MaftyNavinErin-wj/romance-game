'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r81-turn-ledgers', async page => {
  const result = await page.evaluate(async () => {
    const { army, stage, roll, field } = battleFixture;
    G.playerFac = G.selFac = 'wei';
    initGame('214');
    roll(.99);
    const city = id => ({col:CITY_MAP[id].q, row:CITY_MAP[id].r});
    const shu = city('chengdu');
    const home = hexNeighbors(shu.col,shu.row).find(p=>getTerrainAt(p.col,p.row)==='plain');
    const sentry = army('wei','张辽',4000,{pos:city('xuchang'),status:'garrison'});
    const enemy = army('shu','魏延',4000,{pos:home});
    const rebel = army('rebel','叛军',1000,{pos:field,_aiRole:'attack'});
    stage(sentry,enemy,rebel);
    G.selUnitId = sentry.id;
    sentry._apSpentThisTurn = sentry._retreatedThisTurn = true;
    sentry._starvWatch = {targetId:enemy.id,expireTurn:4};
    sentry._scoutBonus = {expiresAt:2};
    G.scoutReveals = [{expiresAt:2},{expiresAt:5}];
    G._threatBonus = {shu:{wei:25,wu:10}, wu:{shu:5}};
    G._cityChangeLog = [{turn:-22},{turn:1}];
    G._battleRelDedup_wei_shu = true;
    G.genNaturalDeathTurn['伊籍'] = 2;
    const cadets = G.genPendingPool.filter(g=>G.generals[g._pendingFac]).slice(0,2);
    for(const gen of cadets) gen.minTurn = 2;
    const debuts = cadets.map(g=>[g.name,g._pendingFac]);
    G.genPendingPool = [{name:'张辽',_pendingFac:'wei',minTurn:2}, ...G.genPendingPool];
    G._pendingEnvoyIntel = [{turn:2,targetFid:'shu'}];
    runAI = async () => {};
    runRebelAI = rollEventsV2 = () => {};
    // Force a failed animation drain. The error must be reported, and controls must recover.
    const before = console.error, failures = [];
    console.error = (msg,err) => {
      if (msg === '[drainAnim] fatal:' && err?.message === 'fixture') failures.push(msg);
      else before(msg,err);
    };
    _pendingBattleAnimations.push({kind:'fixture'});
    _drainPendingBattleAnimations = async () => {
      _pendingBattleAnimations.length = 0;
      throw Error('fixture');
    };
    await nextTurn();
    console.error = before;
    return {turn:G.turn, flags:[sentry._retreatedThisTurn,sentry._apSpentThisTurn],
      watch:sentry._starvWatch?.targetId === enemy.id, scout:!!sentry._scoutBonus,
      seen:G.scoutReveals.map(s=>s.expiresAt), threat:G._threatBonus,
      history:G._cityChangeLog.map(e=>e.turn), dedup:!!G._battleRelDedup_wei_shu,
      dead:!G.generals.shu.some(g=>g.name==='伊籍'),
      arrivals:debuts.map(([name,fid])=>[G.generals[fid].filter(g=>g.name===name).length,G.genJoinTurn[name]]),
      generals:G.generals.wei.filter(g=>g.name==='张辽').length,
      failures, blocked:document.getElementById('btnTurn').disabled};
  });
  assert.deepEqual(result, {turn:2,flags:[false,false],watch:true,scout:false,
    seen:[5],threat:{shu:{wei:15}},history:[1],dedup:false,dead:true,generals:1,
    arrivals:[[1,2],[1,2]],
    failures:['[drainAnim] fatal:'],blocked:false});

  const resolution = await page.evaluate(() => {
    const { army, stage, roll, field } = battleFixture;
    initGame('214');
    const loser = army('shu','马谡',100,{pos:hexNeighbors(field.col,field.row)[0],_retreatedThisTurn:true});
    const winner = army('wei','张辽',16000);
    stage(winner,loser);
    roll(.2);
    _resolveBattleEngagement([winner],[loser],'俘获查验');
    showNextBattleReport();
    closeBattleModal();
    showNextPrisonerModal();
    const button = document.querySelector('#prisonerModal button[onclick*="execute"]');
    const pending = G._pendingPrisoners.map(p=>p.name);
    button.click();
    button.click();
    return [pending,G._pendingPrisoners.length,G.generals.shu.some(g=>g.name==='马谡'),G.deadGenerals.has('马谡')];
  });
  assert.deepEqual(resolution,[['马谡'],0,false,true]);
});
module.exports = {run};
