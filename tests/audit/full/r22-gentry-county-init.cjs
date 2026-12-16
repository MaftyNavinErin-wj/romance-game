'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-gentry-county-init', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const city = Object.values(G.cities).find(c => c.fac !== fid && c.fac !== 'rebel' &&
        !_isFacHomeRegion(fid, CITY_TO_STATE[c.id]) && COUNTY_DATA[c.id]?.some(t => t.type === 'clan_base' &&
          _countyClanList(t).some(clan => G.generals[fid].some(g => GEN_TAGS[g.name]?.clan === clan))));
      if (!city) throw new Error('No foreign clan seat with a Shu clan member');
      const matched = COUNTY_DATA[city.id].find(t => t.type === 'clan_base' && _clanHasMemberInFac(t.clanFamily, fid));
      const member = G.generals[fid].find(g => _countyClanList(matched).includes(GEN_TAGS[g.name]?.clan));
      const rebel = Object.values(G.cities).find(c => c.fac === 'rebel') ||
        Object.values(G.cities).find(c => c !== city && c.fac !== fid && COUNTY_DATA[c.id]?.some(t => t.type === 'clan_base'));
      const saved = G.cities.chengdu.counties;
      for (const c of Object.values(G.cities)) if (c.prefect === member.name) c.prefect = null;
      delete G.genPost[member.name];
      city.fac = fid;
      rebel.fac = 'rebel';
      delete city.counties;
      delete rebel.counties;
      G.cities.syntheticSeat = { id: 'syntheticSeat', fac: fid, pop: 22000 };
      initCityGentry();
      const regular = city.counties.find(c => c.name === matched.name).loyalty;
      const rebelLoyalty = rebel.counties.map(c => c.loyalty);
      const savedKept = saved === G.cities.chengdu.counties;
      G.genPost[member.name] = ALL_POSTS[0].name;
      delete city.counties;
      initCityGentry();
      const withOffice = city.counties.find(c => c.name === matched.name).loyalty;
      const plainTemplate = COUNTY_DATA[city.id];
      COUNTY_DATA[city.id] = plainTemplate.map(c => ({ ...c, popShare: c.popShare * 0.8 }));
      delete city.counties;
      let normalized;
      try {
        initCityGentry();
        normalized = city.counties.reduce((sum, c) => sum + c.popShare, 0);
      } finally {
        COUNTY_DATA[city.id] = plainTemplate;
      }
      const missingGovernance = [_isFacHomeRegion(fid, ''), _isFacHomeRegion('absent', CITY_TO_STATE[city.id]),
        _isLocalGentryForCity(member.name, 'syntheticSeat')];
      return { regular, withOffice, rebelLoyalty, savedKept, fallback: G.cities.syntheticSeat, normalized, missingGovernance,
        supportsEmptyClan: [_clanHasMemberInFac([], fid), _clanHasOfficeInFac([], fid),
          _clanHasMemberInFac(null, fid), _clanHasOfficeInFac(null, fid)] };
    });
    assert.deepEqual([state.regular, state.withOffice], [30, 45]);
    assert.ok(state.rebelLoyalty.length > 0);
    assert.ok(state.rebelLoyalty.every(loyalty => loyalty === 50));
    assert.equal(state.savedKept, true);
    assert.ok(Math.abs(state.normalized - 1) < 1e-9);
    assert.deepEqual(state.missingGovernance, [false, false, false]);
    assert.equal(state.fallback.gentry, 50);
    assert.deepEqual(state.fallback.counties, [{ name: 'syntheticSeat', type: 'seat', clanFamily: null,
      popShare: 1, loyalty: 50, _initPop: 22000 }]);
    assert.deepEqual(state.supportsEmptyClan, [false, false, false, false]);
    console.log('PASS foreign officeholder, neutral gentry and old save county initialization');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
