'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const modal = '#battleConfirmModal';

async function stageCase(page, kind, change, mode) {
  return page.evaluate(({ kind, change, mode }) => {
    const { army, stage, roll, at } = battleFixture;
    const siege = kind.startsWith('siege-');
    const attackSiege = kind === 'siege-player';
    const city = G.cities.shangyong;
    const { q: col, r: row } = CITY_MAP[city.id];
    const cityHex = { col, row };
    const distance = (a, b) => hexDist(...at(a), ...at(b));
    const land = p => !HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)) &&
      getHexMoveCost(...at(p), 'light', false) < 999;
    const neighbors = p => hexNeighbors(...at(p)).filter(land);
    const plain = p => land(p) && getTerrainAt(...at(p)) === 'plain';
    const canLeave = (wing, spots) => neighbors(wing).some(p => plain(p) && spots.every(x => distance(p, x) > 1));
    let front, target, attackWing, defendWing;
    if (siege) {
      front = neighbors(cityHex).find(p => neighbors(p).some(x => distance(x, cityHex) === 2));
      target = defendWing = cityHex;
      attackWing = neighbors(front).find(p => distance(p, target) === 2);
    } else {
      const plains = Object.keys(HEX_TERRAIN).map(hparse).filter(p => plain(p) && distance(p, cityHex) < 14);
      for (const a of plains) {
        for (const d of neighbors(a).filter(plain)) {
          const aw = neighbors(a).find(p => plain(p) && distance(p, d) === 2 && canLeave(p, [a, d]));
          const dw = aw && neighbors(d).find(p => plain(p) && distance(p, a) === 2 && canLeave(p, [a, d, aw]));
          if (aw && dw && canLeave(aw, [a, d, dw])) {
            [front, target, attackWing, defendWing] = [a, d, aw, dw];
            break;
          }
        }
        if (front) break;
      }
    }
    if (!front || !attackWing || !defendWing) throw Error('Missing battle positions');
    const attackFac = kind.startsWith('siege-defense') ? 'shu' : 'wei';
    const defendFac = attackFac === 'wei' ? 'shu' : 'wei';
    const lead = army(attackFac, attackFac === 'wei' ? '张辽' : '赵云', 6800, {
      pos: front, ...(attackSiege ? { status: 'siege', siegeTarget: city.id } : {}),
    });
    const guard = army(defendFac, defendFac === 'wei' ? '张辽' : '赵云', 12000, {
      pos: target, status: siege ? 'garrison' : 'halt',
    });
    const attackSupport = army(attackFac, attackFac === 'wei' ? '曹仁' : '魏延', 3000, {
      pos: attackWing, type: 'light', _apRemaining: 3,
    });
    const defendSupport = army(defendFac, defendFac === 'wei' ? '曹仁' : '魏延', 2600, {
      pos: defendWing, type: 'light', status: siege ? 'garrison' : 'halt', _apRemaining: 3,
    });
    stage(lead, guard, attackSupport, defendSupport);
    roll(0.99);
    Object.assign(city, { fac: defendFac, garrison: 600, morale: 80, siegeDecay: 0 });
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    _aiBattleProcessedThisTurn.clear();
    _currentBattleConfirm = _currentBattleReport = null;
    _pendingBattleConfirms = [];
    _fastForward = kind !== 'field-player' && !attackSiege;
    // A preceding report keeps an immediate assault queued until the next confirmation.
    if (attackSiege) {
      _currentBattleReport = { type: 'battle' };
      launchSiegeAttack(lead.id);
      _currentBattleReport = null;
    } else if (kind === 'field-player') {
      G.selUnitId = lead.id;
      onUnitLeftClick(guard.id);
    } else if (!aiInitiateBattle(lead, kind.endsWith('-area') ? null : guard)) {
      throw Error('Battle was not queued');
    }
    const queued = _pendingBattleConfirms[0];
    if (!queued || !!queued.siegeBattle !== siege) throw Error('Unexpected battle type');
    const roster = () => {
      const conf = _currentBattleConfirm || queued;
      const pairs = [conf.playerSide, conf.enemySide].map(side => side.map(u => u.id));
      return conf.playerIsAttacker === false ? pairs.reverse() : pairs;
    };
    const original = roster();
    const support = change.startsWith('defend') ? defendSupport : attackSupport;
    const enemy = support === attackSupport ? guard : lead;
    const before = [support.hq, support.hr];
    _fastForward = true;
    if (change.endsWith('move')) {
      const initial = { col: support.hq, row: support.hr };
      const excluded = support === attackSupport ? [front, target, defendWing] : [target, front, attackWing];
      const candidates = [...neighbors(initial), ...neighbors(initial).flatMap(neighbors)];
      const destination = candidates.find(p => excluded.every(x => distance(p, x) > 1) &&
        (!attackSiege || distance(p, cityHex) > 2) &&
        hexAstar(...before, ...at(p), 'light', support.fac)?.cost <= calcUnitAP(support));
      if (!destination || !issueUnitMove(support, ...at(destination))) {
        throw Error(`Could not issue outward march: ${kind}/${change} from ${before}, AP ${calcUnitAP(support)}`);
      }
      processUnitMovement();
      if (support.hq !== destination.col || support.hr !== destination.row) throw Error(`Outward march did not arrive: ${kind}/${change}`);
    } else if (change === 'attack-other-city') {
      const alternateId = attackFac === 'wei' ? 'xuchang' : 'chengdu';
      const alternate = CITY_MAP[alternateId];
      if (!issueUnitMove(support, alternate.q, alternate.r, alternateId) ||
          !support.movePath.length || support.movePath[0] === city.id || support.status !== 'march') {
        throw Error(`No march order to alternate city: ${kind}/${change}`);
      }
    } else if (change.endsWith('retreat')) {
      doRetreat([support], [enemy], 'full', { advance: false });
      if (!support._retreatedThisTurn) throw Error('Support did not retreat');
    }
    const after = [support.hq, support.hr];
    const snapshot = {
      lead: lead.id, guard: guard.id, attackSupport: attackSupport.id, defendSupport: defendSupport.id,
      original, before, after, supportTroops: getUnitTroops(support), supportPresent: G.units.includes(support),
      supportStatus: support.status, marchTarget: support.movePath[0] ?? null,
    };
    // Show in the same task as staging. A deferred map click must not run while
    // the test temporarily has fast-forward enabled for the march.
    _fastForward = mode === 'fast';
    _showNextBattleConfirm();
    return { before: snapshot, preview: _currentBattleConfirm ? roster() : null };
  }, { kind, change, mode });
}

