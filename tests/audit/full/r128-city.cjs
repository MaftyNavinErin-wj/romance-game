'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

function flag(page, id) {
  return page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
}

const run = battleCase('r128-city', async page => {
  await page.evaluate(() => {
    _playBattleCollisionAnim = async () => {};
    _playCampBattleAnim = async () => {};
    _playDuelPreludeAnim = async () => {};
    showNextBattleReport = () => {};
  });

  for (const mode of ['defend', 'panel', 'panel-fast', 'flag', 'camp', 'raid', 'field', 'march', 'blocked', 'fallen', 'ai', 'two-homes']) {
    const start = await page.evaluate(mode => {
      const { army, stage, roll, at, field } = battleFixture;
      const city = G.cities.xuchang;
      const ai = mode === 'ai';
      Object.assign(city, { fac: ai ? 'shu' : 'wei', garrison: 700, siegeDecay: ai ? .8 : .35 });
      const { q: col, r: row } = CITY_MAP[city.id];
      const gate = { col, row };
      const open = p => !HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) && getHexMoveCost(...at(p), 'heavy') < 999;
      const front = hexNeighbors(col, row).find(p => open(p) && hexNeighbors(...at(p)).some(n =>
        open(n) && hexDist(...at(n), col, row) === 2));
      const flank = hexNeighbors(...at(front)).find(p => open(p) && hexDist(...at(p), col, row) === 2);
      const fieldBattle = mode === 'field';
      const guardPos = fieldBattle ? field : gate;
      const enemyPos = fieldBattle ? hexNeighbors(...at(field))[0] : mode === 'march' ? flank : front;
      const besieging = !['camp', 'raid', 'field', 'march'].includes(mode);
      const guard = army(city.fac, ai ? '魏延' : '曹仁', 4800, {
        pos: guardPos, status: fieldBattle ? 'halt' : 'garrison', morale: 68, _apRemaining: 6,
      });
      const enemyTroops = ai ? 7500 : fieldBattle || mode === 'march' ? 10000 : 14200;
      const enemy = army(ai ? 'wei' : 'shu', ai ? '张辽' : '赵云', enemyTroops, {
        pos: enemyPos, status: besieging ? 'siege' : ['camp', 'raid'].includes(mode) ? 'camp' : 'halt',
        _retreatedThisTurn: mode !== 'defend', siegeTarget: besieging ? city.id : null, _siegeTurnCount: besieging ? 3 : 0,
      });
      const supportHome = 'test-sortie-origin';
      if (mode === 'two-homes') {
        // Place a second owned city in support range to exercise per-army origins.
        G.cities[supportHome] = { ...city, id: supportHome };
        CITY_MAP[supportHome] = { ...CITY_MAP[city.id], id: supportHome, q: flank.col, r: flank.row };
        HEX_CITY[hkey(...at(flank))] = supportHome;
      }
      const support = ['flag', 'two-homes'].includes(mode) ? army('wei', '满宠', 1700, {
        pos: flank, morale: 65, _apRemaining: 0, movePath: [city.id],
        status: mode === 'two-homes' ? 'garrison' : 'halt',
      }) : null;
      stage(guard, enemy, ...(support ? [support] : []));
      roll(.99);
      _fastForward = mode === 'panel-fast';
      _aiBattleProcessedThisTurn.clear();
      _duelChallenger = null;
      updateFog(G.playerFac);
      invalidateFogCache();
      invalidateCityCache();
      // The shared field fixture starts far from Xuchang. Frame this encounter before real flag clicks.
      const center = getUnitDisplayPos(guard);
      _mapScale = 3;
      _mapTx = 480 - center.x * _mapScale;
      _mapTy = 370 - center.y * _mapScale;
      selCity(city.id);
      const state = u => u && ({
        at: [u.hq, u.hr], city: getUnitNodeId(u), troops: getUnitTroops(u), status: u.status,
        ap: u._apRemaining, retreated: !!u._retreatedThisTurn, movePath: u.movePath,
        hexPath: u.hexPath, siegeTarget: u.siegeTarget ?? null,
      });
      window.cityAudit = { guard, enemy, support, city, gate, state };
      const firstStep = mode === 'march' && hexAstar(col, row, ...at(enemyPos), 'heavy', guard.fac).path[1];
      return { city: city.id, guard: guard.id, enemy: enemy.id, gate: at(gate), before: state(guard),
        supportBefore: state(support), expectedAP: guard._apRemaining - (firstStep ? getHexMoveCost(...at(firstStep), 'heavy') : 0) };
    }, mode);

    if (mode === 'defend') {
      assert.equal(await page.evaluate(() => aiInitiateBattle(cityAudit.enemy, cityAudit.guard)), true);
    } else if (mode === 'ai') {
      const moved = await page.evaluate(() => {
        const estimate = fuzzyEstimateWinRate;
        fuzzyEstimateWinRate = () => .30; // Select the maneuver. Resolve the engagement normally.
        try { aiDefenderDecision('shu'); }
        finally { fuzzyEstimateWinRate = estimate; }
        return !getUnitNodeId(cityAudit.guard) && !!_currentBattleConfirm?.fieldContact;
      });
      assert.ok(moved, 'AI must physically leave the gate before it fights');
    } else if (['panel', 'panel-fast', 'blocked', 'fallen'].includes(mode)) {
      await page.locator(`[onclick="sortieFromCity('${start.city}')"]`).click();
    } else {
      await flag(page, start.guard).click();
      await flag(page, start.enemy).click();
    }

    if (mode !== 'panel-fast') {
      await page.waitForFunction(() => !!_currentBattleConfirm);
      if (mode === 'fallen' || mode === 'blocked') {
        await page.evaluate(mode => {
          const { city, gate } = cityAudit;
          if (mode === 'fallen') city.fac = 'shu';
          else G.units.push(battleFixture.army('shu', '马谡', 100, { pos: gate }));
        }, mode);
      }
      const choice = page.locator(['defend', 'raid'].includes(mode) ? '#bcBtnRetreat' : '#bcBtnFight');
      await choice.click();
    }

    await page.waitForFunction(() => _battleReports.length === 1);
    const result = await page.evaluate(() => {
      const { guard, enemy, support, city, state } = cityAudit;
      const { type, atkFac, defFac, atkWins, pursued, atkLost, defLost, raidSuccess } = _battleReports[0];
      return { guard: state(guard), enemy: state(enemy), support: state(support), owner: city.fac,
        cityTroops: city.garrison, logs: G.logs.map(log => log.msg),
        report: { type, atkFac, defFac, atkWins, pursued, atkLost, defLost, raidSuccess } };
    });
    const { guard, enemy, report, support } = result;
    const defending = mode === 'defend';
    const ai = mode === 'ai';
    assert.deepEqual([report.type, report.atkFac, report.defFac, report.atkWins, report.pursued], [
      ['camp', 'raid'].includes(mode) ? 'camp' : 'battle', defending || ai ? 'shu' : 'wei',
      defending || ai ? 'wei' : 'shu', defending, true,
    ], `${mode} battle handling: ${JSON.stringify(result)}`);
    const before = start.before.troops + (start.supportBefore?.troops || 0);
    const after = guard.troops + (support?.troops || 0);
    assert.ok(guard.troops > 0 && after < before - ((defending ? report.defLost : report.atkLost) || 0), mode);
    assert.ok(result.logs.some(line => /撤退被追击/.test(line)), mode);
    assert.equal(guard.retreated, true, mode);
    assert.equal(guard.ap, start.expectedAP, mode);
    assert.deepEqual(guard.hexPath, [], mode);
    assert.equal(result.cityTroops, 700, mode);
    assert.equal(result.owner, ai || mode === 'fallen' ? 'shu' : 'wei', mode);
    if (['field', 'march', 'blocked', 'fallen'].includes(mode)) {
      assert.notDeepEqual(guard.at, start.gate, mode);
      assert.deepEqual([guard.status, guard.movePath], ['halt', []], mode);
    } else {
      assert.deepEqual([guard.at, guard.city, guard.status, guard.movePath],
        [start.gate, start.city, 'garrison', [start.city]], mode);
      assert.notDeepEqual(enemy.at, start.gate, 'the pursuer cannot follow into the original city');
    }
    if (mode === 'panel' || mode === 'panel-fast' || mode === 'flag') {
      assert.deepEqual([enemy.status, enemy.siegeTarget], ['siege', start.city], mode);
    }
    if (mode === 'flag') {
      assert.ok(support.troops > 0 && support.troops < start.supportBefore.troops);
      assert.notDeepEqual(support.at, start.supportBefore.at);
      assert.notDeepEqual(support.at, start.gate);
      assert.deepEqual([support.status, support.movePath, support.retreated], ['halt', [], true]);
    }
    if (mode === 'two-homes') {
      assert.ok(support.troops > 0 && support.troops < start.supportBefore.troops);
      assert.deepEqual([support.at, support.status, support.movePath, support.retreated],
        [start.supportBefore.at, 'garrison', [start.supportBefore.city], true]);
    }
    if (mode === 'raid') assert.equal(report.raidSuccess, false);
  }
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
