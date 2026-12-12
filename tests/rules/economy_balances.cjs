'use strict';

const assert = require('node:assert/strict');
const { boot } = require('./economy_harness.cjs');

function taxes(window, state) {
  const faction = state.factions.shu;
  const initial = faction.res.gold;
  const settleTaxes = () => ['low', 'norm', 'heavy'].map(tax => {
    faction.res.gold = initial;
    window.setTax(tax);
    window.processFacEconomy();
    const afterEconomy = faction.res.gold;
    window.processUnitSalary();
    return [afterEconomy - initial, afterEconomy - faction.res.gold, faction.res.gold - initial];
  });
  const withTribute = settleTaxes();
  assert.deepEqual(withTribute, [[75, 79, -4], [198, 79, 119], [369, 79, 290]]);
  window.playerReleaseVassal('shu', 'nanman');
  const withoutTribute = settleTaxes();
  assert.deepEqual(withoutTribute, [[74, 79, -5], [197, 79, 118], [368, 79, 289]]);

  faction.res.gold = 25;
  window.processUnitSalary();
  assert.equal(faction.res.gold, 0);
  assert.equal(faction._salaryDebt, 54 / 79);
  assert.equal(faction._salaryDebtTurns, 1);
  faction.res.gold = 79;
  window.processUnitSalary();
  assert.deepEqual([faction.res.gold, faction._salaryDebt, faction._salaryDebtTurns], [0, 0, 0]);
  return { withTribute, withoutTribute, shortPay: 25, fullPay: 79 };
}

function tribute(window, state) {
  const vassal = state.factions.wu;
  const suzerain = state.factions.wei;
  const wuCities = Object.values(state.cities).filter(city => city.fac === 'wu');
  const weiCities = Object.values(state.cities).filter(city => city.fac === 'wei');
  const largest = [...weiCities].sort((a, b) => b.pop - a.pop)[0];
  const stock = cities => cities.reduce((total, city) => total + city.storage, 0);
  const initialStock = 1000;
  const initialGold = 100000;
  function settle() {
    for (const faction of Object.values(state.factions)) faction.res.gold = initialGold;
    for (const city of [...wuCities, ...weiCities]) city.storage = initialStock;
    window.processFacEconomy();
    return [vassal.res.gold, suzerain.res.gold, stock(wuCities), stock(weiCities), largest.storage];
  }

  const neutral = settle();
  window.acceptVassalOffer('wu', 'wei');
  assert.equal(window.getSuzerain('wu'), 'wei');
  const changes = [
    ['warlord', 0, 0],
    ['regional', 0.10, 0.08],
    ['regime', 0.18, 0.12],
  ].map(([stage, goldRate, grainRate]) => {
    window.setFactionIdentity('wei', 'stage', stage);
    const preTaxGold = wuCities.reduce((sum, city) => sum + window.getCityProd(city).gold - city._corruptLoss, 0);
    const { goldIncome } = window.getFactionGoldIncome('wu', preTaxGold);
    const expectedGold = Math.floor(goldIncome * goldRate);
    const expectedGrain = Math.floor(wuCities.length * initialStock * grainRate);
    const settled = settle();
    const change = settled.map((balance, index) => balance - neutral[index]);
    assert.deepEqual(change, [-expectedGold, expectedGold, -expectedGrain, expectedGrain, expectedGrain]
      .map(value => value || 0), stage);
    return [stage, ...change];
  });
  return { neutral, changes, receiver: largest.id };
}

function dispatchedTransfer(window, state) {
  const source = state.cities.changan;
  const target = state.cities.tianshui;
  const foreign = state.cities.jianye;
  function transfer(sourceStock, amount, to, expected) {
    source.storage = sourceStock;
    target.storage = 50;
    foreign.storage = 100;
    const count = state.transfers.length;
    const stats = window.executeClaudeActions('wei', [{ type: 'transfer_food', from: source.id, to, amount }]);
    const actual = [stats.executed, stats.skipped, source.storage, target.storage, foreign.storage];
    assert.deepEqual(actual, expected);
    assert.equal(state.transfers.length, count);
    return actual;
  }
  return {
    defaultHalf: transfer(1001, undefined, target.id, [1, 0, 501, 550, 100]),
    belowMinimum: transfer(999, undefined, target.id, [0, 1, 999, 50, 100]),
    limitedByStock: transfer(1000, 1500, target.id, [1, 0, 0, 1050, 100]),
    limitedByCap: transfer(15000, 12500, target.id, [1, 0, 5000, 10050, 100]),
    foreignCity: transfer(1000, 750, foreign.id, [0, 1, 1000, 50, 100]),
  };
}

