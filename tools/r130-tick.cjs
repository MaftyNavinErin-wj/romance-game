'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const settlement = battleCase('r130-tick-settlement', async page => {
  const before = await page.evaluate(() => {
    const { army, stage } = battleFixture;
    const home = CITY_MAP.xuchang;
    const pos = { col: home.q, row: home.r };
    const watcher = name => army('wei', name, 1000, { pos, status: 'garrison' });
    const waiting = watcher('张辽');
    const missing = watcher('徐晃');
    const rewarded = watcher('曹仁');
    const remote = army('shu', '赵云', 1000, {
      pos: battleFixture.field, status: 'camp', _noSupplyTurns: 20,
    });
    stage(waiting, missing, rewarded, remote);
    runAI = async () => {};
    processReinforcement = rollEventsV2 = () => {};
    // Keep the supply input deterministic while running actual starvation and experience settlement.
    const supplied = isUnitSupplied;
    isUnitSupplied = unit => unit !== remote && supplied(unit);
    const watch = targetId => ({ targetId, expireTurn: G.turn + 3 });
    waiting._starvWatch = watch(rewarded.id);
    missing._starvWatch = watch('departed-unit');
    rewarded._starvWatch = watch(remote.id);
    G._battleRelDedup_wei_shu = true;
    G._battleRelDedup_wu_shu = true;
    G._threatBonus = { wei: { shu: 25, wu: 10 }, wu: { shu: 5 } };
    const eligible = G.genPendingPool.filter(gen => gen._pendingFac === 'wei');
    const [arriving, future, unavailable] = eligible;
    const existing = G.generals.wei.find(gen => gen.name === '张辽');
    arriving.minTurn = G.turn + 1;
    future.minTurn = G.turn + 20;
    unavailable.minTurn = G.turn + 1;
    unavailable._pendingFac = 'missing-faction';
    const duplicate = { ...existing, _pendingFac: 'wei', minTurn: G.turn + 1, war: -1 };
    G.genPendingPool = [arriving, duplicate, future, unavailable];
    window.tickAudit = { waiting, missing, rewarded, remote, arriving, existing, future, unavailable };
    return { turn: G.turn, name: arriving.name, exp: rewarded.exp ?? 0, level: rewarded.level || 1 };
  });

  await page.locator('#btnTurn').click();
  await page.waitForFunction(turn => G.turn === turn + 1 && !document.getElementById('btnTurn').disabled, before.turn);
  const after = await page.evaluate(() => {
    const { waiting, missing, rewarded, remote, arriving, existing, future, unavailable } = tickAudit;
    const roster = G.generals.wei;
    const enlisted = roster.find(gen => gen.name === arriving.name);
    const expected = { exp: 0, level: 1 };
    addUnitExp(expected, 200);
    return {
      dedup: Object.keys(G).filter(key => key.startsWith('_battleRelDedup_')),
      threat: G._threatBonus,
      watches: [waiting._starvWatch?.targetId === rewarded.id, !!missing._starvWatch, !!rewarded._starvWatch],
      starved: !G.units.includes(remote) && getUnitTroops(remote) === 0,
      reward: [rewarded.exp, rewarded.level], expectedReward: [expected.exp, expected.level],
      queue: [G.genPendingPool.length, G.genPendingPool[0] === future],
      roster: [roster.filter(gen => gen.name === existing.name).length, roster.includes(existing), existing.war > 0,
        !!enlisted, enlisted !== arriving, GEN_MAP[arriving.name] === enlisted,
        roster.some(gen => gen.name === unavailable.name)],
      joined: [G.genJoinTurn[arriving.name], G.genJoinSource[arriving.name], G.genOrigFac[arriving.name],
        G.genMerit[arriving.name], _scenarioMaterialized.initialMerit[arriving.name] ?? 10],
      chronicle: G.genChronicle[arriving.name].length,
      notified: G.logs.some(entry => JSON.stringify(entry).includes(arriving.name)),
    };
  });
  assert.deepEqual(after.dedup, []);
  assert.deepEqual(after.threat, { wei: { shu: 15 } });
  assert.deepEqual(after.watches, [true, false, false]);
  assert.ok(after.starved);
  assert.deepEqual([before.exp, before.level], [0, 1]);
  assert.deepEqual(after.reward, after.expectedReward);
  assert.deepEqual(after.queue, [1, true]);
  assert.deepEqual(after.roster, [1, true, true, true, true, true, false]);
  assert.deepEqual(after.joined, [before.turn + 1, 'member', 'wei', after.joined[4], after.joined[4]]);
  assert.equal(after.chronicle, 1);
  assert.ok(after.notified, before.name);
});

