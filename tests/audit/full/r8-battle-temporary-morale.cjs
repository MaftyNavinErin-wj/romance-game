'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r8-battle-temporary-morale');
  try {
    await setup(page, 'field');
    const result = await page.evaluate(() => {
      const { player, enemy } = window.battleAudit;
      const retainers = { ...G.genRetainers };
      function fight(name, morale, opponent, enemyTroops, attackMultiplier) {
        const atk = { ...player, squads: [{ ...player.squads[0], genName: name, morale, troops: 2000, maxTroops: 2000 }] };
        const def = { ...enemy, squads: [{ ...enemy.squads[0], genName: opponent, troops: enemyTroops, maxTroops: enemyTroops }] };
        G.units = [atk, def];
        G.genRetainers = { ...retainers };
        Math.random = () => 0.5;
        const report = resolveBattle([atk], [def], 'plain', { attackMultiplier });
        return { report, morale: atk.squads[0].morale };
      }
      const zhang = fight('张辽', 92, '马谡', 4000, 5);
      const zhangControl = fight('张辽', 92, '马谡', 3999, 5);
      const wang = fight('王朗', 22, '诸葛亮', 3000, 0.1);
      const wangControl = fight('王朗', 22, '马谡', 3000, 0.1);
      const display = (entry, atkNames, defNames) => {
        _battleReports.push({ ...entry.report, node: '平原', atkNames, defNames, playerWasAttacker: true });
        showNextBattleReport();
        const rows = [...document.querySelectorAll('#battleModal .br-result-row')].map(row => row.textContent);
        closeBattleModal();
        return rows;
      };
      return { zhang, zhangControl, wang, wangControl,
        zhangRows: display(zhang, '张辽', '马谡'), wangRows: display(wang, '王朗', '诸葛亮') };
    });
    const { zhang, zhangControl, wang, wangControl, zhangRows, wangRows } = result;
    assert.equal(zhang.report.atkWins, true);
    assert.equal(zhangControl.report.atkWins, true);
    assert.equal(wang.report.atkWins, false);
    assert.equal(wangControl.report.atkWins, false);
    assert.ok(zhang.report.atkATK > zhangControl.report.atkATK, 'temporary morale still boosts combat ATK');
    assert.ok(zhangRows.some(row => row.includes('张辽「威风」')));
    assert.ok(wangRows.some(row => row.includes('王朗「经义」')));
    assert.ok(!zhangControl.report.skillLogs?.some(log => log.name === '威风'));
    assert.ok(!wangControl.report.skillLogs?.some(log => log.name === '经义'));
    assert.deepEqual({
      victory: [zhang.morale, zhangControl.morale],
      defeat: [wang.morale, wangControl.morale],
    }, { victory: [100, 100], defeat: [10, 10] });
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('Temporary morale: Zhang Liao victory cap, Wang Lang defeat floor and report rows passed');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
