'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r20-ai-army-orders');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const leader = '曹仁';
      const army = createUnit({ fac: fid, spawnCityId: 'xuchang', squads: [
        { genName: leader, type: 'light', troops: 1000, maxTroops: 1000, morale: 75 },
      ] });
      G.units = [army];
      const terrainHex = terrain => {
        const key = Object.keys(HEX_TERRAIN).find(key => !HEX_CITY[key] && HEX_TERRAIN[key] === terrain);
        const [hq, hr] = key.split(',').map(Number);
        return { hq, hr };
      };
      const initial = { ...terrainHex('forest'), status: 'halt', mobilizingTurns: 0, campMobilizeTurns: 0 };
      const res = G.factions.wei.res;
      const cost = getCampCost(fid);
      const act = (type, more) => _execOneAction(fid, { type, leader, ...more });
      const cases = [
        ['missing camp', 'set_camp', {}, {}, { leader: 'absent' }],
        ['water camp', 'set_camp', terrainHex('water')],
        ['garrison camp', 'set_camp', { status: 'garrison' }],
        ['mobilizing camp', 'set_camp', { mobilizingTurns: 1 }],
        ['packing camp', 'set_camp', { campMobilizeTurns: 1 }],
        ['gold camp', 'set_camp', {}, { gold: cost.gold - 1 }],
        ['wood camp', 'set_camp', {}, { wood: cost.wood - 1 }],
        ['missing ambush', 'set_ambush', {}, {}, { leader: 'absent' }],
        ['garrison ambush', 'set_ambush', { status: 'garrison' }],
        ['mobilizing ambush', 'set_ambush', { mobilizingTurns: 1 }],
        ['packing ambush', 'set_ambush', { campMobilizeTurns: 1 }],
        ['open ambush', 'set_ambush', terrainHex('plain')],
        ['missing cancel', 'cancel_special', {}, {}, { leader: 'absent' }],
        ['packing cancel', 'cancel_special', { status: 'camp', campMobilizeTurns: 1 }],
        ['ordinary cancel', 'cancel_special'],
        ['ordinary siege cancel', 'cancel_siege'],
        ['invalid policy', 'set_reinforce_policy', {}, {}, { policy: 'constructor' }],
      ];
      const snap = () => JSON.stringify({ army, res, policy: G.factions.wei.policyId, logs: G.logs.length });
      const violations = cases.flatMap(([label, type, state, stock, more]) => {
        Object.assign(army, initial, state);
        Object.assign(res, cost, stock);
        const before = snap();
        return act(type, more) !== false || snap() !== before ? [label] : [];
      });
      Object.assign(army, initial, { hexPath: [{ col: army.hq, row: army.hr }] });
      Object.assign(res, cost);
      const camp = act('set_camp');
      const camping = [army.status, army.hexPath.length, res.gold, res.wood];
      const packed = act('cancel_special');
      const blocked = act('move', { target: 'xuchang' });
      processMobilizing();
      const afterPacking = [army.status, army.campMobilizeTurns];
      const ambush = act('set_ambush');
      const hidden = army.status;
      const clearAmbush = act('cancel_special');
      Object.assign(army, { status: 'siege', siegeTarget: 'chengdu', _siegeTurnCount: 3 });
      const cancelSiege = act('cancel_siege');
      const siege = [army.status, army.siegeTarget, army._siegeTurnCount];
      const policy = act('set_reinforce_policy', { policy: 'elit' });
      return { violations, camp, camping, packed, blocked, afterPacking,
        ambush, hidden, clearAmbush, cancelSiege, siege, policy, savedPolicy: G.factions.wei.policyId };
    });
    assert.deepEqual(result, {
      violations: [], camp: true, camping: ['camp', 0, 0, 0], packed: true, blocked: false,
      afterPacking: ['halt', 0], ambush: true, hidden: 'ambush', clearAmbush: true,
      cancelSiege: true, siege: ['halt', null, 0], policy: true, savedPolicy: 'elit',
    });
    console.log('PASS AI dispatch rejects invalid orders atomically and settles valid orders');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });