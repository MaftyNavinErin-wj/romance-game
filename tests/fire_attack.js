'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function startWei(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });
}

async function openFireConfirm(page, kind, gold, wood, researched = false) {
  await page.evaluate(({ kind, gold, wood, researched }) => {
    if (researched) {
      const researcher = G.generals.wei.find(g =>
        !G.units.some(u => u.squads.some(sq => sq.genName === g.name)) &&
        !Object.values(G.cities).some(c => c.prefect === g.name));
      const faction = G.factions.wei;
      faction._tech.researched.add('mil10');
      Object.assign(faction.res, { gold: 1400, wood: 800 });
      if (!startTechResearch('wei', 'mil11', researcher.name)) throw new Error('Failed to start mil11');
      faction._tech.current.turnsLeft = 1;
      processTechResearch();
    }
    Object.assign(G.factions.wei.res, { gold, wood });
    const player = G.units.find(u => u.fac === 'wei');
    const enemy = G.units.find(u => u.fac === 'shu');
    const confirm = { playerSide: [player], enemySide: [enemy], nodeLabel: '火攻测试', playerIsAttacker: true };
    if (kind === 'ambush') {
      Object.assign(confirm, { ambushBattle: true, ambushTerrain: 'forest' });
    } else if (kind === 'camp') {
      const forest = Object.keys(HEX_TERRAIN).find(key => HEX_TERRAIN[key] === 'forest');
      [player.hq, player.hr] = forest.split(',').map(Number);
      Object.assign(confirm, { campBattle: true, campRole: 'attacker' });
    } else {
      const water = Object.keys(HEX_TERRAIN)
        .map(key => key.split(',').map(Number)).find(([q, r]) => isWaterHex(q, r));
      [player.hq, player.hr] = water;
      [enemy.hq, enemy.hr] = water;
    }
    _pendingBattleConfirms.push(confirm);
    _showNextBattleConfirm();
  }, { kind, gold, wood, researched });
  await page.locator('#battleConfirmModal').waitFor();
  const check = page.locator(kind === 'naval' ? '#bcNavalFireCheck' : '#bcFireCheck');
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
    for (const kind of ['ambush', 'camp', 'naval']) {
      await startWei(page);
      const { check, text } = await openFireConfirm(page, kind, 210, 140, true);
      console.log(kind, 'mil11', text);
      assert.equal(await check.isEnabled(), true);
      assert.match(text, /210.*140/);
      await check.check();
      // 让火攻落空并让水战守军迎战，同样应结算火攻消耗。
      await page.evaluate(() => { Math.random = () => 0.99; });
      await page.locator('#bcBtnFight').click();
      const actual = await page.evaluate(() => {
        const { gold, wood } = G.factions.wei.res;
        return { gold, wood, fireFailed: _battleReports.at(-1)?.fireResult?.success === false };
      });
      console.log(kind, 'settled', actual);
      assert.deepEqual(actual, { gold: 0, wood: 0, fireFailed: true });
      await page.reload({ waitUntil: 'domcontentloaded' });
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
