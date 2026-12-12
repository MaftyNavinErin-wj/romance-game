'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r11-schemes-envoy');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    page.setDefaultTimeout(6000);
    await start214ShuViaClicks(page);
    const tab = () => page.locator('.tab[onclick="switchTab(\'scheme\')"]').click();
    const envoy = page.locator('button[onclick="stratEnvoy(\'wu\')"]');
    const wolf = page.locator('button[onclick^="stratDriveWolf("]');
    const stageEnvoy = (status, rel, gold, roll, active = false) => page.evaluate(args => {
      const { status, rel, gold, roll, active } = args;
      for (const key of ['shu-wu', 'wu-shu']) G.diplo[key] = { status, rel };
      G.factions.shu.res.gold = gold;
      G._factionSchemeCount = {};
      G.strategyCD.shu.envoy = 0;
      const city = CITIES_DEF.find(def => def.isCapital && G.cities[def.id]?.fac === 'wu');
      G._pendingEnvoyIntel = [];
      G.scoutReveals = active ? [{ fid: 'shu', cityId: city.id, expiresAt: G.turn + 1 }] : [];
      delete G.fogSnap.shu[city.id];
      Math.random = () => roll;
      return { cityId: city.id, turn: G.turn };
    }, { status, rel, gold, roll, active });
    const readEnvoy = cityId => page.evaluate(id => ({
      relations: ['shu-wu', 'wu-shu'].map(k => G.diplo[k].rel),
      gold: G.factions.shu.res.gold, cd: G.strategyCD.shu.envoy, uses: G._factionSchemeCount.shu ?? 0,
      reveals: G.scoutReveals, intel: G._pendingEnvoyIntel, fog: G.fogSnap.shu[id] ?? null,
    }), cityId);

    for (const [status, rel, gold] of [['enemy', 20, 600], ['neutral', 19, 600], ['neutral', 20, 599]]) {
      const { cityId } = await stageEnvoy(status, rel, gold, 0);
      await tab();
      if (status === 'enemy') assert.equal(await envoy.count(), 0);
      else if (rel === 19) {
        assert.equal(await envoy.count(), 0);
        await page.locator('#rightContent button[disabled][title="友好度不足20"]').filter({ hasText: /^通使/ }).waitFor();
      } else if (gold < 600) {
        await page.locator('#rightContent button[disabled][title="金币不足（需600）"]').filter({ hasText: /^通使/ }).first().waitFor();
      }
      const before = await readEnvoy(cityId);
      await page.evaluate(() => stratEnvoy('wu'));
      assert.deepEqual(await readEnvoy(cityId), before);
      console.log('PASS envoy guard', JSON.stringify({ status, rel, gold, before }));
    }

    const { cityId, turn } = await stageEnvoy('neutral', 20, 600, 0.9999);
    await tab();
    await envoy.click();
    const failedEnvoy = await readEnvoy(cityId);
    assert.deepEqual(failedEnvoy, { relations: [15, 15], gold: 300, cd: 8, uses: 1, reveals: [], intel: [], fog: null });
    await page.evaluate(() => stratEnvoy('wu'));
    assert.deepEqual(await readEnvoy(cityId), failedEnvoy);

    for (const active of [false, true]) {
      await stageEnvoy('neutral', 20, 600, 0, active);
      await tab();
      // Use independent outcome and relation rolls to test the upper gain of 12.
      await page.evaluate(() => {
        let calls = 0;
        Math.random = () => calls++ === 0 ? 0 : 0.9999;
      });
      await envoy.click();
      const report = await readEnvoy(cityId);
      assert.deepEqual(report, {
        relations: [32, 32], gold: 0, cd: 8, uses: 1,
        reveals: [{ fid: 'shu', cityId, expiresAt: turn + (active ? 1 : 4) }],
        intel: [{ targetFid: 'wu', turn }], fog: { fac: 'wu', turn },
      });
      await page.evaluate(() => tickStrategyCDs());
      assert.deepEqual(await readEnvoy(cityId), { ...report, cd: 7 });
      console.log('PASS envoy relation, cost, cooldown, intelligence, capital reveal', JSON.stringify({ active, report }));
    }

    const stageWolf = (status, gold, roll) => page.evaluate(({ status, gold, roll }) => {
      G.diplo['wei-wu'] = { status, rel: 50, _brokenAllyTurn: G.turn - 6, _peaceTurn: G.turn - 3 };
      G.diplo['wu-wei'] = { status, rel: 49 };
      G.diplo['wei-shu'] = { status: 'neutral', rel: 55 };
      G.diplo['shu-wei'] = { status: 'neutral', rel: 52 };
      G.diplo['shu-wu'] = { status: 'neutral', rel: 50 };
      G.diplo['wu-shu'] = { status: 'neutral', rel: 50 };
      G.reputation.wei = 90;
      G.strategyCD.shu.driveWolf = 0;
      G._factionSchemeCount = {};
      G.factions.shu.res.gold = gold;
      delete G._diploCD_wei_wu;
      delete G._diploCD_wu_wei;
      Math.random = () => roll;
    }, { status, gold, roll });
    const readWolf = () => page.evaluate(() => ({
      turn: G.turn, gold: G.factions.shu.res.gold, cd: G.strategyCD.shu.driveWolf,
      uses: G._factionSchemeCount.shu ?? 0, rep: G.reputation.wei,
      relations: ['wei-wu', 'wu-wei', 'wei-shu', 'shu-wei'].map(k => {
        const d = G.diplo[k];
        return [d.status, d.rel, d._warDeclaredTurn ?? null, Boolean(d._betrayal)];
      }),
      warCD: [G._diploCD_wei_wu ?? null, G._diploCD_wu_wei ?? null],
    }));
    const sendWolf = async (second = 'wu') => {
      await page.locator('#strat-a').selectOption('wei');
      await page.locator('#strat-b').selectOption(second);
      await wolf.click();
    };

    await stageWolf('neutral', 1499, 0);
    await tab();
    assert.equal(await page.locator('#rightContent button[disabled]').filter({ hasText: /^驱虎吞狼/ }).isDisabled(), true);
    const poor = await readWolf();
    await page.evaluate(() => stratDriveWolf('wei', 'wu'));
    assert.deepEqual(await readWolf(), poor);

    await stageWolf('neutral', 1500, 0.9999);
    await tab();
    const beforeWolf = await readWolf();
    await sendWolf('wei');
    assert.deepEqual(await readWolf(), beforeWolf);
    await sendWolf();
    const failedWolf = await readWolf();
    assert.deepEqual(failedWolf, { ...beforeWolf, gold: 750, cd: 12, uses: 1 });
    await page.evaluate(() => stratDriveWolf('wei', 'wu'));
    assert.deepEqual(await readWolf(), failedWolf);

    await stageWolf('enemy', 1500, 0);
    await tab();
    const alreadyAtWar = await readWolf();
    await sendWolf();
    assert.deepEqual(await readWolf(), { ...alreadyAtWar, gold: 0, cd: 12, uses: 1 });

    await stageWolf('neutral', 1500, 0);
    await tab();
    await sendWolf();
    const war = await readWolf();
    // Cao Cao halves the 20-point betrayal and 15-point relapse penalties.
    // An unclaimed declaration then costs another 12 reputation.
    assert.deepEqual(war, {
      ...beforeWolf, gold: 0, cd: 12, uses: 1, rep: 61,
      relations: [['enemy', 35, war.turn, true], ['enemy', 34, war.turn, true],
        ['neutral', 55, null, false], ['neutral', 52, null, false]],
      warCD: [15, 15],
    });
    assert.deepEqual(errors, []);
    console.log('PASS drive wolf same target, failed roll, already at war, timed penalties, instigator relation', JSON.stringify({ failedWolf, war }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
