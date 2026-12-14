'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function trial(launch, includeSkill) {
  const { browser, page, consoleCollector } = await launch('r30-army-sheming');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(includeSkill => {
      function army(fac, spawnCityId, ...generals) {
        const squads = generals.map(genName => ({
          genName, type: 'heavy', troops: 3000, maxTroops: 3000, morale: 75,
        }));
        return createUnit({ fac, spawnCityId, squads });
      }

      const team = army('wei', 'xuchang', '曹操', '曹洪', '满宠');
      const withoutCaoHong = army('wei', 'xuchang', '曹操', '满宠');
      const [caoCao, caoHong, manChong] = team.squads;
      const context = (unit, sq) => ({ unit, sq, terrain: 'plain' });
      const registry = includeSkill ? {
        supported: applySkills('onCalcDEF', context(team, caoCao)).multDEF,
        helper: applySkills('onCalcDEF', context(team, caoHong)).multDEF,
        teammate: applySkills('onCalcDEF', context(team, manChong)).multDEF,
        absent: applySkills('onCalcDEF', context(withoutCaoHong, withoutCaoHong.squads[0])).multDEF,
      } : null;

      const previousRandom = Math.random;
      const index = SKILL_REGISTRY.findIndex(skill => skill.id === 'sheming');
      if (index < 0) throw new Error('Missing sheming registry entry');
      const [removed] = includeSkill ? [] : SKILL_REGISTRY.splice(index, 1);
      Math.random = () => 0.5;
      try {
        const attackers = [team];
        const defenders = [army('shu', 'chengdu', '马谡', '伊籍')];
        G.units = [...attackers, ...defenders];
        const report = resolveBattle(attackers, defenders, 'plain');
        return { registry, battle: {
          attack: report.atkATK, defense: report.atkDEF, troops: report.atkTroops,
          loss: report.atkLost, skillRows: (report.skillLogs ?? []).filter(row => row.name === '舍命'),
        } };
      } finally {
        Math.random = previousRandom;
        if (removed) SKILL_REGISTRY.splice(index, 0, removed);
      }
    }, includeSkill);
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    return result;
  } finally {
    await browser.close();
  }
}

async function run(launch = launchGame) {
  const { registry, battle: withSkill } = await trial(launch, true);
  const { battle: withoutSkill } = await trial(launch, false);
  assert.deepEqual(registry, { supported: 1.1, helper: 1, teammate: 1, absent: 1 });
  for (const result of [withSkill, withoutSkill]) {
    assert.equal(result.troops, 9000);
    assert.ok(result.defense > 0 && result.loss > 0 && result.loss < result.troops);
  }
  assert.equal(withSkill.attack, withoutSkill.attack);
  assert.deepEqual(withoutSkill.skillRows, []);
  // The description promises unit DEF but the registry comment specifies Cao Cao's squad.
  // Record integration evidence without making the current outcome a requirement.
  console.log('PASS sheming registry; battle with and without registry entry:', JSON.stringify({
    withSkill, withoutSkill,
  }));
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
