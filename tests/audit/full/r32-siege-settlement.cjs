'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r32-siege-settlement', async page => {
  const result = await page.evaluate(() => {
    const { army, stage, roll } = window.battleFixture;
    const city = G.cities.shangyong;
    const site = c => ({ col: CITY_MAP[c.id].q, row: CITY_MAP[c.id].r });
    const entrance = c => hexNeighbors(site(c).col, site(c).row).find(p =>
      !isWaterHex(p.col, p.row) && !HEX_CITY[hkey(p.col, p.row)] && getTerrainAt(p.col, p.row) !== 'impassable');
    const besieger = (fac, name, troops, c) => army(fac, name, troops, {
      pos: entrance(c), status: 'siege', siegeTarget: c.id, _siegeTurnCount: 3,
    });
    const defender = (fac, name, troops, c) => army(fac, name, troops, { pos: site(c), status: 'garrison' });
    const reset = (...units) => {
      stage(...units);
      _pendingBattleConfirms.length = 0;
      _aiBattleProcessedThisTurn.clear();
    };
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    _fastForward = true;

    city.fac = 'shu';
    city.garrison = 90;
    city.size = 'medium';
    city.siegeDecay = 0.5;
    const attacker = besieger('wei', '张辽', 24500, city);
    const guard = defender('shu', '廖化', 850, city);
    reset(attacker, guard);
    _pendingSiegeArrival = null;
    const absent = _getSiegeArrivalTarget();
    _pendingSiegeArrival = { unitId: attacker.id, cityId: city.id };
    roll(0.999);
    const decays = [];
    city.siegeDecay = 0;
    const middleDecay = 1 - 0.1 / (getSiegeDefMult(city) - 1);
    for (const decay of [0, middleDecay, 1]) {
      city.siegeDecay = decay;
      _checkSiegeArrival();
      const modal = document.getElementById('siegeArrivalModal');
      const multiplier = getSiegeDefMult(city);
      const text = [...modal.querySelectorAll('b')].find(node => node.textContent === `×${multiplier.toFixed(2)}`);
      decays.push([multiplier, text?.style.color]);
      modal.remove();
    }
    _pendingSiegeArrival = null;

    const started = aiInitiateBattle(attacker, guard);
    // A friendly unit reaches the city after the participants have been queued.
    const late = army('wei', '夏侯惇', 3050, {
      pos: site(city), status: 'siege', siegeTarget: city.id, _siegeTurnCount: 5,
    });
    G.units.push(late);
    _showNextBattleConfirm();
    const captured = { started, owner: city.fac, ids: _battleReports[0]?._atkUnitIds,
      attackerId: attacker.id, progress: [late.status, late.siegeTarget, late._siegeTurnCount],
      troops: getUnitTroops(late), aftermath: _battleReports[0]?._siegeAftermathCityId };

    const friendly = G.cities.xuchang;
    friendly.fac = 'wei';
    friendly.garrison = 24000;
    const wounded = besieger('shu', '王平', 100, friendly);
    const fort = defender('wei', '满宠', 17000, friendly);
    reset(wounded, fort);
    G.selUnitId = wounded.id;
    G.genWounded = { ...G.genWounded, 王平: G.turn + WOUNDED_CD };
    roll(0.01);
    const defended = aiInitiateBattle(wounded, fort);
    _showNextBattleConfirm();
    const loss = { defended, owner: friendly.fac, win: _battleReports[0]?.atkWins, selected: G.selUnitId,
      death: _battleReports[0]?.deathReports, dead: G.deadGenerals.has('王平'), present: G.units.includes(wounded) };

    const survivingGuard = defender('wei', '曹仁', 14500, friendly);
    const opponent = besieger('shu', '魏延', 500, friendly);
    reset(survivingGuard, opponent);
    opponent._retreatedThisTurn = true;
    const observe = resolveBattle;
    let penalty;
    resolveBattle = (attackers, defenders, ...args) => {
      penalty = [attackers, defenders].map(side => side[0].squads[0]._siegeDebuff === true);
      return observe(attackers, defenders, ...args);
    };
    try {
      roll(0.999);
      sortieFromCity(friendly.id);
    } finally {
      resolveBattle = observe;
    }
    const sortie = { penalty, clean: !Object.hasOwn(opponent.squads[0], '_siegeDebuff'),
      queued: _pendingBattleConfirms.length, report: _battleReports[0]?.type, owner: friendly.fac };
    return { absent, decays, captured, loss, sortie, empty: resolveSiegeBattle([], [fort], friendly, friendly.name) };
  });

  assert.equal(result.absent, null);
  assert.equal(result.empty, null);
  assert.ok(result.decays[0][0] > 1.15 && result.decays[1][0] > 1.05 && result.decays[1][0] <= 1.15);
  assert.equal(result.decays[2][0], 1);
  assert.deepEqual(result.decays.map(([, color]) => color), ['rgb(224, 112, 64)', 'rgb(138, 112, 48)', 'rgb(26, 138, 69)']);
  assert.deepEqual(result.captured, { started: true, owner: 'wei', ids: [result.captured.attackerId],
    attackerId: result.captured.attackerId, progress: ['garrison', null, 0], troops: 3050, aftermath: 'shangyong' });
  assert.deepEqual(result.loss, { defended: true, owner: 'wei', win: false, selected: null,
    death: ['王平'], dead: true, present: false });
  assert.deepEqual(result.sortie, { penalty: [false, true], clean: true, queued: 0, report: 'battle', owner: 'wei' });
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
