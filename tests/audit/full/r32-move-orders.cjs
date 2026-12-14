'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r32-move-orders', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const own = 'xuchang';
      const target = 'chengdu';
      const { q, r } = CITY_MAP[own];
      const player = G.units.find(unit => unit.fac === 'shu');
      const original = G.units.find(unit => unit.fac === fid);
      const make = (source, id, overrides = {}) => ({
        ...structuredClone(source), id,
        hq: q, hr: r, status: 'garrison', mobilizingTurns: 0,
        hexPath: [], movePath: [], _aiRole: 'attack', _aiTarget: target,
        squads: [{ ...source.squads[0], _musterTarget: 0, _mustered: 0 }],
        ...overrides,
      });
      const read = unit => ({
        status: unit.status, role: unit._aiRole, target: unit._aiTarget,
        place: [unit.hq, unit.hr], hexPath: unit.hexPath, movePath: unit.movePath,
        blocked: unit._aiBlockedCount ?? null, haltedAt: unit._aiHaltTurn ?? null,
      });
      const ledger = unit => JSON.stringify({
        resources: G.factions[fid].res, troops: getUnitTroops(unit), pop: G.cities[own].pop,
        cityOwners: Object.values(G.cities).map(city => city.fac),
      });
      G.turn = 20;
      const war = (status) => {
        for (const key of ['shu-wei', 'wei-shu']) {
          Object.assign(G.diplo[key], { status, rel: 0, _warDeclaredTurn: 0 });
        }
      };
      war('enemy');

      // A stale route left by a prior march should be discarded after repeated blockage.
      const route = hexAstar(q, r, CITY_MAP[target].q, CITY_MAP[target].r, 'light', fid).path.slice(1);
      const blockedUnit = make(original, 'audit-blocked', {
        status: 'halt', hexPath: route, movePath: [target], _aiBlockedCount: 1,
      });
      const releasedUnit = make(original, 'audit-released', {
        status: 'halt', hexPath: route, movePath: [target], _aiBlockedCount: 2,
      });
      G.units = [blockedUnit, releasedUnit];
      const blockedLedger = [ledger(blockedUnit), ledger(releasedUnit)];
      aiExecuteOrders(fid);
      const blockage = [read(blockedUnit), read(releasedUnit)];
      const blockagePreserved = blockedLedger.every((before, i) => before === ledger(G.units[i]));
      G.units = [releasedUnit];
      aiExecuteOrders(fid);
      const repeat = read(releasedUnit);

      // A hidden threat cannot stall a march. A visible threat can stop it until it withdraws.
      delete G.fog[fid];
      const contact = route.find(hex => hexDist(q, r, hex.col, hex.row) === 3 && !HEX_CITY[hkey(hex.col, hex.row)]);
      if (!contact) throw Error('expected a nearby non-city hex on the Xuchang–Chengdu route');
      const threat = make(player, 'audit-threat', { hq: contact.col, hr: contact.row, _aiRole: null });
      threat.squads[0].troops = 9000;
      const weak = make(original, 'audit-weak');
      weak.squads[0].troops = 20;
      const hidden = make(original, 'audit-hidden');
      hidden.squads[0].troops = 20;
      G.fog[fid] = {};
      G.units = [hidden, threat];
      aiExecuteOrders(fid);
      const hiddenThreat = read(hidden);
      delete G.fog[fid];
      G.units = [weak, threat];
      const weakLedger = ledger(weak);
      aiExecuteOrders(fid);
      const visibleThreat = read(weak);
      G.units = [weak];
      G.turn++;
      aiExecuteOrders(fid);
      const withdrawnThreat = read(weak);
      const threatPreserved = ledger(weak) === weakLedger;

      const strong = make(original, 'audit-strong');
      strong.squads[0].troops = 9000;
      threat.squads[0].troops = 20;
      G.units = [strong, threat];
      aiExecuteOrders(fid);
      const interception = read(strong);

      // An old save with an out-of-map position cannot yield a movement path.
      const noPathAttack = make(original, 'audit-invalid-attack', { hq: -1000, hr: -1000 });
      const noPathDefend = make(original, 'audit-invalid-defend', {
        hq: -1000, hr: -1000, _aiTarget: own, _aiRole: 'defend',
      });
      G.units = [noPathAttack, noPathDefend];
      const invalidLedger = ledger(noPathAttack);
      aiExecuteOrders(fid);
      const invalid = G.units.map(read);
      const invalidPreserved = ledger(noPathAttack) === invalidLedger;
      Object.assign(noPathAttack, { hq: q, hr: r });
      Object.assign(noPathDefend, { hq: CITY_MAP[target].q, hr: CITY_MAP[target].r });
      aiExecuteOrders(fid);
      const repaired = G.units.map(read);

      // A defender sent to a lost city gives up the assignment.
      const lost = make(original, 'audit-lost', { _aiRole: 'defend' });
      G.units = [lost];
      const lostBefore = ledger(lost);
      aiExecuteOrders(fid);
      const lostCity = { result: read(lost), preserved: ledger(lost) === lostBefore };

      // An idle survivor abroad can return only while the faction owns a reachable city.
      const stranded = make(original, 'audit-stranded', {
        hq: CITY_MAP[target].q, hr: CITY_MAP[target].r, status: 'halt', _aiRole: 'idle', _aiTarget: null,
      });
      const owned = Object.values(G.cities).filter(city => city.fac === fid);
      owned.forEach(city => { city.fac = 'shu'; });
      G.units = [stranded];
      const strandedBefore = ledger(stranded);
      aiExecuteOrders(fid);
      const noHome = { result: read(stranded), preserved: ledger(stranded) === strandedBefore };
      G.cities[own].fac = fid;
      aiExecuteOrders(fid);
      const returning = read(stranded);
      owned.forEach(city => { city.fac = fid; });

      // The diplomacy charge applies in both directions during neutral trespass.
      const marcher = make(original, 'audit-trespass', {
        hq: CITY_MAP[target].q, hr: CITY_MAP[target].r, status: 'march',
      });
      G.units = [marcher];
      war('neutral');
      const trespassBefore = ledger(marcher);
      aiExecuteOrders(fid);
      const relations = () => [G.diplo['wei-shu'].rel, G.diplo['shu-wei'].rel];
      const neutral = relations();
      war('enemy');
      aiExecuteOrders(fid);
      const hostile = relations();

      return {
        q, r, target, own, contact, blockage, repeat, blockagePreserved, hiddenThreat,
        visibleThreat, withdrawnThreat, threatPreserved, interception, invalid, repaired,
        invalidPreserved, lostCity, noHome, returning, neutral, hostile,
        trespassPreserved: ledger(marcher) === trespassBefore,
      };
    });

    const { q, r, target, own } = result;
    const { blockage: [blocked, released] } = result;
    assert.deepEqual(blocked, {
      status: 'halt', role: 'attack', target, place: [q, r],
      hexPath: [], movePath: [], blocked: 2, haltedAt: null,
    });
    assert.deepEqual(released, { ...blocked, role: 'idle', target: null, blocked: null });
    assert.deepEqual(result.repeat, released);
    assert.equal(result.blockagePreserved, true);

    const destination = march => {
      assert.equal(march.status, 'march');
      assert.ok(march.hexPath.length > 0);
      return march.movePath;
    };
    assert.deepEqual(destination(result.hiddenThreat), [target]);
    assert.deepEqual(result.visibleThreat, { ...blocked, blocked: null, haltedAt: 20 });
    assert.deepEqual(destination(result.withdrawnThreat), [target]);
    assert.equal(result.withdrawnThreat.haltedAt, null);
    assert.equal(result.threatPreserved, true);
    assert.deepEqual(destination(result.interception), []);
    assert.deepEqual(result.interception.hexPath.at(-1), result.contact);

    assert.deepEqual(result.invalid.map(({ status, place, hexPath, movePath }) =>
      [status, place, hexPath, movePath]), [
      ['garrison', [-1000, -1000], [], []],
      ['garrison', [-1000, -1000], [], []],
    ]);
    assert.equal(result.invalidPreserved, true);
    assert.deepEqual(destination(result.repaired[0]), [target]);
    assert.deepEqual(destination(result.repaired[1]), [own]);

    assert.deepEqual(result.lostCity.result, { ...released, status: 'garrison' });
    assert.equal(result.lostCity.preserved, true);
    assert.equal(result.noHome.result.status, 'halt');
    assert.deepEqual(result.noHome.result.hexPath, []);
    assert.deepEqual(result.noHome.result.movePath, []);
    assert.equal(result.noHome.preserved, true);
    assert.deepEqual(destination(result.returning), [own]);
    assert.deepEqual(result.neutral, [-1, -1]);
    assert.deepEqual(result.hostile, [0, 0]);
    assert.equal(result.trespassPreserved, true);
    consoleCollector.assertClean();
    console.log('PASS military orders preserve troops and resources through blockage, withdrawal, retreat and trespass');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
