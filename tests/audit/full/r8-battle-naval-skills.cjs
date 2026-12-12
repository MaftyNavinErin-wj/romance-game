'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r8-battle-naval-skills');
  try {
    await setup(page, 'naval');
    const { land, naval, control, remaining } = await page.evaluate(() => {
      const disabled = new Set(['hubu_def', 'jiameng_atk', 'jiameng_def']);
      function settle(water) {
        const { player, enemy } = window.battleAudit;
        const army = (unit, name, type, status) => ({
          ...unit, status,
          squads: [{ ...unit.squads[0], genName: name, type, troops: 5000, maxTroops: 5000 }],
        });
        const atk = army(player, '夏侯渊', 'cavalry', 'halt');
        const def = army(enemy, '霍峻', 'archer', 'garrison');
        G.units = [atk, def];
        Math.random = () => 0.5;
        const report = water ? resolveNavalBattle([atk], [def], false) : resolveBattle([atk], [def], 'plain');
        return { report, types: [atk, def].flatMap(unit => unit.squads.map(squad => squad.type)),
          temporary: [atk, def].some(unit => Object.hasOwn(unit, '_isDefenderThisBattle') ||
            Object.hasOwn(unit, '_isNavalBattle') || unit.squads.some(squad => Object.hasOwn(squad, '_navalApt'))) };
      }
      const land = settle(false);
      const { report: naval, ...remaining } = settle(true);
      const skills = SKILL_REGISTRY.filter(skill => disabled.has(skill.id));
      const conditions = skills.map(skill => skill.condition);
      let control;
      try {
        skills.forEach(skill => { skill.condition = () => false; });
        control = settle(true).report;
      } finally {
        skills.forEach((skill, i) => { skill.condition = conditions[i]; });
      }
      _battleReports.push({ ...naval, node: '水域', atkNames: '夏侯渊', defNames: '霍峻', playerWasAttacker: true });
      showNextBattleReport();
      return { land: land.report, naval, control, remaining };
    });
    const relevant = report => (report.skillLogs ?? []).filter(log => /^(虎步|葭萌)/.test(log.name))
      .map(log => log.desc);
    assert.deepEqual(relevant(land), ['DEF-10%', 'ATK+5%', 'DEF+5%']);
    assert.equal(naval.isNaval, true);
    assert.deepEqual(remaining, { types: ['cavalry', 'archer'], temporary: false });
    for (const stat of ['atkATK', 'atkDEF', 'defATK', 'defDEF', 'atkLost', 'defLost']) {
      assert.equal(naval[stat], control[stat], stat);
    }
    assert.deepEqual(relevant(naval), []);
    const modal = page.locator('#battleModal');
    assert.equal(await modal.isVisible(), true);
    assert.doesNotMatch(await modal.innerText(), /虎步|葭萌/);
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('Naval skills: blocked ATK/DEF effects and report rows absent, land control and cleanup passed');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
