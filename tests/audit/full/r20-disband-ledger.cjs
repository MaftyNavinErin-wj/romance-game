'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r20-disband-ledger');
  try {
    await start214ShuDirect(page);
    const fixture = await page.evaluate(() => {
      const makeArmy = (fac, city, genName) => createUnit({ fac, spawnCityId: city, squads: [
        { genName, type: 'light', troops: 1001, maxTroops: 1001, morale: 75 },
      ] });
      const player = makeArmy('shu', 'chengdu', '赵云');
      const enemy = makeArmy('wei', 'xuchang', '曹仁');
      G.units = [player, enemy];
      setRetainers('赵云', 123, 'light');
      setRetainers('曹仁', 234, 'light');
      G.selUnitId = player.id;
      window.disbandAudit = { player, enemy };
      window.disbandSnapshot = () => ({
        player: G.units.includes(player), enemy: G.units.includes(enemy), selection: G.selUnitId,
        city: G.cities.xuchang.pop, playerCity: G.cities.chengdu.pop,
        retains: ['赵云', '曹仁'].map(getRetainers),
      });
      disbandUnit('missing');
      disbandUnit(enemy.id);
      return { id: player.id, initial: disbandSnapshot() };
    });
    assert.deepEqual(fixture.initial.retains, [123, 234]);
    assert.equal(fixture.initial.selection, fixture.id);
    const decline = page.waitForEvent('dialog').then(async dialog => {
      assert.match(dialog.message(), /100/);
      await dialog.dismiss();
    });
    await Promise.all([decline, page.evaluate(id => disbandUnit(id), fixture.id)]);
    assert.deepEqual(await page.evaluate(() => disbandSnapshot()), fixture.initial);

    const accept = page.waitForEvent('dialog').then(dialog => dialog.accept());
    await Promise.all([accept, page.evaluate(id => disbandUnit(id), fixture.id)]);
    const afterPlayer = await page.evaluate(() => disbandSnapshot());
    assert.deepEqual(afterPlayer, { ...fixture.initial, player: false, selection: null, retains: [0, 234] });

    const ai = await page.evaluate(() => {
      const { enemy } = window.disbandAudit;
      const original = [enemy.hq, enemy.hr];
      const city = CITY_MAP.chengdu;
      const [[offCity]] = Object.entries(HEX_TERRAIN).filter(([key, terrain]) => !HEX_CITY[key] && terrain === 'forest');
      const [col, row] = offCity.split(',').map(Number);
      const order = leader => _execOneAction('wei', { type: 'disband', leader });
      const missing = order('missing');
      Object.assign(enemy, { hq: col, hr: row });
      const wild = order('曹仁');
      Object.assign(enemy, { hq: city.q, hr: city.r });
      const foreign = order('曹仁');
      const before = disbandSnapshot();
      [enemy.hq, enemy.hr] = original;
      const disbanded = order('曹仁');
      return { missing, wild, foreign, before, disbanded, after: disbandSnapshot() };
    });
    assert.deepEqual([ai.missing, ai.wild, ai.foreign, ai.disbanded], [false, false, false, true]);
    assert.deepEqual(ai.before, afterPlayer);
    assert.deepEqual(ai.after, { ...afterPlayer, enemy: false, city: afterPlayer.city + 600, retains: [0, 0] });
    console.log('PASS player confirmation and AI disband preserve officer and population ledgers');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });