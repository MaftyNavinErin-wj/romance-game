'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

const flag = (page, id) => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
const pair = ({ col, row }) => [col, row];

async function clickTerrain(page, target) {
  const point = await page.evaluate(({ col, row }) => {
    const { x, y } = hexToPixel(col, row);
    const matrix = document.getElementById('mapRoot').getScreenCTM();
    for (const [dx, dy] of [[0, 0], [-4, 0], [4, 0], [-3, 3], [3, 3], [0, 4], [0, -4]]) {
      const p = new DOMPoint(x + dx, y + dy).matrixTransform(matrix);
      const el = document.elementFromPoint(p.x, p.y);
      if (el?.closest('#mapSvg') && !el.closest('.unit-g,.city-g')) return { x: p.x, y: p.y };
    }
    return null;
  }, target);
  assert.ok(point, `No clickable terrain in ${target.col},${target.row}`);
  await page.mouse.click(point.x, point.y);
}

async function prepare(page, kind) {
  const ids = await setup(page, 'field');
  const route = await page.evaluate(kind => {
    const audit = window.battleAudit;
    const { player, enemy: other } = audit;
    const isField = ({ col, row }) => !HEX_CITY[hkey(col, row)] &&
      !isWaterHex(col, row) && getHexMoveCost(col, row, 'heavy', false) < 999;
    const land = Object.keys(HEX_TERRAIN).map(hparse).filter(isField);
    const forest = land.filter(p => getTerrainAt(p.col, p.row) === 'forest' &&
      hexDist(player.hq, player.hr, p.col, p.row) > 1);
    for (const destination of land.filter(p => hexDist(player.hq, player.hr, p.col, p.row) === 2)) {
      const route = hexAstar(player.hq, player.hr, destination.col, destination.row, 'heavy', player.fac);
      if (route?.path.length !== 3 || route.cost > player._apRemaining || !route.path.every(isField)) continue;
      const [, first] = route.path;
      const contactHex = kind === 'friendly' ? first : forest.find(p =>
        hexDist(first.col, first.row, p.col, p.row) === 1 &&
        (p.col !== destination.col || p.row !== destination.row));
      if (!contactHex) continue;
      Object.assign(other, { hq: contactHex.col, hr: contactHex.row });
      if (kind === 'friendly') {
        other.fac = player.fac;
        other._retreatedThisTurn = false;
        audit.frames = [];
        const draw = renderUnitsOnly;
        renderUnitsOnly = (...args) => {
          audit.frames.push([player.hq, player.hr, player._apRemaining]);
          return draw(...args);
        };
      } else {
        other.status = 'ambush';
        other._retreatedThisTurn = false;
        G.factions[other.fac].res.gold = 0;
        Math.random = () => kind === 'surprise' ? 0.01 : 0.99;
        audit.animations = [];
        const play = _playAmbushBattleAnim;
        _playAmbushBattleAnim = (report, attackers, defenders, snapshot) => {
          audit.animations.push({ snapshot, ap: defenders[0]._apRemaining });
          return play(report, attackers, defenders, snapshot);
        };
      }
      updateFog(G.playerFac);
      renderAll();
      return { first, destination, contactHex, cost: route.cost, firstCost: getHexMoveCost(first.col, first.row, 'heavy', false) };
    }
    return null;
  }, kind);
  assert.ok(route, `No available two-step route for ${kind}`);
  return { ...ids, ...route };
}

const read = page => page.evaluate(() => {
  const { player, enemy, frames, animations, layers } = window.battleAudit;
  return {
    pos: [player.hq, player.hr], other: [enemy.hq, enemy.hr],
    ap: player._apRemaining, status: [player.status, enemy.status], path: player.hexPath,
    troops: [getUnitTroops(player), getUnitTroops(enemy)],
    turn: G.turn, frames, animations, layers,
    report: _currentBattleReport,
    otherBattles: _pendingBattleConfirms.length + Number(!!_currentBattleConfirm) + _battleReports.length,
  };
});

