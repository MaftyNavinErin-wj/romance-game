'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function inspect(scenario, faction, label, ink) {
  const { browser, page } = await launchGame('full-audit-faction-overlay');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
    await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const overlay = page.locator('#ov-btn-faction');
    await overlay.click();
    const observed = await page.evaluate(() => {
      const def = CITIES_DEF.find(city => G.cities[city.id]?.fac === G.playerFac
        && G.fog[G.playerFac][hkey(city.q, city.r)] === FOG_VISIBLE);
      const pixel = hexToPixel(def.q, def.r);
      const transform = `translate(${pixel.x.toFixed(1)},${pixel.y.toFixed(1)})`;
      const root = document.querySelector('#ovRoot');
      return {
        scenario: G.scenarioId,
        faction: G.playerFac,
        city: def.id,
        fills: [...root.querySelectorAll(`path[transform="${transform}"]`)]
          .map(path => path.getAttribute('fill')),
        labels: [...root.querySelectorAll('text')].map(text => ({
          name: text.textContent,
          fill: text.getAttribute('fill'),
        })),
      };
    });
    assert.equal(observed.scenario, scenario);
    assert.equal(observed.faction, faction);
    await overlay.click();
    assert.equal(await page.locator('#ovRoot > *').count(), 0);
    return {
      observed,
      painted: observed.fills.includes(`rgba(${ink},0.55)`),
      named: observed.labels.some(text => text.name === label && text.fill === `rgba(${ink},.18)`),
    };
  } finally {
    await browser.close();
  }
}

async function main() {
  const [yuanshao, wei] = await Promise.all([
    inspect('190', 'yuanshao', '袁绍', '58,90,138'),
    inspect('214', 'wei', '曹魏', '55,85,125'),
  ]);
  console.log(JSON.stringify({ yuanshao, wei }, null, 2));
  assert.ok(wei.painted && wei.named, '214 魏保留原有地块色与曹魏国名');
  assert.ok(yuanshao.painted && yuanshao.named, '190 袁绍显示剧本地块色和国名');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
