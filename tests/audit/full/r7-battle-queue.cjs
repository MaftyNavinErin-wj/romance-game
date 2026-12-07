'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame, only) {
  for (const mode of ['hold', 'withdraw', 'routed']) {
    if (only && only !== mode) continue;
    const { browser, page } = await launch('r7-battle-queue');
    try {
      await setup(page, 'field');
      await page.evaluate(mode => {
        const { player, enemy } = window.battleAudit;
        const woods = hexNeighbors(player.hq, player.hr).filter(p =>
          !HEX_CITY[hkey(p.col, p.row)] && getHexMoveCost(p.col, p.row, 'heavy') < 99 &&
          !isWaterHex(p.col, p.row) && (p.col !== enemy.hq || p.row !== enemy.hr));
        const other = woods.sort((a, b) => hexDist(a.col, a.row, enemy.hq, enemy.hr) -
          hexDist(b.col, b.row, enemy.hq, enemy.hr))[0];
        const wu = createUnit({ fac: 'wu', spawnCityId: 'jianye',
          squads: [{ genName: '周泰', type: 'heavy', morale: 80, troops: 2000, maxTroops: 2000 }] });
        Object.assign(wu, { hq: other.col, hr: other.row, status: 'halt', mobilizingTurns: 0 });
        G.units = [player, enemy, wu];
        for (const key of ['wei-wu', 'wu-wei']) G.diplo[key].status = 'enemy';
        for (const key of ['shu-wu', 'wu-shu']) G.diplo[key].status = 'neutral';
        G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(event => [event.id, 50]));
        const audit = window.queueAudit = { orders: [], awarded: [] };
        const award = applyBattleExp;
        applyBattleExp = report => { audit.awarded.push(report.atkFac); return award(report); };
        runAI = async () => {
          // Pin two ordinary AI attack orders in the same turn. All dispatch and timers are real.
          player.squads[0].troops = mode === 'hold' ? 8500 : 100;
          enemy.squads[0].troops = mode === 'hold' ? 50 : 5000;
          player.squads[0].maxTroops = Math.max(player.squads[0].troops, player.squads[0].maxTroops);
          for (const u of [player, enemy, wu]) u._aiRole = 'attack';
          Math.random = () => mode === 'withdraw' ? 0.01 : 0.5;
          for (const u of [enemy, wu]) audit.orders.push(aiInitiateBattle(u));
          audit.atOrders = [player, enemy, wu].map(getUnitTroops);
          audit.snapshot = () => ({ troops: [player, enemy, wu].map(getUnitTroops),
            secondContact: unitsContact(player, wu), awarded: audit.awarded,
            report: _currentBattleReport?.atkFac, current: _currentBattleConfirm?.enemySide[0].fac,
            pending: _pendingBattleConfirms.map(c => c.enemySide[0].fac),
            reports: _battleReports.map(r => r.atkFac), turn: G.turn });
        };
      }, mode);
      await page.locator('#btnTurn').click();
      await page.waitForFunction(() => window.queueAudit.orders.length === 2 && !document.getElementById('btnTurn').disabled);
      const read = () => page.evaluate(() => window.queueAudit.snapshot());
      const first = await read();
      console.log(mode, 'first', JSON.stringify(first));
      assert.deepEqual(await page.evaluate(() => window.queueAudit.orders), [true, true]);
      assert.equal(first.current, 'shu');
      assert.deepEqual(first.pending, ['wu']);
      // Allow the ordinary end-of-turn callback to fire while the first decision is still open.
      await page.waitForTimeout(650);
      assert.deepEqual(await read(), first);
      assert.equal(await page.evaluate(() => saveToSlot(1)), false);
      if (mode === 'withdraw') {
        await page.locator('#bcBtnRetreat').click();
        await page.waitForTimeout(750);
        const escaped = await read();
        console.log('escaped', JSON.stringify(escaped));
        assert.equal(escaped.secondContact, false);
        assert.equal(escaped.current, undefined);
        assert.deepEqual(escaped.pending, []);
        assert.deepEqual(escaped.reports, []);
        assert.deepEqual(escaped.troops, first.troops);
      } else if (mode === 'routed') {
        // One report is already owed when the remaining attack loses its target.
        await page.locator('#bcBtnFight').click();
        const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
        await close.waitFor({ timeout: 25000 });
        const result = await read();
        console.log('routed', JSON.stringify(result));
        assert.equal(result.report, 'shu');
        assert.equal(result.current, undefined);
        assert.deepEqual(result.pending, []);
        assert.equal(result.troops[0], 0);
        assert.equal(result.troops[2], first.troops[2]);
        await close.click();
        assert.deepEqual((await read()).awarded, ['shu']);
      } else {
        await page.locator('#bcBtnFight').click();
        await page.waitForFunction(() => _currentBattleConfirm?.enemySide[0].fac === 'wu');
        const second = await read();
        assert.equal(second.secondContact, true);
        assert.equal(second.troops[1], 0);
        assert.deepEqual(second.reports, ['shu']);
        assert.equal(await page.evaluate(() => saveToSlot(1)), false);
        await page.locator('#bcBtnFight').click();
        const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
        for (const [index, attacker] of ['shu', 'wu'].entries()) {
          await close.waitFor({ timeout: 25000 });
          await page.waitForFunction(fac => _currentBattleReport?.atkFac === fac, attacker);
          const report = await page.evaluate(() => {
            const { atkTroops, defTroops, defLost } = _currentBattleReport;
            return { atkTroops, defTroops, defLost };
          });
          assert.equal(report.defTroops, index ? second.troops[0] : first.troops[0]);
          assert.equal(report.defTroops - report.defLost, index ? (await read()).troops[0] : second.troops[0]);
          // Replay a late report notification while the first report is still open.
          if (index === 0) await page.evaluate(() => showNextBattleReport());
          await page.waitForTimeout(450);
          assert.equal((await read()).report, attacker);
          assert.equal(await page.evaluate(() => saveToSlot(1)), false);
          await close.click();
        }
        assert.deepEqual((await read()).awarded, ['shu', 'wu']);
        console.log('settled', JSON.stringify(await read()));
      }
      const settled = await read();
      const roster = view => view.evaluate(() => G.units.map(u => [u.id, getUnitTroops(u), u.hq, u.hr]));
      const beforeSave = await roster(page);
      await saveSlot(page, 1);
      const reopened = await reopenSlot(page, 1);
      assert.deepEqual(await roster(reopened), beforeSave);
      assert.equal(await reopened.evaluate(() => G.turn), settled.turn);
    } finally { await browser.close(); }
  }
}
module.exports = { run };
if (require.main === module) run(launchGame, process.argv[2]).catch(e => { console.error(e); process.exitCode = 1; });