const envoy = battleCase('r130-tick-envoy', async page => {
  const base = await page.evaluate(() => {
    battleFixture.stage();
    battleFixture.roll(0);
    runAI = async () => {};
    rollEventsV2 = () => {};
    G.diplo['wei-wu'].status = 'neutral';
    G.diplo['wei-wu'].rel = 40;
    G.factions.wei.res.gold = 2000;
    stratEnvoy('wu');
    const sent = structuredClone(G._pendingEnvoyIntel);
    // A younger entry must not prevent the first mature dispatch from being selected.
    G._pendingEnvoyIntel.unshift({ targetFid: 'shu', turn: G.turn + 1 });
    G._pendingEnvoyIntel.push({ targetFid: 'shu', turn: G.turn });
    battleFixture.roll(.99);
    return { turn: G.turn, sent, title: getFactionDef('wu').full };
  });
  assert.deepEqual(base.sent, [{ targetFid: 'wu', turn: base.turn }]);
  const advance = () => page.locator('#btnTurn').click();
  const modal = page.locator('#_envoyModal');
  await advance();
  await modal.waitFor();
  assert.match(await modal.innerText(), /使者归报.*当前拥城\d+座/s);
  assert.ok((await modal.innerText()).includes(base.title));
  assert.deepEqual(await page.evaluate(() => [G.turn, G._activeEnvoyIntel.targetFid, G._pendingEnvoyIntel]),
    [base.turn + 1, 'wu', [{ targetFid: 'shu', turn: base.turn + 1 }, { targetFid: 'shu', turn: base.turn }]]);
  await advance();
  assert.equal(await page.evaluate(() => G.turn), base.turn + 1);
  await modal.locator('button').click();
  await advance();
  await modal.waitFor();
  assert.deepEqual(await page.evaluate(() => [G.turn, G._activeEnvoyIntel.targetFid, G._pendingEnvoyIntel]),
    [base.turn + 2, 'shu', [{ targetFid: 'shu', turn: base.turn }]]);
  await modal.locator('button').click();
  assert.equal(await modal.count(), 0);
});

const delayedReport = battleCase('r130-tick-delayed-report', async page => {
  const before = await page.evaluate(() => {
    const { army, field, roll, stage } = battleFixture;
    const near = hexNeighbors(field.col, field.row)[0];
    const a = army('wei', '张辽', 8000, { pos: field, status: 'ambush' });
    const d = army('shu', '赵云', 3500, { pos: near, status: 'halt' });
    stage();
    roll(.99);
    rollEventsV2 = () => {};
    const reports = [];
    const failures = [];
    const error = console.error;
    console.error = (...args) => {
      const [message, reason] = args;
      if ((message === '[drainAnim] fatal:' && reason?.message === 'test animation rejection') ||
          (message === '弹窗链异常:battleReport' && reason?.message === 'test report failure')) {
        failures.push([message, reason.message]);
      } else error(...args);
    };
    const show = showNextBattleReport;
    showNextBattleReport = () => {
      const turn = G.turn;
      reports.push([turn, document.getElementById('btnTurn').disabled, _battleReports.length]);
      if (reports.length === 2) throw new Error('test report failure');
      return show();
    };
    // Inject one rejection after the actual animation queue drain resolves.
    const drain = _drainPendingBattleAnimations;
    _drainPendingBattleAnimations = async () => {
      await drain();
      throw new Error('test animation rejection');
    };
    const base = G.turn;
    runAI = async () => {
      const report = resolveAmbush([a], [d], 'plain', false);
      report.node = '回合战报';
      _battleReports.push(report);
      if (G.turn === base + 1) _pendingBattleAnimations.push({ kind: 'battle', report });
    };
    window.tickReportAudit = { reports, failures, show };
    return base;
  });
  const advance = () => page.locator('#btnTurn').click();
  const modal = page.locator('#battleModal');
  const close = modal.locator('button[onclick="closeBattleModal()"]');
  await advance();
  await close.waitFor();
  assert.match(await page.locator('#brTitle').innerText(), /回合战报/);
  assert.deepEqual(await page.evaluate(() => [tickReportAudit.reports, tickReportAudit.failures,
    _pendingBattleAnimations.length, _battleReports.length, !!_currentBattleReport]),
  [[[before + 1, false, 1]], [['[drainAnim] fatal:', 'test animation rejection']], 0, 0, true]);
  await close.click();
  await advance();
  await page.waitForFunction(() => tickReportAudit.failures.length === 2);
  assert.deepEqual(await page.evaluate(() => [tickReportAudit.reports[1], tickReportAudit.failures[1],
    _battleReports.length, _currentBattleReport]),
  [[before + 2, false, 1], ['弹窗链异常:battleReport', 'test report failure'], 1, null]);
  // Verify that the intact queue still renders through the normal report renderer.
  await page.evaluate(() => tickReportAudit.show());
  await close.waitFor();
  await close.click();
  assert.deepEqual(await page.evaluate(() => [_battleReports.length, _currentBattleReport]), [0, null]);
});