const run = battleCase('r54-support-orders', async page => {
  await page.evaluate(() => {
    _playSiegeBattleAnim = _playBattleCollisionAnim = _playDuelPreludeAnim = async () => {};
    showNextBattleReport = () => {};
  });
  const rows = [];
  for (const [kind, changes] of [
    ['siege-defense', ['control', 'attack-move', 'defend-move', 'attack-other-city']],
    ['siege-defense-area', ['control', 'attack-move', 'defend-move', 'attack-other-city']],
    ['siege-player', ['control', 'attack-move', 'attack-other-city']],
    ['field-named', ['control', 'attack-move', 'defend-move', 'defend-retreat', 'attack-other-city']],
    ['field-area', ['control', 'attack-move', 'defend-move', 'attack-other-city']],
    ['field-player', ['control', 'attack-move', 'defend-move', 'attack-other-city']],
  ]) {
    for (const mode of kind.startsWith('siege-defense') ? ['fast', 'manual', 'sortie'] : ['fast', 'manual']) {
      for (const change of changes) {
        const { before, preview } = await stageCase(page, kind, change, mode);
        if (mode !== 'fast') {
          const button = mode === 'sortie' ? '#bcBtnRetreat' : '#bcBtnFight';
          await page.locator(modal).locator(button).click({ timeout: 5000 });
          await page.waitForFunction(() => _battleReports.length > 0 && !_currentBattleConfirm &&
            document.getElementById('battleConfirmModal').style.display === 'none');
        }
        const result = await page.evaluate(() => {
          const report = _battleReports[0];
          return { count: _battleReports.length, pending: _pendingBattleConfirms.length,
            type: report?.type, units: [report?._atkUnitIds, report?._defUnitIds] };
        });
        const row = { kind, mode, change, before, preview, result };
        rows.push(row);
        console.log(JSON.stringify(row));
      }
    }
  }
  const failures = [];
  for (const { kind, mode, change, before, preview, result } of rows) {
    const { lead, guard, attackSupport, defendSupport } = before;
    const initial = [[lead, attackSupport], [guard, defendSupport]];
    const expected = [
      change === 'attack-move' || (change === 'attack-other-city' && kind === 'siege-player') ? [lead] : initial[0],
      change === 'defend-move' || change === 'defend-retreat' ? [guard] : initial[1],
    ];
    const type = kind.startsWith('siege-') && mode !== 'sortie' ? 'siege' : 'battle';
    const reportUnits = [expected[0], type === 'siege' ? [...expected[1], '_garrison_shangyong'] : expected[1]];
    try {
      assert.deepEqual(before.original, initial);
      assert.equal(before.supportPresent, true);
      assert.ok(before.supportTroops > 0);
      if (change.endsWith('move')) assert.notDeepEqual(before.before, before.after);
      if (change === 'attack-other-city') {
        assert.deepEqual(before.before, before.after);
        assert.equal(before.marchTarget, kind.startsWith('siege-defense') ? 'chengdu' : 'xuchang');
      }
      assert.deepEqual(preview, mode === 'fast' ? null : expected);
      assert.deepEqual(result, { count: 1, pending: 0, type, units: reportUnits });
    } catch (error) {
      failures.push(new Error(`${kind}/${mode}/${change}: ${error.message}`));
    }
  }
  if (failures.length) throw new AggregateError(failures, `${failures.length} support roster mismatches`);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
