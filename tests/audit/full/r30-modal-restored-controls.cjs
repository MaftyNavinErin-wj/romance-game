'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r30-modal-restored-controls');
  try {
    await setup(page, 'field');
    await page.evaluate(() => {
      const { positions } = window.battleAudit;
      const resources = G.factions.wei.res;
      const originalError = console.error;
      const faults = [];
      let armies;
      const element = id => document.getElementById(id);
      const balance = () => [resources.gold, resources.wood];
      const frame = () => new Promise(requestAnimationFrame);

      function field() {
        const [player, enemy] = positions.map((pos, index) => army(index === 0, pos, 'halt'));
        G.units = [player, enemy];
        return { playerSide: [player], enemySide: [enemy], playerIsAttacker: true };
      }

      function army(isPlayer, pos, status) {
        const fac = isPlayer ? 'wei' : 'shu';
        const troops = isPlayer ? 6000 : 3500;
        return Object.assign(createUnit({ fac, spawnCityId: isPlayer ? 'xuchang' : 'chengdu', squads: [
          { genName: isPlayer ? '张辽' : '魏延', type: 'heavy', troops, maxTroops: troops, morale: 80 },
        ] }), { hq: pos.col, hr: pos.row, status, mobilizingTurns: 0, _apRemaining: 0 });
      }

      function prepare(kind) {
        _fastForward = false;
        _battleReports.length = 0;
        _pendingBattleConfirms.length = 0;
        _pendingBattleAnimations.length = 0;
        _duelChallenger = null;
        _currentBattleConfirm = null;
        G._pendingRetreatResult = { canRetreat: true, retreatResult: 'full' };
        G.selUnitId = null;
        G.logs = [];
        faults.length = 0;
        const cost = getFireCost('wei');
        Object.assign(resources, { gold: cost.gold * 2, wood: cost.wood * 2 });
        Math.random = () => 0.99;
        const next = { ...field(), nodeLabel: kind };
        const [player] = next.playerSide;
        const [enemy] = next.enemySide;
        if (kind.startsWith('ambush')) {
          player.status = 'ambush';
          Object.assign(next, { ambushBattle: true, ambushTerrain: 'forest' });
        } else if (kind === 'camp') {
          enemy.status = 'camp';
          Object.assign(next, { campBattle: true, campRole: 'attacker' });
        } else {
          const defend = kind === 'siege-defend';
          const city = G.cities[defend ? 'xuchang' : 'chengdu'];
          const point = CITY_MAP[city.id];
          const nearby = hexNeighbors(point.q, point.r).find(p =>
            !HEX_CITY[hkey(p.col, p.row)] && !isWaterHex(p.col, p.row) && getHexMoveCost(p.col, p.row, 'heavy') < 999);
          const [besieger, garrison] = defend ? [enemy, player] : [player, enemy];
          Object.assign(besieger, { hq: nearby.col, hr: nearby.row, status: 'siege', siegeTarget: city.id, _siegeTurnCount: 3 });
          Object.assign(garrison, { hq: point.q, hr: point.r, status: 'garrison' });
          Object.assign(next, { playerIsAttacker: !defend, siegeBattle: true, siegeCity: city, siegeDefFac: city.fac });
        }
        armies = [player, enemy];
        _pendingBattleConfirms.push(next);
        _showNextBattleConfirm();
        const button = ['ambush-abort-error', 'camp', 'siege-attack'].includes(kind) ? 'bcBtnRetreat' : 'bcBtnFight';
        return { button, cost, balance: balance() };
      }

      function beforeClick(kind) {
        _fastForward = true; // Keep the completed reports in the queue for assertions.
        if (!kind.endsWith('-error')) return;
        console.error = (label, error) => faults.push([label, error.message]);
        if (kind === 'ambush-error') {
          // Fail the first real resolver draw with the fire option unchecked.
          Math.random = () => { throw new Error('ambush roll interrupted'); };
        } else {
          // Fail the first halt write so the abort fallback must clear an actual ambush.
          const [player] = armies;
          let status = player.status;
          let fail = true;
          Object.defineProperty(player, 'status', {
            configurable: true,
            get: () => status,
            set: value => {
              if (fail && value === 'halt') {
                fail = false;
                throw new Error('abort halt interrupted');
              }
              status = value;
            },
          });
        }
      }

      const snapshot = () => ({
        balance: balance(),
        confirmation: _currentBattleConfirm?.nodeLabel ?? null,
        reports: _battleReports.map(r => [r.type, r.node, r.playerWasAttacker ?? null, r.fireResult?.success ?? null]),
        units: armies.map(u => [u.status, u.hq, u.hr, getUnitTroops(u), u.squads[0].morale, u.siegeTarget, u._siegeTurnCount]),
        logs: G.logs.map(l => l.msg),
      });

      async function verifyRestored() {
        await frame();
        console.error = originalError;
        Math.random = () => 0.99;
        const completed = snapshot();
        const restored = ['bcBtnRetreat', 'bcBtnFight'].map(element);
        const labels = restored.map(button => button.textContent);
        const idle = [];
        // The modal is hidden. Directly exercise the handlers installed by the completed modal.
        for (const button of restored) {
          button.onclick.call(button);
          await frame();
          idle.push(snapshot());
        }

        // Stage a normal confirmation without opening its UI, which would replace these handlers.
        const delegates = [];
        for (const button of restored) {
          const next = { ...field(), nodeLabel: 'restored-field' };
          _currentBattleConfirm = next;
          const [player] = next.playerSide;
          const originalPosition = [player.hq, player.hr];
          const reportCount = _battleReports.length;
          button.onclick.call(button);
          await frame();
          delegates.push({
            closed: _currentBattleConfirm === null,
            reports: _battleReports.slice(reportCount).map(r => [r.type, r.node]),
            distance: hexDist(...originalPosition, player.hq, player.hr),
            log: G.logs[0]?.msg,
            balance: balance(),
          });
        }
        return { completed, idle, delegates, labels, faults: [...faults] };
      }

      window.modalAudit = { prepare, beforeClick, verifyRestored };
    });

    const modal = page.locator('#battleConfirmModal');
    for (const test of [
      { kind: 'ambush', label: /发起伏击/, fire: true, report: ['ambush', 'ambush', null, false] },
      { kind: 'ambush-error', label: /发起伏击/, fault: ['[ambush] resolveAmbush crashed:', 'ambush roll interrupted'], log: /伏击结算异常/ },
      { kind: 'ambush-abort-error', label: /放弃伏击/, fault: ['[ambushAbort] crashed:', 'abort halt interrupted'], log: /放弃伏击结算异常/ },
      { kind: 'camp', label: /劫营夜袭/, fire: true, report: ['camp', 'camp', true, false] },
      { kind: 'siege-defend', label: /坚守城池/, report: ['siege', 'siege-defend', false, null] },
      { kind: 'siege-attack', label: /撤围退兵/, log: /围城状态解除/ },
    ]) {
      const start = await page.evaluate(kind => window.modalAudit.prepare(kind), test.kind);
      const action = modal.locator(`#${start.button}`);
      assert.match(await action.innerText(), test.label);
      if (test.fire) await modal.locator('#bcFireCheck').check();
      await page.evaluate(kind => window.modalAudit.beforeClick(kind), test.kind);
      await action.click();
      await modal.waitFor({ state: 'hidden' });
      const { completed, idle, delegates, labels, faults } = await page.evaluate(() => window.modalAudit.verifyRestored());
      const expectedBalance = test.fire ? [start.cost.gold, start.cost.wood] : start.balance;
      assert.equal(completed.confirmation, null, test.kind);
      assert.deepEqual(completed.reports, test.report ? [test.report] : [], test.kind);
      assert.deepEqual(completed.balance, expectedBalance, test.kind);
      assert.deepEqual(faults, test.fault ? [test.fault] : [], test.kind);
      if (test.log) assert.ok(completed.logs.some(log => test.log.test(log)), test.kind);
      if (test.fault) assert.equal(completed.units[0][0], 'halt', test.kind);
      if (test.kind === 'siege-attack') {
        const [status, , , , , target, turns] = completed.units[0];
        assert.deepEqual([status, target, turns], ['halt', null, 0]);
      }
      assert.deepEqual(labels, ['🏃 撤退', '⚔ 迎战'], test.kind);
      assert.deepEqual(idle, [completed, completed], test.kind);
      assert.deepEqual(delegates.map(result => [result.closed, result.balance]), [[true, expectedBalance], [true, expectedBalance]], test.kind);
      assert.deepEqual(delegates[0].reports, [], test.kind);
      assert.equal(delegates[0].distance, 2, test.kind);
      assert.match(delegates[0].log, /我方张辽部撤退/, test.kind);
      assert.deepEqual(delegates[1].reports, [['battle', 'restored-field']], test.kind);
    }
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('PASS r30-modal-restored-controls');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
