'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r9-military');
  try {
    await setup(page, 'field');
    const recruited = await page.evaluate(() => {
      const fid = 'wei';
      const city = G.cities.xuchang;
      const fac = G.factions[fid];
      const type = 'piliche';
      const def = TROOP_TYPES[type];
      const troops = 1500;
      const general = G.generals[fid].find(g => g.role !== 'ruler' &&
        !Object.values(G.cities).some(c => c.fac === fid && c.prefect === g.name)).name;
      const otherCity = G.cities.liangzhou;
      Object.assign(fac.res, { gold: 5000, wood: 5000, iron: 5000 });
      G.units = [createUnit({ fac: fid, spawnCityId: city.id, squads:
        Array.from({ length: def.maxSquads - 1 }, (_, i) =>
          ({ genName: 'Reserve ' + i, type, troops, maxTroops: troops, morale: 70 })),
      })];
      const state = () => ({
        res: { ...fac.res }, pop: city.pop, recruited: !!city.recruitedThisTurn, units: G.units.length,
        otherPop: otherCity.pop, otherRecruited: !!otherCity.recruitedThisTurn,
        elite: G.units.flatMap(u => u.squads).filter(sq => sq.type === type).length,
      });
      const order = { type: 'recruit', city: city.id, general, troop_type: type, troops };
      const before = state();
      const wrongCity = executeClaudeActions(fid, [{ ...order, city: otherCity.id }]);
      const afterWrongCity = state();
      const costs = { gold: calcRecruitCost(fid, city.id, troops, def.costMult), ...calcSlotMatCost(type, troops) };
      const accepted = executeClaudeActions(fid, [order]);
      const afterAccepted = state();
      const unit = G.units.at(-1);
      const unitState = { level: unit.level, troops: getUnitTroops(unit), type: unit.squads[0].type,
        mobilizing: unit.mobilizingTurns, ap: unit._apRemaining };
      city.recruitedThisTurn = false;
      const nextGeneral = G.generals[fid].find(g => g.name !== general && g.role !== 'ruler' &&
        !Object.values(G.cities).some(c => c.fac === fid && c.prefect === g.name)).name;
      const beforeOverLimit = state();
      const overLimit = executeClaudeActions(fid, [{ ...order, general: nextGeneral }]);
      return { before, wrongCity, afterWrongCity, costs, accepted, afterAccepted, unitState,
        expectedLevel: Math.max(def.eliteLevel, getInitLevel(city)),
        beforeOverLimit, overLimit, afterOverLimit: state() };
    });
    assert.equal(recruited.wrongCity.executed, 0);
    assert.deepEqual(recruited.afterWrongCity, recruited.before);
    assert.equal(recruited.accepted.executed, 1);
    const resources = { ...recruited.before.res };
    for (const [key, cost] of Object.entries(recruited.costs)) resources[key] -= cost;
    assert.deepEqual(recruited.afterAccepted, { ...recruited.before, res: resources,
      pop: recruited.before.pop - 1500, recruited: true,
      units: recruited.before.units + 1, elite: recruited.before.elite + 1 });
    assert.deepEqual(recruited.unitState, {
      level: recruited.expectedLevel, troops: 1500, type: 'piliche', mobilizing: 3, ap: 0,
    });
    assert.equal(recruited.overLimit.executed, 0);
    assert.deepEqual(recruited.afterOverLimit, recruited.beforeOverLimit);

    const effects = await page.evaluate(() => {
      const { player, enemy } = window.battleAudit;
      const originalRandom = Math.random;
      function army(unit, name, status, troops = 5000) {
        return { ...unit, status, squads: [{ ...unit.squads[0], genName: name, type: 'heavy',
          troops, maxTroops: troops, morale: 80 }] };
      }
      function ambush(advised, roll) {
        const atk = army(player, '徐晃', 'ambush');
        const def = army(enemy, '魏延', 'halt');
        if (advised) atk._advisedAmbush = true;
        G.units = [atk, def];
        Math.random = () => roll;
        const report = resolveAmbush([atk], [def], 'forest', false);
        return { chance: report.ambushChancePct, hit: report.ambushHit, cpMult: +report.cpMult,
          lost: report.victimLost, troops: getUnitTroops(def), tagged: Object.hasOwn(atk, '_advisedAmbush'),
          logged: report.skillLogs?.some(l => l.name === '诱敌深入') ?? false, status: atk.status };
      }
      const zhangSkills = SKILL_REGISTRY.filter(skill => skill.gen === '张飞');
      const conditions = zhangSkills.map(skill => skill.condition);
      function field(zhang) {
        const atk = army(player, '徐晃', 'halt', 12000);
        const def = army(enemy, zhang ? '张飞' : '魏延', 'halt', 500);
        G.units = [atk, def];
        Math.random = () => 0.5;
        const report = resolveBattle([atk], [def], 'plain');
        return { morale: atk.squads[0].morale, win: report.atkWins,
          shouts: (report.skillLogs ?? []).filter(l => l.name === '喝阵').map(l => l.gen) };
      }
      try {
        const base = ambush(false, 0.99);
        const roll = (base.chance + 5) / 100;
        zhangSkills.forEach(skill => { skill.condition = () => false; });
        return { base, miss: ambush(false, roll), advised: ambush(true, roll),
          advisedMiss: ambush(true, 0.99), ordinary: field(false), zhang: field(true) };
      } finally {
        Math.random = originalRandom;
        zhangSkills.forEach((skill, index) => { skill.condition = conditions[index]; });
      }
    });
    assert.equal(effects.miss.hit, false);
    assert.equal(effects.advised.hit, true);
    assert.equal(effects.advised.chance, effects.base.chance + 10);
    assert.ok(effects.advised.cpMult < effects.miss.cpMult);
    assert.ok(effects.advised.lost > effects.miss.lost);
    assert.equal(effects.advised.troops, 5000 - effects.advised.lost);
    for (const result of [effects.advised, effects.advisedMiss]) {
      assert.equal(result.tagged, false);
      assert.equal(result.logged, true);
      assert.equal(result.status, 'halt');
    }
    assert.equal(effects.advisedMiss.hit, false);
    assert.equal(effects.miss.logged, false);
    assert.equal(effects.ordinary.win, true);
    assert.equal(effects.zhang.win, true);
    assert.deepEqual(effects.ordinary.shouts, []);
    assert.deepEqual(effects.zhang.shouts, ['张飞']);
    assert.equal(effects.ordinary.morale - effects.zhang.morale, 15);
    const sorties = await page.evaluate(() => {
      const { player, enemy } = window.battleAudit;
      const city = G.cities.shangyong;
      const { q, r } = CITY_MAP[city.id];
      const attackHex = hexNeighbors(q, r).find(({ col, row }) =>
        !HEX_CITY[hkey(col, row)] && !['water', 'deep_water', 'impassable'].includes(getTerrainAt(col, row)));
      const distantAttackHex = hexNeighbors(attackHex.col, attackHex.row).find(({ col, row }) =>
        hexDist(q, r, col, row) === 2 &&
        !['water', 'deep_water', 'impassable'].includes(getTerrainAt(col, row)));
      const originalRandom = Math.random;
      const originalFastForward = _fastForward;

      function attempt(guardTroops, decay, { hasAid = false, favorableDraws = 30,
        exitBlock = false, distant = false } = {}) {
        const siegeHex = distant ? distantAttackHex : attackHex;
        const guard = { ...enemy, hq: q, hr: r, status: 'garrison', _retreatedThisTurn: false,
          squads: [{ ...enemy.squads[0], type: 'heavy', troops: guardTroops }] };
        const besieger = { ...player, hq: siegeHex.col, hr: siegeHex.row, status: 'siege',
          siegeTarget: city.id, squads: [{ ...player.squads[0], type: 'heavy', troops: 1000 }] };
        G.units = [guard, besieger];
        if (exitBlock) {
          for (const { col, row } of hexNeighbors(q, r)) {
            if (col === besieger.hq && row === besieger.hr) continue;
            G.units.push({ ...guard, id: 'blocker-' + hkey(col, row), hq: col, hr: row, status: 'halt',
              squads: [{ ...guard.squads[0] }] });
          }
        }
        if (hasAid) G.units.push({ ...guard, id: 'aid', hq: q + 5, status: 'march',
          _aiTarget: city.id, hexPath: [attackHex] });
        city.siegeDecay = decay;
        _pendingBattleConfirms.length = 0;
        _aiBattleProcessedThisTurn.clear();

        // Control the guard's favorable Monte Carlo draws, then remove fuzzy noise.
        // A massive guard wins even the draws that favor the besieger.
        let calls = 0;
        const sample = () => {
          const index = calls++;
          if (index >= 160) return 0.5;
          const favorsGuard = index < favorableDraws * 2;
          return favorsGuard === (index % 2 === 0) ? 0.99 : 0.01;
        };
        Math.random = sample;
        const chance = fuzzyEstimateWinRate([guard], [besieger], city.fac);
        calls = 0;
        G.logs = [];
        aiDefenderDecision(city.fac);
        const beforeRetry = _pendingBattleConfirms.length;
        const contact = unitsContact(guard, besieger);
        calls = 0;
        aiDefenderDecision(city.fac);
        const sortieLog = G.logs.filter(entry => /出城迎战|迎击围城军/.test(entry.msg)).map(entry => entry.msg);
        const queued = _pendingBattleConfirms[0];
        const before = { status: guard.status, distance: hexDist(q, r, guard.hq, guard.hr) };
        const reportCount = _battleReports.length;
        if (queued) autoResolvePendingBattle(queued);
        const report = _battleReports.length > reportCount ? _battleReports.at(-1) : null;
        return { chance, ...before, beforeRetry, contact, sortieLog, report: report && {
          guardWon: report.atkWins,
          besiegerLost: report.defLost, besiegerAfter: getUnitTroops(besieger),
        },
          count: _pendingBattleConfirms.length,
          aiAttacks: queued?.playerIsAttacker === false && queued.enemySide.includes(guard) &&
            queued.playerSide.includes(besieger), owner: city.fac };
      }
      try {
        _fastForward = true;
        return { strong: attempt(15000, 0.2), intact: attempt(1000, 0.69),
          aid: attempt(1000, 0.8, { hasAid: true }), worn: attempt(1000, 0.8),
          weak: attempt(1000, 0.8, { favorableDraws: 8 }),
          moderate: attempt(1000, 0.8, { favorableDraws: 52 }),
          blocked: attempt(1000, 0.8, { exitBlock: true }),
          outOfContact: attempt(1000, 0.8, { exitBlock: true, distant: true }) };
      } finally {
        _fastForward = originalFastForward;
        Math.random = originalRandom;
      }
    });
    assert.ok(sorties.strong.chance >= 0.8);
    assert.equal(sorties.strong.count, 1);
    assert.equal(sorties.strong.aiAttacks, true);
    assert.deepEqual(sorties.strong.report, {
      guardWon: true, besiegerLost: 1000, besiegerAfter: 0,
    });
    const holdCases = [[sorties.intact, 30 / 80], [sorties.aid, 30 / 80],
      [sorties.weak, 8 / 80], [sorties.moderate, 52 / 80]];
    for (const [outcome, chance] of holdCases) {
      assert.equal(outcome.chance, chance);
      assert.equal(outcome.status, 'garrison');
      assert.equal(outcome.distance, 0);
      assert.equal(outcome.count, 0);
    }
    assert.equal(sorties.worn.chance, 30 / 80);
    assert.equal(sorties.worn.status, 'halt');
    assert.equal(sorties.worn.distance, 1);
    assert.equal(sorties.worn.owner, sorties.strong.owner);
    for (const outcome of [sorties.worn, sorties.blocked]) {
      assert.equal(outcome.contact, true);
      assert.equal(outcome.beforeRetry, 1);
      assert.equal(outcome.count, 1);
      assert.equal(outcome.aiAttacks, true);
      assert.ok(outcome.report.besiegerLost > 0);
      assert.ok(outcome.report.besiegerAfter <= 1000 - outcome.report.besiegerLost);
      assert.equal(outcome.sortieLog.length, 1);
    }
    assert.match(sorties.worn.sortieLog[0], /出城迎战/);
    assert.equal(sorties.blocked.status, 'garrison');
    assert.equal(sorties.blocked.distance, 0);
    assert.match(sorties.blocked.sortieLog[0], /迎击围城军/);
    assert.equal(sorties.outOfContact.status, 'garrison');
    assert.equal(sorties.outOfContact.distance, 0);
    assert.equal(sorties.outOfContact.contact, false);
    assert.equal(sorties.outOfContact.count, 0);
    assert.deepEqual(sorties.outOfContact.sortieLog, []);
    console.log('PASS AI sorties settle once, with adjacent exit, blocked exit, no contact and hold controls');

    console.log('PASS AI elite recruitment, advised ambush on hit and miss, and Zhang Fei defending');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
