'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r32-move-defend', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const home = 'xuchang';
      const previousTarget = 'chengdu';
      const fac = G.factions[fid];
      const atCity = CITY_MAP[home];
      const territory = _buildTerritoryMap();
      const ownLandAt = distance => {
        const found = Object.entries(territory).find(([key, tile]) => {
          const { col, row } = hparse(key);
          return tile.fac === fid && tile.cityId === home && !HEX_CITY[key] && !isWaterHex(col, row)
            && getHexMoveCost(col, row, 'light') < 999 && hexDist(col, row, atCity.q, atCity.r) === distance;
        });
        if (!found) throw Error('Expected land in Xuchang territory at distance ' + distance);
        const { col, row } = hparse(found[0]);
        return { hq: col, hr: row };
      };
      const wei = G.units.find(unit => unit.fac === fid);
      const shu = G.units.find(unit => unit.fac === 'shu');
      const make = (source, id, troops, at, intent) => ({
        ...structuredClone(source), id, ...at, ...intent, status: 'halt', mobilizingTurns: 0,
        hexPath: [], movePath: [], squads: [{ ...source.squads[0], troops, _musterTarget: 0 }],
      });
      for (const key of ['shu-wei', 'wei-shu']) {
        Object.assign(G.diplo[key], { status: 'enemy', _warDeclaredTurn: 0 });
      }
      G.turn = 30;
      const defender = make(wei, 'audit-defender', 60, ownLandAt(1), { _aiRole: 'idle', _aiTarget: null });
      const enemy = make(shu, 'audit-intruder', 12000, ownLandAt(2), { _aiRole: null, _aiTarget: null });
      const enemyHex = hkey(enemy.hq, enemy.hr);
      G.fog[fid] = { [enemyHex]: FOG_VISIBLE };
      G.units = [defender, enemy];
      const posture = () => ({
        status: defender.status, evaluated: defender._aiPostureEvalTurn,
        stock: [fac.res.gold, fac.res.wood], troops: getUnitTroops(defender),
        place: [defender.hq, defender.hr], path: defender.hexPath,
      });
      Object.assign(fac.res, { gold: 0, wood: 0 });
      aiDefendResponse(fid);
      const unfunded = posture();
      const budget = [CAMP_COST.gold, CAMP_COST.wood];
      [fac.res.gold, fac.res.wood] = budget;
      aiDefendResponse(fid);
      const sameTurn = posture();
      G.turn++;
      aiDefendResponse(fid);
      const camp = posture();
      aiDefendResponse(fid);
      const repeatCamp = posture();

      // A legacy army assignment can be recalled even if its faction plan was unavailable.
      const reserve = make(wei, 'audit-reserve', 9000, ownLandAt(3), {
        _aiRole: 'attack', _aiTarget: previousTarget,
      });
      const assignment = () => [reserve._aiRole, reserve._aiTarget, reserve.status, getUnitTroops(reserve)];
      G.units = [reserve, enemy];
      delete fac._aiPlan;
      G.fog[fid] = {};
      aiDefendResponse(fid);
      const hidden = assignment();
      G.fog[fid][enemyHex] = FOG_VISIBLE;
      aiDefendResponse(fid);
      const visible = assignment();
      aiDefendResponse(fid);
      const repeated = assignment();

      Object.assign(reserve, { _aiRole: 'attack', _aiTarget: previousTarget });
      fac._aiPlan = { targets: [{ cityId: previousTarget, assignedUnits: [reserve.id, 'other-unit'] }] };
      aiDefendResponse(fid);
      const planned = { assignment: assignment(), plan: fac._aiPlan.targets[0].assignedUnits };
      return { home, previousTarget, budget, unfunded, sameTurn, camp, repeatCamp, hidden, visible, repeated, planned };
    });

    assert.ok(result.budget.every(amount => amount > 0));
    assert.deepEqual(result.unfunded, {
      status: 'halt', evaluated: 30, stock: [0, 0], troops: 60, place: result.unfunded.place, path: [],
    });
    assert.deepEqual(result.sameTurn, { ...result.unfunded, stock: result.budget });
    assert.deepEqual(result.camp, { ...result.unfunded, status: 'camp', evaluated: 31 });
    assert.deepEqual(result.repeatCamp, result.camp);
    assert.deepEqual(result.hidden, ['attack', result.previousTarget, 'halt', 9000]);
    assert.deepEqual(result.visible, ['defend', result.home, 'halt', 9000]);
    assert.deepEqual(result.repeated, result.visible);
    assert.deepEqual(result.planned, { assignment: result.visible, plan: ['other-unit'] });
    consoleCollector.assertClean();
    console.log('PASS defensive orders respect fog, recall without a plan, and pay for a camp once');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
