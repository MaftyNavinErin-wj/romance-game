'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

async function setup(page, kind) {
  const { playerId, enemyId } = await page.evaluate(kind => {
    const { army, at, tile, stage, roll } = battleFixture;
    const city = G.cities.shangyong;
    const siege = kind === 'siege';
    const camp = kind === 'camp';
    const openLand = p => !HEX_CITY[hkey(...at(p))] &&
      getHexMoveCost(...at(p), 'heavy', false) < 999;
    const pos = siege
      ? hexNeighbors(city.q, city.r).find(p => !HEX_CITY[hkey(...at(p))] &&
        getHexMoveCost(...at(p), 'heavy', false) < 999)
      : tile('plain', p => hexNeighbors(...at(p)).every(q =>
        openLand(q) && hexNeighbors(...at(q)).every(openLand)));
    const target = siege ? { col: city.q, row: city.r } : hexNeighbors(...at(pos))[0];
    const player = army('wei', '张辽', 6000, { pos, _apRemaining: 10 });
    const enemy = army('shu', '马谡', 5000, {
      pos: target, status: siege ? 'garrison' : camp ? 'camp' : 'halt',
      _retreatedThisTurn: true, _aiRole: 'defend',
    });
    if (siege) {
      Object.assign(city, { fac: 'shu', garrison: 600 });
      Object.assign(player, { status: 'siege', siegeTarget: city.id, _siegeTurnCount: 2 });
    } else if (!camp) {
      HEX_TERRAIN[hkey(...at(pos))] = 'forest';
    }
    stage(player, enemy);
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    runAI = async () => {};
    rollEventsV2 = () => {};
    _playCampBattleAnim = async () => {};
    roll(.99);
    updateFog('wei');
    renderAll();
    window.buttonAudit = {
      player, enemy, city, errors: [], retreats: [],
      snapshot() {
        const report = _battleReports.at(-1) ?? _currentBattleReport;
        return {
          units: [player, enemy].map(u => ({
            id: u.id, active: G.units.includes(u), pos: [u.hq, u.hr],
            troops: getUnitTroops(u), morale: u.squads[0]?.morale ?? null, status: u.status,
          })),
          siege: [city.fac, city.garrison, player.siegeTarget ?? null, player._siegeTurnCount ?? 0],
          logs: G.logs.map(l => l.msg),
          pending: _pendingBattleConfirms.length,
          active: !!_currentBattleConfirm,
          report: report && {
            type: report.type, mode: report.mode, detected: !!report.ambushAbortDetected,
            attackerWins: report.atkWins,
          },
          errors: this.errors,
          retreats: this.retreats,
        };
      },
    };
    return { playerId: player.id, enemyId: enemy.id };
  }, kind);

  const unit = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
  await unit(playerId).click();
  if (kind === 'siege') {
    await page.locator(`[onclick="launchSiegeAttack('${playerId}')"]`).click();
  } else if (kind === 'camp') {
    await unit(enemyId).click();
  } else {
    await page.locator(`[onclick="setAmbush('${playerId}')"]`).click();
    await page.locator('#btnTurn').click();
  }
  await page.locator('#battleConfirmModal').waitFor();
}

const snapshot = page => page.evaluate(() => buttonAudit.snapshot());

async function clickResetButtons(page) {
  const modal = page.locator('#battleConfirmModal');
  await modal.waitFor({ state: 'hidden' });
  assert.match(await modal.locator('#bcBtnRetreat').innerText(), /撤退/);
  assert.match(await modal.locator('#bcBtnFight').innerText(), /迎战/);

  // White-box replay of stale DOM event delivery after the dialog has closed.
  // A normal next contact calls _showNextBattleConfirm, which overwrites these handlers.
  const after = await page.evaluate(async () => {
    const before = buttonAudit.snapshot();
    if (before.active || before.pending) throw Error('Expected a closed, idle confirmation');
    const args = [];
    const confirm = confirmBattle;
    confirmBattle = fight => {
      args.push(fight);
      return confirm(fight);
    };
    try {
      document.getElementById('bcBtnRetreat').click();
      document.getElementById('bcBtnFight').click();
      await Promise.resolve();
      return { args, before, after: buttonAudit.snapshot() };
    } finally {
      confirmBattle = confirm;
    }
  });
  assert.deepEqual(after.args, [false, true]);
  assert.deepEqual(after.after, after.before);
  assert.equal(await modal.isVisible(), false);
}

