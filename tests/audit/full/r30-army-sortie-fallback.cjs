'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r30-army-sortie-fallback');
  try {
    await start214ShuDirect(page);
    const evidence = await page.evaluate(() => {
      const city = G.cities.xuchang;
      const { q, r } = CITY_MAP[city.id];
      const field = hexNeighbors(q, r).filter(p =>
        !isWaterHex(p.col, p.row) && !HEX_CITY[hkey(p.col, p.row)] &&
        getHexMoveCost(p.col, p.row, 'heavy') < 999);
      function army(fac, name, troops, { col, row }, status) {
        return Object.assign(createUnit({ fac, spawnCityId: city.id, squads: [
          { genName: name, type: 'heavy', troops, maxTroops: troops, morale: 70 },
        ] }), { hq: col, hr: row, status, _retreatedThisTurn: true });
      }
      const guard = army('wei', '曹仁', 4300, { col: q, row: r }, 'garrison');
      const support = army('wei', '满宠', 4300, { col: q, row: r }, 'garrison');
      const besiegers = [
        army('wu', '潘璋', 2200, field[0], 'siege'),
        army('wu', '朱桓', 2200, field[1], 'siege'),
      ];
      besiegers.forEach(unit => Object.assign(unit, { siegeTarget: city.id, _siegeTurnCount: 3 }));
      const outsider = army('wu', '朱然', 1100, field[2], 'halt');
      const outsideGuard = army('wei', '徐晃', 1100, field[3], 'halt');
      const armies = [guard, support, ...besiegers, outsider, outsideGuard];
      const readArmy = unit => ({
        troops: getUnitTroops(unit),
        status: unit.status,
        position: [unit.hq, unit.hr],
        siegeTarget: unit.siegeTarget ?? null,
        siegeTurns: unit._siegeTurnCount ?? 0,
        morale: unit.squads.map(sq => sq.morale),
        debuff: unit.squads.some(sq => Object.hasOwn(sq, '_siegeDebuff')),
      });
      function reports() {
        return [_pendingBattleConfirms.length, _currentBattleConfirm, _battleReports.length];
      }
      const before = armies.map(readArmy);
      const rejected = [];
      for (const [target, units] of [
        ['missing', armies],
        [city.id, [...besiegers, outsider, outsideGuard]],
        [city.id, [guard, support, outsider, outsideGuard]],
      ]) {
        G.units = [...units];
        sortieFromCity(target);
        rejected.push({ reports: reports(), armies: armies.map(readArmy) });
      }

      G.units = armies;
      G.diplo['wei-wu'].status = G.diplo['wu-wei'].status = 'enemy';
      const terrain = getTerrainAt(q, r);
      const classMorale = besiegers.map(unit => getUnitClassBuffs(unit).morale);
      // The fallback combines a five-point morale adjustment with a 5% DEF penalty.
      const predictedDefense = Math.round(0.95 * besiegers.reduce((sum, unit, index) => {
        const squads = unit.squads.map(sq => ({
          ...sq, morale: sq.morale - 5 + classMorale[index],
        }));
        return sum + calcUnitDEF({ ...unit, _isDefenderThisBattle: true, squads }, terrain);
      }, 0));
      const previousRandom = Math.random;
      const previousFastForward = _fastForward;
      Math.random = () => 0.5;
      _fastForward = true;
      try {
        // Only a player-owned city exposes the ordinary panel button.
        sortieFromCity(city.id);
      } finally {
        Math.random = previousRandom;
        _fastForward = previousFastForward;
      }
      return {
        before, rejected, reports: reports(), cityOwner: city.fac, player: G.playerFac,
        predictedDefense, classMorale, report: _battleReports.at(-1), after: armies.map(readArmy),
      };
    });

    assert.equal(evidence.player, 'shu');
    for (const rejected of evidence.rejected) {
      assert.deepEqual(rejected.reports, [0, null, 0]);
      assert.deepEqual(rejected.armies, evidence.before);
    }
    assert.deepEqual(evidence.reports, [0, null, 1]);
    const { report } = evidence;
    assert.equal(evidence.cityOwner, 'wei');
    assert.equal(report.type, 'battle');
    assert.equal(report.node, '许昌（守方出城）');
    assert.deepEqual([report.atkFac, report.defFac], ['wei', 'wu']);
    assert.deepEqual([report.atkTroops, report.defTroops], [8600, 4400]);
    assert.ok(report.atkLost > 0 && report.defLost > 0);
    assert.equal(report.defDEF, evidence.predictedDefense);
    assert.equal(report.atkWins, true);
    for (const [index, unit] of evidence.after.slice(2, 4).entries()) {
      assert.ok(unit.troops > 0 && unit.troops < 2200);
      assert.deepEqual([unit.status, unit.siegeTarget, unit.siegeTurns], ['halt', null, 0]);
      // Fixed roll gives defeat a 22-point penalty, followed by eight points from pursuit.
      const [startingMorale] = evidence.before[index + 2].morale;
      assert.deepEqual(unit.morale, [startingMorale + evidence.classMorale[index] - 22 - 8]);
    }
    assert.deepEqual(evidence.after.slice(4), evidence.before.slice(4));
    assert.ok(evidence.after.every(unit => !unit.debuff));
    // Opposite result, fresh state. Record target/turns for triage without
    // asserting that a winning besieger should lose its siege target.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await start214ShuDirect(page);
    const loss = await page.evaluate(() => {
      const city = G.cities.xuchang;
      const { q, r } = CITY_MAP[city.id];
      const field = hexNeighbors(q, r).find(p => !isWaterHex(p.col, p.row) &&
        !HEX_CITY[hkey(p.col, p.row)] && getHexMoveCost(p.col, p.row, 'heavy') < 999);
      const army = (fac, genName, troops, hq, hr, status) => Object.assign(createUnit({
        fac, spawnCityId: city.id, squads: [{ genName, type: 'heavy', troops, maxTroops: troops, morale: 70 }],
      }), { hq, hr, status, _retreatedThisTurn: true });
      const guard = army('wei', '满宠', 1800, q, r, 'garrison');
      const enemy = army('wu', '潘璋', 5200, field.col, field.row, 'siege');
      Object.assign(enemy, { siegeTarget: city.id, _siegeTurnCount: 3 });
      G.units = [guard, enemy];
      G.diplo['wei-wu'].status = G.diplo['wu-wei'].status = 'enemy';
      const rand = Math.random, fast = _fastForward;
      try {
        Math.random = () => 0.5;
        _fastForward = true;
        sortieFromCity(city.id);
        return { won: _battleReports.at(-1).atkWins, troops: getUnitTroops(enemy),
          status: enemy.status, target: enemy.siegeTarget ?? null, turns: enemy._siegeTurnCount };
      } finally { Math.random = rand; _fastForward = fast; }
    });
    assert.equal(loss.won, false);
    assert.ok(loss.troops > 0 && loss.troops < 5200);
    console.log('Diagnostic: besieger after failed AI sortie', JSON.stringify(loss));
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('PASS direct AI sortie fallback: eligibility, combat penalty, siege cleanup and unaffected armies');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
