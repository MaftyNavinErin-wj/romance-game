'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function checkRecruitment(page, scenario, player, faction, name, roll) {
  const rows = await page.evaluate(({ scenario, player, faction, name, roll }) => {
    return [[false, roll], [true, roll], [true, 0.92]].map(([researched, fixedRoll]) => {
      startAs(player, scenario);
      if (document.getElementById('tutOverlay')) closeTutorial();
      if (!G.wildPool.includes(name)) G.wildPool.push(name);
      if (scenario === '214') delete G.genPost['陈群'];
      const tech = G.factions[faction]._tech;
      if (researched) tech.researched.add('pol8');
      else tech.researched.delete('pol8');
      delete _techEffectCache[faction];
      const { rate } = getWildRecruitChance(name, faction);
      let preview = null;
      let button = null;
      if (player === faction) {
        G.selFac = faction;
        const panel = document.getElementById('rightContent');
        renderGenTab(panel);
        button = panel.querySelector(`[onclick="recruitWild('${name}')"]`);
        preview = button.parentElement.querySelector('b').textContent;
      }
      const gold = G.factions[faction].res.gold;
      const random = Math.random;
      Math.random = () => fixedRoll;
      try {
        if (button) button.click();
        else _execRecruitWild(faction, { general: name });
      } finally {
        Math.random = random;
      }
      return {
        researched, roll: fixedRoll, rate, preview, spent: gold - G.factions[faction].res.gold,
        recruited: hasFacGen(faction, name), stillWild: G.wildPool.includes(name),
      };
    });
  }, { scenario, player, faction, name, roll });
  console.log(scenario, faction, name, JSON.stringify(rows));
  return rows;
}

async function main() {
  const { browser, page } = await launchGame('wild_recruit_technology');
  try {
    const player = await checkRecruitment(page, '190', 'caocao', 'caocao', '张邈', 0.8716);
    const ai = await checkRecruitment(page, '214', 'shu', 'wei', '孟达', 0.90);
    for (const rows of [player, ai]) {
      assert.deepEqual(rows.map(row => row.recruited), [false, true, false]);
      assert.deepEqual(rows.map(row => row.stillWild), [true, false, true]);
      assert.ok(rows.every(row => row.spent === 1500));
      assert.ok(rows[0].rate < rows[0].roll);
      assert.equal(rows[1].rate, 0.92);
      assert.equal(rows[2].rate, 0.92);
    }
    assert.deepEqual(player.map(row => row.preview), ['82%', '92%', '92%']);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
