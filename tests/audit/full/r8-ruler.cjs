'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot, start214ShuDirect } = require('../../visual_common');

async function fight(page, { name, successor, feudRoll }) {
  await page.reload();
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

  const { playerId, enemyId, ruler } = await page.evaluate(({ name, successor, feudRoll }) => {
    if (successor) {
      if (successor === 'foreign') {
        surrenderGen('马超', 'wei');
        G.generals.wei = G.generals.wei.filter(g => g.name === '曹操' || g.name === '马超');
      }
      killGen('曹操', null, { trigger: 'natural_age' });
      name = getFactionRuler('wei');
    }
    if (feudRoll !== undefined) addIntimacy('刘备', name, -200);
    const eligible = ({ col, row }) => !HEX_CITY[hkey(col, row)] && getTerrainAt(col, row) === 'forest';
    const [home, target] = Object.keys(HEX_TERRAIN).map(hparse).filter(eligible)
      .map(p => [p, hexNeighbors(p.col, p.row).find(eligible)]).find(([, neighbor]) => neighbor);
    const spawn = (fac, genName, p, troops, type) => Object.assign(createUnit({
      fac,
      spawnCityId: fac === 'wei' ? 'liangzhou' : 'chengdu',
      squads: [{ genName, troops, maxTroops: troops, morale: 80, type }],
    }), { hq: p.col, hr: p.row, status: 'halt', mobilizingTurns: 0, _apRemaining: 10 });
    const player = spawn('wei', name, home, 50, 'heavy');
    const enemy = spawn('shu', '马谡', target, 3500, 'archer');
    enemy._retreatedThisTurn = true;
    G.units = [player, enemy];
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    updateFog('wei');
    const center = hexToPixel(home.col, home.row);
    _mapScale = 3;
    _mapTx = 480 - center.x * _mapScale;
    _mapTy = 370 - center.y * _mapScale;
    renderAll();
    return { playerId: player.id, enemyId: enemy.id, ruler: getFactionRuler('wei') };
  }, { name, successor, feudRoll });

  const unit = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
  await unit(playerId).click();
  await unit(enemyId).click();
  await page.locator('#battleConfirmModal').waitFor();
  await page.evaluate(({ feudRoll }) => {
    const applyLoss = applyBattleLoss;
    applyBattleLoss = (units, rate, rand, ...rest) => {
      const previousRandom = Math.random;
      Math.random = () => 0.99;
      try {
        return applyLoss(units, rate, rand, ...rest);
      } finally {
        Math.random = previousRandom;
      }
    };
    const dispose = aiDisposePrisoner;
    aiDisposePrisoner = (...args) => {
      const previousRandom = Math.random;
      if (feudRoll !== undefined) Math.random = () => feudRoll;
      try {
        const action = dispose(...args);
        window.r8Prisoner = { name: args[0], action };
        return action;
      } finally {
        Math.random = previousRandom;
      }
    };
    Math.random = () => 0.01;
  }, { feudRoll });
  await page.locator('#bcBtnFight').click();
  const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
  await close.waitFor({ timeout: 25000 });
  await close.click();
  return ruler;
}

function state(page, name) {
  return page.evaluate(name => ({
    prisoner: window.r8Prisoner,
    rulers: Object.fromEntries(['wei', 'shu'].map(fid =>
      [fid, G.generals[fid].filter(g => g.role === 'ruler').map(g => g.name)])),
    holders: Object.entries(G.generals).filter(([, gens]) => gens.some(g => g.name === name))
      .map(([fid]) => fid),
    wild: G.wildPool.includes(name),
  }), name);
}

async function checkReleaseTransfer(page) {
  const actual = await page.evaluate(() => {
    const name = '张辽';
    surrenderGen(name, 'shu');
    G.factions.shu.strategist = name;
    G.cities.chengdu.prefect = name;
    G.genPost[name] = 'test-post';
    const army = createUnit({
      fac: 'shu', spawnCityId: 'chengdu',
      squads: [
        { genName: name, troops: 233, maxTroops: 233, morale: 80, type: 'heavy' },
        { genName: '马谡', troops: 177, maxTroops: 177, morale: 80, type: 'heavy' },
      ],
    });
    G.units.push(army);
    addIntimacy(getFactionRuler('wu'), name, -200);
    Math.random = () => 0.30;
    const report = resolvePrisoners([name], 'wu', false);
    return {
      report,
      holders: Object.keys(G.generals).filter(fid => hasFacGen(fid, name)),
      wild: G.wildPool.includes(name),
      strategist: G.factions.shu.strategist,
      prefect: G.cities.chengdu.prefect,
      post: G.genPost[name] ?? null,
      squads: G.units.find(unit => unit.id === army.id)?.squads.map(sq => [sq.genName, sq.troops]),
    };
  });
  assert.deepEqual(actual, {
    report: [{ name: '张辽', action: 'release' }],
    holders: ['wei'], wild: false, strategist: null, prefect: null, post: null,
    squads: [['马谡', 177]],
  });
}

