'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r4-redeploy-duplicate', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    page.setDefaultTimeout(8000);
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    const { source, target, gen, city } = await page.evaluate(() => {
      const city = 'xuchang';
      const gen = '张辽';
      const other = '曹仁';
      G.units = G.units.filter(unit => !unit.squads.some(sq => [gen, other].includes(sq.genName)));
      const spawn = name => createUnit({
        fac: 'wei', spawnCityId: city,
        squads: [{ genName: name, type: 'light', troops: 1200, maxTroops: 1200, morale: 80 }],
      });
      const source = spawn(gen);
      const target = spawn(other);
      const { q, r } = CITY_MAP[city];
      const adjacent = hexNeighbors(q, r).find(({ col, row }) =>
        !HEX_CITY[hkey(col, row)] && !isWaterHex(col, row));
      Object.assign(source, { hq: adjacent.col, hr: adjacent.row, status: 'halt' });
      G.units = G.units.filter(u => u.hq !== q || u.hr !== r);
      G.units.push(source, target);
      setRetainers(gen, 700, 'light');
      renderAll();
      return { source: source.id, target: target.id, gen, city };
    });
    const selectUnit = async id => {
      await page.locator('.tab[onclick="switchTab(\'mil\')"]').click();
      await page.locator(`#rightContent [onclick="onUnitLeftClick('${id}',event)"]`).click();
    };
    await selectUnit(source);
    await page.locator(`button[onclick="billetUnit('${source}')"]`).click();
    await page.locator(`#genericModal [onclick="_confirmBillet('${source}','${city}')"]`).click();
    await selectUnit(target);
    await page.locator(`button[onclick="openAddSquadModal('${target}')"]`).click();
    await page.locator(`[onclick="asPickGen('${gen}')"]`).click();
    await page.locator('button[onclick="confirmAddSquad()"]').click();

    const read = () => page.evaluate(({ gen, city }) => ({
      attached: G.units.filter(u => u.squads.some(sq => sq.genName === gen)).map(u => u.id),
      pool: G.cities[city].billetPool.map(({ genName, troops }) => ({ genName: genName ?? null, troops })),
      gold: G.factions.wei.res.gold,
      wood: G.factions.wei.res.wood,
    }), { gen, city });
    const before = await read();
    assert.deepEqual(before.attached, [target]);
    await page.locator('#rightContent [onclick="G.selUnitId=null;renderAllLight()"]').click();
    const marker = page.locator(`#mapSvg .city-g[data-city-id="${city}"]`);
    const visiblePoint = await marker.evaluate(element => {
      const box = element.querySelector('circle').getBoundingClientRect();
      for (let x = Math.ceil(box.left); x < box.right; x++) {
        for (let y = Math.ceil(box.top); y < box.bottom; y++) {
          if (document.elementFromPoint(x, y)?.closest('.city-g') === element) return { x, y };
        }
      }
      return null;
    });
    assert.ok(visiblePoint, 'The city marker is clickable around the garrison flag');
    await page.mouse.click(visiblePoint.x, visiblePoint.y);
    const poolIndex = before.pool.findLastIndex(entry => entry.genName === gen);
    assert.ok(poolIndex >= 0);
    assert.equal(before.pool[poolIndex].troops, 700);
    const row = page.locator(`button[onclick="openRedeployModal('${city}',${poolIndex})"]`);
    await row.click();
    const confirm = page.locator('#genericModal button[onclick="_confirmRedeploy()"]:visible');
    if (await confirm.count()) await confirm.click();
    const after = await read();
    console.log({ before, after });
    assert.deepEqual(after, before, 'An assigned general and the billet pool must remain unchanged');
    await page.getByText(`${gen}已有任务，暂不可重编`, { exact: true }).waitFor();

    const eligible = before.pool.findIndex(entry => entry.genName && entry.genName !== gen);
    assert.ok(eligible >= 0);
    await page.locator(`button[onclick="openRedeployModal('${city}',${eligible})"]`).click();
    await confirm.click();
    const valid = await read();
    assert.deepEqual(valid, { ...before, pool: before.pool.filter((_, index) => index !== eligible) });
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
