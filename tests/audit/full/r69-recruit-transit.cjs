'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r69-recruit-transit', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'shu', homeId = 'chengdu', name = '赵云', retainedTroops = 600;
      const home = CITY_MAP[homeId];
      const distanceToHome = ({ q, r }) => hexDist(q, r, home.q, home.r);
      const other = Object.values(G.cities).map(city => CITY_MAP[city.id])
        .find(def => def && G.cities[def.id].fac === fid && distanceToHome(def) > 5);
      const remote = Object.keys(HEX_TERRAIN).map(hparse).find(({ col, row }) =>
        distanceToHome({ q: col, r: row }) === 16 && getTerrainAt(col, row) === 'plain' &&
        !HEX_CITY[hkey(col, row)]);
      const read = cityId => {
        const city = G.cities[cityId];
        const unit = G.units.find(u => u.squads[0].genName === name);
        return {
          turn: G.turn, res: structuredClone(G.factions[fid].res),
          population: city.pop, quality: city.popQuality, morale: city.morale,
          recruited: !!city.recruitedThisTurn, held: getRetainers(name),
          pool: structuredClone(G.cities[homeId].billetPool),
          unit: unit ? { troops: getUnitTroops(unit), mobilizing: unit.mobilizingTurns,
            firstOrderTurn: G.turn + unit.mobilizingTurns } : null,
        };
      };
      const runCase = (cityId, waitForArrival) => {
        for (const city of Object.values(G.cities)) city.billetPool = [];
        G.cities[cityId].recruitedThisTurn = false;
        G.factions[fid].res.gold = 0;
        const unit = createUnit({ fac: fid, spawnCityId: homeId, squads: [
          { genName: name, troops: 1200, maxTroops: 1200, morale: 80, type: 'light' },
        ] });
        Object.assign(unit, { hq: remote.col, hr: remote.row, status: 'halt', level: 8 });
        G.units = [unit];
        setRetainers(name, retainedTroops, 'light');
        billetUnit(unit.id);
        document.querySelector(`[onclick="_confirmBillet('${unit.id}','${homeId}')"]`).click();
        const ready = G.cities[homeId].billetPool.find(bp => bp.genName === name).readyTurn;
        if (waitForArrival) G.turn = ready;
        const before = read(cityId);
        openRecruitModal(cityId);
        const modal = document.getElementById('recruitModal');
        modal.querySelector(`[onclick="rmPickGen('main','${name}')"]`).click();
        modal.querySelector('[onclick="rmPickType(\'main\',\'light\')"]')?.click();
        const input = modal.querySelector('.rm-num-input');
        input.value = String(retainedTroops);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        modal.querySelector('.rm-btn.confirm').click();
        const after = read(cityId);
        closeRecruitModal();
        return { ready, before, after };
      };
      const early = runCase(homeId, false);
      const local = runCase(homeId, true);
      const distant = runCase(other.id, true);
      return { early, local, distant, retainedTroops, travel: Math.ceil((distanceToHome(other) - 5) / 5) };
    });
    for (const [scenario, mobilizing] of [[result.local, 1], [result.distant, 1 + result.travel]]) {
      assert.deepEqual(scenario.after, {
        ...scenario.before, recruited: true, held: result.retainedTroops,
        pool: scenario.before.pool.filter(bp => !bp.genName),
        unit: { troops: result.retainedTroops, mobilizing, firstOrderTurn: scenario.ready + mobilizing },
      });
    }
    const { early } = result;
    assert.equal(early.ready, early.before.turn + 3);
    if (early.after.unit) {
      assert.ok(early.after.unit.firstOrderTurn >= early.ready,
        `Recruitment allowed movement in turn ${early.after.unit.firstOrderTurn}, before retainer arrival in turn ${early.ready}`);
    } else {
      assert.deepEqual(early.after, early.before, 'A rejected order must leave resources, the city and the billet pool intact');
    }
    consoleCollector.assertClean();
    console.log('PASS ordinary recruitment respects retainer transit and retains cross-city mustering time');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
