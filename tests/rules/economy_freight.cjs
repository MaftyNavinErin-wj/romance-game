'use strict';

const assert = require('node:assert/strict');
const { boot } = require('./economy_harness.cjs');

const donor = 'changan';
const first = 'tianshui';
const second = 'anding';
const targets = [first, second];
const cases = ['first', 'long-first', 'long-renewal', 'cancel', 'stale-once', 'stale-long'];

async function advance(window, state) {
  for (let i = 0; state._pendingEvent && i < 15; i++) {
    const choices = Array.from(window.document.querySelectorAll('#eventModalBody [onclick^="resolveEventChoice"]'));
    // Keep the freight fixture independent of appointments and their bonuses.
    const postpone = choices.find(button => button.textContent.includes('暂缓册封'));
    const choice = postpone || choices[0];
    assert.ok(choice, '待决事件必须有可点击的选项');
    choice.click();
    await new Promise(resolve => setTimeout(resolve, 135));
  }
  // Let delayed battle and court dialogs appear before using their normal controls.
  const waitingForDecision = () => window.eval(`
    _marchAnimating || _pendingBattleAnimations.length
    || _pendingBattleConfirms.length || _currentBattleConfirm
    || _battleReports.length || _currentBattleReport
    || _activeCourtCouncil || window._pendingCourtCouncil
  `);
  for (let attempt = 0; waitingForDecision(); attempt++) {
    assert.ok(attempt < 300, 'Battle reports and scheduled court must finish before advancing');
    const battle = window.document.querySelector('#battleConfirmModal');
    const report = window.document.querySelector('#battleModal');
    const court = window.document.querySelector('#courtModal');
    if (battle.style.display === 'flex') {
      const retreat = battle.querySelector('#bcBtnRetreat');
      (retreat.disabled ? battle.querySelector('#bcBtnFight') : retreat).click();
    } else if (report.style.display === 'flex') {
      report.querySelector('.br-btn-row button').click();
    } else if (court.style.display === 'flex') {
      const count = court.querySelectorAll('.court-card').length >= 3 ? 2 : 1;
      for (let index = 0; index < count; index++) court.querySelectorAll('.court-card')[index].click();
      court.querySelector('#_courtBtnOk').click();
      assert.equal(court.style.display, 'none');
    }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  const before = state.turn;
  await window.nextTurn();
  assert.equal(state.turn, before + 1, '推进必须实际结算一旬');
}

function foodButton(window, action, city) {
  return window.document.querySelector(`#foodAlerts [onclick="${action}('${city}')"]`);
}

function clickFood(window, action, city) {
  const button = foodButton(window, action, city);
  assert.ok(button, `告急卡缺少 ${action} ${city} 按钮`);
  button.click();
}

function snapshot(state) {
  return {
    stock: state.cities[donor].storage,
    cooldown: state.cities[donor].transferCD,
    pending: Array.from(state.transfers)
      .filter(transfer => transfer.from === donor && targets.includes(transfer.to))
      .map(transfer => ({ to: transfer.to, net: transfer.amount, left: transfer.turnsLeft })),
    destinations: targets.map(city => state.cities[city].storage),
    lines: targets.map(city => state.supplyLines?.[city]?.fromId ?? null),
  };
}

function assertFirst(before, after, long) {
  assert.equal(before.cooldown, 0);
  assert.deepEqual(before.pending, []);
  assert.equal(before.stock - after.stock, 388, '长安首单应扣 388 石');
  assert.equal(after.cooldown, 6);
  assert.deepEqual(after.pending, [{ to: first, net: 368, left: 2 }]);
  assert.deepEqual(after.destinations, before.destinations, '发货时收粮城尚未入库');
  assert.deepEqual(after.lines, [long ? donor : null, null]);
}

function assertFirstArrival(window, state) {
  const before = snapshot(state);
  for (let tick = 1; tick <= 3; tick++) {
    window.processTransfers();
    const after = snapshot(state);
    assert.equal(after.cooldown, 6 - tick);
    assert.equal(after.stock, before.stock, '渠道结算不得再次扣发货城');
    assert.deepEqual(after.destinations.map((stock, index) => Math.round(stock - before.destinations[index])),
      [tick >= 2 ? 368 : 0, 0], '天水只在第 2 次结算入库一次，安定无长安发货');
    assert.deepEqual(after.pending, tick === 1 ? [{ to: first, net: 368, left: 1 }] : []);
  }
}

function assertRenewal(window, state) {
  const before = snapshot(state);
  for (let cooldown = 3; cooldown > 0; cooldown--) {
    assert.equal(state.cities[donor].transferCD, cooldown);
    window.checkResupply();
    assert.deepEqual(snapshot(state), { ...before, cooldown }, '冷却完成前长期线不得续发');
    window.processTransfers();
  }
  assert.equal(state.cities[donor].transferCD, 0);
  window.checkResupply();
  const renewed = snapshot(state);
  assert.equal(before.stock - renewed.stock, 388);
  assert.equal(renewed.cooldown, 6);
  assert.deepEqual(renewed.pending, [{ to: first, net: 368, left: 2 }]);
  window.checkResupply();
  assert.deepEqual(snapshot(state), renewed, '续单后同旬再查缺粮不得重复发货');
  return renewed;
}

async function verify(name) {
  const { window, state, errors } = await boot('wei', '214');
  try {
    if (!state.resupplyOn) window.document.querySelector('#resTog').click();
    while (state.turn < 11) await advance(window, state);
    const cardDonor = city => state.foodAlertCards.find(card => card.cityId === city)?.donor?.id;
    for (const city of targets) assert.equal(cardDonor(city), donor, `${city} 应显示长安为来源`);

    const before = snapshot(state);
    const isLongFirst = name === 'long-first' || name === 'long-renewal';
    clickFood(window, isLongFirst ? 'confirmFALong' : 'confirmFAOnce', first);
    const afterFirst = snapshot(state);
    assertFirst(before, afterFirst, isLongFirst);
    assert.notEqual(window.findBestDonor(second)?.id, donor, '新寻仓必须排除冷却中的长安');

    if (name === 'cancel') {
      clickFood(window, 'dismissFA', second);
      assert.ok(!state.foodAlertCards.some(card => card.cityId === second), '忽略应关闭安定告急卡');
      assert.deepEqual(snapshot(state), afterFirst, '忽略安定不扣粮、不增在途、不改变冷却');
    }
    if (name === 'stale-once' || name === 'stale-long') {
      const action = name === 'stale-once' ? 'confirmFAOnce' : 'confirmFALong';
      const staleButton = cardDonor(second) === donor && foodButton(window, action, second);
      if (staleButton) staleButton.click();
      const afterSecond = snapshot(state);
      console.log(JSON.stringify({ case: name, turn: state.turn, clickedStaleCard: !!staleButton,
        before, afterFirst, afterSecond }));
      assert.deepEqual(afterSecond, afterFirst, '旧安定卡不得再次扣冷却中长安的粮、创建在途或锁定补给线');
    }

    assertFirstArrival(window, state);
    const arrival = snapshot(state);
    const renewal = name === 'long-renewal' ? assertRenewal(window, state) : undefined;
    assert.deepEqual(errors, [], '游戏页面不得有未处理异常');
    if (!name.startsWith('stale-')) {
      console.log(JSON.stringify({ case: name, turn: state.turn, before, afterFirst, arrival, renewal }));
    }
  } finally {
    window.close();
  }
}

const requested = process.argv[2];
if (process.argv.length !== 3 || !cases.includes(requested)) {
  console.error(`用法：node tests/rules/economy_freight.cjs <${cases.join('|')}>`);
  process.exitCode = 2;
} else {
  verify(requested).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
