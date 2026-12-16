'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r72-elite-return', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    const exercise = returning => page.evaluate(async returning => {
      const fid = 'wu', cityId = 'jianye', type = 'danyang', troops = 1200;
      const recruited = '陆逊';
      document.getElementById('titleScreen')?.remove();
      startAs(fid, '214');
      if (document.getElementById('tutOverlay')) closeTutorial();

      const city = () => G.cities[cityId];
      const cap = TROOP_TYPES[type].maxSquads;
      const squad = genName => ({ genName, type, troops, maxTroops: troops, morale: 80 });
      const { q, r } = CITY_MAP[cityId];
      const nearby = hexNeighbors(q, r).find(({ col, row }) =>
        !HEX_CITY[hkey(col, row)] && !isWaterHex(col, row));
      const source = Object.assign(
        createUnit({ fac: fid, spawnCityId: cityId, squads: returning.map(squad) }),
        { hq: nearby.col, hr: nearby.row, status: 'halt', level: 10 });
      const field = createUnit({
        fac: fid, spawnCityId: cityId,
        squads: ['吕蒙', '黄盖'].filter(name => !returning.includes(name)).map(squad),
      });
      G.units = [field, source];
      for (const c of Object.values(G.cities)) c.billetPool = [];
      for (const name of returning) setRetainers(name, 0);
      setRetainers(recruited, 0);
      Object.assign(G.factions[fid].res, { gold: 20000, iron: 20000, wood: 20000, horses: 20000 });

      const read = () => ({
        units: G.units.filter(u => u.fac === fid).flatMap(u => u.squads
          .map(({ genName, type, troops }) => ({ genName, type, troops, mobilizing: u.mobilizingTurns }))),
        pool: structuredClone(city().billetPool),
        resources: structuredClone(G.factions[fid].res),
      });
      const openCity = () => {
        G.selCity = cityId;
        G.selUnitId = null;
        switchTab('city');
        renderAllLight();
      };
      const find = (scope, handler) => document.querySelector(scope + ' [onclick="' + handler + '"]');
      const click = (scope, handler) => {
        const element = find(scope, handler);
        if (!element) throw Error('Missing player control: ' + handler);
        element.click();
      };
      const initial = read();
      onUnitLeftClick(source.id, null);
      click('#rightContent', "billetUnit('" + source.id + "')");
      click('#genericModal', "_confirmBillet('" + source.id + "','" + cityId + "')");
      const billeted = read();
      if (!await saveToSlot(3)) throw Error('Cannot save the billeted elite squad');

      function redeploy(expectBlocked) {
        openCity();
        const row = find('#rightContent', "openRedeployModal('" + cityId + "',0)");
        if (!row) throw Error('Missing billet entry');
        row.click();
        for (const [slot, name] of returning.entries()) {
          if (slot) click('#genericModal', '_rdpToggleSub(' + slot + ',true)');
          const pick = find('#genericModal', "_rdpPickGen(" + slot + ",'" + name + "')");
          pick?.click();
          const aux = find('#genericModal', '_rdpPickAux(' + slot + ',' + slot + ')');
          if (!pick || !aux) throw Error('Missing commander or auxiliary');
          aux.click();
        }
        const confirm = document.querySelector('#genericModal .rm-btn.confirm');
        if (confirm.disabled !== expectBlocked) throw Error('Incorrect quota preview');
        confirm.click();
        if (expectBlocked) _confirmRedeploy(); // Commit must revalidate before consuming either entry.
        closeModal();
        return read();
      }

      const withinCap = redeploy(false);
      if (!await loadFromSlot(3)) throw Error('Cannot reload the billeted elite squad');
      openCity();
      click('#rightContent', "openRecruitModal('" + cityId + "')");
      click('#recruitModal', "rmPickGen('main','" + recruited + "')");
      click('#recruitModal', "rmPickType('main','" + type + "')");
      document.querySelector('#recruitModal .rm-btn.confirm').click();
      const full = read();
      const after = redeploy(true);
      return { cap, type, troops, initial, billeted, withinCap, full, after };
    }, returning);

    const formations = [['甘宁'], ['甘宁', '黄盖']];
    const results = [];
    for (const returning of formations) {
      const result = await exercise(returning);
      const { cap, type, troops, initial, billeted, withinCap, full } = result;
      const countElite = state => state.units.filter(squad => squad.type === type).length;
      assert.equal(countElite(initial), cap);
      assert.equal(countElite(billeted), cap - returning.length);
      assert.deepEqual(billeted.pool.map(entry => [entry.type, entry.troops, entry.genName]),
        returning.map(() => [type, troops, undefined]));
      assert.deepEqual(withinCap, {
        ...billeted, pool: [],
        units: [...billeted.units, ...returning.map(genName => ({ genName, type, troops, mobilizing: 2 }))],
      });
      assert.equal(countElite(full), cap - returning.length + 1, 'A ready billet does not use an active squad slot');
      assert.deepEqual(full.pool, billeted.pool);
      results.push(result);
    }
    assert.deepEqual(results.map(result => result.after), results.map(result => result.full),
      'One squad with no free elite slot and two squads with one free slot must leave both ledgers intact');
    consoleCollector.assertClean();
    console.log('PASS elite billet redeployment at available and exhausted squad quotas');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
