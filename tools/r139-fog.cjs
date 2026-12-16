'use strict';

const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r139-fog', async page => {
  await page.evaluate(() => {
    const { army, stage } = battleFixture;
    const eq = (actual, expected, label) => {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
      }
    };
    const get = id => document.getElementById(id);
    const layerKey = id => get(id).getAttribute('data-render-key');

    // White-box fog staging. Run the actual incremental renderer on the mounted SVG.
    const fid = G.playerFac, city = G.cities.chengdu, def = CITY_MAP[city.id];
    const cityKey = hkey(def.q, def.r);
    const levels = {};
    for (let col = 0; col < HEX_COLS; col++) {
      for (let row = 0; row < HEX_ROWS; row++) levels[hkey(col, row)] = FOG_VISIBLE;
    }
    G.fog[fid] = levels;
    G.fogSnap[fid] = { [city.id]: { fac: 'wu', turn: G.turn - 1 } };
    city.fac = 'shu';
    stage(army(fid, G.generals[fid][0].name, 2000, {
      status: 'siege', siegeTarget: city.id, _siegeTurnCount: 4,
    }));

    const root = get('mapRoot');
    eq(!!root, true, 'scenario already mounted the map');
    const svgNs = 'http://www.w3.org/2000/svg';
    const obsolete = document.createElementNS(svgNs, 'g');
    obsolete.id = 'unexploredCityLayer';
    root.appendChild(obsolete);
    invalidateFogCache();
    renderMap();
    eq([get('mapRoot') === root, obsolete.isConnected], [true, false], 'incremental cleanup');
    const marker = () => get('citiesLayer').querySelector('[data-city-id="chengdu"]');
    const markerFill = () => marker()?.querySelector('rect[rx]').getAttribute('fill');
    const showsSiege = () => get('siegeLayer').textContent.includes(city.name);
    const visibleKeys = [layerKey('fogLayer'), layerKey('citiesLayer')];
    eq([markerFill(), showsSiege()], ['rgb(220,242,228)', true], 'visible live owner and siege');

    const water = Object.keys(HEX_TERRAIN).find(k => HEX_TERRAIN[k] === 'water');
    const deepWater = Object.keys(HEX_TERRAIN).find(k => HEX_TERRAIN[k] === 'deep_water');
    eq([!!water, !!deepWater], [true, true], 'ordinary and deep water fixtures');
    levels[cityKey] = FOG_EXPLORED;
    levels[water] = levels[deepWater] = FOG_UNEXPLORED;
    invalidateFogCache();
    renderMap();
    eq([markerFill(), showsSiege(), _collectPlayerVisibleKeys().has(cityKey)],
      ['rgb(248,225,222)', false, false], 'explored city uses snapshot without live siege');
    eq([layerKey('fogLayer') !== visibleKeys[0], layerKey('citiesLayer') !== visibleKeys[1]],
      [true, true], 'same-turn visibility invalidates both layers');

    const inkCount = get('fogLayer').querySelectorAll('path').length;
    _animateFogReveal(new Set([cityKey, water, deepWater]), levels);
    const reveal = root.querySelector('.fog-reveal-anim');
    eq([reveal.children.length, reveal.nextSibling?.id], [1, 'moveLayer'],
      'ink reveal omits water and stays behind controls');

    // Stage the style flag and invalidate, keeping the SVG scaffold to avoid a full rebuild.
    _mapShowGrid = true;
    invalidateFogCache();
    renderMap();
    eq(get('fogLayer').querySelectorAll('path').length, inkCount + 1,
      'grid fog adds ordinary water but omits deep water');
    _animateFogReveal(new Set([cityKey, water, deepWater]), levels);
    eq([reveal.isConnected, root.querySelector('.fog-reveal-anim').children.length], [false, 2],
      'grid reveal replaces the old animation and includes ordinary water');

    levels[cityKey] = FOG_UNEXPLORED;
    invalidateFogCache();
    renderMap();
    eq([!!marker(), showsSiege()], [false, false], 'unexplored city has no actionable marker or siege');

    delete G.fog[fid];
    invalidateFogCache();
    renderMap();
    eq([layerKey('fogLayer'), get('fogLayer').children.length, markerFill(), showsSiege()],
      ['none|' + fid + '|1', 0, 'rgb(220,242,228)', true], 'missing fog data clears stale mask');
  });
});

module.exports = { run };
