'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { battleCase } = require('../r20-battle-fixture.cjs');

const changes = [
  'control', 'support-removed', 'support-moved', 'support-retreated',
  'leader-removed', 'leader-moved', 'leader-retreated',
];
const modes = ['manual', 'fast'];
const priorRetreat = 'manual:previous-encounter-retreat';
const labels = [priorRetreat, ...modes.flatMap(mode => changes.map(change => mode + ':' + change))];
const selected = process.argv.slice(2);
for (const label of selected) assert.ok(labels.includes(label), 'Unknown case: ' + label);
const shouldRun = label => !selected.length || selected.includes(label);
const launch = name => launchGame(name, context =>
  context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));

function stageCase(page, change) {
  return page.evaluate(change => {
    const { army, field, stage, roll } = window.battleFixture;
    const city = G.cities.shangyong;
    const { q, r } = CITY_MAP[city.id];
    const canStand = p => !HEX_CITY[hkey(p.col, p.row)] && !isWaterHex(p.col, p.row)
      && getHexMoveCost(p.col, p.row, 'heavy', false) < 999;
    const [front, wing] = hexNeighbors(q, r).filter(canStand);
    const far = Object.keys(HEX_TERRAIN).map(hparse)
      .find(p => canStand(p) && hexDist(p.col, p.row, q, r) === 4);
    const leader = army(G.playerFac, '张辽', 5200, {
      pos: front, status: 'siege', siegeTarget: city.id, _siegeTurnCount: 2,
    });
    const support = army(G.playerFac, '曹仁', 3000, { pos: wing });
    const guard = army('shu', '赵云', 4200, { pos: { col: q, row: r }, status: 'garrison' });
    stage(leader, support, guard);
    Object.assign(city, { fac: 'shu', garrison: 700, siegeDecay: 0, morale: 80 });
    G.diplo[G.playerFac + '-shu'].status = G.diplo['shu-' + G.playerFac].status = 'enemy';
    _fastForward = false;
    _pendingBattleConfirms = [];
    // Hold the real assault in its queue as a previous battle's report would.
    // The removals and movement below isolate the state written by that battle.
    _currentBattleConfirm = null;
    _currentBattleReport = { type: 'battle' };
    roll(0.98);
    launchSiegeAttack(leader.id);
    const queued = _pendingBattleConfirms[0];
    let subject = null;
    if (change !== 'control') {
      const [member, action] = change.split('-');
      subject = member === 'leader' ? leader : support;
      if (action === 'removed') G.units = G.units.filter(unit => unit !== subject);
      if (action === 'moved') {
        subject.hq = far.col;
        subject.hr = far.row;
        if (subject === leader) cancelSiege(subject.id);
      }
      if (action === 'retreated') {
        const pursuer = army('shu', '关羽', 4000, { pos: field });
        doRetreat([subject], [pursuer], 'full', { advance: false });
      }
    }
    _currentBattleReport = null;
    const read = unit => ({
      id: unit.id, inRoster: G.units.includes(unit), status: unit.status,
      siegeTarget: unit.siegeTarget ?? null, retreated: !!unit._retreatedThisTurn,
      distance: hexDist(unit.hq, unit.hr, q, r), troops: getUnitTroops(unit),
    });
    window.queuedSiegeResult = () => ({
      pending: _pendingBattleConfirms.length,
      current: !!_currentBattleConfirm,
      siegeReports: _battleReports.filter(report => report.type === 'siege').map(report => ({
        attackers: report._atkUnitIds, troops: report.atkTroops,
      })),
    });
    return {
      city: city.id, leader: read(leader), support: read(support),
      queued: queued?.playerSide.map(unit => unit.id),
      queueLength: _pendingBattleConfirms.length, queuedLeader: queued?.siegeLeader?.id,
    };
  }, change);
}

