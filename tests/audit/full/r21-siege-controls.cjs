'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-siege-controls');
  try {
    await start214ShuDirect(page);
    const setup = await page.evaluate(() => {
      const city = G.cities.xuchang;
      const c = CITY_MAP[city.id];
      const fields = hexNeighbors(c.q, c.r).filter(({ col, row }) =>
        !isWaterHex(col, row) && !HEX_CITY[hkey(col, row)] && getHexMoveCost(col, row, 'heavy') < 999);
      G.diplo['wei-shu'] = { status: 'enemy' };
      G.diplo['shu-wei'] = { status: 'enemy' };
      const army = (fac, genName, status, point) => Object.assign(createUnit({ fac, spawnCityId: city.id, squads: [
        { genName, type: 'heavy', troops: 1000, maxTroops: 1000, morale: 75 },
      ] }), { status, hq: point.col, hr: point.row });
      const siege = army('shu', '赵云', 'siege', fields[0]);
      const support = army('shu', '关羽', 'halt', fields[1]);
      const marching = army('shu', '张飞', 'march', fields[2]);
      const guard = army('wei', '曹仁', 'garrison', { col: c.q, row: c.r });
      const outside = army('wei', '满宠', 'halt', fields[3]);
      Object.assign(siege, { siegeTarget: city.id, _siegeTurnCount: 2 });
      G.units = [siege, support, marching, guard, outside];
      const rejected = () => [_currentBattleConfirm === null, _pendingBattleConfirms.length, siege._siegeTurnCount];
      launchSiegeAttack('missing');
      launchSiegeAttack(support.id);
      const ordinary = rejected();
      siege.siegeTarget = 'missing';
      launchSiegeAttack(siege.id);
      const missingTarget = rejected();
      siege.siegeTarget = 'chengdu';
      launchSiegeAttack(siege.id);
      const friendlyTarget = rejected();
      sortieFromCity('missing');
      sortieFromCity('chengdu');
      sortieFromCity('xuchang');
      cancelSiege('missing');
      const withoutSortie = rejected();
      siege.siegeTarget = city.id;
      G.selUnitId = siege.id;
      G.activeTab = 'mil';
      updateTabs();
      updateFog(G.playerFac);
      renderAll();
      window.siegeControlFixture = siege;
      return { siege: siege.id, support: support.id, defender: guard.id, ordinary, missingTarget, friendlyTarget, withoutSortie };
    });
    for (const field of ['ordinary', 'missingTarget', 'friendlyTarget', 'withoutSortie']) {
      assert.deepEqual(setup[field], [true, 0, 2], field);
    }
    const button = page.locator(`button[onclick="launchSiegeAttack('${setup.siege}')"]`);
    await button.click();
    const confirmation = await page.evaluate(() => {
      const next = _currentBattleConfirm;
      return { attacker: next?.playerIsAttacker, target: next?.siegeCity?.id,
        player: next?.playerSide.map(u => u.id), enemy: next?.enemySide.map(u => u.id),
        turns: window.siegeControlFixture._siegeTurnCount };
    });
    assert.deepEqual(confirmation, {
      attacker: true, target: 'xuchang', player: [setup.siege, setup.support], enemy: [setup.defender], turns: 3,
    });
    console.log('PASS battle-confirm entry rejects stale orders and gathers only eligible city forces');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });