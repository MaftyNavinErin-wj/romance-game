'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../visual_common');

const cases = [
  { label: 'poaching removes the selected unit', roll: 0, keepSquad: false, joined: true, squads: null },
  { label: 'failed poaching keeps the selection', roll: 0.99, keepSquad: false, joined: false, squads: ['夏侯惇'] },
  { label: 'successful poaching keeps the surviving unit selected', roll: 0, keepSquad: true, joined: true, squads: ['夏侯渊'] },
];

async function stageUnit(page, keepSquad) {
  await start214ShuDirect(page);
  return page.evaluate(keepSquad => {
    G.turn = 25;
    const name = '夏侯惇';
    const pos = Object.keys(HEX_TERRAIN).map(hparse).find(({col:q,row:r}) => {
      if (G.fog.shu[hkey(q,r)] !== FOG_VISIBLE || HEX_CITY[hkey(q,r)] || getTerrainAt(q,r) !== 'plain') return false;
      const p = hexToPixel(q,r);
      const {x,y} = new DOMPoint(p.x,p.y).matrixTransform(document.getElementById('unitsLayer').getScreenCTM());
      return x > 150 && x < 850 && y > 215 && y < 670 && !G.units.some(u => u.hq === q && u.hr === r);
    });
    if (!pos) throw Error('No visible empty field');
    const squads = [{ genName:name, troops:260, maxTroops:260, morale:80, type:'heavy' }];
    if (keepSquad) squads.push({ genName:'夏侯渊', troops:180, maxTroops:180, morale:80, type:'heavy' });
    const unit = createUnit({ fac:'wei', spawnCityId:'luoyang', squads });
    Object.assign(unit, { hq:pos.col, hr:pos.row, status:'halt', mobilizingTurns:0 });
    G.units.push(unit);
    G.genLoyalty[name] = G.loyaltyAccum[name] = 31;
    G.factions.shu.res.gold = 9000;
    G.diplo['shu-wei'].rel = G.diplo['wei-shu'].rel = 18;
    checkLoyaltyThresholds();
    G.selUnitId = null;
    G.selFac = 'shu';
    renderAll();
    return unit.id;
  }, keepSquad);
}

async function checkPoaching({ label, roll, keepSquad, joined, squads }) {
  const { browser, page, consoleCollector } = await launchGame('poach-selection', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({body:''})));
  try {
    page.setDefaultTimeout(6500);
    const id = await stageUnit(page, keepSquad);
    const tab = name => page.locator(`.tab[onclick="switchTab('${name}')"]`).click();
    const content = page.locator('#rightContent');
    await page.locator(`#unitsLayer .unit-g[onclick*="'${id}'"] rect`).first().click();
    assert.equal(await page.evaluate(() => G.selUnitId), id);
    await tab('gen');
    await page.evaluate(roll => { Math.random = () => roll; }, roll);
    await content.locator(`button[onclick="poachGen('夏侯惇')"]`).click();
    const state = await page.evaluate(id => ({
      joined: hasFacGen('shu','夏侯惇'),
      squads: G.units.find(u => u.id === id)?.squads.map(squad => squad.genName) ?? null,
      selection: G.selUnitId,
      attempted: G._poachCooldown?.['夏侯惇'] === G.turn,
    }), id);

    await tab('mil');
    const panelText = await content.innerText();
    consoleCollector.assertClean();
    assert.deepEqual(state, { joined, squads, selection:squads ? id : null, attempted:true }, label);
    assert.match(panelText, squads ? /返回部队列表/ : /部队总览/, label);
    console.log(`PASS ${label}`);

    if (!squads) {
      await tab('gen');
      await page.evaluate(id => { G.selUnitId = id; }, id);
      await tab('mil');
      const overview = await content.innerText();
      consoleCollector.assertClean();
      assert.match(overview, /部队总览/);
      assert.equal(await page.evaluate(() => G.selUnitId), null);
      console.log('PASS military tab clears a dangling selection and shows the overview');
    }
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const testCase of cases) await checkPoaching(testCase);
})().catch(error => { console.error(error); process.exitCode = 1; });
