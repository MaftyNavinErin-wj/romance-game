'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r20-player-army-orders');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const city = CITY_MAP.chengdu;
      const field = Object.entries(HEX_TERRAIN).find(([key, terrain]) => terrain === 'forest' && !HEX_CITY[key]);
      const water = Object.entries(HEX_TERRAIN).find(([, terrain]) => terrain === 'water');
      const [col, row] = field[0].split(',').map(Number);
      const [waterCol, waterRow] = water[0].split(',').map(Number);
      const unit = createUnit({ fac: 'shu', spawnCityId: city.id, squads: [
        { genName: '赵云', type: 'light', troops: 1000, maxTroops: 1000, morale: 75 },
      ] });
      G.units = [unit];
      const res = G.factions.shu.res;
      const cost = getCampCost('shu');
      const initial = { status: 'halt', hq: col, hr: row, mobilizingTurns: 0, campMobilizeTurns: 0 };
      const snap = () => JSON.stringify({ unit, res, selected: G.selUnitId, logCount: G.logs.length });
      const cases = [
        ['missing camp', () => setCamp('absent')],
        ['water camp', () => setCamp(unit.id), { hq: waterCol, hr: waterRow }],
        ['mobilizing camp', () => setCamp(unit.id), { mobilizingTurns: 2 }],
        ['already camped', () => setCamp(unit.id), { status: 'camp' }],
        ['garrison camp', () => setCamp(unit.id), { status: 'garrison', hq: city.q, hr: city.r }],
        ['short gold', () => setCamp(unit.id), {}, { gold: cost.gold - 1 }],
        ['short wood', () => setCamp(unit.id), {}, { wood: cost.wood - 1 }],
        ['missing ambush', () => setAmbush('absent')],
        ['water ambush', () => setAmbush(unit.id), { hq: waterCol, hr: waterRow }],
        ['mobilizing ambush', () => setAmbush(unit.id), { mobilizingTurns: 2 }],
        ['already ambushing', () => setAmbush(unit.id), { status: 'ambush' }],
        ['garrison ambush', () => setAmbush(unit.id), { status: 'garrison', hq: city.q, hr: city.r }],
        ['missing cancel', () => cancelSpecialStatus('absent')],
        ['idle cancel', () => cancelSpecialStatus(unit.id)],
        ['duplicate packing', () => cancelSpecialStatus(unit.id), { status: 'camp', campMobilizeTurns: 1 }],
      ];
      const changed = cases.flatMap(([label, action, state, stock]) => {
        Object.assign(unit, initial, state);
        Object.assign(res, cost, stock);
        const before = snap();
        action();
        return snap() !== before ? [label] : [];
      });
      Object.assign(unit, initial, { hexPath: [{ col, row }] });
      Object.assign(res, cost);
      setCamp(unit.id);
      const camp = { status: unit.status, path: unit.hexPath, gold: res.gold, wood: res.wood };
      cancelSpecialStatus(unit.id);
      const packing = { status: unit.status, turns: unit.campMobilizeTurns, gold: res.gold, wood: res.wood };
      processMobilizing();
      const departed = { status: unit.status, turns: unit.campMobilizeTurns };
      setAmbush(unit.id);
      const ambush = unit.status;
      cancelSpecialStatus(unit.id);
      return { changed, camp, packing, departed, ambush, clear: unit.status, land: getTerrainAt(col, row) };
    });
    assert.deepEqual(result.changed, []);
    assert.equal(result.land, 'forest');
    assert.deepEqual(result.camp, { status: 'camp', path: [], gold: 0, wood: 0 });
    assert.deepEqual(result.packing, { status: 'camp', turns: 1, gold: 0, wood: 0 });
    assert.deepEqual(result.departed, { status: 'halt', turns: 0 });
    assert.deepEqual([result.ambush, result.clear], ['ambush', 'halt']);
    console.log('PASS player camp, pack-up and ambush restrictions preserve resources and orders');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });