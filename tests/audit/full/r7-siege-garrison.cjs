'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(withOfficer) {
  const { browser, page } = await launchGame('r7-siege-garrison');
  try {
    const { playerId } = await setup(page, 'siege');
    const { garrisonName, officerName } = await page.evaluate(withOfficer => {
      const { player } = window.battleAudit;
      const city = G.cities.shangyong;
      const { q, r } = CITY_MAP[city.id];
      const officerName = '马谡';
      Object.assign(city, { garrison: 50, morale: 10, siegeDecay: 1 });
      Object.assign(player.squads[0], { type: 'siege', troops: 14000, maxTroops: 14000, morale: 100 });
      if (withOfficer) {
        const officer = createUnit({ fac: 'shu', spawnCityId: city.id,
          squads: [{ genName: officerName, type: 'archer', troops: 50, maxTroops: 50, morale: 20 }] });
        Object.assign(officer, { hq: q, hr: r, status: 'garrison', mobilizingTurns: 0 });
        if (!G.units.includes(officer)) G.units.push(officer);
      }
      const loyaltyEvent = applyLoyaltyEvent;
      applyLoyaltyEvent = (fac, event, context) => {
        if (event === 'battle_loss' && fac === 'shu') window.lostRatio = context.lostRatio;
        return loyaltyEvent(fac, event, context);
      };
      renderAll();
      return { garrisonName: city.name + '守军', officerName };
    }, withOfficer);
    await page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${playerId}',"]`).click();
    const cityPosition = await page.evaluate(() => {
      const { q, r } = CITY_MAP.shangyong;
      const { x, y } = hexToPixel(q, r);
      const point = new DOMPoint(x, y).matrixTransform(document.getElementById('mapRoot').getScreenCTM());
      return { x: point.x, y: point.y };
    });
    await page.mouse.click(cityPosition.x, cityPosition.y);
    const assault = page.locator('#siegeArrivalModal button').first();
    await assault.waitFor();
    await page.evaluate(() => { Math.random = () => 0.01; });
    await assault.click();
    const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
    await close.waitFor();
    const state = await page.evaluate(({ garrisonName, officerName }) => ({
      troops: _currentBattleReport.defTroops, lost: _currentBattleReport.defLost,
      annihilated: _currentBattleReport.annihilated, owner: G.cities.shangyong.fac,
      remaining: G.cities.shangyong.garrison, lossRatio: window.lostRatio,
      garrisonWounded: G.genWounded[garrisonName] ?? null, officerWounded: isGenWounded(officerName),
      prisoners: (G._pendingPrisoners ?? []).map(p => p.name),
    }), { garrisonName, officerName });
    console.log(JSON.stringify({ withOfficer, state }));
    const defenders = withOfficer ? 100 : 50;
    assert.deepEqual(state, { troops: defenders, lost: defenders, annihilated: true, owner: 'wei',
      remaining: 0, lossRatio: 1, garrisonWounded: null, officerWounded: withOfficer,
      prisoners: withOfficer ? [officerName] : [] });
    await close.click();
    await page.locator('#genericModal button[onclick^="_onSiegeAftermath"]').filter({ hasText: '安民' }).click();
    if (withOfficer) {
      const prisoner = page.locator('#prisonerModal');
      await prisoner.waitFor();
      assert.match(await prisoner.innerText(), /马谡/);
      await prisoner.locator('button[onclick^="playerDisposePrisoner(\'release\'"]').click();
    }
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => G.turn === 2 && G.cities.shangyong.fac === 'wei');
  } finally {
    await browser.close();
  }
}

async function main() {
  await run(false);
  await run(true);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
