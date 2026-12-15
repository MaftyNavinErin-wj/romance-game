'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r69-resettlement', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const debt = await page.evaluate(() => {
      const fid = 'wei';
      const cityId = 'xuchang';
      const city = G.cities[cityId];
      const fac = G.factions[fid];
      const squad = (genName, troops, maxTroops = troops) =>
        ({ genName, troops, maxTroops, morale: 80, type: 'light' });
      const army = squads => Object.assign(createUnit({ fac: fid, spawnCityId: cityId, squads }),
        { status: 'halt', level: BILLET_LEVEL_THRESHOLD, mobilizingTurns: 0 });
      const owners = Object.values(G.cities).filter(c => c.fac === fid);
      fac.res.gold = 0;
      const attempt = (hasCity, debtTurns) => {
        for (const c of owners) {
          c.fac = hasCity && c.id === cityId ? fid : 'wu';
          c.billetPool = [];
        }
        const veteran = army([
          squad('张辽', 100),
          squad('夏侯渊', 250, 400),
          squad('许褚', 0),
        ]);
        const core = army([squad('曹仁', 2000)]);
        const names = [...veteran.squads, ...core.squads].map(s => s.genName);
        setRetainers('张辽', 100, 'light');
        setRetainers('夏侯渊', 0);
        setRetainers('许褚', 0);
        setRetainers('曹仁', 150, 'light');
        G.units = [veteran, core];
        fac._salaryDebtTurns = debtTurns;
        aiDoDisband(fid);
        return {
          cities: getBilletCities(fid),
          field: G.units.map(unit => unit.squads[0].genName),
          records: city.billetPool.map(({ id, ...record }) => record),
          retainers: names.map(getRetainers),
        };
      };
      return {
        early: attempt(true, 2), billeted: attempt(true, 3), homeless: attempt(false, 3),
        turn: G.turn, level: BILLET_LEVEL_THRESHOLD, retainerLevel: RETAINER_LEVEL,
      };
    });
    assert.deepEqual(debt.early, {
      cities: ['xuchang'], field: ['张辽', '曹仁'], records: [], retainers: [100, 0, 0, 150],
    });
    const timing = { billetTurn: debt.turn, readyTurn: debt.turn };
    assert.deepEqual(debt.billeted, {
      cities: ['xuchang'], field: ['曹仁'], retainers: [0, 0, 0, 150],
      records: [
        { ...timing, genName: '张辽', troops: 100, maxTroops: 100, type: 'light',
          level: debt.retainerLevel, unitLevel: debt.level },
        { ...timing, troops: 250, maxTroops: 400, type: 'light', level: debt.level },
      ],
    });
    assert.deepEqual(debt.homeless, { cities: [], field: ['曹仁'], records: [], retainers: [0, 0, 0, 150] });

    await start214ShuDirect(page);
    const billet = await page.evaluate(() => {
      const cityId = 'chengdu';
      const home = CITY_MAP[cityId];
      const name = '赵云';
      const unit = createUnit({ fac: 'shu', spawnCityId: cityId, squads: [
        { genName: name, troops: 1200, maxTroops: 1200, morale: 80, type: 'light' },
      ] });
      const remote = Object.keys(HEX_TERRAIN).map(hparse).find(({ col, row }) =>
        hexDist(col, row, home.q, home.r) === 11 && !HEX_CITY[hkey(col, row)] &&
        getTerrainAt(col, row) === 'plain');
      Object.assign(unit, { hq: remote.col, hr: remote.row, status: 'halt', level: 8 });
      for (const city of Object.values(G.cities)) city.billetPool = [];
      G.units = [unit];
      G.selUnitId = unit.id;
      setRetainers(name, 400, 'light');
      const fac = G.factions.shu;
      fac.res.gold = 0;
      fac._aiBudget = { military: 1 };
      fac._aiPlan = { targets: [] };
      billetUnit(unit.id);
      document.querySelector(`#genericModalBody [onclick="_confirmBillet('${unit.id}','${cityId}')"]`).click();
      const state = () => [G.units.length, G.cities[cityId].billetPool.length, getRetainers(name)];
      const beforeReplay = state();
      _confirmBillet(unit.id, cityId);
      const afterReplay = state();
      return {
        beforeReplay, afterReplay, turn: G.turn, selected: G.selUnitId, units: G.units.length, held: getRetainers(name),
        entries: G.cities[cityId].billetPool,
      };
    });
    assert.deepEqual(billet.afterReplay, billet.beforeReplay);
    assert.deepEqual([billet.selected, billet.units, billet.held], [null, 0, 0]);
    assert.deepEqual(billet.entries.map(bp => [bp.genName ?? null, bp.troops, bp.readyTurn]), [
      ['赵云', 400, billet.turn + 2], [null, 800, billet.turn + 2],
    ]);
    const results = await page.evaluate(async () => {
      const read = () => ({
        turn: G.turn, owner: G.cities.chengdu.fac,
        entries: structuredClone(G.cities.chengdu.billetPool),
        held: getRetainers('赵云'),
        units: G.units.map(unit => ({
          commander: unit.squads[0].genName, troops: getUnitTroops(unit),
          status: unit.status, mobilizing: unit.mobilizingTurns,
        })),
      });
      const attempt = () => {
        openRedeployModal('chengdu', 0);
        const modal = document.getElementById('genericModal').style.display === 'flex';
        closeModal();
        aiDoRecruit('shu');
        return { modal, ...read() };
      };
      if (!await saveToSlot(3)) throw Error('Cannot save billet state');
      const before = attempt();
      G.turn++;
      const enRoute = attempt();
      G.cities.chengdu.billetPool = [];
      if (!await loadFromSlot(3)) throw Error('Cannot reload billet state');
      const restored = read();
      const fac = G.factions.shu;
      fac.res.gold = 0;
      fac._aiBudget = { military: 1 };
      fac._aiPlan = { targets: [] };
      G.turn += 2;
      const arrived = attempt();
      if (!await loadFromSlot(3)) throw Error('Cannot restore the player redeployment fixture');
      G.turn += 2;
      openRedeployModal('chengdu', 0);
      const menu = document.getElementById('genericModalBody');
      menu.querySelector('[onclick="_rdpPickAux(0,1)"]').click();
      const confirm = menu.querySelector('[onclick="_confirmRedeploy()"]');
      const posted = createUnit({ fac: 'shu', spawnCityId: 'chengdu', squads: [
        { genName: '赵云', troops: 100, maxTroops: 100, type: 'light', morale: 80 },
      ] });
      G.units.push(posted);
      const beforeBlocked = read();
      confirm.click();
      const blocked = read();
      G.units = G.units.filter(unit => unit !== posted);
      confirm.click();
      const player = read();
      _confirmRedeploy();
      const replay = read();
      if (!await loadFromSlot(3)) throw Error('Cannot restore the pre-capture fixture');
      _triggerGentryBetray('chengdu', 'wei');
      G.turn += 2;
      openRedeployModal('chengdu', 0);
      const capture = { modal: document.getElementById('genericModal').style.display === 'flex', ...read() };
      if (!await saveToSlot(3) || !await loadFromSlot(3)) throw Error('Cannot reload captured city');
      return { before, enRoute, restored, arrived, beforeBlocked, blocked, player, replay,
        capture, captureReloaded: read() };
    });
    const waiting = { turn: billet.turn, owner: 'shu', entries: billet.entries, held: 0, units: [] };
    assert.deepEqual(results.before, { modal: false, ...waiting });
    assert.deepEqual(results.enRoute, { modal: false, ...waiting, turn: waiting.turn + 1 });
    assert.deepEqual(results.restored, waiting);
    assert.deepEqual(results.arrived, {
      modal: true, turn: waiting.turn + 2, owner: 'shu', entries: [], held: 400,
      units: [{ commander: '赵云', troops: 1200, status: 'garrison', mobilizing: 2 }],
    });
    assert.deepEqual(results.blocked, results.beforeBlocked);
    assert.deepEqual({ modal: true, ...results.player }, results.arrived);
    assert.deepEqual(results.replay, results.player);
    const captured = { turn: waiting.turn + 2, owner: 'wei', entries: [], held: 0, units: [] };
    assert.deepEqual(results.capture, { modal: false, ...captured });
    assert.deepEqual(results.captureReloaded, captured);
    consoleCollector.assertClean();
    console.log('PASS AI disband, billet split, transit, save/load, redeployment and city surrender');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