async function checkPriorRetreat(page) {
  const ids = await page.evaluate(() => {
    const { army, stage, roll } = window.battleFixture;
    const city = G.cities.shangyong;
    const { q, r } = CITY_MAP[city.id];
    const canStand = p => !HEX_CITY[hkey(p.col, p.row)] && getTerrainAt(p.col, p.row) === 'plain';
    const distance = (a, b) => hexDist(a.col, a.row, b.col, b.row);
    const citiesEdge = { col: q, row: r };
    const front = hexNeighbors(q, r).find(p => !HEX_CITY[hkey(p.col, p.row)] &&
      !isWaterHex(p.col, p.row) && getHexMoveCost(p.col, p.row, 'heavy', false) < 999);
    let pursuerHex;
    const wing = Object.keys(HEX_TERRAIN).map(hparse).find(p => canStand(p) &&
      distance(p, citiesEdge) === 2 && distance(p, front) > 1 &&
      (pursuerHex = hexNeighbors(p.col, p.row).find(enemy =>
        canStand(enemy) && distance(enemy, citiesEdge) > 1 && distance(enemy, front) > 1)));
    if (!wing) throw new Error('No position for isolated first battle');
    const leader = army(G.playerFac, '张辽', 5200, {
      pos: front, status: 'siege', siegeTarget: city.id, _siegeTurnCount: 2,
    });
    const support = army(G.playerFac, '曹仁', 3000, { pos: wing, _apRemaining: 12 });
    const guard = army('shu', '赵云', 4200, { pos: citiesEdge, status: 'garrison' });
    const pursuer = army('shu', '黄忠', 26000, { pos: pursuerHex, _apRemaining: 0 });
    stage(leader, support, guard, pursuer);
    Object.assign(city, { fac: 'shu', garrison: 700, siegeDecay: 0, morale: 80 });
    _fastForward = false;
    _currentBattleConfirm = _currentBattleReport = null;
    _pendingBattleConfirms = [];
    _aiBattleProcessedThisTurn.clear();
    roll(0.01);
    if (!aiInitiateBattle(pursuer, support)) throw new Error('Could not enqueue first contact');
    if (_currentBattleConfirm?.playerSide.length !== 1 || _currentBattleConfirm?.playerSide[0] !== support) {
      throw new Error('First battle must expose only the army that will retreat');
    }
    // Call the army's assault command while the earlier confirmation owns the modal.
    // The command implementation puts the real siege behind that confirmation.
    launchSiegeAttack(leader.id);
    window.priorRetreatSupport = support;
    return { leader: leader.id, support: support.id, queued: _pendingBattleConfirms[0]?.playerSide.map(unit => unit.id) };
  });
  assert.deepEqual(ids.queued, [ids.leader, ids.support]);
  assert.match(await page.locator('#bcLocation').innerText(), /遭遇战/);
  await page.locator('#bcBtnRetreat').click({ timeout: 5000 });
  await page.waitForFunction(() => _currentBattleConfirm?.siegeBattle);
  assert.equal(await page.evaluate(() => !!window.priorRetreatSupport._retreatedThisTurn), true);
  await page.locator('#bcBtnFight').click({ timeout: 5000 });
  const assault = await page.evaluate(() => {
    const report = _battleReports.find(report => report.type === 'siege');
    return { attackers: report._atkUnitIds, troops: report.atkTroops };
  });
  console.log(JSON.stringify({ mode: 'manual', change: 'previous-encounter-retreat', ids, assault }));
  assert.deepEqual(assault, { attackers: [ids.leader], troops: 5200 });
}

const run = battleCase('r48-siege-queued-support', async page => {
  await page.evaluate(() => {
    // Exercise the production confirmation and combat resolvers, skip only battle presentation.
    _playSiegeBattleAnim = async () => {};
    showNextBattleReport = () => {};
  });
  if (shouldRun(priorRetreat)) await checkPriorRetreat(page);
  for (const mode of modes) {
    for (const change of changes) {
      if (!shouldRun(mode + ':' + change)) continue;
      const before = await stageCase(page, change);
      const { leader, support } = before;
      assert.equal(before.queueLength, 1);
      assert.equal(before.queuedLeader, leader.id);
      assert.deepEqual(before.queued, [leader.id, support.id]);
      if (change.endsWith('-removed')) assert.equal(before[change.split('-')[0]].inRoster, false);
      if (change.endsWith('-moved')) assert.equal(before[change.split('-')[0]].distance, 4);
      if (change.endsWith('-retreated')) assert.equal(before[change.split('-')[0]].retreated, true);
      await page.evaluate(mode => {
        _fastForward = mode === 'fast';
        _showNextBattleConfirm();
      }, mode);
      const confirm = page.locator('#battleConfirmModal');
      const shown = await confirm.isVisible();
      const preview = shown ? await page.locator('#bcPlayerContent').innerText() : null;
      if (shown) {
        assert.match(await page.locator('#bcLocation').innerText(), /攻城战/);
        await confirm.locator('#bcBtnFight').click();
        await page.waitForFunction(() => !_currentBattleConfirm && !document.querySelector('#battleConfirmModal').getClientRects().length);
      }
      const after = await page.evaluate(() => window.queuedSiegeResult());
      const expected = change.startsWith('leader-') ? [] : change.startsWith('support-') ? [leader] : [leader, support];
      console.log(JSON.stringify({ mode, change, before, shown, preview: preview?.split('\n')[0], after }));
      assert.equal(shown, mode === 'manual' && expected.length > 0);
      assert.equal(after.current, false);
      assert.equal(after.pending, 0);
      assert.deepEqual(after.siegeReports, expected.length ? [{
        attackers: expected.map(unit => unit.id),
        troops: expected.reduce((total, unit) => total + unit.troops, 0),
      }] : []);
    }
  }
});

module.exports = { run };
if (require.main === module) run(launch).catch(error => { console.error(error); process.exitCode = 1; });
