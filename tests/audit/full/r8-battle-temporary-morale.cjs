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
      const zhangRows = display(zhang, '张辽', '马谡');
      const wangRows = display(wang, '王朗', '诸葛亮');

      const originalCity = structuredClone(G.cities.shangyong);
      const cityPosition = CITY_MAP.shangyong;
      const neighbor = hexNeighbors(cityPosition.q, cityPosition.r).find(hex => !isWaterHex(hex.col, hex.row));
      const hasGen = hasGenInUnits;
      const calcSquadATK = squadATK;
      function siege(enabled) {
        const city = G.cities.shangyong = { ...structuredClone(originalCity), garrison: 50, morale: 10, siegeDecay: 1 };
        const attacker = { ...player, hq: neighbor.col, hr: neighbor.row, status: 'siege', siegeTarget: city.id,
          squads: [{ ...player.squads[0], genName: '乐进', type: 'siege', morale: 92, troops: 14000, maxTroops: 14000 }] };
        G.units = [attacker];
        G.genRetainers = { ...retainers };
        let combatMorale;
        squadATK = (squad, ...args) => {
          if (squad === attacker.squads[0]) combatMorale = squad.morale;
          return calcSquadATK(squad, ...args);
        };
        if (!enabled) hasGenInUnits = (name, ...args) => name !== '乐进' && hasGen(name, ...args);
        try {
          const report = resolveSiegeBattle([attacker], [], city, city.name);
          return { report, combatMorale, morale: attacker.squads[0].morale, owner: city.fac };
        } finally {
          squadATK = calcSquadATK;
          hasGenInUnits = hasGen;
        }
      }
      return { zhang, zhangControl, wang, wangControl, zhangRows, wangRows, lejin: siege(true), lejinControl: siege(false) };
    });
    const { zhang, zhangControl, wang, wangControl, zhangRows, wangRows, lejin, lejinControl } = result;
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
    for (const entry of [lejin, lejinControl]) {
      assert.equal(entry.report.atkWins, true);
      assert.equal(entry.owner, 'wei');
      assert.equal(entry.morale, 100);
    }
    assert.deepEqual([lejin.combatMorale, lejinControl.combatMorale], [100, 92]);
    assert.equal(lejin.report.skillLogs.find(log => log.name === '先登')?.desc, '攻城士气+18');
    assert.ok(!lejinControl.report.skillLogs?.some(log => log.name === '先登'));
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('Temporary morale: Zhang Liao victory cap, Wang Lang defeat floor, and Le Jin siege victory passed');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