async function checkSurrenderRemovesSquad(page) {
  const actual = await page.evaluate(() => {
    G.playerFac = 'wei';
    const spawn = (fac, spawnCityId, genName, troops) => createUnit({
      fac, spawnCityId,
      squads: [{ genName, troops, maxTroops: troops, morale: 80, type: 'heavy' }],
    });
    const attacker = spawn('wei', 'liangzhou', '张辽', 800);
    const defender = spawn('shu', 'chengdu', '马谡', 3500);
    G.units = [attacker, defender];
    G.selUnitId = attacker.id;
    const previousRandom = Math.random;
    const applyLoss = applyBattleLoss;
    Math.random = () => 0.01;
    applyBattleLoss = (...args) => {
      Math.random = () => 0.99;
      try {
        return applyLoss(...args);
      } finally {
        Math.random = () => 0.01;
      }
    };
    try {
      const report = resolveBattle([attacker], [defender], 'forest');
      return {
        annexedByShu: hasFacGen('shu', '张辽'),
        captures: report.captureReports,
        annihilated: report.annihilated,
        remainingBeforeCapture: report.atkTroops - report.atkLost,
        armyRemoved: !G.units.some(u => u.id === attacker.id),
        squadRemoved: !attacker.squads.some(sq => sq.genName === '张辽'),
        selectionCleared: G.selUnitId === null,
      };
    } finally {
      Math.random = previousRandom;
      applyBattleLoss = applyLoss;
    }
  });
  assert.deepEqual(actual, {
    annexedByShu: true, captures: [{ name: '张辽', action: 'surrender' }],
    annihilated: false, remainingBeforeCapture: 233,
    armyRemoved: true, squadRemoved: true, selectionCleared: true,
  });
}

async function run() {
  const { browser, page, consoleCollector } = await launchGame('r8-ruler');
  try {
    for (const test of [
      { name: '张辽', action: 'surrender' },
      { successor: 'clan', action: 'release' },
      { successor: 'foreign', action: 'release' },
      { name: '曹操', feudRoll: 0.29, action: 'execute' },
      { name: '曹操', feudRoll: 0.30, action: 'release' },
      { name: '曹操', action: 'release' },
    ]) {
      const ruler = await fight(page, test);
      const name = test.name ?? ruler;
      const actual = await state(page, name);
      assert.deepEqual(actual.prisoner, { name, action: test.action });
      assert.deepEqual(actual.rulers.shu, ['刘备']);
      assert.equal(actual.wild, false);
      if (test.action === 'execute') {
        assert.deepEqual(actual.holders, []);
        assert.equal(actual.rulers.wei.length, 1);
        assert.notEqual(actual.rulers.wei[0], ruler);
      } else {
        assert.deepEqual(actual.rulers.wei, [ruler]);
        assert.deepEqual(actual.holders, [test.action === 'surrender' ? 'shu' : 'wei']);
      }
    }

    await saveSlot(page, 1);
    const reopened = await reopenSlot(page, 1);
    const before = await reopened.evaluate(() => G.turn);
    await reopened.locator('#btnTurn').click();
    await reopened.waitForFunction(turn => G.turn === turn + 1 && !document.getElementById('btnTurn').disabled, before);
    const { rulers, holders, wild } = await state(reopened, '曹操');
    assert.deepEqual(rulers, { wei: ['曹操'], shu: ['刘备'] });
    assert.deepEqual(holders, ['wei']);
    assert.equal(wild, false);
    await reopened.reload();
    await start214ShuDirect(reopened);
    await checkReleaseTransfer(reopened);
    await reopened.reload();
    await start214ShuDirect(reopened);
    await checkSurrenderRemovesSquad(reopened);
    const errors = consoleCollector.issues.filter(message =>
      message !== '[console.error] Failed to load resource: net::ERR_NAME_NOT_RESOLVED');
    assert.deepEqual(errors, []);
    console.log('PASS r8 ruler prisoner decisions, save/load and next turn');
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
