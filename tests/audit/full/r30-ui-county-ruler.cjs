'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r30-ui-county-ruler');
  const panel = page.locator('#rightContent');
  const tip = page.locator('#bdTip');
  const openCountyTip = () => panel.locator('[onclick^="showCountyTip(event,\'xiangyang\',"]')
    .filter({ hasText: '中庐' }).click();
  const contribution = tip.locator('.bd-row').filter({ hasText: '廖化·T1·本县' });
  const forecast = async () => Number(await tip.locator('.bd-total').last().textContent());
  try {
    page.setDefaultTimeout(5000);
    await start214ShuViaClicks(page);
    await panel.locator('[onclick="selCity(\'xiangyang\')"]').click();
    await panel.locator('summary').filter({ hasText: '属县详情' }).click();
    assert.deepEqual(await page.evaluate(() => [getGenHomeCity('廖化'), getGenHomeCounty('廖化'),
      getGenLocalBonus('廖化', 'shu').tier]), ['xiangyang', '中庐', null]);
    await openCountyTip();
    assert.equal(await contribution.count(), 0);
    await page.evaluate(() => {
      hideBreakdown();
      setFactionRuler('shu', '廖化');
    });
    await openCountyTip();
    assert.equal(await contribution.count(), 1);
    assert.equal(await contribution.locator('.bd-val').textContent(), '+0.50');
    const expectedForecast = await forecast();

    // Inject a missing local-bonus record for the ruler only. Ruler identity and roster stay real.
    const fallback = await page.evaluate(() => {
      const lookup = getGenLocalBonus;
      getGenLocalBonus = (name, fid) => name === '廖化' && fid === 'shu' ? { tier: null } : lookup(name, fid);
      try {
        showCountyTip(new MouseEvent('click', { clientX: 1120, clientY: 420 }), 'xiangyang',
          G.cities.xiangyang.counties.findIndex(county => county.name === '中庐'));
        const tip = document.getElementById('bdTip');
        const rows = [...tip.querySelectorAll('.bd-row')]
          .filter(row => row.querySelector('.bd-label')?.textContent === '廖化·T1·本县');
        return { count: rows.length, value: rows[0]?.querySelector('.bd-val').textContent,
          forecast: Number([...tip.querySelectorAll('.bd-total')].at(-1).textContent) };
      } finally {
        getGenLocalBonus = lookup;
      }
    });
    assert.deepEqual(fallback, { count: 1, value: '+0.50', forecast: expectedForecast });
    await page.evaluate(() => {
      hideBreakdown();
      G.generals.shu = G.generals.shu.filter(general => general.name !== '廖化');
    });
    await openCountyTip();
    assert.equal(await contribution.count(), 0);
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log('PASS r30-ui-county-ruler');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
