'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-reinforce-budget');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const city = G.cities.chengdu;
      const fac = G.factions.shu;
      const army = (genName, troops, cap, muster = {}) => createUnit({
        fac: 'shu', spawnCityId: city.id, squads: [
          { genName, type: 'light', troops, maxTroops: cap, morale: 75, ...muster },
        ],
      });
      const full = army('黄忠', 1000, 1000);
      const first = army('赵云', 900, 1000, { _musterTarget: 1000, _mustered: 910 });
      const second = army('关羽', 500, 1000);
      const inactive = army('张飞', 0, 1000, { _musterTarget: 1000, _mustered: 0 });
      const field = army('严颜', 500, 1000);
      Object.assign(field, { hq: CITY_MAP.xuchang.q, hr: CITY_MAP.xuchang.r, status: 'halt' });
      G.units = [full, field, first, second, inactive];
      for (const unit of G.units) setRetainers(unit.squads[0].genName, 0);
      city.storage = Math.max(100000, city.storage);
      fac._salaryDebt = 0.75;
      fac.res.gold = 1;
      const shortages = () => G.units.map(getUnitTroops);
      const current = () => [fac.res.gold, shortages()];
      const debtPreview = getReinforcementPreview(first).squads[0].recover;
      processReinforcement();
      const blocked = current();
      fac._salaryDebt = 0;
      const previewFirst = getReinforcementPreview(first).squads[0];
      const previewSecond = getReinforcementPreview(second).squads[0];
      const previewField = getReinforcementPreview(field);
      const previewEmpty = getReinforcementPreview(inactive).squads[0];
      processReinforcement();
      return { debtPreview, blocked, previewFirst, previewSecond, previewField, previewEmpty, after: current(),
        muster: [first.squads[0]._mustered, first.squads[0]._musterTarget],
        invalidTraining: getRetainers('张飞'), fieldTraining: getRetainers('严颜') };
    });
    assert.equal(result.debtPreview, 0);
    assert.deepEqual(result.blocked, [1, [1000, 500, 900, 500, 0]]);
    assert.deepEqual([result.previewFirst.cap, result.previewFirst.recover, result.previewFirst.goldCost], [910, 10, 0.5]);
    assert.deepEqual([result.previewSecond.recover, result.previewSecond.goldCost], [10, 0.5]);
    assert.equal(result.previewField, null);
    assert.equal(result.previewEmpty.recover, 0);
    assert.deepEqual(result.after, [0, [1000, 500, 910, 510, 0]]);
    assert.deepEqual(result.muster, [910, 1000]);
    assert.equal(result.invalidTraining, 0);
    assert.equal(result.fieldTraining, 0);
    console.log('PASS reinforcement preview and settlement share gold and respect debt and muster limits');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });