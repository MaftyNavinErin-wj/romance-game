'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r128-shore', async page => {
  await page.evaluate(() => {
    window.stageShore = (playerFac = 'wei') => {
      G.playerFac = G.selFac = playerFac;
      initGame('214');
      const { army, stage, roll, at } = battleFixture;
      const city = G.cities.huiji;
      const { q, r } = CITY_MAP[city.id];
      const gate = { col: q, row: r };
      const approach = hexNeighbors(q, r).filter(p =>
        !HEX_CITY[hkey(...at(p))] && getHexMoveCost(...at(p), 'heavy') < 999);
      const water = approach.find(p => isWaterHex(...at(p)) && approach.some(shore =>
        !isWaterHex(...at(shore)) && hexDist(...at(p), ...at(shore)) === 1));
      const shore = approach.find(p => !isWaterHex(...at(p)) && hexDist(...at(p), ...at(water)) === 1);
      const land = approach.find(p => p !== shore && !isWaterHex(...at(p)));
      Object.assign(city, { garrison: 50, morale: 80, siegeDecay: 0.9 });
      G.diplo['wei-wu'].status = G.diplo['wu-wei'].status = 'enemy';
      const sea = army('wei', '曹仁', 8000, { pos: water });
      const lead = army('wei', '张辽', 8000, { pos: land });
      const guard = army('wu', '徐盛', 200, { pos: gate, status: 'garrison' });
      stage(sea, lead, guard);
      roll(0.99);
      _currentBattleConfirm = _currentBattleReport = _pendingSiegeArrival = null;
      _pendingBattleConfirms = [];
      _aiBattleProcessedThisTurn.clear();
      _fastForward = false;
      _playSiegeBattleAnim = async () => {};
      _playNavalBattleAnim = async () => {};
      _playBattleCollisionAnim = async () => {};
      const read = unit => {
        const live = G.units.find(u => u.id === unit.id);
        const name = unit.squads[0].genName;
        return {
          water: isUnitOnWater(live), status: live.status, city: getUnitNodeId(live),
          troops: getUnitTroops(live), merit: G.genMerit[name] || 0,
          exp: live.exp || 0, target: live.siegeTarget ?? null,
          pos: [live.hq, live.hr],
        };
      };
      const move = (unit, pos) => { [unit.hq, unit.hr] = at(pos); };
      const report = () => [..._battleReports, ...(_currentBattleReport ? [_currentBattleReport] : [])][0];
      const summarize = r => r && ({
        type: r.type, ids: r._atkUnitIds, troops: r.atkTroops, lost: r.atkLost,
        wins: r.atkWins, naval: !!r.isNaval, duel: r.activeDuel,
      });
      return { city, gate, water, shore, sea, lead, guard, read, move, report, summarize };
    };
  });

  const stack = await page.evaluate(() => {
    const { city, sea, guard, read } = stageShore();
    const before = read(sea);
    G.selUnitId = sea.id;
    onStackPickerSelect(guard.id);
    return {
      before, after: read(sea), owner: city.fac,
      pending: _pendingBattleConfirms.length, arrival: !!_pendingSiegeArrival,
    };
  });
  assert.deepEqual(stack.after, stack.before);
  assert.equal(stack.owner, 'wu');
  assert.equal(stack.pending, 0);
  assert.equal(stack.arrival, false);
  console.log('water-stack-picker', 'OK');

  for (const mode of ['water', 'simultaneous-save', 'landed', 'preview-then-water', 'legacy-water']) {
    const result = await page.evaluate(async mode => {
      const { city, gate, shore, water, sea, lead, read, move, report, summarize } = stageShore();
      const march = (u, hexPath) => Object.assign(u, { status: 'march', hexPath, movePath: [city.id] });
      G.units = mode === 'water' || mode === 'legacy-water' ? [sea] : [sea, lead];
      if (mode === 'legacy-water') {
        Object.assign(sea, { status: 'siege', siegeTarget: city.id, _siegeTurnCount: 2 });
        queueSiegeArrival(sea.id, city.id);
        processSiegeDecay();
      } else {
        if (mode === 'preview-then-water') move(sea, shore);
        else march(sea, mode === 'landed' ? [shore, gate] : [gate]);
        if (mode !== 'water') march(lead, [gate]);
        processUnitMovement();
        if (mode === 'landed' && sea.status === 'march') processUnitMovement();
      }
      const hadArrival = _checkSiegeArrival();
      if (mode.endsWith('save') || mode === 'legacy-water') {
        if (mode === 'legacy-water') queueSiegeArrival(sea.id, city.id);
        if (!await saveToSlot(1) || !await loadFromSlot(1)) throw Error('save/load');
        _checkSiegeArrival();
      }
      const modal = document.getElementById('siegeArrivalModal');
      const preview = modal?._ctx.attackers.map(u => u.id) ?? [];
      if (mode === 'preview-then-water') move(sea, water);
      const before = read(sea);
      if (modal) {
        await _siegeArrivalChoice('attack', modal);
        await _siegeArrivalChoice('attack', modal);
      }
      const actual = report();
      if (actual) applyBattleExp(actual);
      return {
        hadArrival, pending: !!_pendingSiegeArrival, preview, before, after: read(sea),
        lead: lead.id, sea: sea.id, owner: G.cities[city.id].fac, decay: G.cities[city.id].siegeDecay,
        reports: [..._battleReports, ...(_currentBattleReport ? [_currentBattleReport] : [])].length,
        report: summarize(actual), leadAfter: G.units.some(x => x.id === lead.id) ? read(lead) : null,
      };
    }, mode);
    assert.equal(result.pending, false, mode);
    if (mode === 'water' || mode === 'legacy-water') {
      assert.equal(result.hadArrival, false, mode);
      assert.deepEqual(result.preview, [], mode);
      assert.equal(result.reports, 0, mode);
      assert.equal(result.owner, 'wu', mode);
      assert.equal(result.decay, 0.9, mode);
      assert.deepEqual(result.after, result.before, mode);
      assert.deepEqual([result.after.water, result.after.status, result.after.target, result.after.troops],
        [true, 'halt', null, 8000], mode);
    } else {
      const both = mode === 'landed' || mode === 'preview-then-water';
      assert.equal(result.hadArrival, true, mode);
      assert.deepEqual(result.preview, both ? [result.sea, result.lead] : [result.lead], mode);
      assert.equal(result.reports, 1, mode);
      assert.equal(result.owner, 'wei', mode);
      assert.equal(result.leadAfter.status, 'garrison', mode);
      assert.deepEqual(result.report.ids, mode === 'landed' ? [result.sea, result.lead] : [result.lead], mode);
      assert.equal(result.report.troops, mode === 'landed' ? 16000 : 8000, mode);
      assert.ok(result.report.lost > 0, mode);
      if (mode === 'landed') {
        assert.equal(result.after.water, false, mode);
        assert.ok(result.after.merit > result.before.merit, mode);
        assert.ok(result.after.exp > result.before.exp, mode);
      } else assert.deepEqual(result.after, result.before, mode);
    }
    console.log(mode, 'OK');
  }

  for (const mode of ['manual', 'fast', 'water-leader', 'stale-duel', 'defend', 'ai-contact', 'ai-water', 'ai-siege', 'ai-land', 'ai-estimate', 'naval']) {
    const result = await page.evaluate(async mode => {
      const player = mode === 'defend' ? 'wu' :
        ['ai-contact', 'ai-water', 'ai-siege', 'ai-land', 'ai-estimate', 'naval'].includes(mode) ? 'shu' : 'wei';
      const { city, water, sea, lead, guard, read, move, report, summarize, shore } = stageShore(player);
      const siege = unit => Object.assign(unit, { status: 'siege', siegeTarget: city.id });
      const before = read(sea);
      let preview = null;
      let sent = null;
      if (mode === 'naval') {
        const otherWater = hexNeighbors(water.col, water.row).find(p => isWaterHex(p.col, p.row));
        move(guard, otherWater);
        guard.status = 'halt';
        guard._apRemaining = 0;
        G.units = [sea, guard];
        sent = aiInitiateBattle(sea, guard);
      } else if (mode === 'ai-land') {
        G.units = [sea];
        _aiTrySiege(sea, city.id, 'wei');
        const ordered = [sea.status, isUnitOnWater(sea), sea.hexPath.length];
        processUnitMovement();
        const landed = [sea.status, isUnitOnWater(sea)];
        _aiTrySiege(sea, city.id, 'wei');
        aiDoSiege('wei');
        return { ordered, landed, report: summarize(report()), sea: sea.id };
      } else if (mode === 'ai-estimate') {
        G.units = [sea, lead];
        lead.squads[0].troops = 1;
        _aiTrySiege(lead, city.id, 'wei');
        return { status: lead.status, estimatedWithWater: _aiEstimateSiegeWinRate([lead, sea], city.id, 1) };
      } else if (mode === 'ai-water') {
        sent = aiInitiateBattle(sea, guard);
      } else if (mode === 'ai-siege') {
        siege(lead);
        aiDoSiege('wei');
      } else if (mode === 'defend' || mode === 'ai-contact') {
        move(lead, shore);
        sent = aiInitiateBattle(lead, guard);
        if (mode === 'defend') {
          _showNextBattleConfirm();
          preview = document.getElementById('bcEnemyContent').textContent;
          await confirmSiegeDefend('defend');
        }
      } else {
        siege(lead);
        if (mode !== 'water-leader') move(sea, shore);
        _currentBattleReport = { type: 'battle' };
        launchSiegeAttack(lead.id);
        _currentBattleReport = null;
        if (mode === 'water-leader') move(lead, water);
        else if (mode !== 'stale-duel') move(sea, water);
        _fastForward = mode === 'fast';
        _showNextBattleConfirm();
        if (_currentBattleConfirm) {
          preview = document.getElementById('bcPlayerContent').textContent;
          if (mode === 'stale-duel') {
            selectDuelChallenger('曹仁');
            move(sea, water);
          }
          await confirmSiegeBattle(true);
        }
      }
      const actual = report();
      if (actual) applyBattleExp(actual);
      return {
        before, after: read(sea), sea: sea.id, lead: lead.id, sent, preview,
        pending: _pendingBattleConfirms.length, report: summarize(actual),
      };
    }, mode);
    if (mode === 'ai-land') {
      assert.deepEqual(result.ordered, ['march', true, 1], mode);
      assert.deepEqual(result.landed, ['halt', false], mode);
      assert.deepEqual(result.report.ids, [result.sea], mode);
    } else if (mode === 'ai-estimate') {
      assert.ok(result.estimatedWithWater > 0.9, mode);
      assert.equal(result.status, 'halt', mode);
    } else if (mode === 'naval') {
      assert.equal(result.sent, true, mode);
      assert.equal(result.report.naval, true, mode);
      assert.deepEqual(result.report.ids, [result.sea], mode);
    } else {
      assert.deepEqual(result.after, result.before, mode);
      assert.equal(result.pending, 0, mode);
      if (mode === 'water-leader' || mode === 'ai-water') {
        assert.equal(result.report, undefined, mode);
        if (mode === 'ai-water') assert.equal(result.sent, false, mode);
      }
      else {
        assert.equal(result.report.type, 'siege', mode);
        assert.deepEqual(result.report.ids, [result.lead], mode);
        assert.equal(result.report.troops, 8000, mode);
        if (mode === 'defend' || mode === 'ai-contact') assert.equal(result.sent, true, mode);
        if (mode === 'manual' || mode === 'defend') {
          assert.match(result.preview, /张辽/, mode);
          assert.doesNotMatch(result.preview, /曹仁/, mode);
        }
        if (mode === 'stale-duel') {
          assert.match(result.preview, /曹仁/, mode);
          assert.equal(result.report.duel, null, mode);
        }
      }
    }
    console.log(mode, 'OK');
  }
});

module.exports = { run };
