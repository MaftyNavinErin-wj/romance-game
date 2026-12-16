'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');
const { isolated } = require('./local-dom.cjs');

const audit = battleCase('r139-debug-battle', async page => {
  await page.waitForFunction(() => window._debug?.ready);
  await page.evaluate(() => {
    const { army, stage, field, at } = battleFixture;
    const second = hexNeighbors(...at(field))[0];
    const attacker = army('wei', '曹操', 8000, {
      status: 'march', hexPath: [second], movePath: ['xuchang'], _apRemaining: 2,
    });
    const ally = army('wei', '夏侯渊', 3000);
    const defender = army('shu', '魏延', 4000, { pos: second, _retreatedThisTurn: true });
    stage(attacker, ally, defender);
    G.selUnitId = attacker.id;
    document.getElementById('_dbg_corner').click();
    window.debugBattleFixture = { attacker, ally, defender };
  });
  await page.waitForFunction(() =>
    document.getElementById('_dbg_unit_body').dataset.unitId === debugBattleFixture.attacker.id);

  const result = await page.evaluate(async () => {
    const { attacker, ally, defender } = debugBattleFixture;
    const byId = id => document.getElementById(id);
    const atk = byId('_dbg_fb_atk');
    const def = byId('_dbg_fb_def');
    const kind = byId('_dbg_fb_kind');
    const go = byId('_dbg_fb_go');
    const change = (control, value) => {
      control.value = value;
      control.dispatchEvent(new Event('change', { bubbles: true }));
    };
    change(atk, attacker.id);
    change(def, defender.id);
    change(atk, ally.id);
    const preserved = def.value === defender.id;
    const alliesExcluded = ![...def.options].some(option => [attacker.id, ally.id].includes(option.value));
    change(atk, attacker.id);

    change(kind, 'siege');
    const cities = [...byId('_dbg_fb_city').options].map(option => option.value);
    const siegeOptionsValid = cities.length > 0 && cities.every(id => G.cities[id]?.fac === defender.fac);
    change(kind, 'field');

    const snapshot = () => JSON.stringify([
      G.units, G.playerFac, G.fog, G.cities, G.diplo, G.logs, _battleReports, _pendingBattleAnimations,
    ]);
    let confirmCalls = 0;
    let accept = false;
    const realConfirm = window.confirm;
    const animate = _playBattleCollisionAnim;
    const drain = _drainPendingBattleAnimations;
    const show = showNextBattleReport;
    const skip = _baCore.shouldSkip;
    let animations = 0;
    let reportsShown = 0;
    let playerDuringAnimation;
    let skipDuringAnimation;
    let reportAtAnimation;
    window.confirm = () => (++confirmCalls, accept);
    // White-box: stub only animation and report presentation. The debug click still resolves combat.
    _playBattleCollisionAnim = async (_attackers, _defenders, report) => {
      animations++;
      playerDuringAnimation = G.playerFac;
      skipDuringAnimation = _baCore.shouldSkip();
      reportAtAnimation = report;
    };
    _drainPendingBattleAnimations = async () => {};
    showNextBattleReport = () => { reportsShown++; };
    try {
      const before = snapshot();
      const teleport = byId('_dbg_un_tp');
      teleport.click();
      const armed = _debug.teleportMode?.unitId === attacker.id;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      const escaped = !_debug.teleportMode && !teleport.classList.contains('dbg-active') && snapshot() === before;
      teleport.click();
      teleport.click();
      const toggled = !_debug.teleportMode && snapshot() === before;

      // Inject same-unit and same-side options to test the action guard independently of filtering.
      const invalid = [];
      for (const unit of [attacker, ally]) {
        const option = new Option(unit.id, unit.id);
        def.add(option);
        def.value = unit.id;
        go.click();
        invalid.push([snapshot() === before, confirmCalls]);
        option.remove();
      }
      def.value = defender.id;
      go.click();
      const cancelled = [snapshot() === before, confirmCalls];

      accept = true;
      // Use a synthetic location outside the map for the no-nearby-water preflight.
      change(kind, 'naval');
      const { hq, hr } = attacker;
      attacker.hq = attacker.hr = -20;
      const dryBefore = snapshot();
      const realError = console.error;
      const rejected = [];
      console.error = (label, error) => {
        if (label === '[Debug] forceBattle:') rejected.push(error.message);
        else realError(label, error);
      };
      try {
        go.click();
        await new Promise(resolve => setTimeout(resolve, 0));
      } finally {
        console.error = realError;
      }
      const dryUnchanged = dryBefore === snapshot();
      Object.assign(attacker, { hq, hr });

      change(kind, 'field');
      go.click();
      await new Promise(resolve => setTimeout(resolve, 0));
      return {
        preserved, alliesExcluded, siegeOptionsValid, armed, escaped, toggled, invalid, cancelled,
        dryUnchanged, navalRejected: rejected.length === 1 && rejected[0].includes('12'),
        confirmCalls, animations, reportsShown, playerDuringAnimation, skipDuringAnimation,
        playerAfter: G.playerFac, skipRestored: _baCore.shouldSkip === skip,
        oneActualReport: _battleReports.length === 1 && reportAtAnimation === _battleReports[0],
        battleOccurred: getUnitTroops(attacker) < 8000 || getUnitTroops(defender) < 4000,
      };
    } finally {
      window.confirm = realConfirm;
      _playBattleCollisionAnim = animate;
      _drainPendingBattleAnimations = drain;
      showNextBattleReport = show;
    }
  });
  assert.deepEqual(result, {
    preserved: true, alliesExcluded: true, siegeOptionsValid: true, armed: true, escaped: true, toggled: true,
    invalid: [[true, 0], [true, 0]], cancelled: [true, 1],
    dryUnchanged: true, navalRejected: true, confirmCalls: 3,
    animations: 1, reportsShown: 1, playerDuringAnimation: 'shu', skipDuringAnimation: false,
    playerAfter: 'wei', skipRestored: true, oneActualReport: true, battleOccurred: true,
  });
});

const run = (launch = isolated) => audit(name => launch(name, { bootstrap: "location.hash = 'debug';" }));

module.exports = { run };
