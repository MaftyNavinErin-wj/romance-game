'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r12-budget-logistics', context => context.route('https://fonts.googleapis.com/**', route =>
    route.fulfill({ contentType: 'text/css', body: '' })));
  try {
    const result = await page.evaluate(() => {
      startAs('wei', '214');
      const faction = G.factions.wei;
      const city = G.cities.ye;
      const from = G.cities.changan;
      const dest = G.cities.tianshui;
      const officer = G.generals.wei.find(gen => gen.pol >= 75 && gen.role !== 'ruler').name;
      G.units = [];
      faction._postBuffs = {};
      const construction = [];
      const stageBuild = () => {
        Object.assign(city, { fac: 'wei', pop: 100000, prefect: null, buildings: {}, buildQueue: [], _lastBuildFac: 'wei' });
        Object.assign(faction.res, { gold: 1000, wood: 1000 });
      };
      const buildState = () => [faction.res.gold, faction.res.wood, city.buildings.market ?? 0,
        city.buildQueue.map(item => [item.id, item.targetLevel, item.turnsLeft])];
      stageBuild();
      city.buildings.market = 3;
      buildBld(city.id, 'market');
      construction.push(buildState());
      stageBuild();
      city.pop = 99999;
      buildBld(city.id, 'farm');
      buildBld(city.id, 'market');
      construction.push(buildState());
      stageBuild();
      const slots = getCityStats(city.tags).slots;
      city.buildings = Object.fromEntries(Object.keys(BLDS).filter(id => id !== 'market').slice(0, slots).map(id => [id, 1]));
      buildBld(city.id, 'market');
      construction.push(buildState());
      stageBuild();
      faction.res.wood = 299;
      buildBld(city.id, 'market');
      construction.push(buildState());
      faction.res.wood = 300;
      buildBld(city.id, 'market');
      buildBld(city.id, 'market');
      construction.push(buildState());
      setCorvee('low');
      Math.random = () => 0.22;
      processBuildQueues();
      construction.push(buildState());
      processBuildQueues();
      construction.push(buildState());
      Object.assign(faction.res, { gold: 850, wood: 500 });
      buildBld(city.id, 'market');
      city.fac = 'rebel';
      processBuildQueues();
      construction.push(buildState());
      city.fac = 'wu';
      processBuildQueues();
      construction.push(buildState());
      city.fac = 'wei';

      const acceleration = [];
      for (const [corvee, draw] of [['low', 0], ['high', 0.22], ['high', 0.219]]) {
        stageBuild();
        Object.assign(faction.res, { gold: 800, iron: 600 });
        buildBld(city.id, 'wall');
        setCorvee(corvee);
        Math.random = () => draw;
        processBuildQueues();
        acceleration.push(city.buildQueue[0].turnsLeft);
      }
      city.buildQueue = [];

      const taxAndTrade = [];
      const partners = Object.values(G.cities).filter(c => c.fac === 'shu').slice(0, 2);
      for (const [tax, relation, level, agreement, cityCount] of [
        ['none', 'neutral', 0, true, 2], ['norm', 'neutral', 2, true, 2],
        ['harsh', 'ally', 3, true, 2], ['harsh', 'enemy', 3, true, 2],
        ['harsh', 'neutral', 3, false, 2], ['harsh', 'neutral', 3, true, 0],
      ]) {
        for (const c of Object.values(G.cities)) if (c.fac === 'shu') c.fac = 'wu';
        for (const c of partners.slice(0, cityCount)) c.fac = 'shu';
        G._tradeAgreements = agreement ? [{ factions: ['wei', 'shu'] }] : [];
        for (const key of ['shu-wei', 'wei-shu']) G.diplo[key] = { rel: 70, status: relation };
        for (const c of Object.values(G.cities)) if (c.fac === 'wei' && c !== city) delete c.buildings.tradepost;
        if (level) city.buildings.tradepost = level;
        else delete city.buildings.tradepost;
        faction.res.gold = 10000;
        document.querySelector(`#taxRow [onclick="setTax('${tax}')"]`).click();
        const owned = Object.values(G.cities).filter(c => c.fac === 'wei');
        const preTax = owned.reduce((sum, c) => {
          const gross = getCityProd(c).gold;
          return sum + gross - Math.floor(gross * calcCityCorruption(c, owned.length));
        }, 0);
        processFacEconomy();
        taxAndTrade.push({ tax: faction.taxId, preTax, trade: faction._tradeAgrIncome,
          revenue: faction.res.gold - 10000 + faction._garSalary + faction._postSalary });
      }

      const civicCosts = [];
      faction._postBuffs = {};
      setTax('norm');
      G.units = [];
      for (const [inProgress, prefect, corvee] of [
        [false, null, 'high'], [true, null, 'low'], [true, null, 'high'],
        [true, officer, 'low'], [true, officer, 'high'],
      ]) {
        Object.assign(city, { morale: 50, pop: 100000, popQuality: 65, gentry: 50,
          occupied: 0, prefect, storage: 1000000, buildings: {}, buildQueue: inProgress ? [{ id: 'wall' }] : [] });
        document.querySelector(`#corveeRow [onclick="setCorvee('${corvee}')"]`).click();
        processMorale(city);
        processPop(city);
        civicCosts.push([city.morale, city.popQuality]);
      }
      city.prefect = null;
      city.buildQueue = [];
      const transport = [];
      for (const [destOwner, oldSave, fromAfter] of [
        ['wei', false, 'wei'], ['wei', false, 'shu'], ['shu', false, 'wei'], ['rebel', false, 'wei'],
        ['wei', true, 'wei'], ['wei', true, 'shu'],
      ]) {
        Object.assign(from, { fac: 'wei', storage: 1000, transferCD: 0 });
        Object.assign(dest, { fac: 'wei', storage: 300 });
        G.transfers = [];
        const sent = doTransfer(from.id, dest.id, 1500, 2, 0.12, true);
        if (oldSave) delete G.transfers[0].fac;
        const dispatched = [sent, from.storage, G.transfers[0].amount, from.transferCD];
        const empty = doTransfer(from.id, dest.id, 100, 2, 0.12, true);
        dest.fac = destOwner;
        from.fac = fromAfter;
        processTransfers();
        const underway = [dest.storage, G.transfers.length, G.transfers[0].turnsLeft, from.transferCD];
        processTransfers();
        transport.push([dispatched, empty, underway, [dest.storage, G.transfers.length, from.transferCD]]);
      }
      return { construction, acceleration, taxAndTrade, civicCosts, transport };
    });

    assert.deepEqual(result.construction, [
      [1000, 1000, 3, []], [600, 800, 0, [['farm', 1, 2]]], [1000, 1000, 0, []],
      [1000, 299, 0, []], [500, 0, 0, [['market', 1, 2]]], [500, 0, 0, [['market', 1, 1]]],
      [500, 0, 1, []], [0, 0, 1, [['market', 2, 3]]], [0, 0, 1, []],
    ]);
    assert.deepEqual(result.acceleration, [2, 2, 1]);
    assert.deepEqual(result.taxAndTrade.map(({ tax, trade }) => [tax, trade]),
      [['none', 10], ['norm', 11], ['harsh', 14], ['harsh', 0], ['harsh', 0], ['harsh', 0]]);
    for (const [index, { preTax, trade, revenue }] of result.taxAndTrade.entries()) {
      assert.ok(preTax > 0);
      assert.equal(revenue, Math.floor(preTax * [0.5, 1, 1.6][Math.min(index, 2)]) + trade);
    }

    const rounded = changes => changes.map(change => Number(change.toFixed(4)));
    const [idle, low, high, prefectLow, prefectHigh] = result.civicCosts;
    assert.deepEqual(idle, low);
    assert.deepEqual(rounded(high.map((value, i) => value - low[i])), [-0.5, -0.08]);
    assert.deepEqual(rounded(prefectHigh.map((value, i) => value - prefectLow[i])), [-0.25, -0.08]);
    assert.deepEqual(result.transport, [1180, 1180, 300, 300, 1180, 300].map(storage =>
      [[1000, 0, 880, 6], 0, [300, 1, 1, 5], [storage, 0, 4]]));
    consoleCollector.assertClean();
    console.log('PASS construction guards and settlement, tax and trade treasury, corvee costs, and shipment arrival or loss');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

