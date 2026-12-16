'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r38-event-campaign-loyalty', launch, () => {
    const { assert, click, init, isolate } = eventAudit;

    // A legacy ledger may be absent or omit individual officers.
    for (const restoreLedger of [false, true]) {
      init();
      isolate('bronze_tower');
      G.turn = 62;
      const capital = Object.values(G.cities).find(c => c.fac === 'wei' && c.isCapital);
      const cities = [capital, ...Object.values(G.cities).filter(c => c !== capital).slice(0, 14)];
      for (const city of Object.values(G.cities)) city.fac = cities.includes(city) ? 'wei' : 'wu';
      capital.morale = 85;
      const [missing, recorded] = G.generals.wei.filter(g => g.role !== 'ruler');
      const ruler = G.generals.wei.find(g => g.role === 'ruler');
      const rulerLoyalty = G.genLoyalty[ruler.name];
      G.factions.wei.res.gold = 801;
      rollEventsV2();
      assert(G._pendingEvent?.def.id, 'bronze_tower', 'fifteen controlled cities allow construction');
      delete G.genLoyalty[missing.name];
      G.genLoyalty[recorded.name] = 95;
      G.loyaltyAccum = restoreLedger ? {} : undefined;
      click(0);
      assert([G.factions.wei.res.gold, capital.morale, G.genLoyalty[recorded.name],
        G.genLoyalty[missing.name], G.genLoyalty[ruler.name], G._eventFired.bronze_tower],
      [1, 95, 98, undefined, rulerLoyalty, 62], 'construction settles resources and only existing officer loyalty');
      assert([G.loyaltyAccum?.[recorded.name], G.loyaltyAccum?.[missing.name]],
        [restoreLedger ? 98 : undefined, undefined], 'construction synchronizes a present accumulator');
    }

    for (const option of [0, 1]) {
      init('shu');
      isolate('chu_shi_biao');
      const minister = '诸葛亮';
      G.cities.hanzhong.fac = 'shu';
      G.diplo['shu-wei'].status = G.diplo['wei-shu'].status = 'enemy';
      const army = createUnit({ fac: 'shu', spawnCityId: 'hanzhong',
        squads: [{ genName: '庞统', type: 'light', troops: 250, maxTroops: 250, morale: 80 }] });
      G.units.push(army);
      assert(G.units.filter(u => u.fac === 'shu').length >= 3, true, 'enough Shu armies are present');
      delete G.genPost[minister];
      rollEventsV2();
      assert(G._pendingEvent, null, 'Hanzhong without an appointed chancellor cannot trigger the petition');
      G.genPost[minister] = '丞相';
      const hawk = G.generals.shu.find(g => g.role !== 'ruler' && g.name !== minister &&
        GEN_TAGS[g.name]?.combat === 'hawk' && !(getGenMeta(g.name).values ?? [])
          .some(v => v === '忠义' || v === '汉室死忠'));
      assert(Boolean(hawk), true, 'the scenario includes an officer with the separate hawk adjustment');
      rollEventsV2();
      assert(G._pendingEvent?.def.id, 'chu_shi_biao', 'assigning the chancellorship opens the petition');
      delete G.genLoyalty[minister];
      G.genLoyalty[hawk.name] = 70;
      delete G.loyaltyAccum;
      click(option);
      assert([army.squads[0].morale, G.genLoyalty[hawk.name], G.genLoyalty[minister], G.loyaltyAccum,
        G._eventFired.chu_shi_biao],
      [option === 0 ? 90 : 80, option === 0 ? 75 : 65, undefined, undefined, G.turn],
      'both choices update the army and hawk as advertised even without a legacy accumulator');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
