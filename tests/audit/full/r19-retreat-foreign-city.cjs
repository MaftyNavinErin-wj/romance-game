'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

function snapshot(page) {
  return page.evaluate(() => {
    const { player } = window.battleAudit;
    const at = getUnitNodeId(player);
    return {
      pos: [player.hq, player.hr], cityId: at, owner: G.cities[at]?.fac,
      status: player.status, ap: player._apRemaining, path: player.hexPath, countdown: player.campMobilizeTurns,
      troops: getUnitTroops(player), turn: G.turn,
    };
  });
}

async function retreatIntoCity(page, owner) {
  const { playerId } = await setup(page, 'field');
  const fixture = await page.evaluate(owner => {
    const { player, enemy } = window.battleAudit;
    const land = ({ col, row }) => !isWaterHex(col, row) && HEX_TERRAIN[hkey(col, row)] !== 'impassable';
    const field = p => land(p) && !HEX_CITY[hkey(p.col, p.row)];
    const distance = (a, b) => hexDist(a.col, a.row, b.col, b.row);
    const reachable = (p, from) => {
      const cost = getHexMoveCost(p.col, p.row, 'heavy', false);
      return field(p) && distance(p, from) > 0 && cost > 0.5 && cost < 999;
    };
    let entry;
    for (const city of Object.values(CITY_MAP).filter(c => G.cities[c.id]?.fac === owner)) {
      const cityPos = { col: city.q, row: city.r };
      const pairs = hexNeighbors(city.q, city.r).filter(field).flatMap(from =>
        hexNeighbors(from.col, from.row).filter(field).map(chase => ({ from, chase })));
      const withApproach = pairs.find(({ from, chase }) => {
        const options = hexNeighbors(from.col, from.row).filter(p => land(p) && distance(p, chase) > 0);
        options.sort((a, b) => distance(b, chase) - distance(a, chase));
        return options[0] && distance(options[0], cityPos) === 0 &&
          hexNeighbors(city.q, city.r).some(p => reachable(p, from));
      });
      if (withApproach) { entry = { city, ...withApproach }; break; }
    }
    if (!entry) return { reason: 'no compatible neighbors' };
    const { city, from, chase } = entry;
    Object.assign(player, { hq: from.col, hr: from.row, _apRemaining: 0.5 });
    player.squads[0].troops = 650;
    Object.assign(enemy, { hq: chase.col, hr: chase.row, _retreatedThisTurn: false });
    enemy.squads[0].troops = enemy.squads[0].maxTroops = 6000;
    // Pick the actual probability band for a one-step retreat.
    const rolls = [0.08, 0.25, 0.5, 0.8];
    const roll = rolls.find(value => {
      Math.random = () => value;
      return calcRetreatResult([player], [enemy]).retreatResult === 'partial';
    });
    if (!roll) return { reason: 'no partial draw', from, chase, rate: estimateWinRate([player], [enemy]) };
    Math.random = () => roll;
    const center = hexToPixel(city.q, city.r);
    _mapScale = 3;
    _mapTx = 480 - center.x * _mapScale;
    _mapTy = 370 - center.y * _mapScale;
    updateFog(G.playerFac);
    renderAll();
    const move = hexNeighbors(city.q, city.r).find(p => reachable(p, from));
    return { move, cityId: city.id, initiated: aiInitiateBattle(enemy), roll };
  }, owner);
  assert.ok(fixture?.initiated && fixture.move, JSON.stringify(fixture));
  assert.equal((await snapshot(page)).cityId, null);
  await page.locator('#bcBtnRetreat').click();
  await page.locator('#battleConfirmModal').waitFor({ state: 'hidden' });
  const retreated = await snapshot(page);
  assert.equal(retreated.cityId, fixture.cityId);
  assert.equal(retreated.owner, owner);
  assert.equal(retreated.status, 'halt');
  assert.equal(retreated.ap, 0.5);
  assert.ok(retreated.troops > 0 && retreated.troops < 650);
  assert.deepEqual(retreated.path, []);
  return { ...fixture, playerId, retreated };
}

async function run(launch = launchGame) {
  for (const [owner, status] of [['shu', 'halt'], ['wei', 'garrison']]) {
    const { browser, page, consoleCollector } = await launch('r19-retreat-foreign-city');
    try {
      const { playerId, move, retreated } = await retreatIntoCity(page, owner);
      await page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${playerId}',"]`).click();
      const point = await page.evaluate(({ col, row }) => {
        const p = hexToPixel(col, row);
        const matrix = document.getElementById('mapRoot').getScreenCTM();
        const offsets = [[0, 0], [-4, 0], [4, 0], [-3, 3], [3, 3], [0, 4], [0, -4]];
        for (const [dx, dy] of offsets) {
          const s = new DOMPoint(p.x + dx, p.y + dy).matrixTransform(matrix);
          const el = document.elementFromPoint(s.x, s.y);
          if (el?.closest('#mapSvg') && !el.closest('.unit-g,.city-g')) return { x: s.x, y: s.y };
        }
        return null;
      }, move);
      assert.ok(point, 'Cannot click empty terrain in the destination hex');
      await page.mouse.click(point.x, point.y);
      const queued = await snapshot(page);
      assert.deepEqual(queued.pos, retreated.pos);
      assert.equal(queued.status, 'march', JSON.stringify({ point, queued, retreated, move }));
      assert.deepEqual(queued.path, [move]);
      await page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${playerId}',"]`).click();
      await page.locator(`button[onclick="cancelUnitMove('${playerId}')"]`).click();
      const settled = await snapshot(page);
      assert.deepEqual(settled, { ...retreated, status });
      assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
      console.log('cancel', JSON.stringify({ retreated, queued, settled }));
    } finally {
      await browser.close();
    }
  }
}

module.exports = { run, retreatIntoCity, snapshot };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
