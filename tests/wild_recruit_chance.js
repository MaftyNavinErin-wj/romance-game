'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function main() {
  const { browser, page } = await launchGame('wild_recruit_chance');
  try {
    const checks = await page.evaluate(() => {
      const faction = 'wei';
      const name = '孟达';
      return [[true, 0.90], [true, 0.92], [false, 0.90]].map(([inOffice, roll]) => {
        startAs(faction, '214');
        if (document.getElementById('tutOverlay')) closeTutorial();
        if (!G.wildPool.includes(name)) G.wildPool.push(name);
        if (!inOffice) delete G.genPost['陈群'];
        const office = G.genPost['陈群'] || null;
        const panel = document.getElementById('rightContent');
        G.selFac = faction;
        renderGenTab(panel);
        const button = panel.querySelector(`[onclick="recruitWild('${name}')"]`);
        const preview = button.parentElement.querySelector('b').textContent;
        const gold = G.factions[faction].res.gold;
        const random = Math.random;
        Math.random = () => roll;
        try {
          button.click();
        } finally {
          Math.random = random;
        }
        return {
          office, preview, roll, spent: gold - G.factions[faction].res.gold,
          recruited: hasFacGen(faction, name), stillWild: G.wildPool.includes(name),
        };
      });
    });
    console.log(JSON.stringify(checks));
    assert.deepEqual(checks.map(row => row.office), ['太常', '太常', null]);
    assert.deepEqual(checks.map(row => row.preview), ['92%', '92%', '87%']);
    assert.deepEqual(checks.map(row => row.recruited), [true, false, false]);
    assert.deepEqual(checks.map(row => row.stillWild), [false, true, true]);
    assert.ok(checks.every(row => row.spent === 1500));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
