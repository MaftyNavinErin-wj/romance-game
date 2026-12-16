'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, near, row, tip, fail } = require('../economy-case.cjs');

async function partialCountySave(w, g) {
  const saved = JSON.parse(w._serializeG());
  delete saved.cities.bazhong.counties;
  delete saved.cities.yiling.counties;
  w._deserializeG(JSON.stringify(saved));
  const source = g.cities.bazhong;
  const target = g.cities.yiling;
  g.units = [];
  g.factions.shu._tech.researched = new w.Set();
  Object.assign(source, { pop: 35000, storage: 1000, morale: 60, popQuality: 80, gentry: 49 });
  Object.assign(target, { pop: 30000, storage: 100, morale: 60, popQuality: 80, gentry: 51 });
  assert.equal(source.counties, undefined);
  assert.equal(target.counties, undefined);
  assert.ok(g.cities.chengdu.counties.length, 'the save has county data in other cities');
  assert.ok(w.getMigrateTargets(source.id).includes(target.id));
  const plan = w.getMigrationPlan(source, 0.5);
  assert.deepEqual([plan.movedPop, plan.arrivedPop], [10000, 6000]);
  assert.equal(w.canMigrate(source.id).ok, true);
  w.executeMigration(source.id, target.id, 0.5);
  assert.equal(w.canMigrate(source.id).ok, false);
  assert.deepEqual([source.pop, target.pop, source.gentry, target.gentry], [25000, 36000, 49, 51]);
  assert.ok(source.storage < 1000);
  assert.equal(target.storage, 100);
  w._deserializeG(w._serializeG());
  assert.deepEqual([g.cities.bazhong.pop, g.cities.yiling.pop, g.cities.bazhong._migrateCooldown],
    [25000, 36000, g.turn + 6]);
}

async function taxAndCorvee(w, g) {
  const saved = JSON.parse(w._serializeG());
  saved.factions.shu.taxId = 'retired-tax';
  saved.generals.shu = [];
  w._deserializeG(JSON.stringify(saved));
  const city = g.cities.chengdu;
  g.factions.shu._tech.researched = new w.Set();
  g.units = [];
  Object.assign(city, { morale: 50, pop: 100000, popQuality: 80, prefect: null, gentry: 50,
    occupied: 0, buildings: {}, buildQueue: [], billetPool: [], tags: [], garrison: 0,
    storage: 1000, base: { ...city.base, food: 2000 } });
  const faction = g.factions.shu;
  assert.equal(faction.taxId, 'retired-tax');
  assert.equal(g.generals.shu.length, 0);
  w.renderLeft();
  const select = id => {
    const button = w.document.querySelector('#corveeRow button[onclick="setCorvee(\'' + id + '\')"]');
    assert.ok(button);
    button.click();
    assert.equal(faction.corveeId, id);
    assert.match(w.document.querySelector('#corveeRow .active').getAttribute('onclick'), new RegExp(id));
  };
  const runSettlement = () => {
    w.processMorale(city);
    w.processPop(city, w.processCityFood(city));
  };
  assert.equal(w.getCityFoodTurns(city), Infinity);
  assert.equal(w.getFactionGoldIncome('shu', 1000, {}).goldIncome, 1000);
  runSettlement();
  near(city.morale, 50.4, 'no legacy tax or roster morale bonus');
  near(city.popQuality, 80.05, 'idle quality');
  assert.equal(city.pop, 100030);

  city.buildQueue = [{ id: 'farm', targetLevel: 1, turnsLeft: 3, totalTurns: 3 }];
  const reset = () => Object.assign(city, { morale: 50, pop: 100000, popQuality: 80, storage: 1000 });
  reset();
  select('high');
  runSettlement();
  const high = w.eval('CORVEE.find(c => c.id === "high")');
  near(city.morale, 50.4 + high.moralePen, 'high labor morale cost');
  near(city.popQuality, 80.05 + high.qualPen, 'high labor quality cost');
  reset();
  select('low');
  assert.ok(g.logs.some(entry => JSON.stringify(entry).includes('不征发徭役')));
  runSettlement();
  near(city.morale, 50.4, 'low labor leaves morale free of labor cost');
  near(city.popQuality, 80.05, 'low labor leaves quality free of labor cost');

  reset();
  w.setTax('heavy');
  w.processMorale(city);
  w.processPop(city, w.processCityFood(city));
  assert.equal(city.pop, 100030 - 80);
  near(city.morale, 48.9, 'valid heavy tax applies its morale cost');
  assert.equal(w.getFactionGoldIncome('shu', 1000, {}).goldIncome, 1350);
}

