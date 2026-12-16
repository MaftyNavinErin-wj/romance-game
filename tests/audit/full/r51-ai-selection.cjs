'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r51-ai-selection', async page => {
  const { results, geometry } = await page.evaluate(() => {
    const { army, stage, at, field, tile, roll } = battleFixture;
    const plain = p => !HEX_CITY[hkey(...at(p))] && getTerrainAt(...at(p)) === 'plain';
    const coast = tile('plain', p => {
      const neighbors = hexNeighbors(...at(p));
      return neighbors.some(q => isWaterHex(...at(q))) && neighbors.some(plain);
    });
    const positions = {
      land: [field, ...hexNeighbors(...at(field)).slice(0, 2)],
      water: [coast, hexNeighbors(...at(coast)).find(q => isWaterHex(...at(q))),
        hexNeighbors(...at(coast)).find(plain)],
    };
    const war = (a, b) => {
      G.diplo[a + '-' + b] = { status: 'enemy' };
      G.diplo[b + '-' + a] = { status: 'enemy' };
    };
    war('shu', 'wei');
    war('shu', 'wu');
    G.cities.xuchang.fac = 'wei';
    G.cities.chengdu.fac = 'shu';
    _fastForward = true;
    const results = [];
    const record = (name, lead, enemies, order, setFog = true) => {
      const labels = new Map(enemies.map(({ label, unit }) => [unit.id, label]));
      if (setFog) {
        const fog = G.fog.shu = {};
        for (const { unit, visible } of enemies) fog[hkey(unit.hq, unit.hr)] = visible ? FOG_VISIBLE : 1;
      }
      stage(lead, ...order.map(i => enemies[i].unit));
      _currentBattleConfirm = null;
      _pendingBattleConfirms.length = 0;
      _aiBattleProcessedThisTurn.clear();
      roll(0.99);
      aiExecuteOrders('shu');
      const conf = _pendingBattleConfirms[0];
      const report = _battleReports[0];
      const defense = conf ? (conf.playerIsAttacker ? conf.enemySide : conf.playerSide).map(u => u.id)
        : report?._defUnitIds ?? [];
      results.push({
        name, order: order.join(''), selected: defense.map(id => labels.get(id)),
        kind: conf ? (conf.campBattle ? 'camp' : conf.siegeBattle ? 'siege' :
          isNavalEngagement(conf.playerIsAttacker ? conf.enemySide : conf.playerSide,
            conf.namedBattle || conf.fieldContact) ? 'naval' : 'field') :
          report ? (report.isNaval ? 'naval' : report.type === 'battle' ? 'field' : report.type) : null,
        status: lead.status,
      });
    };
    const cases = [
      ['single', [{ label: 'wei', fac: 'wei', visible: true }]],
      ['visible', [
        { label: 'wei', fac: 'wei', visible: true }, { label: 'wu', fac: 'wu', visible: true },
      ]],
      ['mixed', [
        { label: 'field', fac: 'wei', visible: true }, { label: 'camp', fac: 'wei', visible: true, status: 'camp' },
      ]],
      ['hidden-first', [
        { label: 'hidden-wu', fac: 'wu', visible: false }, { label: 'visible-wei', fac: 'wei', visible: true },
      ]],
      ['hidden-only', [{ label: 'hidden-wu', fac: 'wu', visible: false }]],
    ];
    for (const role of ['attack', 'defend', 'halt-with-path']) {
      for (const [terrain, points] of Object.entries(positions)) {
        for (const [name, opponents] of cases) {
          if (role === 'halt-with-path' && name !== 'hidden-only') continue;
          for (const order of opponents.length === 1 ? [[0]] : [[0, 1], [1, 0]]) {
            const lead = army('shu', 'Zhao Yun', 30000, {
              pos: points[0], _aiRole: role === 'defend' ? role : 'attack',
              _aiTarget: role === 'defend' ? 'chengdu' : 'xuchang',
              hexPath: role === 'halt-with-path' ? [points[1]] : [],
            });
            const enemies = opponents.map(({ label, visible, fac, status }, i) => ({
              label, visible, unit: army(fac, label, 1000, { pos: points[i + 1], status }),
            }));
            record([role, terrain, name].join('/'), lead, enemies, order);
          }
        }
      }
    }
    // Establish real fog before a production retreat moves the acting AI unit.
    // The contact grids and orders are staged to isolate the later AI phase.
    const dist = (a, b) => hexDist(...at(a), ...at(b));
    const fogAt = p => getFogLevel('shu', ...at(p));
    const retreatLead = pos => {
      const lead = army('shu', 'Zhao Yun', 30000, { pos, _aiRole: 'attack', _aiTarget: 'xuchang' });
      lead._apRemaining = calcUnitAP(lead);
      return lead;
    };
    const geometry = {
      start: { col: 3, row: 9 }, from: { col: 2, row: 9 }, end: { col: 7, row: 8 },
      visible: { col: 6, row: 8 }, hidden: { col: 8, row: 8 },
    };
    const { start, from, end, visible, hidden } = geometry;
    for (const refresh of [false, true]) {
      const lead = retreatLead(start);
      const chaser = army('wu', 'chaser', 1000, { pos: from });
      const first = army('wu', 'stale-wu', 1000, { pos: hidden });
      const second = army('wei', 'visible-wei', 1000, { pos: visible });
      stage(first, second, lead, chaser);
      G.fog.shu = {};
      updateFog('shu');
      doRetreat([lead], [chaser], 'full', { advance: false });
      if (dist({ col: lead.hq, row: lead.hr }, end) !== 0) throw Error('retreat route changed');
      if (refresh) updateFog('shu');
      const fogBeforeOrders = [fogAt(hidden), fogAt(visible)];
      record(refresh ? 'retreat/fresh-fog' : 'retreat/stale-fog', lead,
        [{ label: 'stale-wu', unit: first }, { label: 'visible-wei', unit: second }], [0, 1], false);
      results.at(-1).fog = fogBeforeOrders;
    }
    _fastForward = false;
    return { results, geometry };
  });
  // Visibility gates opponent selection. Keep existing ties and camp priority for visible contacts.
  assert.equal(results.length, 36);
  for (const row of results.slice(0, 34)) {
    const [role, terrain, name] = row.name.split('/');
    const reversed = row.order === '10';
    const naval = terrain === 'water' && !reversed ? 'naval' : 'field';
    const expected = {
      single: [['wei'], naval, 'halt'],
      visible: [[reversed ? 'wu' : 'wei'], naval, 'halt'],
      mixed: [['camp'], 'camp', 'halt'],
      'hidden-first': [['visible-wei'], 'field', 'halt'],
      'hidden-only': [[], null, role === 'halt-with-path' ? 'halt' : 'march'],
    };
    assert.deepEqual([row.selected, row.kind, row.status], expected[name], JSON.stringify(row));
  }
  assert.deepEqual(results.slice(34).map(row => [row.fog, row.selected, row.kind]), [
    [[0, 2], ['visible-wei'], 'field'],
    [[2, 2], ['stale-wu'], 'field'],
  ]);
  console.log(JSON.stringify({ results, geometry }));
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
