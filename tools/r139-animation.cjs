'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const animation = battleCase('r139-animation-and-report', async page => {
  const result = await page.evaluate(async () => {
    const { army, field, at, stage, roll } = battleFixture;
    const el = id => document.getElementById(id);
    const player = army('wei', '\u5f20\u8fbd', 9000);
    const enemy = army('shu', '\u9b4f\u5ef6', 4500, { pos: hexNeighbors(...at(field))[0] });
    stage(player, enemy);
    enemy._retreatedThisTurn = true;
    const atk = [player], def = [enemy];
    renderAll();
    const snap = Object.fromEntries([player, enemy].map(u =>
      [u.id, { hq: u.hq, hr: u.hr, troops: getUnitTroops(u) }]));
    G.fog[G.playerFac] = { [hkey(player.hq, player.hr)]: FOG_VISIBLE };

    // Run actual animation callbacks against a virtual clock. jsdom does not
    // validate SVG geometry, paint, CSS transitions or Web Animations.
    const original = [window.setTimeout, window.clearTimeout, window.requestAnimationFrame];
    let now = 0, ticket = 0;
    const tasks = new Map();
    const schedule = (fn, delay = 0, ...args) => {
      tasks.set(++ticket, { fn, at: now + Number(delay), args });
      return ticket;
    };
    window.setTimeout = schedule;
    window.clearTimeout = id => tasks.delete(id);
    window.requestAnimationFrame = fn => schedule(() => fn(now), 32);
    Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
    const layers = new Set();
    const collect = () => document.querySelectorAll('g[class$="-anim-layer"], .duel-prelude-layer')
      .forEach(node => layers.add(node.getAttribute('class')));
    const tick = async () => {
      for (let micro = 0; micro < 12; micro++) await Promise.resolve();
      collect();
      const next = [...tasks].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) return;
      const [id, task] = next;
      tasks.delete(id);
      now = task.at;
      task.fn(...task.args);
    };
    const until = async (ready, label) => {
      for (let n = 0; n < 2500 && !ready(); n++) await tick();
      if (!ready()) throw Error('Virtual clock stalled: ' + label);
    };
    const settle = async (promise, label) => {
      let done = false;
      promise.then(() => { done = true; }, error => { done = error; });
      await until(() => done, label);
      if (done !== true) throw done;
    };
    const clean = () => !_battleAnimating &&
      !document.querySelector('g[class$="-anim-layer"], .duel-prelude-layer, #unitsLayer g[style*="visibility: hidden"]');
    const report = { atkWins: true, atkLost: 0, defLost: 180, defFac: 'shu' };
    const city = G.cities.shangyong;
    const actualExp = applyBattleExp;
    const applied = [];
    applyBattleExp = r => { applied.push(r.node); return actualExp(r); };
    try {
      // White-box queue fixture. The real playback implementations run in order.
      const queue = [
        { kind: 'camp', report: { ...report, type: 'camp', mode: 'raid' } },
        { kind: 'ambush', report: { type: 'ambush', terrainType: 'hill', ambushHit: true,
          ambushWins: true, ambushLost: 0, victimLost: 250 } },
        { kind: 'siege', city: { ...city, ...CITY_MAP[city.id], x: null, y: null },
          report: { ...report, type: 'siege', cityBreach: false } },
        { kind: 'naval', report: { ...report, type: 'battle', isNaval: true, fireResult: { success: true } } },
      ].map(req => ({ ...req, attackers: atk, defenders: def, posSnap: snap }));
      _pendingBattleAnimations.push(...queue);
      const pending = G._pendingEvent;
      G._pendingEvent = { auditBarrier: true };
      const drain = _drainPendingBattleAnimations();
      await tick();
      const waited = _pendingBattleAnimations.length === 4 && layers.size === 0;
      G._pendingEvent = pending;
      await settle(drain, 'queued battle animations');
      const played = [...layers];
      const queueClean = clean() && !_pendingBattleAnimations.length;

      layers.clear();
      const duel = { atkName: player.squads[0].genName, defName: enemy.squads[0].genName,
        outcome: 'atkWin', duelKillResult: { result: 'wounded' } };
      const positions = [player, enemy].map(u => hexToPixel(u.hq, u.hr));
      await settle(_playDuelPreludeAnim(duel, ...positions), 'duel prelude');
      const duelPlayed = layers.has('duel-prelude-layer') && clean();

      // A real field engagement through the fight control, followed by report
      // acknowledgement and a duplicate close. Instrument the XP call-through.
      roll(.01);
      G.fog[G.playerFac] = { [hkey(player.hq, player.hr)]: FOG_VISIBLE };
      _pendingBattleConfirms.push({ playerSide: atk, enemySide: def,
        playerIsAttacker: true, nodeLabel: 'R139 field' });
      _showNextBattleConfirm();
      if (!_currentBattleConfirm) throw Error('Field confirmation rejected staged contact');
      el('duelBtn_' + player.squads[0].genName).click();
      el('bcBtnFight').click();
      el('bcBtnFight').click();
      await until(() => !!document.querySelector('.battle-anim-layer') || !!_currentBattleReport,
        'field collision started');
      const animBeforeReport = _battleAnimating && !_currentBattleReport && _battleReports.length === 1;
      showNextBattleReport();
      await until(() => !!_currentBattleReport, 'field report');
      const fieldReport = _currentBattleReport;
      const visible = el('battleModal').style.display === 'flex' &&
        el('brTitle').textContent.includes('R139 field') && el('brBody').textContent.length > 0;
      const fieldPlayed = layers.has('battle-anim-layer') && clean();
      const close = el('battleModal').querySelector('button[onclick="closeBattleModal()"]');
      close.click();
      close.click();
      const fieldClosed = !_currentBattleReport && el('battleModal').style.display === 'none' &&
        !_battleReports.length;

      // Fast-forward drains actual report XP and removes queued animations.
      // A hidden participant location also suppresses the direct collision entry.
      layers.clear();
      G.fog[G.playerFac] = {};
      await settle(_playBattleCollisionAnim(atk, def, fieldReport, snap), 'hidden battle');
      const hiddenSkipped = layers.size === 0 && clean();
      _fastForward = true;
      _pendingBattleAnimations.push(...queue);
      _battleReports.push({ ...fieldReport, node: 'R139 skipped report A' },
        { ...fieldReport, node: 'R139 skipped report B' });
      await _drainPendingBattleAnimations();
      showNextBattleReport();
      showNextBattleReport();
      const skipped = clean() && !_pendingBattleAnimations.length && !_battleReports.length &&
        !_currentBattleReport && el('battleModal').style.display === 'none';
      return { played, queueClean, waited, duelPlayed, animBeforeReport, visible, fieldPlayed,
        fieldClosed, hiddenSkipped, skipped, applied };
    } finally {
      _fastForward = false;
      applyBattleExp = actualExp;
      [window.setTimeout, window.clearTimeout, window.requestAnimationFrame] = original;
      delete performance.now;
    }
  });
  assert.equal(result.waited, true);
  assert.deepEqual(result.played, ['camp-anim-layer', 'ambush-anim-layer', 'siege-anim-layer', 'naval-anim-layer']);
  for (const key of ['queueClean', 'duelPlayed', 'animBeforeReport', 'visible', 'fieldPlayed', 'fieldClosed', 'hiddenSkipped', 'skipped']) {
    assert.equal(result[key], true, key);
  }
  assert.deepEqual(result.applied, ['R139 field', 'R139 skipped report A', 'R139 skipped report B']);
});

async function run(launch) {
  await animation(launch);
}

module.exports = { run };