async function prefectAndQueue(w, g) {
  const city = g.cities.xuchang;
  const faction = g.factions.wei;
  const officer = g.generals.wei.find(gen => gen.pol >= 75 && w.eval('GEN_TAGS')[gen.name]);
  const tags = w.eval('GEN_TAGS');
  const savedTags = tags[officer.name];
  const buildings = w.eval('BLDS');
  g.units = [];
  g.courtDecrees = [];
  delete g.genPost[officer.name];
  Object.assign(city, { prefect: officer.name, gentry: 50 });
  assert.ok(w.getPrefectBuildBuff(city.id, 'farm').label.includes('+12%'));
  delete tags[officer.name];
  try {
    const missingTag = w.getPrefectBuildBuff(city.id, 'farm');
    assert.deepEqual([missingTag.bonus, missingTag.label], [0, '']);
    const towns = Object.values(g.cities).filter(c => c.fac === 'wei');
    const loss = town => Math.floor(w.getCityProd(town).gold * w.calcCityCorruption(town, towns.length));
    const preview = towns.reduce((total, town) => total + loss(town), 0);
    assert.ok(preview > 0);
    assert.match(row(tip(w, 'showFacBreakdown', 'gold', 'wei'), '腐败'), new RegExp(w.fmt(preview)));
    w.processFacEconomy();
    assert.equal(city._corruptLoss, loss(city));
    assert.equal(faction._corruptLoss, preview);
    assert.ok(Number.isFinite(city._corruptRate));
  } finally {
    tags[officer.name] = savedTags;
  }

  const item = { id: 'farm', targetLevel: 1, turnsLeft: 5, totalTurns: 5 };
  for (const other of Object.values(g.cities).filter(c => c.fac === 'wei')) {
    Object.assign(other, { pop: 90000, buildQueue: [{ ...item }] });
  }
  Object.assign(city, { pop: 499999, buildings: { barracks: 1 }, buildQueue: [
    { ...item }, { ...item, id: 'market' }, { ...item, id: 'school' },
  ] });
  const price = buildings.barracks.levels[1].c;
  Object.assign(faction.res, { ...price, wood: 0, horses: 0 });
  faction._aiBudget = { build: price.gold };
  w.aiDoBuild('wei');
  assert.deepEqual([city.buildQueue.length, faction.res.gold, faction.res.iron], [3, price.gold, price.iron]);
  city.pop = 500000;
  w.aiDoBuild('wei');
  assert.deepEqual([city.buildQueue.length, faction.res.gold, faction.res.iron, faction._aiBudget.build], [4, 0, 0, 0]);
  assert.equal(city.buildQueue[3].id, 'barracks');
  assert.equal(city.buildQueue[3].targetLevel, 2);
  w.Math.random = () => 1;
  for (let i = 1; i < buildings.barracks.levels[1].t; i++) w.processBuildQueues();
  assert.equal(city.buildings.barracks, 1);
  w.processBuildQueues();
  assert.equal(city.buildings.barracks, 2);

  const old = JSON.parse(w._serializeG());
  old.cities.xuchang.buildQueue = [];
  old.cities.xuchang.buildings.wall = -1;
  w._deserializeG(JSON.stringify(old));
  const restored = g.cities.xuchang;
  const stock = g.factions.wei.res;
  const bill = buildings.wall.levels[0].c;
  Object.assign(stock, bill);
  const wallOrder = { type: 'build', city: restored.id, building: 'wall' };
  assert.equal(restored.buildings.wall, -1);
  assert.equal(w.executeClaudeActions('wei', [wallOrder]).executed, 0);
  assert.deepEqual([stock.gold, stock.iron, restored.buildQueue.length], [bill.gold, bill.iron, 0]);
  delete restored.buildings.wall;
  assert.equal(w.executeClaudeActions('wei', [wallOrder]).executed, 1);
  assert.deepEqual([stock.gold, stock.iron, restored.buildQueue[0]?.id], [0, 0, 'wall']);
}

async function tradeCooldown(w, g) {
  const bid = w._getTradeOffers('wu').find(offer => offer.res === 'wood');
  const faction = g.factions.shu;
  assert.ok(bid);
  assert.ok(w._findTradeCity('wu', bid.cityTag));
  for (const key of ['shu-wu', 'wu-shu']) {
    Object.assign(g.diplo[key], { status: 'neutral', rel: 50, _actedThisTurn: false });
  }
  const sellerStock = g.factions.wu.res.wood;
  const buyerStock = faction.res.wood;
  faction.res.gold = bid.cost * 2;
  delete g._tradeCD;
  w.diploTrade('wu', bid.res);
  assert.deepEqual([faction.res.gold, faction.res.wood, g.factions.wu.res.wood],
    [bid.cost, buyerStock + bid.qty, sellerStock]);
  const availableOn = g.turn + 9;
  assert.equal(g._tradeCD.shu_wu, availableOn);
  w._deserializeG(w._serializeG());
  assert.equal(g._tradeCD.shu_wu, availableOn);
  const account = g.factions.shu;
  const ordersReset = () => {
    g.diplo['shu-wu']._actedThisTurn = false;
    g.diplo['wu-shu']._actedThisTurn = false;
    delete g._diploActed_shu;
  };
  ordersReset();
  g.turn = availableOn - 1;
  w.diploTrade('wu', bid.res);
  assert.deepEqual([account.res.gold, account.res.wood], [bid.cost, buyerStock + bid.qty]);
  assert.equal(g._tradeCD.shu_wu, availableOn);
  w.sleep = async () => {};
  w.runAI = async () => {};
  w.rollEventsV2 = () => {};
  await w.nextTurn();
  assert.equal(g.turn, availableOn);
  assert.equal(g._tradeCD.shu_wu, availableOn);
  const atExpiry = [account.res.gold, account.res.wood];
  w.diploTrade('wu', bid.res);
  assert.deepEqual([account.res.gold, account.res.wood], [atExpiry[0] - bid.cost, atExpiry[1] + bid.qty]);
  assert.equal(g._tradeCD.shu_wu, availableOn + 9);
}

async function main() {
  await runEconomyCase(partialCountySave);
  await runEconomyCase(taxAndCorvee);
  await runEconomyCase(prefectAndQueue);
  await runEconomyCase(tradeCooldown);
  console.log('PASS R63 economy settlement, migration, construction and trade');
}

if (require.main === module) main().catch(fail);
