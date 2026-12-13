'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-fog-march-animation');
  try {
    await start214ShuDirect(page);
    const clockStart = new Date('2000-01-01T00:00:00Z');
    await page.clock.install({ time: clockStart });
    await page.clock.pauseAt(new Date(clockStart.getTime() + 1000));
    const fixture = await page.evaluate(() => {
      G.units = [];
      G.fog.shu = {};
      updateFog('shu');
      const cityVisibility = _collectPlayerVisibleKeys();
      const unit = createUnit({ fac: 'shu', spawnCityId: 'chengdu', squads: [
        { genName: '赵云', type: 'cavalry', troops: 1000, maxTroops: 1000, morale: 75 },
      ] });
      const radius = getUnitVisionRadius(unit);
      const land = ({ col, row }) => !HEX_CITY[hkey(col, row)] && !isWaterHex(col, row) &&
        getHexMoveCost(col, row, 'cavalry') <= 3;
      const fogNewAt = (point, previous) => [...fogBFS(point.col, point.row, radius)].some(key =>
        !previous.has(key) && !cityVisibility.has(key) && !_isFogClearTerrain(HEX_TERRAIN[key] || 'plain'));
      let route;
      for (const key of Object.keys(HEX_TERRAIN)) {
        if (cityVisibility.has(key)) continue;
        const from = hparse(key);
        if (!land(from)) continue;
        const starting = new Set(fogBFS(from.col, from.row, radius));
        for (const via of hexNeighbors(from.col, from.row).filter(land)) {
          if (!fogNewAt(via, starting)) continue;
          const firstStep = new Set(fogBFS(via.col, via.row, radius));
          for (const end of hexNeighbors(via.col, via.row).filter(land)) {
            if (hexDist(from.col, from.row, end.col, end.row) !== 2 || !fogNewAt(end, firstStep)) continue;
            const found = hexAstar(from.col, from.row, end.col, end.row, 'cavalry', 'shu');
            if (found?.path.length === 3 && found.path[1].col === via.col && found.path[1].row === via.row &&
                found.cost <= calcUnitAP(unit)) {
              route = { from, via, end };
              break;
            }
          }
          if (route) break;
        }
        if (route) break;
      }
      if (!route) throw new Error('No two-step route reveals fresh map terrain');
      Object.assign(unit, { hq: route.from.col, hr: route.from.row, status: 'halt', _apRemaining: 6 });
      G.units = [unit];
      updateFog('shu');
      renderAll();
      const layers = [];
      const observer = new MutationObserver(records => {
        for (const record of records) {
          for (const el of record.addedNodes) {
            if (el.classList?.contains('fog-reveal-anim')) layers.push(el);
          }
        }
      });
      observer.observe(document.getElementById('mapRoot'), { childList: true });
      window.marchFogFixture = { unit, layers };
      const issued = issueUnitMove(unit, route.end.col, route.end.row, null, false);
      return { issued, end: route.end };
    });
    assert.equal(fixture.issued, true);
    await page.clock.runFor(200);
    const midway = await page.evaluate(() => {
      const { layers } = window.marchFogFixture;
      return { count: layers.length, connected: layers.map(layer => layer.isConnected),
        masks: layers.map(layer => layer.querySelectorAll('path').length) };
    });
    assert.equal(midway.count, 2, JSON.stringify(midway));
    assert.deepEqual(midway.connected, [false, true]);
    assert.ok(midway.masks.every(count => count > 0));
    await page.clock.runFor(500);
    const settled = await page.evaluate(() => {
      const { unit } = window.marchFogFixture;
      return { active: _marchAnimating, layers: document.querySelectorAll('.fog-reveal-anim').length,
        pos: { col: unit.hq, row: unit.hr }, status: unit.status };
    });
    assert.deepEqual(settled, { active: false, layers: 0, pos: fixture.end, status: 'halt' });
    console.log('PASS a two-step march replaces the first fog animation and removes the final overlay');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });