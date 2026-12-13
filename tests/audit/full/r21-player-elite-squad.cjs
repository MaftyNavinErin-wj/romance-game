'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-player-elite-squad');
  try {
    await start214ShuDirect(page);
    const fixture = await page.evaluate(() => {
      const city = G.cities.chengdu;
      const army = (genName, type) => createUnit({ fac: 'shu', spawnCityId: city.id, squads: [
        { genName, type, troops: 1000, maxTroops: 1000, morale: 75 },
      ] });
      const player = army('赵云', 'light');
      const rivals = ['关羽', '张飞', '黄忠'].map(name => army(name, 'wudu'));
      G.units = [player, ...rivals];
      const eligible = _getIdleGens('shu').filter(gen => gen.role !== 'ruler' && !getRetainers(gen.name));
      const [locked, ordinary] = eligible.map(g => g.name);
      for (const entry of Object.values(G.cities)) if (entry.fac === 'shu') entry.billetPool = [];
      city.billetPool = [{ id: 'elite-retainer', troops: 400, maxTroops: 400, type: 'wudu',
        genName: locked, level: RETAINER_LEVEL, billetTurn: G.turn, readyTurn: G.turn }];
      Object.assign(city, { pop: 100000, popQuality: 80, morale: 80 });
      Object.assign(G.factions.shu.res, { gold: 20000, iron: 20000, wood: 20000 });
      G.activeTab = 'mil';
      G.selUnitId = player.id;
      updateTabs();
      renderAll();
      window.eliteSquadFixture = {
        read: () => ({
          squads: player.squads.map(sq => [sq.genName, sq.type, sq.troops, sq.maxTroops]),
          turns: player.mobilizingTurns, quality: city.popQuality, morale: city.morale,
          stock: { ...G.factions.shu.res }, pool: city.billetPool.map(bp => [bp.genName, bp.type, bp.troops]),
          cap: G.units.flatMap(u => u.squads).filter(sq => sq.type === 'wudu').length,
        }),
        makeRoom: () => { G.units = G.units.filter(u => u !== rivals[0]); },
      };
      return { id: player.id, locked, ordinary, gold: calcRecruitCost('shu', city.id, 500, 1.7) };
    });
    const modal = page.locator('#addSquadModal');
    const open = page.locator(`button[onclick="openAddSquadModal('${fixture.id}')"]`);
    const pick = name => modal.locator(`[onclick="asPickGen('${name}')"]`);
    const type = name => modal.locator(`[onclick="asPickType('${name}')"]`);
    const confirm = modal.locator('button[onclick="confirmAddSquad()"]');
    const read = () => page.evaluate(() => window.eliteSquadFixture.read());
    await open.click();
    assert.equal(await type('wudu').count(), 0);
    const opening = await read();
    await pick(fixture.locked).click();
    await type('light').click();
    assert.equal(await type('light').evaluate(el => el.classList.contains('selected')), false);
    await confirm.click();
    await modal.waitFor({ state: 'visible' });
    assert.deepEqual(await read(), opening);
    await modal.locator('button[onclick="closeAddSquadModal()"]').click();

    await page.evaluate(() => window.eliteSquadFixture.makeRoom());
    await open.click();
    await pick(fixture.ordinary).click();
    await type('archer').click();
    assert.equal(await type('archer').evaluate(el => el.classList.contains('selected')), true);
    await type('wudu').click();
    assert.equal(await type('wudu').evaluate(el => el.classList.contains('selected')), true);
    await modal.locator('input.rm-num-input').fill('500');
    await confirm.click();
    await modal.waitFor({ state: 'hidden' });
    const after = await read();
    assert.deepEqual(after, {
      squads: [...opening.squads, [fixture.ordinary, 'wudu', 500, 500]],
      turns: 1, quality: 79.5, morale: 79.4,
      stock: { ...opening.stock, gold: opening.stock.gold - fixture.gold, iron: opening.stock.iron - 20,
        wood: opening.stock.wood - 15 },
      pool: opening.pool, cap: 3,
    });
    console.log('PASS player elite squad selection enforces the cap and charges only for a confirmed squad');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });