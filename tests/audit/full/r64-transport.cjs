'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r64-transport', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(async () => {
      const from = 'chengdu';
      const to = 'luocheng';
      const city = id => G.cities[id];
      const click = selector => {
        const control = document.querySelector(selector);
        if (!control) throw Error('Missing control ' + selector);
        control.click();
      };
      const cargo = () => G.transfers.map(t => [t.from, t.to, t.fac, t.amount, t.turnsLeft, t.totalTurns]);
      const accounts = () => [city(from).storage, city(to).storage, city(from).transferCD];
      const snapshot = () => ({
        turn: G.turn, accounts: accounts(), cargo: cargo(), owners: [city(from).fac, city(to).fac],
        line: G.supplyLines[to]?.fromId ?? null, visible: document.querySelectorAll('#tQueue .tq').length,
      });
      const save = async slot => {
        if (!await saveToSlot(slot)) throw Error('Cannot save slot ' + slot);
      };
      const load = async slot => {
        if (!await loadFromSlot(slot)) throw Error('Cannot load slot ' + slot);
        renderAll();
      };

      // Keep regular city food settlement in place and measure the convoy phase separately.
      runAI = async () => {};
      rollEventsV2 = () => {};
      G.units = [];
      G.genPost = {};
      G.factions.shu._tech.researched.clear();
      G.resupplyOn = true;
      for (const c of Object.values(G.cities).filter(c => c.fac === 'shu')) c.transferCD = 8;
      Object.assign(city(from), { storage: 10000, transferCD: 0, base: { ...city(from).base, food: 1000 } });
      Object.assign(city(to), { storage: 0, transferCD: 0, pop: 100000, garrison: 0,
        billetPool: [], buildings: {}, base: { ...city(to).base, food: 0 } });
      checkResupply();
      click('#foodAlerts [onclick="confirmFALong(\'luocheng\')"]');
      const dispatched = snapshot();

      const phases = [];
      const settle = processTransfers;
      processTransfers = () => {
        const before = accounts();
        const previousLog = G.logs[0];
        settle();
        const after = accounts();
        phases.push({ turn: G.turn, delta: [after[0] - before[0], after[1] - before[1]],
          cooldown: after[2], left: cargo().map(t => t[4]),
          outcome: G.logs[0] !== previousLog && G.logs[0]?.type === 'transfer' ? G.logs[0].msg : null });
      };
      const oneTurn = nextTurn;
      let manual;
      nextTurn = () => { manual = oneTurn(); return manual; };
      click('#btnTurn');
      await manual;
      const underway = snapshot();
      await save(1);

      // Rewind after a real fast-forward settlement reaches its AI phase.
      let release;
      let ready;
      const paused = new Promise(resolve => { ready = resolve; });
      runAI = () => new Promise(resolve => { release = resolve; ready(); });
      const advancing = fastForwardTurns(5);
      await paused;
      const provisional = phases.splice(0);
      await load(1);
      const rewound = snapshot();
      runAI = async () => {};
      release();
      await advancing;
      const afterInterruption = snapshot();
      const latePhases = phases.splice(0);

      // Cancelling a standing line leaves the shipment paid and in flight.
      click('#supplyLinePanel [onclick="cancelSupplyLine(\'luocheng\')"]');
      const cancelled = snapshot();
      _triggerGentryBetray(from, 'wei');
      click('#btnTurn');
      await manual;
      const delivered = snapshot();
      const arrival = phases.splice(0);
      await save(2);
      await load(2);
      const settledReload = snapshot();
      // Restore control of the source so the cancelled line could otherwise renew.
      _triggerGentryBetray(from, 'shu');
      await fastForwardTurns(5);
      const afterDelivery = { state: snapshot(), phases: phases.splice(0) };

      await load(1);
      await fastForwardTurns(5);
      const renewed = { state: snapshot(), phases: phases.splice(0) };
      const renewalNet = Math.floor(Math.floor(getCityFoodCost(city(to)).total * 8) * 0.95);

      // If both endpoints switch to the same enemy, the paid convoy still belongs to Shu.
      await load(1);
      _triggerGentryBetray(from, 'wei');
      _triggerGentryBetray(to, 'wei');
      await fastForwardTurns(5);
      return { dispatched, underway, provisional, rewound, afterInterruption, latePhases,
        cancelled, delivered, arrival, settledReload, afterDelivery, renewed, renewalNet,
        captured: { state: snapshot(), phases: phases.splice(0) } };
    });

    const shipment = ['chengdu', 'luocheng', 'shu', 304, 2, 2];
    assert.deepEqual(result.dispatched, { turn: 1, accounts: [9680, 0, 6], cargo: [shipment],
      owners: ['shu', 'shu'], line: 'chengdu', visible: 1 });
    const { underway } = result;
    assert.equal(underway.turn, 2);
    assert.equal(underway.accounts[2], 5);
    assert.deepEqual(underway.cargo, [['chengdu', 'luocheng', 'shu', 304, 1, 2]]);
    assert.deepEqual(result.provisional.map(({ turn, delta, cooldown, left }) => [turn, delta, cooldown, left]),
      [[2, [0, 0], 5, [1]], [3, [0, 304], 4, []]]);
    assert.deepEqual(result.rewound, underway);
    assert.deepEqual(result.afterInterruption, underway);
    assert.deepEqual(result.latePhases, []);
    assert.deepEqual(result.cancelled, { ...underway, line: null });
    assert.deepEqual(result.delivered.owners, ['wei', 'shu']);
    assert.deepEqual(result.delivered.cargo, []);
    assert.equal(result.delivered.visible, 0);
    assert.deepEqual(result.arrival.map(phase => [phase.turn, phase.delta, phase.cooldown, phase.left]),
      [[3, [0, 304], 4, []]]);
    assert.match(result.arrival[0].outcome, /调粮抵达/);
    assert.deepEqual(result.settledReload, result.delivered);
    assert.equal(result.afterDelivery.state.line, null);
    assert.equal(result.afterDelivery.state.visible, 0);
    assert.deepEqual(result.afterDelivery.state.cargo, []);
    assert.deepEqual(result.afterDelivery.phases.map(phase => [phase.turn, phase.delta, phase.cooldown, phase.left, phase.outcome]),
      [4, 5, 6, 7, 8].map(turn => [turn, [0, 0], Math.max(0, 7 - turn), [], null]));

    assert.deepEqual(result.afterDelivery.state.owners, ['shu', 'shu']);
    assert.equal(result.renewed.state.turn, 7);
    assert.equal(result.renewed.state.accounts[2], 6);
    assert.equal(result.renewed.state.line, 'chengdu');
    assert.equal(result.renewed.state.visible, 1);
    assert.ok(result.renewalNet > 190, 'the standing line renewed above the minimum dispatch');
    assert.deepEqual(result.renewed.state.cargo, [['chengdu', 'luocheng', 'shu', result.renewalNet, 2, 2]]);
    assert.deepEqual(result.renewed.phases.map(phase => phase.delta[1]), [304, 0, 0, 0, 0]);

    const { captured } = result;
    assert.deepEqual(captured.state.owners, ['wei', 'wei']);
    assert.equal(captured.state.turn, 7);
    assert.equal(captured.state.accounts[2], 0);
    assert.deepEqual(captured.state.cargo, []);
    assert.equal(captured.state.visible, 0);
    assert.deepEqual(captured.phases.map(phase => [phase.turn, phase.delta, phase.cooldown, phase.left]),
      [3, 4, 5, 6, 7].map(turn => [turn, [0, 0], 7 - turn, []]));
    assert.match(captured.phases[0].outcome, /调粮失败/);
    assert.ok(captured.phases.slice(1).every(phase => phase.outcome === null));
    consoleCollector.assertClean();
    console.log('PASS transport ledgers across manual turns, fast-forward, capture, cancellation and slot reload');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
