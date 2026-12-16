'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r31-people-natural-death', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const fixture = await page.evaluate(() => {
      const eligible = g => g.role !== 'ruler' && g.birthYear != null &&
        !G.units.some(u => u.squads.some(sq => sq.genName === g.name)) &&
        !Object.values(G.cities).some(city => city.prefect === g.name);
      const [due, later] = G.generals.shu.filter(eligible).map(g => g.name);
      const city = G.cities.chengdu;
      G.turn = 24;
      setPrefect(city.id, due);
      G.turn++;
      setStrategist('shu', due);
      G.genPost[due] = ALL_POSTS[0].name;
      G.genMerit[due] = 81;
      G.genFactionMod[due] = 10;
      setRetainers(due, 170, 'heavy');
      const dueUnit = createUnit({ fac: 'shu', spawnCityId: city.id, squads: [
        { genName: due, troops: 170, maxTroops: 170, morale: 80, type: 'heavy' },
      ] });
      G.units.push(dueUnit);
      G.selUnitId = dueUnit.id;
      const watcher = getFactionRuler('shu');
      const counterpart = getFactionRuler('wei');
      setIntimacy(watcher, due, 90);
      setIntimacy(watcher, counterpart, 10);
      for (const name of Object.keys(G.genNaturalDeathTurn)) {
        if (G.genNaturalDeathTurn[name] <= G.turn + 1) G.genNaturalDeathTurn[name] = G.turn + 3;
      }
      G.genNaturalDeathTurn[due] = G.turn + 1;
      G.genNaturalDeathTurn[later] = G.turn + 2;
      return { due, later, watcher, counterpart, city: city.id, unit: dueUnit.id, turn: G.turn };
    });
    await page.locator('#btnTurn').click();
    await page.waitForFunction(turn => G.turn === turn + 1 && !document.getElementById('btnTurn').disabled, fixture.turn);
    const result = await page.evaluate(({ due, later, watcher, counterpart, city, unit }) => ({
      dead: G.deadGenerals.has(due), laterDead: G.deadGenerals.has(later),
      onRoster: hasFacGen('shu', due), laterOnRoster: hasFacGen('shu', later),
      city: G.cities[city].prefect, adviser: G.factions.shu.strategist, post: G.genPost[due] ?? null,
      dueUnit: G.units.some(u => u.id === unit), selected: G.selUnitId, retainers: getRetainers(due),
      merit: G.genMerit[due], chronicle: G.genChronicle[due].at(-1).text,
      intimacy: getIntimacy(watcher, counterpart),
      dueScheduled: G.genNaturalDeathTurn[due] ?? null, laterScheduled: G.genNaturalDeathTurn[later],
      wild: G.wildPool.includes(due), rosterRuler: getFactionRuler('shu'),
    }), fixture);
    assert.match(result.chronicle, /寿终正寝，享年\d+岁/);
    assert.deepEqual({ ...result, chronicle: null }, {
      dead: true, laterDead: false, onRoster: false, laterOnRoster: true,
      city: null, adviser: null, post: null, dueUnit: false, selected: null, retainers: 0,
      merit: 81, chronicle: null, intimacy: 10, dueScheduled: null, laterScheduled: fixture.turn + 2,
      wild: false, rosterRuler: fixture.watcher,
    });
    consoleCollector.assertClean();
    console.log('PASS turn settlement removes an aged officer from command and offices and preserves the later death schedule');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
