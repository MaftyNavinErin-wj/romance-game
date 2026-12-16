'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r32-combat-description', async page => {
  const result = await page.evaluate(() => {
    const { field, army, stage, roll } = window.battleFixture;
    const pos = hexNeighbors(field.col, field.row)[0];
    const profile = (general, faction, skill) => {
      openGenProfile(general, faction);
      const row = [...document.querySelectorAll('.gpm-skill')].find(element =>
        element.querySelector('.gpm-skill-name')?.textContent.includes(skill));
      const description = row?.querySelector('.gpm-skill-desc')?.textContent.trim();
      closeGenProfile();
      return description;
    };
    const battle = (attacker, defender, terrain) => {
      stage(attacker, defender);
      roll(0.99, 0.5);
      return resolveBattle([attacker], [defender], terrain);
    };

    const ma = ['cavalry', 'xiliang', 'heavy'].map(type => {
      const attacker = army('shu', '马超', 3000, { type, pos });
      const defender = army('wei', '郝昭', 3000);
      const report = battle(attacker, defender, 'plain');
      return { type, attack: report.atkATK, log: report.skillLogs?.find(row => row.name === '锦马')?.desc ?? null };
    });
    const zhang = ['张郃', '郝昭'].map(general => {
      const [plain, forest] = ['plain', 'forest'].map(terrain => {
        const attacker = army('wei', general, 3000, { type: 'cavalry' });
        attacker.squads[0]._classChoice = 'warrior';
        const defender = army('shu', '马谡', 3000, { pos });
        return battle(attacker, defender, terrain).atkATK;
      });
      return { general, plain, forest, ratio: forest / plain };
    });

    return {
      ma: { description: profile('马超', 'shu', '锦马'), reports: ma },
      zhang: { description: profile('张郃', 'wei', '巧变'), reports: zhang },
    };
  });

  assert.match(result.ma.description, /骑兵.*ATK/);
  assert.match(result.zhang.description, /地形惩罚减半/);
  assert.match(result.ma.reports.find(row => row.type === 'cavalry').log, /ATK\+\d+%/);
  assert.equal(result.ma.reports.find(row => row.type === 'heavy').log, null);
  const [withSkill, control] = result.zhang.reports;
  assert.ok(control.ratio < withSkill.ratio && withSkill.ratio < 1);
  console.log(JSON.stringify(result));
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
