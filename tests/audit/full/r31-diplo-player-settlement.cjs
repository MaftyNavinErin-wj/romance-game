'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function main() {
  const { browser, page } = await launchGame('r31-diplo-player-settlement');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const button = action => page.locator(`button[onclick="${action}"]`);
  const tab = () => page.locator('.tab[onclick="switchTab(\'dip\')"]').click();
  try {
    page.setDefaultTimeout(5000);
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wu\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const stage = async ({ status = 'neutral', relation = 75, gold = 500, roll = 0, offices = [] } = {}) => {
      const activeOffices = await page.evaluate(({ status, relation, gold, roll, offices }) => {
        for (const pair of ['wu-wei', 'wei-wu']) G.diplo[pair] = { status, rel: relation };
        G.reputation.wu = 80;
        G.factions.wu.res.gold = gold;
        G.factions.wu._postBuffs = {};
        const ministers = ['鲁肃', '诸葛瑾'];
        ministers.forEach((name, index) => {
          delete G.genPost[name];
          if (offices.includes(name)) G.genPost[name] = ALL_POSTS[index].name;
        });
        Math.random = () => roll;
        return ministers.filter(name => hasFacGen('wu', name) && genHasOffice(name, 'wu'));
      }, { status, relation, gold, roll, offices });
      assert.deepEqual(activeOffices, offices);
      await tab();
    };
    const readWu = () => page.evaluate(() => ({
      gold: G.factions.wu.res.gold,
      pair: ['wu-wei', 'wei-wu'].map(key => {
        const d = G.diplo[key];
        return [d.status, d.rel, Boolean(d._actedThisTurn)];
      }),
    }));
    const expected = (gold, status, relation, acted = true) => ({
      gold, pair: [[status, relation, acted], [status, relation, false]],
    });

    // The monthly action guard also blocks replaying a detached button from a stale panel.
    for (const [offices, relation] of [[[], 55], [['鲁肃'], 58], [['鲁肃', '诸葛瑾'], 63]]) {
      await stage({ relation: 50, gold: 1500, offices });
      const gift = button("diploGift('wei',1)");
      const replay = await gift.elementHandle();
      await gift.click();
      const settled = expected(1000, 'neutral', relation);
      assert.deepEqual(await readWu(), settled, `gift with ${offices.join(', ') || 'no ministers'}`);
      await replay.evaluate(element => element.click());
      assert.deepEqual(await readWu(), settled);
      await replay.dispose();
    }

    const wei = page.locator('#rightContent .dip-item').filter({
      has: page.locator('[onclick*="showDiploBreakdown(event,\'wei\')"]'),
    });
    for (const [relation, gold, reason] of [[74, 500, '交情不够'], [75, 499, '金币不足']]) {
      await stage({ relation, gold });
      const blocked = wei.getByRole('button', { name: /^缔盟·/ });
      assert.equal(await blocked.isDisabled(), true);
      assert.equal(await blocked.locator('..').locator('.dip-tip').innerText(), reason);
      await page.evaluate(() => diploAlly('wei'));
      assert.deepEqual(await readWu(), expected(gold, 'neutral', relation, false));
    }
    const ally = button("diploAlly('wei')");
    for (const [offices, roll, status, relation] of [
      [[], 0.9999, 'neutral', 77],
      [['诸葛瑾'], 0.9999, 'neutral', 82],
      [['诸葛瑾'], 0, 'ally', 80],
    ]) {
      await stage({ gold: 1000, offices, roll });
      const replay = await ally.elementHandle();
      await ally.click();
      const settled = expected(500, status, relation);
      assert.deepEqual(await readWu(), settled);
      await replay.evaluate(element => element.click());
      assert.deepEqual(await readWu(), settled);
      await replay.dispose();
    }

    for (const [offices, relation] of [[[], 23], [['诸葛瑾'], 28]]) {
      await stage({ status: 'enemy', relation: 20, gold: 2000, roll: 0.9999, offices });
      const armistice = button("diploArmistice('wei')");
      const replay = await armistice.elementHandle();
      await armistice.click();
      const settled = expected(1700, 'enemy', relation);
      assert.deepEqual(await readWu(), settled);
      await replay.evaluate(element => element.click());
      assert.deepEqual(await readWu(), settled);
      await replay.dispose();
    }

    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await start214ShuViaClicks(page);
    for (const appointed of [false, true]) {
      const base = await page.evaluate(appointed => {
        for (const pair of ['shu-wu', 'wu-shu']) G.diplo[pair] = { status: 'neutral', rel: 75 };
        G.reputation.shu = 80;
        G.factions.shu.res.gold = 500;
        delete G.genPost['邓芝'];
        if (appointed) G.genPost['邓芝'] = ALL_POSTS[0].name;
        const base = peaceWillingness('wu', 'shu') * 0.6;
        Math.random = () => base + 0.025;
        return { base, onRoster: hasFacGen('shu', '邓芝'), inOffice: genHasOffice('邓芝', 'shu') };
      }, appointed);
      assert.equal(base.onRoster, true);
      assert.equal(base.inOffice, appointed);
      await tab();
      await button("diploAlly('wu')").click();
      const result = await page.evaluate(() => ({
        gold: G.factions.shu.res.gold,
        pair: ['shu-wu', 'wu-shu'].map(key => [G.diplo[key].status, G.diplo[key].rel]),
      }));
      assert.deepEqual(result, {
        gold: 0,
        pair: appointed ? [['ally', 75], ['ally', 75]] : [['neutral', 77], ['neutral', 77]],
      });
    }
    assert.deepEqual(errors, []);
    console.log('PASS player diplomacy gift, armistice, alliance thresholds, office bonuses and stale button replays');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
