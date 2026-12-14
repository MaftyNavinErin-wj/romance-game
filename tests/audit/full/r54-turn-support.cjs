'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const replay = (move, sortie) => battleCase('siege-orders-' + move + '-' + sortie, async page => {
  const before = await page.evaluate(move => {
    const { army, stage, at, roll } = battleFixture;
    const { q: col, r: row } = CITY_MAP.shangyong;
    const ground = p => !HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) &&
      getHexMoveCost(...at(p), 'light') < 999;
    const front = hexNeighbors(col,row).find(p => ground(p) && hexNeighbors(...at(p))
      .some(x => ground(x) && hexDist(...at(x),col,row) === 2));
    const lead = army('shu','赵云',12500,{ pos: front, _aiRole:'defend', _aiTarget:'chengdu' });
    const guard = army('wei','张辽',4300,{ pos:{col,row}, status:'garrison' });
    const wing = army('shu','魏延',3000,{ pos:{col:32,row:33}, type:'light', _aiRole:'defend',
      _aiTarget:'chengdu' });
    stage(lead,guard,wing);
    const city = Object.assign(G.cities.shangyong, { fac:'wei', garrison:900, gentry:90 });
    city.counties.forEach(c => { c.loyalty = 90; });
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    const dest = move ? { col:31, row:32 } : hexNeighbors(...at(front)).find(p =>
      ground(p) && hexDist(...at(p), wing.hq, wing.hr) === 1);
    if (!dest || !issueUnitMove(wing,...at(dest))) throw Error('march refused');
    updateFog('shu');
    roll(0.99);
    _fastForward = false;
    // Keep established orders, skip the strategic replanning of unrelated armies.
    runAI = async () => {
      aiExecuteOrders('shu');
      const conf = _pendingBattleConfirms[0] || _currentBattleConfirm;
      window.queuedAttack = conf?.enemySide.map(u => u.id);
    };
    _playSiegeBattleAnim = _playBattleCollisionAnim = async () => {};
    renderAll();
    return { start: G.turn, lead: lead.id, wing: wing.id, dest: at(dest) };
  },move);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(() => !!_currentBattleConfirm, null, {timeout:10000});
  const event = page.locator('#eventModal');
  if (await event.isVisible()) {
    await event.getByText('③ 不搞', { exact:true }).click({ timeout:5000 });
    await event.waitFor({ state:'hidden', timeout:5000 });
  }
  const preview = await page.evaluate(id => {
    const u = G.units.find(u => u.id === id);
    return { turn:G.turn, queued:window.queuedAttack, pos:[u.hq,u.hr],
      attackers:_currentBattleConfirm.enemySide.map(u => u.id), siege:_currentBattleConfirm.siegeBattle };
  },before.wing);
  console.log(JSON.stringify({move,sortie,before,preview}));
  const expected = move ? [before.lead] : [before.lead,before.wing];
  assert.deepEqual(preview, { turn:before.start+1, queued:[before.lead,before.wing],
    pos:before.dest, attackers:expected, siege:true });
  await page.locator(sortie ? '#bcBtnRetreat' : '#bcBtnFight').click({ timeout:6000 });
  await page.waitForFunction(() => !!_currentBattleReport, null, {timeout:20000});
  const result = await page.evaluate(id => ({
    attackers:_currentBattleReport._atkUnitIds, kind:_currentBattleReport.type,
    troops:getUnitTroops(G.units.find(u => u.id===id)), turn:G.turn,
  }),before.wing);
  console.log(JSON.stringify(result));
  assert.equal(result.kind,sortie ? 'battle' : 'siege');
  assert.deepEqual(result.attackers,expected);
  assert.equal(result.turn,preview.turn);
  if (move) assert.equal(result.troops,3000);
});

async function run(launch) {
  for (const move of [true,false]) for (const sortie of [false,true]) await replay(move,sortie)(launch);
}
module.exports = { run };
if (require.main === module) run().catch(e => { console.error(e); process.exitCode = 1; });