async function arrangeAmbushOutcome(page, kind) {
  await page.evaluate(kind => {
    const { player, enemy, errors, retreats } = buttonAudit;
    const { roll } = battleFixture;
    if (kind === 'invalid') {
      // White-box transition while the player is deciding: the victim is gone.
      enemy.squads[0].troops = 0;
      return;
    }
    if (kind === 'detected') {
      roll(.01, .99);
      const retreat = _doRetreat2Hex;
      _doRetreat2Hex = (unit, winners) => {
        const from = [unit.hq, unit.hr];
        retreat(unit, winners);
        retreats.push({
          id: unit.id, enemies: winners.map(u => u.id), distance: hexDist(...from, unit.hq, unit.hr),
        });
      };
      return;
    }
    // White-box fault at the resolver boundary. Capture only the injected exception.
    const fault = Error('r130 injected resolver failure');
    const reportError = console.error;
    console.error = (message, error, ...rest) => {
      if (error === fault) errors.push(message);
      else reportError(message, error, ...rest);
    };
    const resolve = () => { throw fault; };
    if (kind === 'fight-error') {
      resolveAmbush = resolve;
    } else {
      roll(.01, .99);
      resolveBattle = () => {
        // Simulate a partial resolver write before faulting so cleanup is observable.
        player.status = 'ambush';
        return resolve();
      };
    }
  }, kind);
}

async function checkAmbush(page, kind) {
  await setup(page, kind);
  const fight = kind === 'invalid' || kind === 'fight-error';
  const button = page.locator(fight ? '#bcBtnFight' : '#bcBtnRetreat');
  assert.match(await button.innerText(), fight ? /发起伏击/ : /放弃伏击/);
  await arrangeAmbushOutcome(page, kind);
  const before = await snapshot(page);
  assert.equal(before.units[0].status, 'ambush');
  await button.click();
  await clickResetButtons(page);
  const result = await snapshot(page);

  assert.equal(result.units[0].status, 'halt');
  if (kind === 'detected') {
    assert.deepEqual(result.report && [result.report.type, result.report.detected], ['battle', true]);
    const loser = result.report.attackerWins ? 0 : 1;
    assert.ok(result.units[loser].active && result.units[loser].troops > 0);
    assert.deepEqual(result.retreats, [{
      id: result.units[loser].id, enemies: [result.units[1 - loser].id], distance: 2,
    }]);
  } else {
    const log = {
      invalid: /伏击战取消/,
      'fight-error': /伏击结算异常：r130 injected resolver failure/,
      'abort-error': /放弃伏击结算异常：r130 injected resolver failure/,
    };
    const errors = {
      invalid: [],
      'fight-error': ['[ambush] resolveAmbush crashed:'],
      'abort-error': ['[ambushAbort] crashed:'],
    };
    assert.ok(result.logs.some(message => log[kind].test(message)));
    assert.deepEqual(result.errors, errors[kind]);
    assert.deepEqual(result.units.map(u => [u.troops, u.pos]), before.units.map(u => [u.troops, u.pos]));
    assert.equal(result.report, null);
  }
}

async function checkCamp(page) {
  await setup(page, 'camp');
  const raid = page.locator('#bcBtnRetreat');
  assert.match(await raid.innerText(), /劫营夜袭/);
  await raid.click();
  await clickResetButtons(page);
  assert.deepEqual((await snapshot(page)).report?.mode, 'raid');
}

async function checkSiege(page) {
  await setup(page, 'siege');
  const withdraw = page.locator('#bcBtnRetreat');
  assert.match(await withdraw.innerText(), /撤围退兵/);
  const before = await snapshot(page);
  await withdraw.click();
  await clickResetButtons(page);
  const after = await snapshot(page);
  assert.deepEqual(after.siege, [...before.siege.slice(0, 2), null, 0]);
  assert.equal(after.units[0].status, 'halt');
  assert.equal(after.report, null);
}

async function run(launch) {
  for (const kind of ['invalid', 'fight-error', 'detected', 'abort-error']) {
    await battleCase('r130-buttons-' + kind, page => checkAmbush(page, kind))(launch);
  }
  await battleCase('r130-buttons-camp', checkCamp)(launch);
  await battleCase('r130-buttons-siege', checkSiege)(launch);
}

module.exports = { run };