async function checkFriendly(page) {
  const { playerId, first, destination, cost, firstCost } = await prepare(page, 'friendly');
  const before = await read(page);
  await flag(page, playerId).click();
  await clickTerrain(page, first);
  await page.waitForFunction(() => !_marchAnimating);
  const blocked = await read(page);
  assert.deepEqual(blocked.pos, before.pos);
  assert.equal(blocked.ap, before.ap);
  assert.deepEqual(blocked.path, [first]);
  assert.equal(blocked.status[0], 'halt');
  assert.equal(blocked.otherBattles, 0);

  await flag(page, playerId).click();
  await clickTerrain(page, destination);
  await page.waitForFunction(() => !_marchAnimating);
  const crossed = await read(page);
  assert.ok(crossed.frames.some(([q, r, ap]) => q === first.col && r === first.row && ap === before.ap - firstCost));
  assert.deepEqual(crossed.pos, pair(destination));
  assert.deepEqual(crossed.other, pair(first));
  assert.equal(crossed.ap, before.ap - cost);
  assert.equal(crossed.turn, before.turn);
  assert.equal(crossed.status[0], 'halt');
  assert.deepEqual(crossed.path, []);
  assert.deepEqual(crossed.troops, before.troops);
  assert.equal(crossed.otherBattles, 0);
  assert.equal(crossed.report, null);
  console.log('friendly terminal blocked, intermediate hex crossed', JSON.stringify({ blocked, crossed }));
}

async function checkAmbush(page, kind) {
  const { playerId, enemyId, first, destination, contactHex, firstCost } = await prepare(page, kind);
  const before = await read(page);
  assert.equal(await flag(page, enemyId).count(), 0);
  await flag(page, playerId).click();
  await clickTerrain(page, destination);
  const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
  await close.waitFor({ timeout: 25000 });
  const after = await read(page);
  assert.deepEqual(after.pos, pair(first));
  assert.deepEqual(after.other, pair(contactHex));
  assert.equal(after.ap, before.ap - firstCost);
  assert.equal(after.turn, before.turn);
  assert.deepEqual(after.status, ['halt', 'halt']);
  assert.deepEqual(after.path, [destination]);
  assert.deepEqual(after.animations, [{
    snapshot: {
      [enemyId]: { hq: contactHex.col, hr: contactHex.row },
      [playerId]: { hq: first.col, hr: first.row },
    },
    ap: after.ap,
  }]);
  assert.ok(after.layers.includes('ambush-anim-layer'));
  assert.equal(await page.locator('.ambush-anim-layer').count(), 0);
  const report = after.report;
  assert.equal(report.type, 'ambush');
  assert.equal(report.ambushHit, kind === 'surprise');
  assert.deepEqual([report.ambushFac, report.victimFac], ['shu', 'wei']);
  assert.deepEqual([report.ambushTroops, report.victimTroops], [before.troops[1], before.troops[0]]);
  assert.ok(report.victimLost > 0 && report.ambushLost > 0);
  assert.deepEqual(after.troops, [before.troops[0] - report.victimLost, before.troops[1] - report.ambushLost]);
  assert.equal(after.otherBattles, 0);
  await close.click();
  const closed = await read(page);
  assert.equal(closed.report, null);
  assert.deepEqual(closed.troops, after.troops);
  console.log(kind, JSON.stringify({
    pos: after.pos, ap: after.ap, troops: after.troops, ambushHit: report.ambushHit,
    losses: [report.victimLost, report.ambushLost], animation: after.animations[0],
  }));
}

async function run(launch = launchGame, only) {
  const cases = {
    friendly: checkFriendly,
    surprise: page => checkAmbush(page, 'surprise'),
    detected: page => checkAmbush(page, 'detected'),
  };
  assert.ok(!only || cases[only], `Unknown case: ${only}`);
  for (const [name, check] of Object.entries(cases)) {
    if (only && only !== name) continue;
    const { browser, page, consoleCollector } = await launch('r17-march-contact');
    try {
      await check(page);
      assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    } finally {
      await browser.close();
    }
  }
}

module.exports = { run };
if (require.main === module) run(launchGame, process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
