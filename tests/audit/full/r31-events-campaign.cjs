'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r31-events-campaign', launch, () => {
    const { assert, click, init, isolate } = eventAudit;

    // Wei can still hold 15 cities when its capital has been captured.
    for (const controlsCapital of [true, false]) {
      init();
      isolate('bronze_tower');
      G.turn = 62;
      const capital = G.cities.xuchang;
      assert(capital.isCapital, true, 'Xuchang is the Wei scenario capital');
      const others = Object.values(G.cities).filter(city => !city.isCapital).slice(0, 15);
      const own = new Set(others.slice(0, controlsCapital ? 13 : 14));
      for (const city of Object.values(G.cities)) {
        city.fac = own.has(city) || (controlsCapital && city === capital) ? 'wei' : 'wu';
        city.morale = 94;
      }
      const roster = G.generals.wei.filter(g => g.role !== 'ruler');
      for (const g of roster) G.genLoyalty[g.name] = G.loyaltyAccum[g.name] = 98;
      const stock = G.factions.wei.res;
      stock.gold = 799;
      rollEventsV2();
      assert(G._pendingEvent, null, '14 cities cannot trigger the building');
      const fifteenth = others[controlsCapital ? 13 : 14];
      fifteenth.fac = 'wei';
      rollEventsV2();
      assert(G._pendingEvent?.ctx.cityCount, 15, '15 cities trigger the historical building');
      resolveEventChoice(0);
      assert([G._pendingEvent?.def.id, stock.gold, capital.morale],
        ['bronze_tower', 799, 94], 'insufficient funds cannot settle part of the choice');
      stock.gold++;
      click(0);
      assert([stock.gold, capital.morale, fifteenth.morale, G._eventFired.bronze_tower],
        [0, controlsCapital ? 100 : 94, 94, 62], '800 pays once and only an owned capital benefits');
      assert(roster.every(g => G.genLoyalty[g.name] === 100 && G.loyaltyAccum[g.name] === 100),
        true, 'loyalty cap applies across the roster even if the capital was lost');
    }

    // The campaign checks the army count separately from the minister and war prerequisites.
    for (const option of [0, 1]) {
      init('shu');
      isolate('chu_shi_biao');
      G.cities.hanzhong.fac = 'shu';
      G.genPost['诸葛亮'] = '丞相';
      G.diplo['shu-wei'].status = G.diplo['wei-shu'].status = 'enemy';
      const armies = G.units.filter(unit => unit.fac === 'shu');
      assert(armies.length >= 2, true, 'scenario contains the initial armies');
      G.units = G.units.filter(unit => unit.fac !== 'shu').concat(armies.slice(0, 2));
      rollEventsV2();
      assert(G._pendingEvent, null, 'two armies are insufficient');
      const reserve = createUnit({ fac: 'shu', spawnCityId: 'hanzhong',
        squads: [{ genName: '庞统', type: 'light', troops: 250, maxTroops: 250, morale: 96 }] });
      G.units.push(reserve);
      const officers = G.generals.shu.filter(g => g.role !== 'ruler');
      for (const g of officers) G.genLoyalty[g.name] = G.loyaltyAccum[g.name] = 70;
      const unchanged = officers.find(g => !(getGenMeta(g.name).values ?? []).some(v => v === '忠义' || v === '汉室死忠') &&
        !['hawk', 'dove'].includes(GEN_TAGS[g.name]?.combat) && g.name !== '诸葛亮');
      assert(Boolean(unchanged), true, 'roster includes an officer outside relevant loyalty groups');
      rollEventsV2();
      assert(G._pendingEvent?.ctx.unitCount, 3, 'a third army qualifies when other prerequisites hold');
      click(option);
      assert([reserve.squads[0].morale, G.genLoyalty[unchanged.name], G.loyaltyAccum[unchanged.name],
        G._eventFired.chu_shi_biao], [option === 0 ? 100 : 96, 70, 70, G.turn],
      'army morale and unaffected loyalty stay consistent with each decision');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
