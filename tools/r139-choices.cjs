'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const choices = battleCase('r139-battle-choices-and-expiry', async page => {
  const result = await page.evaluate(async () => {
    const { army, field, at, stage, roll } = battleFixture;
    const el = id => document.getElementById(id);
    const modal = el('battleConfirmModal');
    const city = G.cities.shangyong;
    const { q, r } = CITY_MAP[city.id];
    const gate = { col: q, row: r };
    const near = hexNeighbors(q, r).find(p => !isWaterHex(p.col, p.row) &&
      getHexMoveCost(p.col, p.row, 'heavy') < 99);
    const names = ['\u5f20\u8fbd', '\u9b4f\u5ef6'];
    const confirmation = (own, foe, nodeLabel, options) => ({
      playerSide: [own], enemySide: [foe], playerIsAttacker: true, nodeLabel, ...options,
    });
    const show = conf => {
      _pendingBattleConfirms.push(conf);
      _showNextBattleConfirm();
      if (_currentBattleConfirm !== conf || modal.style.display !== 'flex') throw Error('Failed to open ' + conf.nodeLabel);
    };
    const closest = hexNeighbors(...at(field))[0];
    const own = army('wei', names[0], 11000);
    const stale = army('shu', names[1], 4000, { pos: closest });
    const next = army('shu', '\u738b\u5e73', 3500, { pos: closest });
    stage(own, stale, next);
    roll(.999);
    const fieldChoice = confirmation(own, stale, 'R139 stale field',
      { namedBattle: { attacker: own, target: stale } });
    show(fieldChoice);
    const select = el('duelBtn_' + names[0]);
    select.click();
    const selected = select.classList.contains('sel') && _duelChallenger === names[0] &&
      el('bcDuelHint').textContent.includes(names[1]);
    el('duelBtn_none').click();
    const cleared = !select.classList.contains('sel') && el('duelBtn_none').classList.contains('sel') &&
      _duelChallenger === null && !el('bcDuelHint').textContent.includes(names[1]);

    // Make the target disappear after the confirm modal is already on screen.
    const nextChoice = confirmation(own, next, 'R139 next field',
      { namedBattle: { attacker: own, target: next } });
    _pendingBattleConfirms.push(nextChoice);
    G.units = [own, next];
    el('bcBtnFight').click();
    const advanced = _currentBattleConfirm === nextChoice && _pendingBattleConfirms.length === 0 &&
      _battleReports.length === 0 && getUnitTroops(own) === 11000 &&
      el('bcLocation').textContent.includes('R139 next field');

    // A pending report should open when a camp confirmation goes stale and
    // no replacement confirmations remain.
    _currentBattleConfirm = null;
    const camp = army('shu', names[1], 3000, { pos: closest, status: 'camp' });
    stage(own, camp);
    show(confirmation(own, camp, 'R139 stale camp', {
      campBattle: true, campRole: 'attacker', namedBattle: { attacker: own, target: camp },
    }));
    const prior = { type: 'retreat', node: 'R139 deferred report', playerWasAttacker: true,
      atkFac: 'wei', defFac: 'shu', atkNames: names[0], defNames: names[1], atkLost: 0, defLost: 0,
      _atkUnitIds: [], _defUnitIds: [] };
    _battleReports.push(prior);
    camp.status = 'halt';
    el('bcBtnFight').click();
    const reportFallback = _currentBattleReport === prior && !_currentBattleConfirm &&
      _battleReports.length === 0 && el('battleModal').style.display === 'flex' &&
      el('brTitle').textContent.includes(prior.node);
    closeBattleModal();

    // Use real siege confirmation and resolution. Only playback/scheduling
    // are controlled so the losing and winning sides can be inspected.
    const rows = [];
    for (const mode of ['expired-assault', 'expired-defense', 'hold', 'sortie']) {
      const defending = mode !== 'expired-assault';
      city.fac = defending ? 'wei' : 'shu';
      city.garrison = 100;
      const garrison = army('wei', names[0], 18000, { pos: defending ? gate : near,
        status: defending ? 'garrison' : 'siege', siegeTarget: defending ? null : city.id,
        _retreatedThisTurn: mode === 'sortie' });
      const besieger = army('shu', names[1], 2900, { pos: defending ? near : gate,
        status: defending ? 'halt' : 'garrison' });
      stage(garrison, besieger);
      const conf = confirmation(garrison, besieger, 'R139 ' + mode, {
        siegeBattle: true, siegeCity: city, siegeDefFac: city.fac, playerIsAttacker: !defending,
        siegeLeader: defending ? undefined : garrison,
      });
      show(conf);
      if (mode.startsWith('expired')) city.fac = defending ? 'shu' : 'wei';
      _fastForward = true;
      el(mode === 'sortie' ? 'bcBtnRetreat' : 'bcBtnFight').click();
      for (let i = 0; i < 8; i++) await Promise.resolve();
      _fastForward = false;
      const r = _battleReports[0];
      rows.push({ mode, type: r?.type ?? null, atk: r?.atkFac ?? null, def: r?.defFac ?? null,
        ownAttacked: r?.playerWasAttacker ?? null, released: !_currentBattleConfirm &&
          modal.style.display === 'none', reportCount: _battleReports.length });
    }
    return { selected, cleared, advanced, reportFallback, rows };
  });
  for (const key of ['selected', 'cleared', 'advanced', 'reportFallback']) {
    assert.equal(result[key], true, key);
  }
  assert.deepEqual(result.rows.map(r => [r.mode, r.type, r.atk, r.def, r.released, r.reportCount]), [
    ['expired-assault', null, null, null, true, 0],
    ['expired-defense', null, null, null, true, 0],
    ['hold', 'siege', 'shu', 'wei', true, 1],
    ['sortie', 'battle', 'shu', 'wei', true, 1],
  ]);
  assert.equal(result.rows.find(row => row.mode === 'hold').ownAttacked, false);
});

async function run(launch) {
  await choices(launch);
}

module.exports = { run };
