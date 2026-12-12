'use strict';

const assert = require('node:assert/strict');
const { boot } = require('../../rules/economy_harness.cjs');

function click(window, selector) {
  const button = window.document.querySelector(selector);
  assert.ok(button, selector);
  button.click();
}

function checkPolicyAndLabor(window, state, unit) {
  const faction = state.factions.wei;
  const city = state.cities.changan;
  window.renderAll();
  click(window, '#polRow [onclick="setPolicy(\'elit\')"]');
  assert.equal(faction.policyId, 'elit');
  assert.match(window.document.querySelector('#polRow .active').textContent, /精兵/);
  faction.res.gold = 1;
  faction._salaryDebt = 0;
  city.storage = 1000000;
  unit.squads.forEach(squad => {
    Object.assign(squad, { troops: 1000, maxTroops: 2000, _musterTarget: 0 });
  });
  const troops = () => unit.squads.reduce((sum, squad) => sum + squad.troops, 0);
  const before = troops();
  window.processReinforcement();
  assert.equal(troops(), before + 20);
  assert.equal(faction.res.gold, 0);
  window.processReinforcement();
  assert.equal(troops(), before + 20);
  assert.equal(faction.res.gold, 0);

  const construction = { id: 'farm', targetLevel: 1, turnsLeft: 5, totalTurns: 5 };
  city.prefect = null;
  city.buildQueue = [construction];
  faction._postBuffs = {};
  window.Math.random = () => 0.20;
  click(window, '#corveeRow [onclick="setCorvee(\'high\')"]');
  assert.equal(faction.corveeId, 'high');
  assert.match(window.document.querySelector('#corveeRow .active').textContent, /重徭/);
  window.processBuildQueues();
  assert.equal(construction.turnsLeft, 3);
  click(window, '#corveeRow [onclick="setCorvee(\'low\')"]');
  assert.equal(faction.corveeId, 'low');
  window.processBuildQueues();
  assert.equal(construction.turnsLeft, 2);
}

function checkOrders(window, state, unit) {
  const money = state.factions.wei.res;
  const stock = () => [money.gold, money.wood];
  const btn = action => `#rightContent button[onclick="${action}('${unit.id}')"]`;
  const { q, r } = window.eval('CITY_MAP.changan');
  const wild = window.hexNeighbors(q, r).find(({ col, row }) =>
    !window.eval(`HEX_CITY[hkey(${col}, ${row})]`) && !window.isWaterHex(col, row));
  Object.assign(unit, { hq: wild.col, hr: wild.row, status: 'halt' });
  Object.assign(money, { gold: 1000, wood: 1000 });
  state.activeTab = 'mil';
  state.selUnitId = unit.id;
  window.renderAll();
  const cost = window.getCampCost('wei');
  click(window, btn('setCamp'));
  assert.deepEqual(stock(), [1000 - cost.gold, 1000 - cost.wood]);
  const paid = stock();
  click(window, btn('cancelSpecialStatus'));
  assert.equal(unit.status, 'camp');
  assert.equal(unit.campMobilizeTurns, 1);
  assert.equal(window.document.querySelector(btn('cancelSpecialStatus')), null);
  window.processMobilizing();
  assert.equal(unit.status, 'halt');
  assert.equal(unit.campMobilizeTurns, 0);
  assert.deepEqual(stock(), paid);

  window.renderAll();
  click(window, btn('setAmbush'));
  assert.equal(unit.status, 'ambush');
  click(window, btn('cancelSpecialStatus'));
  assert.equal(unit.status, 'halt');
  assert.deepEqual(stock(), paid);

  const enemyCity = state.cities.shangyong;
  Object.assign(unit, { status: 'siege', siegeTarget: enemyCity.id, _siegeTurnCount: 2 });
  window.renderAll();
  click(window, btn('cancelSiege'));
  assert.equal(unit.status, 'halt');
  assert.equal(unit.siegeTarget, null);
  assert.equal(unit._siegeTurnCount, 0);
  const decay = enemyCity.siegeDecay;
  window.processSiegeDecay();
  assert.equal(enemyCity.siegeDecay, decay);
  assert.deepEqual(stock(), paid);

  let message;
  const counts = unit.squads.map((squad, index) => {
    const count = (index + 1) * 100;
    window.setRetainers(squad.genName, count);
    return count;
  });
  const retainers = () => unit.squads.map(squad => window.getRetainers(squad.genName));
  window.confirm = prompt => { message = prompt; return false; };
  click(window, btn('disbandUnit'));
  assert.match(message, /将永久损失/);
  assert.ok(state.units.includes(unit));
  assert.equal(state.selUnitId, unit.id);
  assert.deepEqual(retainers(), counts);
  window.confirm = () => true;
  click(window, btn('disbandUnit'));
  assert.ok(!state.units.includes(unit));
  assert.equal(state.selUnitId, null);
  assert.deepEqual(retainers(), counts.map(() => 0));
  assert.deepEqual(stock(), paid);
}

async function main() {
  const { window, state, errors } = await boot('wei', '214');
  try {
    const unit = state.units.find(unit => unit.fac === 'wei');
    const { q, r } = window.eval('CITY_MAP.changan');
    Object.assign(unit, { hq: q, hr: r, status: 'garrison', mobilizingTurns: 0 });
    state.units = [unit];
    checkPolicyAndLabor(window, state, unit);
    checkOrders(window, state, unit);
    assert.deepEqual(errors, []);
    console.log('PASS: reinforcement and corvee policy, camp charges, withdrawal and disband controls');
  } finally {
    window.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
