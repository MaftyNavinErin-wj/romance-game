'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function startWei(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });
}

async function openFireConfirm(page, kind, gold, wood) {
  await page.evaluate(({ kind, gold, wood }) => {
    Object.assign(G.factions.wei.res, { gold, wood });
    const player = G.units.find(u => u.fac === 'wei');
    const enemy = G.units.find(u => u.fac === 'shu');
    const confirm = { playerSide: [player], enemySide: [enemy], nodeLabel: '火攻测试', playerIsAttacker: true };
    if (kind === 'ambush') {
      Object.assign(confirm, { ambushBattle: true, ambushTerrain: 'forest' });
    } else {
      const forest = Object.keys(HEX_TERRAIN).find(key => HEX_TERRAIN[key] === 'forest');
      [player.hq, player.hr] = forest.split(',').map(Number);
      Object.assign(confirm, { campBattle: true, campRole: 'attacker' });
    }
    _pendingBattleConfirms.push(confirm);
    _showNextBattleConfirm();
  }, { kind, gold, wood });
  await page.locator('#battleConfirmModal').waitFor();
  const check = page.locator('#bcFireCheck');
  return { check, text: await check.locator('..').textContent() };
}

async function main() {
  const { browser, page } = await launchGame('fire_attack');
  try {
    for (const kind of ['ambush', 'camp']) {
      for (const gold of [300, 299]) {
        await startWei(page);
        const { check, text } = await openFireConfirm(page, kind, gold, 200);
        console.log(kind, gold, text);
        assert.equal(await check.isEnabled(), gold === 300);
        assert.match(text, gold === 300 ? /金300 木200/ : /需金300\/木200/);
        assert.doesNotMatch(text, /粮|undefined/);
        await page.reload({ waitUntil: 'domcontentloaded' });
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
