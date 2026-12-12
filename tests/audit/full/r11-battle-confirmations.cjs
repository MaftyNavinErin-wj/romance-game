'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

const confirm = '#battleConfirmModal';
const fight = '#bcBtnFight';
const retreat = '#bcBtnRetreat';

async function prepareSiege(page, defensive) {
  await setup(page, 'field');
  return page.evaluate(defensive => {
    const { player, enemy } = window.battleAudit;
    const cityId = defensive ? 'liangzhou' : 'shangyong';
    const { q, r } = CITY_MAP[cityId];
    const city = G.cities[cityId];
    const [attacker, defender] = defensive ? [enemy, player] : [player, enemy];
    const adjacent = hexNeighbors(q, r).find(p => !isWaterHex(p.col, p.row) && !HEX_CITY[hkey(p.col, p.row)]);
    Object.assign(attacker, { hq: adjacent.col, hr: adjacent.row, status: 'siege', siegeTarget: cityId, _siegeTurnCount: 2,
      _retreatedThisTurn: false });
    Object.assign(defender, { hq: q, hr: r, status: 'garrison', _retreatedThisTurn: true });
    if (defensive) defender.squads[0].troops = defender.squads[0].maxTroops = 20000;
    city.garrison = 400;
    city.siegeDecay = 1;
    const center = hexToPixel(q, r);
    _mapTx = 480 - center.x * _mapScale;
    _mapTy = 370 - center.y * _mapScale;
    updateFog(G.playerFac);
    renderAll();
    return { cityId, cityPosition: [q, r], playerId: player.id };
  }, defensive);
}

const read = page => page.evaluate(() => {
  const { player, enemy } = window.battleAudit;
  const report = _currentBattleReport;
  return {
    position: [player.hq, player.hr],
    status: player.status,
    siegeTarget: player.siegeTarget ?? null,
    siegeTurns: player._siegeTurnCount ?? 0,
    troops: [getUnitTroops(player), getUnitTroops(enemy)],
    pending: Boolean(_currentBattleConfirm),
    queued: _battleReports.length,
    report: report && {
      type: report.type, atkFac: report.atkFac, defFac: report.defFac,
      playerWasAttacker: report.playerWasAttacker, activeDuel: report.activeDuel,
    },
  };
});

async function checkDefending(page, sortie) {
  const { cityPosition } = await prepareSiege(page, true);
  const opened = await page.evaluate(() => {
    const { enemy } = window.battleAudit;
    // Enter through the production AI order, with the besieger already at the city.
    return aiInitiateBattle(enemy);
  });
  assert.equal(opened, true);
  const modal = page.locator(confirm);
  await modal.waitFor();
  assert.match(await modal.locator('#bcLocation').innerText(), /敌军攻城/);
  assert.match(await modal.locator('#bcPlayerContent').innerText(), /张辽[\s\S]*城防军 400人/);
  assert.match(await modal.locator('#bcOdds').innerText(), /100%[\s\S]*城防已瓦解/);
  assert.match(await modal.locator(fight).innerText(), /坚守城池/);
  assert.match(await modal.locator(retreat).innerText(), /出城迎战/);

  const before = await read(page);
  assert.equal(before.pending, true);
  await modal.locator(sortie ? retreat : fight).click();
  const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
  await close.waitFor({ timeout: 25000 });
  const after = await read(page);
  assert.equal(after.pending, false);
  assert.equal(after.queued, 0);
  assert.deepEqual([after.report.atkFac, after.report.defFac], ['shu', 'wei']);
  assert.equal(after.report.type, sortie ? 'battle' : 'siege');
  if (!sortie) assert.equal(after.report.playerWasAttacker, false);
  assert.ok(after.troops.some((troops, index) => troops < before.troops[index]));
  assert.equal(after.status, 'garrison');
  assert.deepEqual(after.position, cityPosition);
  await close.click();
  assert.equal((await read(page)).report, null);
  console.log(sortie ? 'sortie' : 'defend', JSON.stringify(after));
}

async function checkAttacking(page, roll) {
  const { playerId } = await prepareSiege(page, false);
  const flag = page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${playerId}',"]`);
  await flag.click();
  if (roll !== null) await page.evaluate(() => { Math.random = () => 0.01; });
  const assault = page.locator(`button[onclick="launchSiegeAttack('${playerId}')"]`);
  await assault.click();
  const modal = page.locator(confirm);
  await modal.waitFor();
  assert.match(await modal.locator('#bcLocation').innerText(), /攻城战/);
  assert.match(await modal.locator('#bcOdds').innerText(), /100%[\s\S]*城防已瓦解/);
  assert.match(await modal.locator(retreat).innerText(), /撤围退兵/);
  assert.equal(await modal.locator('[id="duelBtn_张辽"]').count(), 1);
  const before = await read(page);
  if (roll === null) {
    await modal.locator('[id="duelBtn_张辽"]').click();
    await modal.locator(retreat).click();
    await modal.waitFor({ state: 'hidden' });
    assert.deepEqual(await read(page), {
      ...before, status: 'halt', siegeTarget: null, siegeTurns: 0, pending: false,
    });
    console.log('withdraw', JSON.stringify(await read(page)));
    return;
  }

  assert.match(await modal.locator('#bcDuelArea').innerText(), /守将[\s\S]*魏延[\s\S]*出城叫阵/);
  await page.evaluate(roll => { Math.random = () => roll; }, roll);
  await modal.locator(fight).click();
  const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
  await close.waitFor({ timeout: 25000 });
  const after = await read(page);
  const duel = after.report.activeDuel;
  assert.equal(after.report.type, 'siege');
  assert.equal(after.report.playerWasAttacker, true);
  assert.equal(duel.challengerName ?? duel.atkName, '魏延');
  assert.equal(duel.aiWasChallenger, true);
  assert.equal(duel.accepted, roll === 0.01);
  if (!duel.accepted) assert.equal(duel.refuserName, '张辽');
  await close.click();
  assert.equal((await read(page)).report, null);
  console.log('AI siege challenge', JSON.stringify(duel));
}

async function run(launch = launchGame, only) {
  const cases = {
    defend: page => checkDefending(page, false),
    sortie: page => checkDefending(page, true),
    withdraw: page => checkAttacking(page, null),
    accept: page => checkAttacking(page, 0.01),
    decline: page => checkAttacking(page, 0.99),
  };
  assert.ok(!only || cases[only], `Unknown case: ${only}`);
  for (const [name, check] of Object.entries(cases)) {
    if (only && only !== name) continue;
    const { browser, page, consoleCollector } = await launch('r11-battle-confirmations');
    try {
      await check(page);
      assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    } finally {
      await browser.close();
    }
  }
}

module.exports = { run };
if (require.main === module) run(launchGame, process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
