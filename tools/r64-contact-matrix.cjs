'use strict';
// Cross-check both player roles on one real adjacent pair for every reachable ordered terrain pair.
// This samples engagement classification, not the chance that an AI will choose that engagement.
const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r64-contact-matrix', async page => {
  const result = await page.evaluate(async () => {
    const { army, stage, at, roll } = battleFixture;
    const pairs = new Map();
    const open = p => !HEX_CITY[hkey(...at(p))] && getHexMoveCost(...at(p), 'heavy') < 99;
    for (const key of Object.keys(HEX_TERRAIN)) {
      const a = hparse(key);
      if (!open(a)) continue;
      for (const b of hexNeighbors(...at(a))) {
        if (!open(b)) continue;
        const label = getTerrainAt(...at(a)) + '>' + getTerrainAt(...at(b));
        if (!pairs.has(label)) pairs.set(label, [a, b]);
      }
    }
    const results = [];
    _playBattleCollisionAnim = _playNavalBattleAnim = async () => {};
    showNextBattleReport = () => {};
    for (const [label, [a, b]] of pairs) {
      for (const manual of [true, false]) for (const playerAttack of [true, false]) {
        _fastForward = !manual;
        _aiBattleProcessedThisTurn.clear();
        roll(.99);
        const make = (player, pos) => army(player ? 'wei' : 'shu', player ? '张辽' : '魏延',
          6500, {pos});
        const lead = make(playerAttack, a), guard = make(!playerAttack, b);
        stage(lead, guard);
        Object.assign(G.factions.wei.res, {gold: 10000, wood: 10000});
        const ok = aiInitiateBattle(lead, guard);
        const conf = manual ? _currentBattleConfirm : _pendingBattleConfirms.shift();
        if (!ok || !conf) throw Error(JSON.stringify({label, a, b, manual, playerAttack, ok}));
        const preview = manual && document.getElementById('bcLocation').textContent.includes('水战');
        const fire = manual && !!document.getElementById('bcNavalFireCheck');
        if (manual) await confirmBattle(true);
        else autoResolvePendingBattle(conf);
        const report = _battleReports[0];
        results.push({label, manual, playerAttack, preview, fire, side: conf.playerIsAttacker,
          type: report?.type, naval: !!report?.isNaval, reports: _battleReports.length,
          attacking: report?.atkFac, defending: report?.defFac,
          queue: _pendingBattleConfirms.length, active: !!_currentBattleConfirm});
      }
    }
    return results;
  });
  const labels = new Set(result.map(row => row.label));
  for (const label of ['plain>water','water>plain','water>water','forest>plain','plain>forest'])
    assert.ok(labels.has(label), label);
  for (const {label, manual, playerAttack, ...actual} of result) {
    const naval = label.endsWith('>water');
    assert.deepEqual(actual, {preview: manual && naval, fire: manual && naval && playerAttack,
      side: playerAttack, type: 'battle', naval, reports: 1,
      attacking: playerAttack ? 'wei' : 'shu', defending: playerAttack ? 'shu' : 'wei',
      queue: 0, active: false}, JSON.stringify({label, manual, playerAttack, actual}));
  }
  console.log(JSON.stringify({pairs: labels.size, cases: result.length,
    naval: result.filter(r => r.naval).length, fire: result.filter(r => r.fire).length, labels: [...labels]}));
});
run().catch(e => { console.error(e); process.exitCode = 1; });
