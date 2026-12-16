'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('loyalty-detail-repro', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    for (const [modifier, expected] of [
      [12, 0.88], [-12, -0.88], [8, 0.40], [-8, -0.40],
      [9, 0.52], [-9, -0.52], [15, 1.24], [-15, -1.24],
      [16, 1.49], [-16, -1.49], [20, 2.49], [-20, -2.49],
    ]) {
      await page.reload();
      await start214ShuDirect(page);
      const name = '赵云';
      const fid = 'shu';
      await page.evaluate(({ name, modifier }) => {
        G.genFactionMod[name] = modifier;
        G.activeTab = 'faction';
        renderAll();
      }, { name, modifier });

      const tip = page.locator('#bdTip');
      const numericValue = async label => {
        const value = await tip.locator('.bd-row').filter({ hasText: label }).locator('.bd-val').innerText();
        const match = value.match(/([+-]?\d+(?:\.\d+)?)\/旬/);
        assert.ok(match, `Expected a per-turn value in ${value}`);
        return Number(match[1]);
      };
      await page.locator(`[onclick*="showFacModBreakdown(event,'${name}','${fid}')"]`).click();
      const factionDisplay = await numericValue('→ 忠诚影响');
      await page.mouse.click(8, 8);
      await page.locator('.tab[onclick="switchTab(\'gen\')"]').click();
      await page.locator(`[onclick="openGenProfile('${name}','${fid}')"]`).click();
      await page.locator(`[onclick="showLoyaltyBreakdown(event,'${name}','${fid}')"]`).click();
      const loyaltyDisplay = await numericValue('派系修正（mod');

      const applied = await page.evaluate(({ name, modifier }) => {
        const settle = mod => {
          G.genLoyalty[name] = G.loyaltyAccum[name] = 80;
          G.genFactionMod[name] = mod;
          processLoyalty();
          return G.loyaltyAccum[name] - 80;
        };
        return Number((settle(modifier) - settle(0)).toFixed(2));
      }, { name, modifier });

      console.log(JSON.stringify({ name, modifier, factionDisplay, loyaltyDisplay, applied }));
      assert.equal(applied, expected, 'Turn settlement should retain the existing curve');
      assert.equal(loyaltyDisplay, applied, 'Loyalty calculation tooltip should match the turn settlement');
      assert.equal(factionDisplay, applied, 'Faction modifier tooltip should match the turn settlement');
    }
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
