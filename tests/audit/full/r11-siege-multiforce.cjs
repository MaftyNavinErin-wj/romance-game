'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r11-siege-multiforce');
  try {
    await setup(page, 'field');
    const decay = await page.evaluate(() => {
      const city = G.cities.xiangyang;
      const { q, r } = CITY_MAP[city.id];
      const otherCity = G.cities.shangyong;
      const otherBefore = otherCity.siegeDecay;
      const make = (name, troops, type, fac, status) => Object.assign(createUnit({
        fac, spawnCityId: city.id, squads: [{ genName: name, type, troops, maxTroops: troops, morale: 80 }],
      }), { status, hq: q, hr: r, _arrivedThisTurn: false,
        siegeTarget: status === 'siege' ? city.id : null });
      const a = make('吴懿', 1500, 'heavy', 'shu', 'siege');
      const b = make('王平', 900, 'siege', 'shu', 'siege');
      const d = make('满宠', 1000, 'heavy', 'wei', 'garrison');
      const offTarget = make('伊籍', 10000, 'siege', 'shu', 'siege');
      offTarget.siegeTarget = null;
      const offset = hexNeighbors(q, r)[0];
      Object.assign(a, { hq: offset.col, hr: offset.row });
      Object.assign(b, { hq: offset.col, hr: offset.row });
      Object.assign(offTarget, { hq: offset.col, hr: offset.row });
      const oldBuildings = city.buildings;
      const oldGarrison = city.garrison;
      const oldDecay = city.siegeDecay;
      const oldFac = city.fac;
      city.fac = 'wei';
      city.garrison = 200;
      G.units = [a, b, d, offTarget];
      try {
        city.siegeDecay = 0.2;
        processSiegeDecay();
        const first = city.siegeDecay;
        processSiegeDecay();
        const second = city.siegeDecay;
        const turns = [a._siegeTurnCount, b._siegeTurnCount, offTarget._siegeTurnCount ?? 0];
        d._arrivedThisTurn = true;
        processSiegeDecay();
        const reinforced = city.siegeDecay;
        const wall = level => {
          city.buildings = { ...oldBuildings, wall: level };
          city.siegeDecay = 0;
          return getSiegeDefMult(city);
        };
        const noWall = wall(0), capped = wall(3), overflow = wall(8);
        city.siegeDecay = 0.25;
        const current = getSiegeDefMult(city);
        const projected = _getSiegeDefMultWithDecay(city, 0.75);
        const full = _getSiegeDefMultWithDecay(city, 1.5);
        return { first, second, turns, reinforced, noWall, capped, overflow, current,
          projected, full, gentry: getGentryDefMult(city.id), otherBefore, otherAfter: otherCity.siegeDecay };
      } finally {
        city.fac = oldFac;
        city.buildings = oldBuildings;
        city.garrison = oldGarrison;
        city.siegeDecay = oldDecay;
      }
    });
    const near = (actual, expected) =>
      assert.ok(Math.abs(actual - expected) < 1e-10, `expected ${expected}, received ${actual}`);
    const exponent = 0.35 * 2 * 1.30 * 0.70;
    near(decay.first, 1 - 0.8 * Math.exp(-exponent));
    near(decay.second, 1 - 0.8 * Math.exp(-2 * exponent));
    assert.deepEqual(decay.turns, [2, 2, 0]);
    assert.equal(decay.reinforced, 0);
    assert.equal(decay.otherAfter, decay.otherBefore);
    near(decay.capped - decay.noWall, 0.15 * decay.gentry);
    assert.equal(decay.capped, decay.overflow);
    near(decay.current, 1 + (decay.capped - 1) * 0.75);
    near(decay.projected, 1 + (decay.capped - 1) * 0.25);
    assert.equal(decay.full, 1);

    const combat = await page.evaluate(() => {
      const city = G.cities.xiangyang;
      const { q, r } = CITY_MAP[city.id];
      const [near, allyHex, excludeHex] = hexNeighbors(q, r).filter(p =>
        !isWaterHex(p.col, p.row) && !HEX_CITY[hkey(p.col, p.row)]);
      const far = Object.keys(HEX_TERRAIN).map(hparse).find(p =>
        hexDist(q, r, p.col, p.row) === 3 && !isWaterHex(p.col, p.row));
      const originalRandom = Math.random;
      const originalFastForward = _fastForward;
      const originalPlayer = G.playerFac;
      const defenseOwner = 'wei';
      function make(fac, genName, troops, p, status, siegeTarget = null) {
        return Object.assign(createUnit({
          fac, spawnCityId: city.id,
          squads: [{ genName, type: 'heavy', troops, maxTroops: troops, morale: 80 }],
        }), { hq: p.col, hr: p.row, status, siegeTarget, _siegeTurnCount: 2,
          _retreatedThisTurn: false, mobilizingTurns: 0, _apRemaining: 2 });
      }
      function scenario(attackerTroops, defendersTroops, decay, roll) {
        city.fac = defenseOwner;
        city.garrison = 650;
        city.siegeDecay = decay;
        city.prefect = '文聘';
        const a = make('shu', '王平', attackerTroops, near, 'siege', city.id);
        const b = make('shu', '吴懿', attackerTroops, allyHex, 'siege', city.id);
        const ally = make('shu', '伊籍', 500, allyHex, 'halt');
        const march = make('shu', '马谡', 500, excludeHex, 'march');
        const distant = make('shu', '张翼', 500, far, 'halt');
        const d = make(defenseOwner, '文聘', defendersTroops, { col: q, row: r }, 'garrison');
        const breakout = make(defenseOwner, '典韦', defendersTroops, { col: q, row: r }, 'garrison');
        const special = make(defenseOwner, '郝昭', defendersTroops, { col: q, row: r }, 'garrison');
        const outside = make(defenseOwner, '满宠', 1000, excludeHex, 'halt');
        G.units = [a, b, ally, march, distant, d, breakout, special, outside];
        G.selUnitId = d.id;
        _pendingBattleConfirms.length = 0;
        const rs = _battleReports.length;
        const defBefore = getSiegeDefMult(city);
        Math.random = () => roll;
        launchSiegeAttack(a.id);
        const entry = _pendingBattleConfirms[0] || _currentBattleConfirm;
        if (entry) autoResolvePendingBattle(entry);
        const report = _battleReports.length > rs ? _battleReports.at(-1) : null;
        const summarize = unit => ({ id: unit.id, troops: getUnitTroops(unit),
          node: getUnitNodeId(unit), status: unit.status, siegeTarget: unit.siegeTarget,
          remaining: G.units.includes(unit), cleared: unit.squads.every(sq => !Object.hasOwn(sq, '_defBonus')),
          ap: unit._apRemaining, siegeTurns: unit._siegeTurnCount,
          breakoutFlag: Object.hasOwn(unit, '_breakoutRetreat') });
        return { atk: [a, b, ally].map(summarize), def: [d, breakout, special].map(summarize),
          ignored: [march, distant, outside].map(summarize), city: { fac: city.fac,
            prefect: city.prefect, garrison: city.garrison, decay: city.siegeDecay, id: city.id },
          selected: G.selUnitId, report, defBefore, chances: [calcBreakoutChance(d), calcBreakoutChance(breakout)] };
      }
      try {
        G.playerFac = 'shu';
        _fastForward = true;
        const loss = scenario(2300, 2300, 0, 0.5);
        const win = scenario(5500, 1800, 0.8, 0.5);
        return { loss, win, defenseOwner };
      } finally {
        Math.random = originalRandom;
        _fastForward = originalFastForward;
        G.playerFac = originalPlayer;
      }
    });

    for (const state of [combat.loss, combat.win]) {
      const { report, atk, def, ignored, city } = state;
      assert.equal(report.playerWasAttacker, true);
      assert.deepEqual(report._atkUnitIds, atk.map(u => u.id));
      assert.deepEqual(report._defUnitIds, [...def.map(u => u.id), '_garrison_' + city.id]);
      near(report.defMult, state.defBefore + 0.15);
      assert.ok(report.skillLogs.some(s => s.name === '拒蜀'));
      assert.ok(report.skillLogs.some(s => s.name === '镇荆'));
      assert.ok(def.every(u => u.cleared && !u.breakoutFlag));
      assert.deepEqual(ignored.map(u => [u.troops, u.remaining]), [[500, true], [500, true], [1000, true]]);
      assert.equal(state.chances[1], 1);
      assert.ok(state.chances[0] < 0.5);
    }

    const held = combat.loss;
    assert.equal(held.report.atkWins, false);
    assert.equal(held.city.fac, combat.defenseOwner);
    assert.equal(held.city.prefect, '文聘');
    assert.equal(held.city.decay, 0);
    assert.equal(held.report.defTroops, 7550);
    assert.equal(held.report.defLost, 7550 - held.city.garrison - held.def.reduce((s, u) => s + u.troops, 0));
    assert.ok(held.city.garrison > 0 && held.city.garrison < 650);
    assert.deepEqual(held.report.breakoutReports, []);
    assert.ok(held.atk.some(u => u.remaining));
    assert.ok(held.atk.filter(u => u.remaining).every(u => u.siegeTarget === null && u.siegeTurns === 0));

    const fallen = combat.win;
    assert.equal(fallen.report.atkWins, true);
    assert.equal(fallen.report.annihilated, false);
    assert.equal(fallen.report.defTroops, 6050);
    assert.deepEqual(fallen.report.breakoutReports, [
      { name: '文聘', success: false, lossRate: 100 },
      { name: '典韦', success: true, lossRate: 33 },
      { name: '郝昭', success: false, lossRate: 100 },
    ]);
    assert.deepEqual(fallen.city, { id: 'xiangyang', fac: 'shu', prefect: null, garrison: 0, decay: 0 });
    assert.ok(fallen.atk.slice(0, 2).every(u => u.status === 'garrison' && u.node === 'xiangyang' &&
      u.siegeTarget === null && u.ap === 0 && u.siegeTurns === 0));
    assert.equal(fallen.def[0].remaining, false);
    assert.equal(fallen.def[0].troops, 0);
    assert.equal(fallen.selected, null);
    assert.equal(fallen.def[1].remaining, true);
    assert.notEqual(fallen.def[1].node, 'xiangyang');
    assert.ok(fallen.def[1].troops > 0 && fallen.def[1].troops < Math.floor(1800 * 0.675));
    assert.equal(fallen.def[2].remaining, false);
    console.log('PASS same-city multi-unit siege, defense decay, virtual garrison ledger and both breakout outcomes');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

