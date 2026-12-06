'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('../../visual_common');

async function start(page, year, fac) {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('${year}')"]:visible`).click();
  await page.locator(`[onclick="startAs('${fac}','${year}')"]:visible`).click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
}

async function title(page) {
  await page.locator('button[title="返回主菜单"]').click();
  await page.locator('#titleScreen').waitFor();
}

async function loadHere(page, slot, fromTitle = false) {
  if (fromTitle) await page.locator('#tsLoadBtn').click();
  else await page.evaluate(() => showSaveLoadPanel('load'));
  await page.locator(`.save-slot[data-slot="${slot}"]`).click();
  await page.locator('#spBtnAction').click();
  await page.locator('#saveOverlay').waitFor({ state: 'detached' });
}

function read(page) {
  return page.evaluate(() => {
    const fac = G.playerFac;
    const influence = calcFactionInfluence(fac);
    const chengpuFaction = fac === 'wu' ? getGenFactions('程普', fac)[0] : null;
    return {
      year: G.scenarioId,
      fac,
      turn: G.turn,
      tax: G.factions[fac].taxId,
      gold: document.querySelector(`.fc-netitem [onclick="showFacBreakdown(event,'gold','${fac}')"]`).innerText,
      totalInfluence: influence.total,
      chengpu: chengpuFaction ? {
        post: G.genPost.程普 || null,
        pct: 100 * influence.factions[chengpuFaction].influence / influence.total,
      } : null,
    };
  });
}

async function main() {
  const { browser, page } = await launchGame('load-cache');
  page.setDefaultTimeout(12000);
  page.on('dialog', dialog => dialog.accept());
  try {
    await start(page, '190', 'caocao');
    const caocao = await read(page);
    await saveSlot(page, 1);
    await loadHere(page, 1);
    assert.deepEqual(await read(page), caocao, '同旬无改动读档');
    await page.locator('[onclick="setTax(\'heavy\')"]').press('Enter');
    const caocaoHeavy = await read(page);
    assert.equal(caocaoHeavy.tax, 'heavy');
    assert.notEqual(caocaoHeavy.gold, caocao.gold);
    await title(page);
    await loadHere(page, 1, true);
    assert.deepEqual(await read(page), caocao, '190 同页恢复税制与金净');
    await title(page);

    await start(page, '214', 'wu');
    const wu = await read(page);
    await saveSlot(page, 2);
    await page.locator('[onclick="setTax(\'heavy\')"]').press('Enter');
    const wuHeavy = await read(page);
    assert.equal(wuHeavy.tax, 'heavy');
    assert.notEqual(wuHeavy.gold, wu.gold);
    await page.evaluate(() => openPostAppoint('主簿', 'wu'));
    await page.getByText('程普', { exact: true }).filter({ visible: true }).last().click();
    const appointed = await read(page);
    assert.equal(appointed.chengpu.post, '主簿');
    assert.notEqual(appointed.chengpu.pct, wu.chengpu.pct);

    await title(page);
    await loadHere(page, 2, true);
    const samePage = await read(page);
    assert.deepEqual(samePage, wu, '214 同页恢复税制、金净与派系影响力');
    await loadHere(page, 1);
    assert.deepEqual(await read(page), caocao, '同页从 214 读入 190');
    await loadHere(page, 2);
    assert.deepEqual(await read(page), wu, '同页从 190 读入 214');

    const cold = await reopenSlot(page, 2);
    assert.deepEqual(await read(cold), wu, '新页读入 214');
    const cold190 = await reopenSlot(cold, 1);
    assert.deepEqual(await read(cold190), caocao, '新页读入 190');
    console.log(JSON.stringify({ caocao, caocaoHeavy, wu, appointed, samePage }));
    console.log('PASS load-cache');
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
