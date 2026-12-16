'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r25-personnel-commander', launch, async () => {
    const { assert, click, def, init, isolate } = eventAudit;
    const rows = [
      { option: 0, office: true, gold: 300, endGold: 0, power: -3 },
      { option: 0, office: false, gold: 0, endGold: 0, power: -3 },
      { option: 1, office: false, gold: 0, endGold: 0, power: 4 },
      { option: 2, office: false, gold: 200, endGold: 0, power: 0 },
      { option: 3, office: false, gold: 0, endGold: 0, power: 0 },
    ];
    const ambitious = '\u91ce\u5fc3';
    const loyal = '\u5fe0\u8bda';
    for (const row of rows) {
      init();
      isolate('gen_overpowered');
      const gen = G.generals.wei.find(g => g.role !== 'ruler' &&
        getGenMeta(g.name).values.includes(ambitious) && !getGenMeta(g.name).values.includes(loyal));
      assert(Boolean(gen), true, 'ambitious qualifying commander');
      const name = gen.name;
      GEN_MAP[name].war = 95;
      GEN_MAP[name].com = 90;
      const { q, r } = CITY_MAP.ye;
      const near = hexNeighbors(q, r).find(n => getHexMoveCost(n.col, n.row, 'light') < 999 && !HEX_CITY[hkey(n.col, n.row)]);
      assert(Boolean(near), true, 'field hex for recall');
      const unit = createUnit({ fac: 'wei', spawnCityId: 'ye',
        squads: [{ genName: name, type: 'light', troops: 250, maxTroops: 250, morale: 14 }] });
      Object.assign(unit, { hq: near.col, hr: near.row, status: 'siege', siegeTarget: 'ye', _siegeTurnCount: 3 });
      G.units = [{ fac: 'wei', squads: [] }, { fac: 'wei', squads: [{ genName: 'missing-general' }] }, unit];
      for (const city of Object.values(G.cities)) if (city.fac === 'wei') city.prefect = null;
      G.genPost = {};
      if (row.office) G.cities.ye.prefect = name;
      G.turn = 14;
      G.genJoinTurn[name] = 1;
      G.genOrigFac[name] = 'wu';
      G.genJoinSource[name] = 'capture';
      const defn = def('gen_overpowered');
      const condition = defn.condition('wei');
      assert([condition?.genName, condition?.unit.id, condition?.seniority], [name, unit.id, 'defector'], 'skips incomplete army data');
      const fac = G.factions.wei;
      fac.res.gold = row.gold;
      fac.ethos.power = 0;
      assert(defn.aiChoose({ fid: 'wei' }), row.gold >= 200 ? 2 : 0, 'AI reimbursement threshold');
      rollEventsV2();
      assert(G._pendingEvent?.ctx.unit.id, unit.id, 'qualifying army reaches modal');
      if (row.option === 0 && row.office) {
        fac.res.gold = 299;
        click(0);
        assert([G._pendingEvent?.def.id, fac.res.gold], ['gen_overpowered', 299], 'existing office payment cannot overdraw');
        fac.res.gold = 300;
      }
      if (row.option === 1 || row.option === 2) delete G.genLoyalty[name];
      else G.genLoyalty[name] = 60;
      delete G.loyaltyAccum;
      delete G._poachVulnerable;
      click(row.option);
      assert([fac.res.gold, fac.ethos.power, G.loyaltyAccum], [row.endGold, row.power, undefined], 'actual cost and ethos');
      assert(G.genLoyalty[name], row.option === 0 ? 63 : row.option === 3 ? 60 : undefined, 'ambition changes reimbursement gain');
      assert(G._eventPromises.length, row.option === 0 && !row.office ? 1 : 0, 'office pledge only without an office');
      if (row.option === 1) {
        assert([unit.status, unit.siegeTarget, unit._siegeTurnCount, unit.squads[0].morale], ['march', null, 0, 10], 'recall breaks siege and floors morale');
        assert(Boolean(unit.hexPath.length && G.cities[unit.movePath[0]]?.fac === 'wei'), true, 'recall routes to an owned city');
      }
      if (row.option === 3) assert(G._poachVulnerable[name], { threshold: getGenMeta(name).values.includes('\u6295\u673a') ? 75 : 65 }, 'ignore creates poaching threshold');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
