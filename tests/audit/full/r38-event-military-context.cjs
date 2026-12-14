'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r38-event-military-context', launch, () => {
    const { assert, click, def, init, isolate } = eventAudit;

    for (const [terrain, narration, option] of [['forest', '林间', 1], ['hill', '山地', 0]]) {
      init();
      isolate('lure_ambush');
      const own = G.units.find(unit => unit.fac === 'wei');
      const enemy = G.units.find(unit => unit.fac === 'shu');
      const [key] = Object.entries(HEX_TERRAIN).find(([, value]) => value === terrain);
      const { col, row } = hparse(key);
      const nearby = hexNeighbors(col, row)[0];
      G.units = [own, enemy];
      Object.assign(own, { hq: col, hr: row, status: 'halt' });
      Object.assign(enemy, { hq: nearby.col, hr: nearby.row, status: 'halt' });
      G.diplo['wei-shu'].status = 'enemy';
      const enemyKey = hkey(enemy.hq, enemy.hr);
      G.fog.wei[enemyKey] = FOG_VISIBLE - 1;
      rollEventsV2();
      assert(G._pendingEvent, null, 'a nearby enemy outside current vision cannot prompt an ambush');
      G.fog.wei[enemyKey] = FOG_VISIBLE;
      rollEventsV2();
      assert([G._pendingEvent?.ctx.terrain, document.getElementById('eventModal').textContent.includes(narration)],
        [terrain, true], 'the prompt describes the actual terrain');
      click(option);
      assert([own.status, Boolean(own._advisedAmbush), enemy.status, G._eventCooldown.lure_ambush],
        [option === 0 ? 'ambush' : 'halt', option === 0, 'halt', 8],
        'the selected decision changes only the acting army');
    }

    for (const option of [0, 1]) {
      init();
      isolate('flood_siege');
      const rainy = SEASONS.indexOf('夏');
      const dry = SEASONS.indexOf('冬');
      const city = G.cities.xiangyang;
      const [valid, stale] = G.units.filter(unit => unit.fac === 'wei');
      Object.assign(city, { fac: 'shu', siegeDecay: 0.8, pop: 1050, morale: 12 });
      Object.assign(valid, { status: 'siege', siegeTarget: city.id });
      Object.assign(stale, { status: 'siege', siegeTarget: 'unknown-city' });
      const rebel = createUnit({ fac: 'rebel', spawnCityId: city.id,
        squads: [{ genName: null, type: 'light', troops: 200, maxTroops: 200, morale: 60 }] });
      Object.assign(rebel, { status: 'siege', siegeTarget: city.id });
      G.units = [stale, valid, rebel];
      G.seasonIdx = dry;
      rollEventsV2();
      assert(G._pendingEvent, null, 'winter blocks an otherwise eligible siege event');
      G.seasonIdx = rainy;
      assert(def('flood_siege').condition('rebel'), false, 'a rebel siege cannot generate the event in summer');
      Math.random = () => 0.35;
      rollEventsV2();
      assert(G._pendingEvent, null, 'exactly 0.35 is outside the historical city probability');
      Math.random = () => 0.349;
      rollEventsV2();
      assert([G._pendingEvent?.ctx.cityId, G._pendingEvent?.ctx.unitId, G._pendingEvent?.ctx.hist],
        [city.id, valid.id, true], 'invalid target is skipped in favor of the eligible historical siege');
      delete G.reputation;
      click(option);
      assert([city.siegeDecay, city.pop, city.morale, G.reputation?.wei, G._eventCooldown.flood_siege],
        option === 0 ? [1, 1000, 0, REPUTATION_DEFAULT - 3, 24] : [0.8, 1050, 12, undefined, 24],
        'the chosen option controls bounded city losses and reputation fallback');
    }

    for (const reachable of [false, true]) {
      init();
      const city = G.cities.ye;
      const refuge = G.cities.xuchang;
      const officer = G.generals.wei.find(g => g.role !== 'ruler');
      for (const place of Object.values(G.cities)) {
        if (place.fac === 'wei' && place !== city && place !== refuge) place.fac = 'wu';
        place.morale = 70;
      }
      Object.assign(city, { garrison: 0, morale: 8, majorRebellionCooldown: 0 });
      const unit = createUnit({ fac: 'wei', spawnCityId: city.id,
        squads: [{ genName: officer.name, type: 'light', troops: 250, maxTroops: 250, morale: 60 }] });
      unit.status = 'garrison';
      G.units = [unit];
      const hexes = hexNeighbors(unit.hq, unit.hr).map(({ col, row }) => hkey(col, row));
      const previous = hexes.map(key => HEX_TERRAIN[key]);
      if (!reachable) for (const key of hexes) HEX_TERRAIN[key] = 'impassable';
      try {
        checkRebellions();
        assert([city.fac, unit.status, getUnitTroops(unit), unit.squads[0].morale],
          ['rebel', reachable ? 'march' : 'halt', 250, 60], 'an expelled army marches only when a route exists');
        if (reachable) assert([unit.movePath[0], unit.hexPath.length > 0], [refuge.id, true],
          'the march leads to the remaining friendly city');
      } finally {
        if (!reachable) hexes.forEach((key, index) => {
          if (previous[index] === undefined) delete HEX_TERRAIN[key];
          else HEX_TERRAIN[key] = previous[index];
        });
      }
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
