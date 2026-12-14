'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r33-army-billet', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const unit = G.units.find(candidate => candidate.fac === G.playerFac);
      const cityId = getBilletCities(unit.fac)[0];
      const city = G.cities[cityId];
      const destination = CITY_MAP[cityId];
      Object.assign(unit, { hq: destination.q + 11, hr: destination.r, level: 4 });
      const squad = unit.squads[0];
      unit.squads = [squad, { ...squad, troops: 0 }];
      Object.assign(squad, { troops: 300, maxTroops: 500 });
      setRetainers(squad.genName, 100);
      const retainerType = getRetainerType(squad.genName) || squad.type;
      city.billetPool = [];
      G.selUnitId = unit.id;
      const wrongCity = Object.keys(G.cities).find(id => G.cities[id].fac !== unit.fac);
      _confirmBillet(unit.id, wrongCity);
      const rejected = [G.units.includes(unit), G.selUnitId, getRetainers(squad.genName), city.billetPool.length];
      const enemy = G.units.find(candidate => candidate.fac !== G.playerFac);
      billetUnit(enemy.id);
      const hidden = document.getElementById('genericModal').style.display !== 'flex';
      billetUnit(unit.id);
      const entry = document.querySelector(`#genericModalBody [onclick="_confirmBillet('${unit.id}','${cityId}')"]`);
      entry.click();
      _confirmBillet(unit.id, cityId);
      const records = city.billetPool.map(({ id, ...record }) => record);
      return {
        hidden, rejected, uid: unit.id, selected: G.selUnitId, removed: !G.units.includes(unit),
        retainersRemaining: getRetainers(squad.genName), records, name: squad.genName,
        turn: G.turn, troopType: squad.type, retainerType, retainerLevel: RETAINER_LEVEL,
      };
    });
    assert.equal(result.hidden, true);
    assert.deepEqual(result.rejected, [true, result.uid, 100, 0]);
    assert.equal(result.selected, null);
    assert.equal(result.removed, true);
    assert.equal(result.retainersRemaining, 0);
    const timing = { billetTurn: result.turn, readyTurn: result.turn + 2 };
    assert.deepEqual(result.records, [
      { ...timing, troops: 100, maxTroops: 100, type: result.retainerType,
        level: result.retainerLevel, unitLevel: 4, genName: result.name },
      { ...timing, troops: 200, maxTroops: 400, type: result.troopType, level: 4 },
    ]);
    consoleCollector.assertClean();
    console.log('PASS billet modal, rejected foreign destination, troop split, delayed arrival, and repeated confirmation');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
