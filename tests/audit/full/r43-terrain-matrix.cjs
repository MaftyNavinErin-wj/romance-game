'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

const confirm = '#battleConfirmModal';
const report = '#battleModal';
const flag = (page, id) => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);

async function setup(page, scenario) {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
  const faction = scenario === '190' ? 'caocao' : 'wei';
  await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

  return page.evaluate(() => {
    const land = ({ col, row }) => {
      const key = hkey(col, row);
      return HEX_TERRAIN[key] && !HEX_CITY[key] && !isWaterHex(col, row) &&
        getHexMoveCost(col, row, 'heavy', false) < 999;
    };
    const info = ({ col, row }) => ({ col, row, terrain: getTerrainAt(col, row), road: !!HEX_ROAD[hkey(col, row)] });
    const pairs = {};
    let road;
    let blocked;
    for (const key of Object.keys(HEX_TERRAIN)) {
      const position = hparse(key);
      if (!land(position)) continue;
      const from = info(position);
      for (const pos of hexNeighbors(from.col, from.row)) {
        const to = info(pos);
        if (to.terrain === 'impassable') blocked ??= [from, to];
        if (!land(pos)) continue;
        const name = `${from.terrain}>${to.terrain}`;
        pairs[name] ??= { name, from, to, count: 0 };
        pairs[name].count++;
        if (from.road && to.road) road ??= { name: 'road-overlay', from, to };
      }
    }

    // The matrix exercises selection, confirmation and reports. Animation playback
    // is covered by r4-battles; omit the delay for these repeated encounters.
    _playBattleCollisionAnim = async () => {};
    const actualBattle = resolveBattle;
    const actualAttack = calcUnitATK;
    const actualDefense = calcUnitDEF;
    let measurement;
    resolveBattle = (attackers, defenders, terrain, options) => {
      measurement = { terrain, results: {} };
      const result = actualBattle(attackers, defenders, terrain, options);
      window.r43Terrain.measurement = measurement;
      measurement = null;
      return result;
    };
    calcUnitATK = (unit, enemies, terrain) => {
      const score = actualAttack(unit, enemies, terrain);
      if (measurement) {
        const entry = measurement.results[unit.id] ??= {};
        entry.attack = [terrain, score, actualAttack(unit, enemies, 'plain')];
      }
      return score;
    };
    calcUnitDEF = (unit, terrain) => {
      const score = actualDefense(unit, terrain);
      if (measurement) {
        const entry = measurement.results[unit.id] ??= {};
        entry.defense = [terrain, score, actualDefense(unit, 'plain')];
      }
      return score;
    };
    window.r43Terrain = { info, land };
    return { pairs: Object.values(pairs), road, blocked };
  });
}

async function stage(page, example, playerAttacks, rematch = false) {
  return page.evaluate(({ example, playerAttacks, rematch }) => {
    const audit = window.r43Terrain;
    const early = G.scenarioId === '190';
    const enemyFaction = early ? (rematch ? 'sunjian' : 'liubei') : (rematch ? 'wu' : 'shu');
    const names = early ? ['曹洪', '张飞', '程普'] : ['徐晃', '严颜', '凌统'];
    const spawn = (fac, name, troops, type, pos) => Object.assign(createUnit({
      fac, spawnCityId: Object.values(G.cities).find(city => city.fac === fac)?.id || 'xuchang',
      squads: [{ genName: name, troops, maxTroops: troops, type, morale: 80, _classChoice: 'warrior' }],
    }), { hq: pos.col, hr: pos.row, status: 'halt', mobilizingTurns: 0 });
    const playerPos = playerAttacks ? example.from : example.to;
    const enemyPos = playerAttacks ? example.to : example.from;
    const player = rematch ? audit.player : spawn(G.playerFac, names[0], example.playerTroops ?? 8000, 'cavalry', playerPos);
    const enemy = spawn(enemyFaction, names[rematch ? 2 : 1], 5000, 'heavy', enemyPos);
    const attacker = playerAttacks ? player : enemy;
    const defender = playerAttacks ? enemy : player;
    // Hold the defender in contact so the matrix compares combat instead of withdrawal.
    defender._retreatedThisTurn = true;
    G.units = [attacker, defender];
    G.selUnitId = null;
    if (!rematch) _aiBattleProcessedThisTurn.clear();
    G.diplo[`${player.fac}-${enemy.fac}`].status = G.diplo[`${enemy.fac}-${player.fac}`].status = 'enemy';
    Math.random = () => 0.5;
    audit.player = player;
    audit.units = [attacker, defender];
    audit.measurement = null;
    const center = hexToPixel(player.hq, player.hr);
    _mapScale = 3;
    _mapTx = 480 - center.x * _mapScale;
    _mapTy = 370 - center.y * _mapScale;
    updateFog(player.fac);
    renderAll();
    return { player: player.id, enemy: enemy.id, sides: [attacker.id, defender.id] };
  }, { example, playerAttacks, rematch });
}

