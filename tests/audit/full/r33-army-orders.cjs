'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r33-army-orders', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const camp = await page.evaluate(() => {
      const unit = G.units.find(candidate => candidate.fac !== G.playerFac);
      const { fac } = unit;
      const at = CITY_MAP[getBilletCities(fac)[0]];
      const res = G.factions[fac].res;
      const cost = getCampCost(fac);
      Object.assign(unit, { hq: at.q, hr: at.r, status: 'halt', mobilizingTurns: 0,
        campMobilizeTurns: 1, hexPath: [{ col: at.q, row: at.r }] });
      Object.assign(res, { gold: cost.gold, wood: cost.wood });
      const act = { leader: unit.squads[0].genName };
      const snapshot = () => [unit.status, unit.campMobilizeTurns, res.gold, res.wood, unit.hexPath.length];
      const mobilizing = [_execSetCamp(fac, act), snapshot()];
      unit.campMobilizeTurns = 0;
      res.gold--;
      const poor = [_execSetCamp(fac, act), snapshot()];
      res.gold++;
      res.wood--;
      const noWood = [_execSetCamp(fac, act), snapshot()];
      res.wood++;
      const success = [_execSetCamp(fac, act), snapshot()];
      const pack = [_execCancelSpecial(fac, act), snapshot()];
      const repeat = [_execCancelSpecial(fac, act), snapshot()];
      return { cost, mobilizing, poor, noWood, success, pack, repeat, duration: CAMP_MOBILIZE_TURNS };
    });
    const { gold, wood } = camp.cost;
    assert.deepEqual(camp.mobilizing, [false, ['halt', 1, gold, wood, 1]]);
    assert.deepEqual(camp.poor, [false, ['halt', 0, gold - 1, wood, 1]]);
    assert.deepEqual(camp.noWood, [false, ['halt', 0, gold, wood - 1, 1]]);
    assert.deepEqual(camp.success, [true, ['camp', 0, 0, 0, 0]]);
    assert.deepEqual(camp.pack, [true, ['camp', camp.duration, 0, 0, 0]]);
    assert.deepEqual(camp.repeat, [false, camp.pack[1]]);

    const target = await page.evaluate(() => {
      const unit = G.units.find(candidate => candidate.fac === G.playerFac);
      const name = unit.squads[0].genName;
      setRetainers(name, 10);
      G.selUnitId = unit.id;
      return { id: unit.id, name };
    });
    const disband = async accept => {
      const dialogPromise = page.waitForEvent('dialog');
      const evaluation = page.evaluate(id => disbandUnit(id), target.id);
      const dialog = await dialogPromise;
      const message = dialog.message();
      if (accept) await dialog.accept();
      else await dialog.dismiss();
      await evaluation;
      assert.ok(message.includes(target.name));
      return page.evaluate(({ id, name }) =>
        [G.units.some(unit => unit.id === id), G.selUnitId, getRetainers(name)], target);
    };
    assert.deepEqual(await disband(false), [true, target.id, 10]);
    assert.deepEqual(await disband(true), [false, null, 0]);
    consoleCollector.assertClean();
    console.log('PASS AI camp payment and packing guards, and player disband confirmation');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