const fastForward = battleCase('r130-tick-fast-forward', async page => {
  const before = await page.evaluate(() => {
    battleFixture.stage();
    battleFixture.roll(.99);
    const base = G.turn;
    const chosen = [];
    const yieldAt = [];
    runAI = async () => {
      if ((G.turn - base) % 5 === 0) setTimeout(() => yieldAt.push([G.turn - base, _fastForward]), 0);
    };
    rollEventsV2 = () => {
      const offset = G.turn - base;
      if (offset > 2) return;
      const def = {
        id: 'tick-forward-' + offset, name: '自动结算检查', icon: '◆', category: 'tick-audit',
        oneTime: true, cooldown: 20,
        choices: () => ['disabled', 'selected', 'later'].map((name, i) => ({
          disabled: offset === 2 || i === 0,
          effect: () => chosen.push([offset, name]),
        })),
      };
      G._pendingEvent = { def, ctx: { fid: G.playerFac }, fid: G.playerFac };
    };
    window.tickFastAudit = { chosen, yieldAt };
    return base;
  });
  await page.locator('[onclick="switchTab(\'stats\')"]').click();
  await page.evaluate(() => {
    const select = document.getElementById('ffSelect');
    select.value = '10';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#btnFastForward').click();
  await page.waitForFunction(turn => G.turn === turn + 10 && !_fastForward, before);
  const after = await page.evaluate(() => ({
    chosen: tickFastAudit.chosen, yields: tickFastAudit.yieldAt, pending: G._pendingEvent,
    fired: [G._eventFired['tick-forward-1'], G._eventFired['tick-forward-2']],
    cooldown: [G._eventCooldown['tick-forward-1'], G._eventCooldown['tick-forward-2']],
    buttons: ['btnFastForward', 'btnTurn'].map(id => document.getElementById(id).disabled),
  }));
  assert.deepEqual(after, { chosen: [[1, 'selected']], yields: [[5, true], [10, true]], pending: null,
    fired: [before + 1, before + 2], cooldown: [11, 12], buttons: [false, false] });

  const interrupted = await page.evaluate(async () => {
    const base = G.turn;
    let switchedAt;
    rollEventsV2 = () => {};
    runAI = async () => {
      if (G.turn !== base + 5) return;
      setTimeout(() => {
        switchedAt = G.turn - base;
        backToTitle();
      }, 0);
    };
    await fastForwardTurns(10);
    return [switchedAt, G.turn - base, _fastForward, !!document.getElementById('titleScreen'),
      !document.getElementById('mapRoot'), !document.getElementById('btnTurn').disabled];
  });
  assert.deepEqual(interrupted, [5, 5, false, true, true, true]);
});

async function run(launch) {
  for (const audit of [settlement, envoy, delayedReport, fastForward]) await audit(launch);
}

module.exports = { run };