async function fight(page, example, playerAttacks, rematch = false) {
  const ids = await stage(page, example, playerAttacks, rematch);
  if (playerAttacks) {
    await flag(page, ids.player).click();
    await flag(page, ids.enemy).click();
  } else {
    assert.equal(await page.evaluate(id => aiInitiateBattle(G.units.find(u => u.id === id)), ids.enemy), true,
      `AI initiates contact at ${example.name}`);
  }
  await page.locator(confirm).waitFor();
  assert.match(await page.locator('#bcLocation').innerText(), /遭遇战/);
  assert.equal(await page.locator('#bcBtnFight').isEnabled(), true);
  assert.equal(await page.locator('#bcNavalFireCheck').count(), 0);
  assert.equal(await page.locator('#duelBtn_none').isVisible(), true);
  const before = await page.evaluate(() => {
    const { units } = window.r43Terrain;
    const c = _currentBattleConfirm;
    const sideIds = [c.playerSide, c.enemySide].map(side => side.map(unit => unit.id));
    return {
      sideIds, troops: units.map(getUnitTroops), positions: units.map(u => [u.hq, u.hr]),
      turn: G.turn, retreat: G._pendingRetreatResult, preview: document.getElementById('bcOdds').textContent,
    };
  });
  assert.deepEqual(before.sideIds, [[ids.player], [ids.enemy]]);
  assert.deepEqual(before.positions, [example.from, example.to].map(({ col, row }) => [col, row]));
  assert.equal(await page.locator('#bcBtnRetreat').isEnabled(), before.retreat.canRetreat);
  await page.locator('#bcBtnFight').click();
  const close = page.locator(`${report} button[onclick="closeBattleModal()"]`);
  await close.waitFor({ timeout: 10000 });
  assert.match(await page.locator(report).innerText(), /野战/);
  const after = await page.evaluate(() => {
    const { units, measurement } = window.r43Terrain;
    const { type, isNaval, atkWins, atkFac, defFac, atkTroops, defTroops, atkLost, defLost,
      atkATK, atkDEF, defATK, defDEF, _atkUnitIds, _defUnitIds } = _currentBattleReport;
    return { type, isNaval: !!isNaval, atkWins, sides: [atkFac, defFac],
      ids: [_atkUnitIds[0], _defUnitIds[0]], reportTroops: [atkTroops, defTroops], losses: [atkLost, defLost],
      stats: [[atkATK, atkDEF], [defATK, defDEF]], measurement,
      troops: units.map(getUnitTroops), morale: units.map(u => u.squads[0]?.morale ?? null),
      positions: units.map(u => [u.hq, u.hr]), turn: G.turn };
  });
  assert.deepEqual([after.type, after.isNaval, after.measurement.terrain], ['battle', false, example.from.terrain]);
  assert.deepEqual(after.ids, ids.sides);
  assert.deepEqual(after.reportTroops, before.troops);
  const ratios = {
    plain: [1, 1], hill: [0.85, 1.05], mountain: [0.65, 1.10], forest: [0.80, 0.90], river: [1, 1],
  }[example.from.terrain];
  const multiplierEvidence = ids.sides.map((id, i) => {
    const calcs = after.measurement.results[id];
    return ['attack', 'defense'].map((stat, j) => {
      const [terrain, actual, baseline] = calcs[stat];
      assert.equal(terrain, example.from.terrain);
      const multiplier = ratios[(playerAttacks ? i : 1 - i)];
      assert.ok(Math.abs(actual / baseline - multiplier) < 1e-9);
      assert.equal(after.stats[i][j], Math.round(actual));
      return multiplier;
    });
  });
  await close.click();
  await page.locator(report).waitFor({ state: 'hidden' });
  const closed = await page.evaluate(() => [!!_currentBattleReport, _battleReports.length, _pendingBattleConfirms.length]);
  assert.deepEqual(closed, [false, 0, 0]);
  after.troops.forEach((troops, index) => assert.ok(troops <= before.troops[index] - after.losses[index]));
  assert.equal(after.turn, before.turn);
  console.log(JSON.stringify({ scenario: await page.evaluate(() => G.scenarioId), case: example.name,
    endpointRoads: [example.from.road, example.to.road], playerAttacks, rematch, before, after: {
      ...after, measurement: undefined,
    }, multiplierEvidence }));
  return after;
}

