'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function openDecision(page, kind) {
  const { playerId, enemyId } = await setup(page, kind);
  const unit = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
  await page.evaluate(() => {
    const { player, enemy } = window.battleAudit;
    window.readBattle = () => ({
      troops: [getUnitTroops(player), getUnitTroops(enemy)],
      positions: [player, enemy].map(u => [u.hq, u.hr]),
      status: [player.status, enemy.status],
      contact: unitsContact(player, enemy),
      queued: _battleReports.length,
      pending: Boolean(_currentBattleConfirm),
      report: _currentBattleReport,
    });
    const original = resolveBattle;
    resolveBattle = (attackers, defenders, ...args) => {
      window.battleAudit.moraleAtBattle = [attackers[0].squads[0].morale, defenders[0].squads[0].morale];
      return original(attackers, defenders, ...args);
    };
  });
  await unit(playerId).click();
  if (kind.startsWith('ambush')) {
    await page.locator(`button[onclick="setAmbush('${playerId}')"]`).click();
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);
    while (await page.evaluate(() => !!G._pendingEvent || G._eventQueue?.length > 0)) {
      await page.locator('#eventModal [onclick^="resolveEventChoice("]:not([disabled])').first().click();
    }
  } else {
    await unit(enemyId).click();
  }
  await page.locator('#battleConfirmModal').waitFor();
}

async function checkExit(page, kind) {
  await openDecision(page, kind);
  const read = () => page.evaluate(() => window.readBattle());
  const before = await read();
  const camp = kind.startsWith('camp');
  const safe = kind === 'ambush-safe';
  await page.evaluate(safe => { Math.random = () => safe ? 0.999 : 0.01; }, safe);
  if (camp) await page.evaluate(() => { Math.random = () => 0.999; });
  const retreat = page.locator('#bcBtnRetreat');
  assert.match(await retreat.innerText(), camp ? /劫营夜袭/ : /放弃伏击/);
  await retreat.click();
  await page.locator('#battleConfirmModal').waitFor({ state: 'hidden' });
  const report = page.locator('#battleModal');
  if (safe) {
    const after = await read();
    assert.equal(after.pending, false);
    assert.equal(after.report, null);
    assert.equal(after.queued, 0);
    assert.equal(after.status[0], 'halt');
    assert.equal(after.contact, false);
    assert.deepEqual(after.troops, before.troops);
    assert.notDeepEqual(after.positions[0], before.positions[0]);
    console.log(kind, JSON.stringify(after));
    return;
  }

  const close = report.locator('button[onclick="closeBattleModal()"]');
  await close.waitFor({ timeout: 25000 });
  const after = await read();
  assert.equal(after.pending, false);
  assert.equal(after.queued, 0);
  assert.equal(after.contact, false);
  if (camp) {
    assert.equal(after.report.type, 'camp');
    assert.equal(after.report.mode, 'raid');
    assert.equal(after.report.raidSuccess, false);
    assert.equal(after.troops[1], before.troops[1]);
    assert.ok(after.troops[0] > 0 && after.troops[0] < before.troops[0]);
    assert.equal(await page.evaluate(() => window.battleAudit.moraleAtBattle), undefined);
    assert.equal(after.status[1], 'camp');
    assert.match(await report.innerText(), /劫营失败/);
  } else {
    assert.equal(after.report.type, 'battle');
    assert.equal(after.report.ambushAbortDetected, true);
    assert.deepEqual([after.report.atkFac, after.report.defFac], ['shu', 'wei']);
    assert.ok(after.troops[0] < before.troops[0] || after.troops[1] < before.troops[1]);
    const morale = await page.evaluate(() => window.battleAudit.moraleAtBattle);
    assert.deepEqual(morale, [80, 65]);
  }
  console.log(kind, JSON.stringify({ ...after, report: { type: after.report.type,
    atkWins: after.report.atkWins, raidSuccess: after.report.raidSuccess } }));
  await close.click();
}

async function run(launch = launchGame, only) {
  const cases = ['camp-raid-refused', 'ambush-safe', 'ambush-detected'];
  assert.ok(!only || cases.includes(only), `Unknown case: ${only}`);
  for (const kind of cases) {
    if (only && only !== kind) continue;
    const { browser, page, consoleCollector } = await launch('r9-battle-exits');
    try {
      await checkExit(page, kind);
      assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    } finally {
      await browser.close();
    }
  }
}

module.exports = { run };
if (require.main === module) run(launchGame, process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
