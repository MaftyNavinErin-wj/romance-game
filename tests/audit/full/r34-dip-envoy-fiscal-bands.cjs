'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r34-dip-envoy-fiscal-bands', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const target = 'wei';
      G.units = G.units.filter(unit => unit.fac !== target);
      const cities = Object.values(G.cities).filter(city => city.fac === target);
      const income = cities.reduce((sum, city) => sum + getCityProd(city).gold, 0);
      const salaries = cities.reduce((sum, city) => sum + (city.garrison || 0), 0) * GAR_SALARY_RATE;
      const beforePosts = income + calcTradeAgrIncome(target) - salaries - getFacUnitSalary(target);
      const reports = [0, -99, -101].map(net => {
        G.factions[target]._postSalary = beforePosts - net;
        return _buildEnvoyIntel('shu', target);
      });
      return { reports, invalidReport: _buildEnvoyIntel('shu', 'missing') };
    });
    assert.match(result.reports[0], /野战兵力薄弱，财政略有吃紧/);
    assert.match(result.reports[1], /财政略有吃紧/);
    assert.match(result.reports[2], /入不敷出，国库虚竭/);
    assert.ok(result.reports.every(report => !report.includes('主力部队集结')));
    assert.equal(result.invalidReport, '使者未能获取有效情报。');
    consoleCollector.assertClean();
    console.log(JSON.stringify(result));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
