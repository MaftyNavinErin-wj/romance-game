'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r8-battle-deng-ai');
  try {
    await setup(page, 'field');
    const results = await page.evaluate(() => {
      const skills = SKILL_REGISTRY.filter(skill => skill.gen === '邓艾');
      const conditions = skills.map(skill => skill.condition);
      function settle(terrain, enabled) {
        const { player, enemy } = window.battleAudit;
        const infantry = (unit, name) => ({
          ...unit, squads: [{ ...unit.squads[0], genName: name, type: 'heavy', troops: 5000, maxTroops: 5000 }],
        });
        const atk = infantry(player, '邓艾');
        const def = infantry(enemy, '马谡');
        G.units = [atk, def];
        Math.random = () => 0.5;
        if (!enabled) skills.forEach(skill => { skill.condition = () => false; });
        try {
          return resolveBattle([atk], [def], terrain);
        } finally {
          skills.forEach((skill, i) => { skill.condition = conditions[i]; });
        }
      }
      const pairs = ['mountain', 'hill', 'plain', 'forest'].map(terrain =>
        [terrain, settle(terrain, true), settle(terrain, false)]);
      _battleReports.push({ ...pairs[0][1], node: '山地', atkNames: '邓艾', defNames: '马谡', playerWasAttacker: true });
      showNextBattleReport();
      return pairs;
    });
    for (const [terrain, actual, control] of results) {
      const bonus = ['mountain', 'hill'].includes(terrain) ? 1.10 : 1;
      for (const stat of ['atkATK', 'atkDEF']) {
        assert.ok(Math.abs(actual[stat] - control[stat] * bonus) <= 1,
          `${terrain} ${stat}: got ${actual[stat]}, base ${control[stat]}, expected ×${bonus}`);
      }
      assert.deepEqual((actual.skillLogs ?? []).filter(log => log.name.startsWith('裹毡')).map(log => log.desc),
        bonus > 1 ? ['ATK+10%', 'DEF+10%'] : []);
      assert.equal(actual.defATK, control.defATK);
      assert.equal(actual.defDEF, control.defDEF);
      if (bonus > 1) {
        assert.ok(actual.atkLost < control.atkLost);
        assert.ok(actual.defLost > control.defLost);
      } else {
        assert.equal(actual.atkLost, control.atkLost);
        assert.equal(actual.defLost, control.defLost);
      }
    }
    const modal = page.locator('#battleModal');
    assert.equal(await modal.isVisible(), true);
    assert.match(await modal.innerText(), /邓艾「裹毡\(ATK\)」ATK\+10%/);
    assert.match(await modal.innerText(), /邓艾「裹毡\(DEF\)」DEF\+10%/);
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('Deng Ai: mountain/hill ATK and DEF, plain/forest controls and battle report passed');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
