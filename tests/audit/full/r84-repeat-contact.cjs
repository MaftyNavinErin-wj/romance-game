'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r84-repeat-contact', async page => {
  const result = await page.evaluate(async () => {
    const { army, stage, roll, at, field } = battleFixture;
    const next = p => hexNeighbors(...at(p));
    const dist = (a, b) => hexDist(...at(a), ...at(b));
    const land = p => getTerrainAt(...at(p)) === 'plain' && !HEX_CITY[hkey(...at(p))];
    const guard = { col: 52, row: 23 };
    const besieger = { col: 53, row: 23 };
    const original = {
      engagement: _resolveBattleEngagement, initiate: aiInitiateBattle, log,
    };
    _playBattleCollisionAnim = _playNavalBattleAnim = _playDuelPreludeAnim = async () => {};
    sleep = async () => {};
    const ids = { a: '张辽', b: '魏延', wing: '曹仁' };
    const units = names => names.map(name => G.units.find(u => u.squads[0].genName === name));
    const entry = u => u ? ({
      name: u.squads[0]?.genName, id: u.id, pos: [u.hq, u.hr], troops: getUnitTroops(u),
      key: hkey(u.hq, u.hr), status: u.status, ap: u._apRemaining ?? null,
      spent: !!u._apSpentThisTurn, retreated: !!u._retreatedThisTurn,
      morale: u.squads[0]?.morale, role: u._aiRole ?? null, target: u._aiTarget ?? null,
    }) : null;
    const snapshot = () => ({
      turn: G.turn, armies: units(Object.values(ids)).map(entry),
      keys: [..._aiBattleProcessedThisTurn], rel: G.diplo['wei-shu'].rel,
      reports: _battleReports.length + Number(!!_currentBattleReport),
      conf: !!_currentBattleConfirm || _pendingBattleConfirms.length > 0,
    });
    const rows = [];
    let trace = [];
    const logged = [];
    log = (message, type) => {
      logged.push(message);
      return original.log(message, type);
    };
    _resolveBattleEngagement = (atk, def, text, duel, fire, named) => {
      const before = [atk.map(entry), def.map(entry)];
      const wasReports = _battleReports.length;
      const logsBefore = logged.length;
      const result = original.engagement(atk, def, text, duel, fire, named);
      const report = _battleReports.length > wasReports ? _battleReports.at(-1) : null;
      trace.push({
        turn: G.turn, before, after: [atk.map(entry), def.map(entry)],
        lead: named?.attacker?.squads[0]?.genName ?? null,
        target: named?.target?.squads[0]?.genName ?? null,
        key: [..._aiBattleProcessedThisTurn].at(-1) ?? null,
        report: report && {type: report.type, winner: report.atkWins ? 'attack' : 'defend', lost: [report.atkLost, report.defLost]},
        logs: logged.slice(logsBefore).filter(s => /撤退|全军覆没|→/.test(s)),
        rel: G.diplo['wei-shu'].rel,
      });
      return result;
    };
    aiInitiateBattle = (a, d, contacts) => {
      const previous = trace.length;
      const output = original.initiate(a, d, contacts);
      for (const row of trace.slice(previous)) row.aiEntry = {name: a.squads[0].genName, named: !!d};
      return output;
    };
    const reset = player => {
      G.playerFac = G.selFac = player;
      initGame('214');
      _fastForward = false;
      _currentBattleConfirm = _currentBattleReport = null;
      _pendingBattleConfirms.length = 0;
      _aiBattleProcessedThisTurn.clear();
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      G.cities.xuchang.fac = 'wei';
      trace = [];
    };
    const marker = name => {
      const unit = units([name])[0];
      const el = unit && [...document.querySelectorAll('#unitsLayer g[onclick]')]
        .find(e => e.getAttribute('onclick').startsWith("onUnitLeftClick('" + unit.id + "',"));
      if (!el) throw Error('Missing map marker for ' + name);
      return el;
    };
    const click = name => marker(name).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const enemyClick = async () => {
      click(ids.a);
      click(ids.b);
      await new Promise(r => setTimeout(r, 130));
      if (!_currentBattleConfirm) return false;
      document.getElementById('bcBtnFight').click();
      await new Promise(r => setTimeout(r, 0));
      return true;
    };
    const reserveHex = next(besieger).find(p => {
      const pos = [p.col, p.row];
      return !HEX_CITY[hkey(...pos)] && getTerrainAt(...pos) !== 'impassable' &&
        !isWaterHex(...pos) && dist(p, guard) === 1;
    });
    const combatants = ({ player, recruits, withWing, relation = 'attack', formation = null }) => {
      reset(player);
      const [aPos, bPos, wingPos] = formation || [guard, besieger, reserveHex];
      const a = army('wei', ids.a, 6800, {pos: aPos, _apRemaining: 0, _apSpentThisTurn: player === 'wei',
        _aiRole: 'attack', _aiTarget: 'hanzhong'});
      const b = army('shu', ids.b, recruits, {pos: bPos, _apRemaining: 0, status: formation ? 'halt' : 'siege',
        siegeTarget: formation ? null : 'xuchang', _siegeTurnCount: formation ? 0 : 3});
      const wing = army('wei', ids.wing, 3800, {pos: wingPos, _apRemaining: 0, _aiRole: relation,
        _aiTarget: relation === 'defend' ? 'xuchang' : 'hanzhong'});
      stage(a, ...(withWing ? [wing] : []), b);
      getScenarioFactions().forEach(updateFog);
      renderAll();
      return { a, b, wing };
    };

    const { a: moving } = combatants({ player: 'wei', recruits: 1800, withWing: false });
    const ap = calcUnitAP(moving);
    const startHex = Object.keys(HEX_TERRAIN).map(hparse).filter(p =>
      land(p) && dist(p, guard) > 0 && dist(p, guard) <= 4 && dist(p, besieger) > 1)
      .find(p => {
        const route = hexAstar(...at(p), ...at(guard), getMainTroopType(moving), 'wei');
        return route?.cost === ap && route.path.every(q => !isWaterHex(...at(q)) && dist(q, besieger) > 0);
      });
    if (!startHex) throw Error('Missing legitimate AP exhaustion route');
    Object.assign(moving, {hq: startHex.col, hr: startHex.row, _apRemaining: ap, _apSpentThisTurn: false});
    const moveStart = entry(moving);
    if (!issueUnitMove(moving, ...at(guard), null, false)) throw Error('Initial movement rejected');
    for (let i = 0; _marchAnimating && i < 80; i++) await new Promise(r => setTimeout(r, 25));
    if (_marchAnimating || moving._apRemaining !== 0 || !moving._apSpentThisTurn || hkey(moving.hq, moving.hr) !== hkey(...at(guard))) {
      throw Error('Actual march did not consume AP: ' + JSON.stringify(entry(moving)));
    }
    const moveEnd = entry(moving);
    roll(.5);
    const playerFirst = await enemyClick();
    const playerAfter = snapshot();
    const beforeSave = trace.slice();
    const neutralDestination = next(besieger).find(p =>
      G.units.every(u => u.hq !== p.col || u.hr !== p.row) && land(p));
    const noMove = neutralDestination ? issueUnitMove(units([ids.a])[0], ...at(neutralDestination), null, false) : null;
    if (!await saveToSlot(3)) throw Error('Save failed after pursuit');
    roll(.99);
    const playerSecond = await enemyClick();
    const liveRepeat = { snapshot: snapshot(), trace: trace.at(-1), entered: playerSecond };
    if (!await loadFromSlot(3)) throw Error('Load failed after pursuit');
    const restored = snapshot();
    trace = [];
    roll(.99);
    const replaySecond = await enemyClick();
    const replay = { snapshot: snapshot(), trace: trace.at(-1), entered: replaySecond };

    const counter = combatants({player: 'wei', recruits: 6800, withWing: false,
      formation: [next(field)[0], field, next(field)[1]]});
    counter.a.squads[0].troops = 4400;
    roll(.99);
    const counterFirst = await enemyClick();
    const counterBefore = snapshot();
    const counterFight = trace.at(-1);
    if (_battleReports.length && !_currentBattleReport) showNextBattleReport();
    if (_currentBattleReport) closeBattleModal();
    const counterContact = G.units.includes(counter.a) && G.units.includes(counter.b) && unitsContact(counter.a, counter.b);
    roll(.99);
    const counterRepeat = counterContact ? await enemyClick() : null;
    const counterAfter = snapshot();
    const counterOutcome = {counterFirst, counterBefore, counterFight, counterContact, counterRepeat, counterAfter,
      repeatedFight: counterRepeat ? trace.at(-1) : null};

    // Leave the actual AI planner, order execution and combat in place. Pre-stage armies and orders.
    const arbors = next(field).filter(land);
    const cityFormation = [guard, besieger, reserveHex];
    const openFormation = [arbors[0], field, arbors[1]];
    const prospective = Object.keys(HEX_TERRAIN).map(hparse).filter(p => land(p) &&
      dist(p, field) === 2 && dist(p, arbors[0]) >= 3)
      .map(p => ['turn-open-wing-' + hkey(...at(p)), true, [arbors[0], field, p], 'attack', .5]);
    for (const [label, withWing, formation, relation, die] of [
      ['turn-single', false, cityFormation, 'attack', .5],
      ['turn-two-attack', true, cityFormation, 'attack', .5],
      ['turn-attack-defend', true, cityFormation, 'defend', .5],
      ['turn-open-flank', true, openFormation, 'attack', .5],
      ['turn-city-flank-high', true, cityFormation, 'attack', .98],
      ['turn-open-alone', false, openFormation, 'attack', .5],
      ...prospective,
    ]) {
      combatants({player: 'wu', recruits: 1350, withWing, formation: formation === cityFormation ? null : formation, relation});
      roll(die);
      const start = snapshot();
      const shouldReplay = label === 'turn-open-wing-6,8';
      if (shouldReplay && !await saveToSlot(2)) throw Error('Save failed before full AI replay');
      await nextTurn();
      const row = {label, start, end: snapshot(), trace};
      if (shouldReplay) {
        if (!await loadFromSlot(2)) throw Error('Load failed before full AI replay');
        trace = [];
        roll(die);
        const start = snapshot();
        await nextTurn();
        row.replay = {start, end: snapshot(), trace};
      }
      rows.push(row);
    }
    return { player: { moveStart, moveEnd, playerFirst, playerAfter, beforeSave, noMove, restored, liveRepeat, replay, counterOutcome }, rows };
  });
  console.log(JSON.stringify(result));
  assert.ok(result.rows.length >= 6);
  assert.equal(result.player.playerFirst, true);
  assert.equal(result.player.noMove, false);
  assert.equal(result.player.liveRepeat.entered, true);
  assert.deepEqual(result.player.restored, result.player.playerAfter);
  assert.deepEqual(result.player.replay, result.player.liveRepeat);
  assert.deepEqual([result.player.moveStart.ap, result.player.moveEnd.ap, result.player.moveEnd.spent], [2, 0, true]);
  const counter = result.player.counterOutcome;
  assert.deepEqual([counter.counterFirst, counter.counterContact, counter.counterRepeat], [true, true, true]);
  assert.deepEqual([counter.counterBefore.armies[0].retreated, counter.counterBefore.armies[0].troops,
    counter.counterAfter.armies[0]], [true, 2113, null]);
  assert.deepEqual(counter.repeatedFight.report.lost, [2113, 361]);
  const doubleTurn = result.rows.find(row => row.label === 'turn-open-wing-6,8');
  assert.deepEqual(doubleTurn.trace.map(battle => [battle.turn, battle.aiEntry.name, battle.after[1][0].troops]),
    [[2, '张辽', 1140], [2, '曹仁', 0]]);
  assert.deepEqual(doubleTurn.trace.map(battle => [battle.key, battle.rel]),
    [['shu|wei|3,8:4,9', 38], ['shu|wei|6,8:6,9', 38]]);
  assert.deepEqual(doubleTurn.replay, {start: doubleTurn.start, end: doubleTurn.end, trace: doubleTurn.trace});
});
module.exports = {run};