async function withdraw(page, example) {
  const ids = await stage(page, example, false);
  const before = await page.evaluate(() => {
    const { player, units } = window.r43Terrain;
    delete player._retreatedThisTurn;
    const squad = player.squads[0];
    squad.troops = squad.maxTroops = 1500;
    Math.random = () => 0.01;
    const before = { troops: units.map(getUnitTroops), position: [player.hq, player.hr], turn: G.turn };
    return { ...before, launched: aiInitiateBattle(units[0]) };
  });
  assert.equal(before.launched, true);
  await page.locator(confirm).waitFor();
  assert.equal(await page.locator('#bcBtnRetreat').isEnabled(), true);
  assert.equal(await page.evaluate(() => G._pendingRetreatResult.retreatResult), 'full');
  await page.locator('#bcBtnRetreat').click();
  await page.locator(confirm).waitFor({ state: 'hidden' });
  const after = await page.evaluate(id => {
    const { units, measurement } = window.r43Terrain;
    const player = G.units.find(u => u.id === id);
    return { troops: units.map(getUnitTroops), position: [player.hq, player.hr], turn: G.turn,
      retreated: player._retreatedThisTurn, measurement, reports: _battleReports.length };
  }, ids.player);
  assert.deepEqual([after.troops, after.turn, after.retreated, after.measurement, after.reports],
    [before.troops, before.turn, true, null, 0]);
  assert.notDeepEqual(after.position, before.position);
  console.log(JSON.stringify({ scenario: await page.evaluate(() => G.scenarioId), case: 'withdraw', before, after }));
}

async function runScenario(launch, scenario, only) {
  const { browser, page, consoleCollector } = await launch(`r43-terrain-matrix-${scenario}`);
  try {
    const { pairs, road, blocked } = await setup(page, scenario);
    assert.equal(pairs.length, 25);
    assert.ok(road && blocked);
    console.log(JSON.stringify({ scenario, orderedPairs: Object.fromEntries(pairs.map(p => [p.name, p.count])), road, blocked }));
    const checks = await page.evaluate(({ road, blocked }) => {
      const [from, to] = blocked;
      const roadEnd = road.to;
      return [
        getHexMoveCost(to.col, to.row, 'heavy', false),
        hexAstar(from.col, from.row, to.col, to.row, 'heavy', 'wei'),
        getHexMoveCost(roadEnd.col, roadEnd.row, 'heavy', false),
        Math.max(0.5, (TERRAIN_AP_COST[roadEnd.terrain] || 1) * 0.5),
      ];
    }, { road, blocked });
    assert.deepEqual(checks.slice(0, 2), [999, null]);
    assert.equal(checks[2], checks[3]);

    for (const example of [...pairs, road].filter(pair => !only || pair.name === only)) {
      await fight(page, example, true);
      await fight(page, example, false);
    }

    if (!only || only === 'withdraw') await withdraw(page, pairs.find(p => p.name === 'plain>plain'));
    if (!only || only === 'rematch') {
      // The matrix grants actual officer experience. Start the two-battle sequence
      // fresh so its outcome is independent of earlier audit fixtures.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await setup(page, scenario);
      const opening = { ...pairs.find(p => p.name === 'plain>plain'), name: 'rematch-opening', playerTroops: 12000 };
      const first = await fight(page, opening, true);
      assert.equal(first.atkWins, true);
      const second = await page.evaluate(() => {
        const { player, info, land } = window.r43Terrain;
        const from = info({ col: player.hq, row: player.hr });
        const to = info(hexNeighbors(from.col, from.row).find(land));
        return { name: 'same-turn-rematch', from, to };
      });
      const again = await fight(page, second, true, true);
      assert.equal(again.ids[0], first.ids[0]);
      assert.equal(again.reportTroops[0], first.troops[0]);
      assert.equal(again.turn, first.turn);
    }
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
  } finally {
    await browser.close();
  }
}

async function run(launch = launchGame, scenario, only) {
  const results = await Promise.allSettled((scenario ? [scenario] : ['190', '214']).map(id => runScenario(launch, id, only)));
  const failures = results.filter(result => result.status === 'rejected').map(result => result.reason);
  if (failures.length) throw new AggregateError(failures, 'Land encounter matrix failed');
  console.log('PASS r43-terrain-matrix');
}

module.exports = { run };
if (require.main === module) run(launchGame, process.argv[2], process.argv[3]).catch(error => { console.error(error); process.exitCode = 1; });
