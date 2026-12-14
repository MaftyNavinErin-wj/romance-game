'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r33-army-reinforcement', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = G.playerFac;
      const cityId = getBilletCities(fid)[0];
      const { q, r } = CITY_MAP[cityId];
      const city = G.cities[cityId];
      city.storage = 1000000;
      const fac = G.factions[fid];
      fac._salaryDebt = 0;
      const source = G.units.find(unit => unit.fac === fid);
      const make = (id, extras = {}) => ({
        ...structuredClone(source), id, hq: q, hr: r, status: 'halt',
        squads: [{ ...source.squads[0], type: 'light', troops: 100, maxTroops: 1000, ...extras }],
      });
      const mustering = make('audit-mustering', { _musterTarget: 1000, _mustered: 110 });
      const reserve = make('audit-reserve', { _musterTarget: 0, _mustered: 0 });
      const stranded = make('audit-stranded');
      stranded.hq = -1000;
      stranded.hr = -1000;
      G.units = [mustering, stranded, reserve];
      const recover = unit => getReinforcementPreview(unit)?.squads[0].recover ?? null;
      const troops = () => G.units.map(unit => unit.squads[0].troops);
      fac.res.gold = 1;
      fac._salaryDebt = 0.51;
      const debtPreview = recover(mustering);
      processReinforcement();
      const debt = [fac.res.gold, ...troops()];
      fac._salaryDebt = 0.5;
      const available = [recover(mustering), recover(stranded), recover(reserve)];
      processReinforcement();
      const funded = [fac.res.gold, ...troops(), mustering.squads[0]._mustered];
      const exhausted = recover(reserve);
      const originalPolicy = fac.policyId;
      const invalid = _execSetReinforcePolicy(fid, { policy: 'missing' });
      const preserved = fac.policyId === originalPolicy;
      const missingFaction = _execSetReinforcePolicy('audit-missing', { policy: 'elit' });
      const valid = _execSetReinforcePolicy(fid, { policy: 'elit' });
      return { debtPreview, debt, available, funded, exhausted, invalid, preserved, missingFaction, valid, policy: fac.policyId };
    });
    assert.deepEqual(result, {
      debtPreview: 0, debt: [1, 100, 100, 100],
      available: [10, null, 10], funded: [0, 110, 100, 110, 110], exhausted: 0,
      invalid: false, preserved: true, missingFaction: false, valid: true, policy: 'elit',
    });
    consoleCollector.assertClean();
    console.log('PASS reinforcement preview and settlement reconcile debt, muster cap, territory and shared gold');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
