'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function startWei(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });
}

async function openFireConfirm(page, kind, gold, wood, researched = false, playerIsAttacker = true) {
  await page.evaluate(({ kind, gold, wood, researched, playerIsAttacker }) => {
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
    const confirm = { playerSide: [player], enemySide: [enemy], nodeLabel: '火攻测试', playerIsAttacker };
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
  }, { kind, gold, wood, researched, playerIsAttacker });
  await page.locator('#battleConfirmModal').waitFor();
  const check = page.locator(kind === 'naval' ? '#bcNavalFireCheck' : '#bcFireCheck');
  return { check, text: await check.count() ? await check.locator('..').textContent() : null };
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
        const fire = _battleReports.at(-1)?.fireResult;
        return { gold, wood, success: fire?.success, rate: fire?.rate };
      });
      console.log(kind, 'settled', actual);
      assert.deepEqual([actual.gold, actual.wood, actual.success], [0, 0, false]);
      if (kind === 'naval') {
        assert.match(text, /成功率 52%/);
        assert.equal(actual.rate, 52);
      }
      await page.reload({ waitUntil: 'domcontentloaded' });
    }
    await startWei(page);
    await page.evaluate(() => Object.assign(G.factions.shu.res, { gold: 300, wood: 200 }));
    const defense = await openFireConfirm(page, 'naval', 300, 200, false, false);
    const shownToDefender = await defense.check.count();
    assert.match(await page.locator('#bcLocation').textContent(), /水战/);
    await page.evaluate(() => {
      const staleCheckbox = document.querySelector('#bcNavalFireCheck') || document.createElement('input');
      staleCheckbox.type = 'checkbox';
      staleCheckbox.id = 'bcNavalFireCheck';
      staleCheckbox.checked = true;
      document.getElementById('battleConfirmModal').append(staleCheckbox);
      Math.random = () => 0.99;
    });
    await page.locator('#bcBtnFight').click();
    const settled = await page.evaluate(() => {
      const report = _battleReports.at(-1);
      const resourcePair = fid => [G.factions[fid].res.gold, G.factions[fid].res.wood];
      return {
        attacker: report?.atkFac,
        defender: report?.defFac,
        isNaval: report?.isNaval,
        fireResult: report?.fireResult ?? null,
        wei: resourcePair('wei'),
        shu: resourcePair('shu'),
      };
    });
    console.log('naval defense', { shownToDefender, ...settled });
    assert.equal(shownToDefender, 0);
    assert.deepEqual(settled, {
      attacker: 'shu', defender: 'wei', isNaval: true, fireResult: null,
      wei: [300, 200], shu: [300, 200],
    });
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
