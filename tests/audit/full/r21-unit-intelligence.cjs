'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r21-unit-intelligence');
  try {
    await start214ShuDirect(page);
    const enemyId = await page.evaluate(() => {
      const city = CITY_MAP.chengdu;
      const field = hexNeighbors(city.q, city.r).find(({ col, row }) =>
        !HEX_CITY[hkey(col, row)] && !isWaterHex(col, row) && getHexMoveCost(col, row, 'light') < 999);
      const enemy = createUnit({ fac: 'wei', spawnCityId: 'chengdu', squads: [
        { genName: '曹仁', type: 'heavy', troops: 2200, maxTroops: 2200, morale: 75 },
        { genName: '满宠', type: 'archer', troops: 1949, maxTroops: 1949, morale: 75 },
      ] });
      Object.assign(enemy, { hq: field.col, hr: field.row, status: 'halt' });
      G.diplo['shu-wei'] = { status: 'enemy' };
      G.diplo['wei-shu'] = { status: 'enemy' };
      window.stageIntelScout = name => {
        const scout = createUnit({ fac: 'shu', spawnCityId: 'chengdu', squads: [
          { genName: name, type: 'light', troops: 1000, maxTroops: 1000, morale: 75 },
        ] });
        G.units = [scout, enemy];
        G.selUnitId = null;
        updateFog('shu');
        renderAll();
        return getScoutINT(enemy);
      };
      return enemy.id;
    });
    const enemy = page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${enemyId}',"]`);
    const panel = page.locator('#rightContent');
    for (const [scout, precision, label, names, attributes, force] of [
      ['诸葛亮', 100, '情报精确', ['曹仁', '满宠'], 6, '4,149'],
      ['赵云', 76, '情报较清晰', ['曹仁', '满宠'], 0, '约4,000'],
      ['关羽', 74, '情报模糊', ['曹仁'], 0, '约5,000'],
      ['张飞', 52, '情报极模糊', [], 0, '约数千'],
    ]) {
      assert.equal(await page.evaluate(name => stageIntelScout(name), scout), precision);
      await enemy.dispatchEvent('click');
      const text = await panel.innerText();
      assert.ok(text.includes(label), text);
      assert.ok(text.includes(force), text);
      assert.deepEqual(await panel.locator('.ud-squad-gen').allTextContents(), names);
      assert.equal(await panel.locator('.ud-attr').count(), attributes);
    }
    console.log('PASS selecting the same enemy reveals names and attributes only at the appropriate scouting tiers');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });