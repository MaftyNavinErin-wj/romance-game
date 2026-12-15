'use strict';

const assert = require('node:assert/strict');
const { start214ShuDirect } = require('../../visual_common');

async function run(launch) {
  const { browser, page } = await launch('r88-army');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const stock = { gold: 20000, iron: 20000, wood: 20000, horses: 20000, food: 20000 };
      const homes = { wu: 'jiaozhou', nanman: 'jianning' };
      const original = Object.fromEntries(Object.values(homes).map(id =>
        [id, { morale: G.cities[id].morale, popQuality: G.cities[id].popQuality }]));
      function reset(fid) {
        const city = G.cities[homes[fid]], fac = G.factions[fid];
        G.units = [];
        Object.assign(fac.res, stock);
        fac._aiBudget = { military: stock.gold };
        fac._aiPlan = { targets: [] };
        for (const c of Object.values(G.cities).filter(c => c.fac === fid)) c.billetPool = [];
        Object.assign(city, original[city.id], { recruitedThisTurn: false });
        return { city, fac };
      }
      function army(fid, specs) {
        return createUnit({ fac: fid, spawnCityId: homes[fid], squads: specs.map(
          ([genName, type, troops]) => ({ genName, type, troops, maxTroops: troops, morale: 80 })) });
      }
      function snapshot(fid) {
        const city = G.cities[homes[fid]], fac = G.factions[fid];
        return {
          stock: Object.fromEntries(Object.keys(stock).map(key => [key, fac.res[key]])),
          budget: fac._aiBudget.military,
          city: [city.pop, city.popQuality, city.morale, city.recruitedThisTurn],
          units: G.units.filter(u => u.fac === fid).map(u => ({
            id: u.id, setup: u.mobilizingTurns, ap: u._apRemaining,
            squads: u.squads.map(s => ({
              gen: s.genName, type: s.type, troops: s.troops, cap: s.maxTroops,
              target: s._musterTarget ?? null, mustered: s._mustered ?? null,
            })),
          })),
          logs: G.logs.length,
        };
      }
      function attempt(fid, action) {
        const before = snapshot(fid);
        action(fid);
        const after = snapshot(fid);
        const spent = Object.fromEntries(Object.entries(before.stock)
          .map(([key, value]) => [key, value - after.stock[key]]));
        return { before, after, spent };
      }
      function expectedPayment(fid, city, formation) {
        const maxMult = Math.max(...formation.map(s => TROOP_TYPES[s.type].costMult || 1));
        const gold = calcRecruitCost(fid, city.id, formation.reduce((sum, s) => sum + s.cap, 0), maxMult);
        const materials = mergeMatCosts(...formation.map(s => calcSlotMatCost(s.type, s.cap)));
        return { gold, iron: 0, wood: 0, horses: 0, food: 0, ...materials };
      }
      function expand(room, denial) {
        const fid = 'wu', { city, fac } = reset(fid);
        const cap = getSquadMax(fid);
        G.units = [army(fid, [['甘宁', 'cavalry', cap - room]])];
        const amount = Math.min(2000, room);
        const payment = expectedPayment(fid, city, [{ type: 'cavalry', cap: amount }]);
        fac.res.gold = payment.gold - Number(denial === 'gold');
        fac.res.horses = payment.horses - Number(denial === 'horses');
        const order = attempt(fid, aiDoExpand);
        const beforeReady = snapshot(fid);
        processMobilizing();
        processMuster();
        return { ...order, amount, cap, room, payment, beforeReady, ready: snapshot(fid), rate: getMusterRate(city.id) };
      }
      function add(count) {
        const fid = 'wu', { city } = reset(fid);
        const cap = getSquadMax(fid);
        const roster = ['甘宁', '陆逊', '吕蒙'].slice(0, count);
        const unit = army(fid, roster.map(name => [name, 'light', cap]));
        G.units = [unit];
        const order = attempt(fid, aiDoAddSquad);
        const extra = order.after.units[0].squads.slice(count);
        const payment = extra.length ? expectedPayment(fid, city, extra) : null;
        processMobilizing();
        processMuster();
        const second = snapshot(fid);
        processMuster();
        return { ...order, roster, extra, payment, cap, totalCap: getUnitMax(fid), second, ready: snapshot(fid) };
      }
      function recruit(available, denial) {
        const fid = 'nanman', { city, fac } = reset(fid);
        const names = G.generals[fid].map(g => g.name);
        if (names.length !== 2) throw Error('214 Nanman roster changed');
        const deployed = names.slice(available);
        if (deployed.length) G.units = [army(fid, deployed.map(name => [name, 'light', 1500]))];
        const candidates = aiGetAvailableGens(fid).map(g => g.name);
        if (denial === 'iron') fac.res.iron = 0;
        if (denial === 'exact') {
          fac.res.gold = expectedPayment(fid, city, [{ type: 'rattan', cap: 5000 }, { type: 'archer', cap: 4000 }]).gold;
        }
        const order = attempt(fid, aiDoRecruit);
        const created = order.after.units.slice(order.before.units.length);
        const payment = created.length ? expectedPayment(fid, city, created[0].squads) : null;
        return { ...order, candidates, created, payment, cap: getSquadMax(fid), totalCap: getUnitMax(fid) };
      }

      function battleMuster(attack, advance = false) {
        const fid = 'nanman';
        const order = recruit(2, 'exact');
        let defender = G.units.find(u => u.id === order.created[0].id);
        const city = G.cities[homes[fid]];
        const read = () => defender.squads.map(s => [s.troops, s._mustered ?? null, s._musterTarget ?? null]);
        const recruited = read();
        if (advance) {
          processReinforcement();
          processMobilizing();
          processMuster();
        }
        const first = read();
        let battle = null;
        if (attack) {
          const attacker = createUnit({ fac: 'shu', spawnCityId: 'chengdu', squads: [
            { genName: '赵云', type: 'heavy', troops: 1800, maxTroops: 1800, morale: 80 },
          ] });
          const { q, r } = CITY_MAP[city.id];
          const pos = hexNeighbors(q, r).find(p => !isWaterHex(p.col, p.row) && !HEX_CITY[hkey(p.col, p.row)]);
          Object.assign(attacker, { hq: pos.col, hr: pos.row, status: 'siege', siegeTarget: city.id });
          G.units.push(attacker);
          const oldRandom = Math.random;
          try {
            Math.random = () => 0.95;
            const garrisonBefore = city.garrison;
            const report = resolveSiegeBattle([attacker], [defender], city, city.name);
            battle = { attackerWon: report.atkWins, defenderFallen: report.defLost, reserveLoss: garrisonBefore - city.garrison, owner: city.fac, status: defender.status };
          } finally {
            Math.random = oldRandom;
          }
        }
        const wounded = read();
        const saved = _serializeG();
        const gold = G.factions[fid].res.gold;
        processReinforcement();
        processMobilizing();
        processMuster();
        const second = read();
        const finish = () => { processMuster(); processMuster(); return read(); };
        const settled = finish();
        const id = defender.id;
        _deserializeG(saved);
        defender = G.units.find(u => u.id === id);
        processReinforcement();
        processMobilizing();
        processMuster();
        const replay = read();
        const reloaded = finish();
        // Replay the last paid batches under player control to verify the completion notice.
        _deserializeG(saved);
        const previous = G.playerFac;
        G.playerFac = fid;
        defender = G.units.find(u => u.id === id);
        processMobilizing();
        processMuster();
        const player = finish();
        const notice = G.logs.find(l => l.msg.includes('孟获部集结完毕'))?.msg;
        G.playerFac = previous;
        return { recruited, first, wounded, second, settled, replay, reloaded, player, notice,
          rate: getMusterRate(city.id), battle, gold, goldSpent: gold - G.factions[fid].res.gold };
      }
      return {
        expansion: { largest: expand(3500), exact: expand(500), tooLittle: expand(499),
          gold: expand(2000, 'gold'), horses: expand(2000, 'horses') },
        addition: { two: add(2), three: add(3) },
        recruitment: { none: recruit(0), one: recruit(1), two: recruit(2), iron: recruit(1, 'iron') },
        musterLoss: [[battleMuster(false), battleMuster(true)], [battleMuster(false, true), battleMuster(true, true)]],
      };
    });

    const checkPayment = order => {
      assert.deepEqual(order.spent, order.payment);
      assert.equal(order.before.budget - order.after.budget, order.payment.gold);
      assert.equal(order.after.city[0], order.before.city[0]);
    };
    const { largest, exact, tooLittle, gold, horses } = result.expansion;
    for (const order of [tooLittle, gold, horses]) assert.deepEqual(order.after, order.before);
    for (const order of [largest, exact]) {
      checkPayment(order);
      const sq = order.after.units[0].squads[0];
      assert.equal(order.rate, 2000);
      assert.equal(order.after.city[0], 75000);
      assert.equal(sq.troops, order.cap - order.room + order.amount);
      assert.deepEqual([sq.cap, sq.target, sq.mustered], [sq.troops, null, null]);
      assert.equal(order.after.units[0].setup, 1);
      assert.equal(order.after.units[0].ap, 0);
      assert.equal(order.ready.units[0].setup, 0);
      assert.deepEqual(order.ready.units[0].squads[0], sq);
      assert.deepEqual(order.ready.stock, order.after.stock);
      assert.equal(order.spent.horses, order.amount);
      assert.equal(order.spent.iron, Math.floor(order.amount * 80 / 5000));
    }

    const { two, three } = result.addition;
    assert.deepEqual(three.after, three.before);
    checkPayment(two);
    assert.deepEqual(two.after.units[0].squads.slice(0, 2), two.before.units[0].squads);
    assert.equal(two.extra.length, 1);
    assert.ok(!two.roster.includes(two.extra[0].gen));
    assert.deepEqual([two.extra[0].troops, two.extra[0].cap, two.extra[0].target], [2000, 5000, 5000]);
    assert.equal(two.totalCap - two.cap * 2, 7000);
    assert.deepEqual([two.second.units[0].squads[2].troops, two.ready.units[0].squads[2].troops], [4000, 5000]);
    assert.deepEqual(two.ready.stock, two.after.stock);

    const { none, one, two: both, iron } = result.recruitment;
    for (const order of [none, iron]) assert.deepEqual(order.after, order.before);
    assert.deepEqual(none.candidates, []);
    assert.deepEqual(one.candidates, ['孟获']);
    assert.deepEqual(both.candidates, ['孟获', '祝融']);
    for (const [order, capacities] of [[one, [5000]], [both, [5000, 4000]]]) {
      checkPayment(order);
      assert.equal(order.created.length, 1);
      const squads = order.created[0].squads;
      assert.deepEqual(squads.map(s => s.gen), order.candidates);
      assert.deepEqual(squads.map(s => s.cap), capacities);
      assert.equal(squads.every(s => s.cap <= order.cap), true);
      assert.ok(capacities.reduce((a, b) => a + b, 0) <= order.totalCap);
      assert.deepEqual(squads.map(s => s.troops), capacities.map(() => 2000));
      assert.equal(order.after.city[3], true);
    }

    const checks = [];
    for (const [control, damaged] of result.musterLoss) {
      assert.deepEqual(control.first, damaged.first);
      assert.deepEqual(control.wounded, control.first);
      assert.deepEqual([damaged.battle.attackerWon, damaged.battle.owner, damaged.battle.status], [false, 'nanman', 'garrison']);
      assert.ok(damaged.battle.defenderFallen > 0);
      assert.ok(damaged.wounded.some(([troops], i) => troops < damaged.first[i][0]));
      assert.deepEqual([damaged.gold, damaged.goldSpent], [0, 0]);
      for (const sample of [control, damaged]) {
        const losses = sample.first.map(([n], i) => n - sample.wounded[i][0]);
        const reserveLoss = sample.battle?.reserveLoss ?? 0;
        assert.equal(losses[0]+losses[1]+reserveLoss, sample.battle?.defenderFallen ?? 0);
        assert.deepEqual(sample.settled, [[5000-losses[0], null, null], [4000-losses[1], null, null]]);
        assert.deepEqual(sample.replay, sample.second);
        assert.deepEqual(sample.reloaded, sample.settled);
        assert.deepEqual(sample.player, sample.settled);
        assert.equal(sample.notice, sample.battle ? '🔔 孟获部集结完毕' : '🔔 孟获部集结完毕，满编可战');
      }
      const additions = control.second.map(([troops], i) => troops - control.first[i][0]);
      checks.push({
        actual: damaged.second.map(([troops]) => troops),
        expected: damaged.wounded.map(([troops], i) => troops + additions[i]),
      });
    }
    assert.deepEqual(result.musterLoss[0][0].second, [[4000, 4000, 5000], [4000, 4000, 4000]]);
    assert.deepEqual(result.musterLoss[1][0].second, [[5000, 5000, 5000], [4000, null, null]]);
    console.log(JSON.stringify({
      expansion: [largest, exact].map(({ rate, amount, spent }) => ({ rate, amount, spent })),
      addition: { extra: two.extra, spent: two.spent, troops: two.ready.units[0].squads[2].troops },
      recruitment: [none, one, both].map(({ candidates, created, spent }) => ({ candidates, created, spent })),
      musterLoss: result.musterLoss,
    }));

    assert.deepEqual(checks.map(c => c.actual), checks.map(c => c.expected));
    return result;
  } finally {
    await browser.close();
  }
}

module.exports = { run };