function arrivalOwner(window, state) {
  const source = state.cities.changan;
  const target = state.cities.tianshui;
  const changes = [
    ['own', 'wei', false, 95],
    ['enemy', 'shu', false, 0],
    ['rebel', 'rebel', false, 0],
    ['legacy', 'wei', true, 95],
  ].map(([name, owner, legacy, received]) => {
    source.storage = 1000;
    source.transferCD = 0;
    target.fac = 'wei';
    target.storage = 10;
    assert.equal(window.doTransfer(source.id, target.id, 100, 1, 0.05, true), 100);
    assert.equal(source.storage, 900);
    assert.equal(source.transferCD, 6);
    assert.equal(state.transfers.length, 1);
    assert.equal(target.storage, 10);
    if (legacy) delete state.transfers[0].fac;
    target.fac = owner;
    window.processTransfers();
    assert.equal(target.storage, 10 + received, name);
    assert.equal(state.transfers.length, 0);
    window.processTransfers();
    assert.equal(target.storage, 10 + received, name);
    return [name, target.storage - 10, source.storage];
  });
  return { changes };
}

function cityAndUnitFood(window, state) {
  const city = state.cities.guandu;
  const gap = -window.getCityFoodNet(city);
  assert.ok(gap > 1);
  const cityFood = [gap, gap + 0.001, 1, 0].map(stock => {
    city.storage = stock;
    return [window.processCityFood(city), city.storage];
  });
  assert.deepEqual(cityFood.map(([, stock]) => Math.round(stock * 100000)), [0, 95, 0, 0]);
  assert.deepEqual(cityFood.map(([deficit]) => deficit > 0), [false, false, true, true]);

  const source = state.cities.chenliu;
  const unit = state.units.find(unit => unit.fac === 'caocao');
  state.units = [unit];
  const unitFood = [['garrison', 100, 82, 0], ['march', 100, 63, 0], ['march', 1, 0, 1]]
    .map(([status, stock, remaining, missed]) => {
      source.storage = stock;
      unit.status = status;
      window.processSupplyStatus();
      window.processUnitFood();
      const actual = [source.storage, unit._noSupplyTurns, city.storage];
      assert.deepEqual(actual, [remaining, missed, 0]);
      return [status, stock, ...actual];
    });
  return { cityFood, unitFood };
}

async function openingTurn(window, state) {
  const cities = Object.values(state.cities).filter(city => city.fac === 'caocao');
  const stock = () => cities.reduce((total, city) => total + city.storage, 0);
  const before = { turn: state.turn, stock: stock() };
  await window.nextTurn();
  const after = { turn: state.turn, stock: stock() };
  assert.equal(after.turn, before.turn + 1);
  assert.ok(Math.abs(after.stock - before.stock - 392.6208) < 1e-8);
  return { before, after, change: after.stock - before.stock };
}

const cases = {
  taxes, tribute, 'dispatched-transfer': dispatchedTransfer, 'arrival-owner': arrivalOwner,
  'city-unit-food': cityAndUnitFood, 'opening-turn': openingTurn,
};

async function main() {
  const name = process.argv[2];
  assert.ok(process.argv.length === 3 && Object.hasOwn(cases, name),
    `用法：node tests/rules/economy_balances.cjs <${Object.keys(cases).join('|')}>`);
  const is190 = name === 'opening-turn' || name === 'city-unit-food';
  const { window, state, errors } = await boot(is190 ? 'caocao' : name === 'taxes' ? 'shu' : 'wei', is190 ? '190' : '214');
  try {
    const result = await cases[name](window, state);
    assert.deepEqual(errors, [], '游戏页面不得有未处理异常');
    console.log(JSON.stringify({ case: name, ...result }));
  } finally {
    window.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
