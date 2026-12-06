'use strict';

const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const { start214ShuViaClicks } = require('../../visual_common');

async function main() {
  const executablePath = [
    process.env.PR_CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ].find(candidate => candidate && existsSync(candidate));
  assert(executablePath, 'Set PR_CHROME_PATH to the Chrome executable');
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => { Math.random = () => 0.5; });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const game = path.resolve(__dirname, '../../../project_romance_v181.html');
    await page.goto(pathToFileURL(game).href);
    await start214ShuViaClicks(page);
    const tab = page.locator('.tab[onclick="switchTab(\'dip\')"]');
    await tab.click();

    const read = () => page.evaluate(() => {
      const pair = G.diplo['shu-wu'];
      const gold = G.factions.shu.res.gold;
      const parent = document.querySelector("button[onclick=\"cancelTradeAgreement('wu')\"]")?.parentElement;
      return {
        gold,
        rel: pair.rel,
        mirrorRel: G.diplo['wu-shu'].rel,
        rep: G.reputation.shu,
        agreement: getTradeAgreements('shu').find(a => a.factions.includes('wu')) ?? null,
        playerIncome: calcTradeAgrIncome('shu'),
        otherIncome: calcTradeAgrIncome('wu'),
        playerCities: Object.values(G.cities).filter(c => c.fac === 'shu').length,
        otherCities: Object.values(G.cities).filter(c => c.fac === 'wu').length,
        badgeIncome: Number(parent?.textContent.match(/\+(\d+)/)?.[1]) || 0,
      };
    });

    await page.evaluate(() => {
      G.factions.shu.res.gold = 499;
      G._tradeAgreements = [];
      for (const key of ['shu-wu', 'wu-shu']) {
        Object.assign(G.diplo[key], { status: 'neutral', rel: 50, _actedThisTurn: false });
      }
      G.reputation.shu = 80;
      const playerCities = Object.values(G.cities).filter(c => c.fac === 'shu');
      for (const city of Object.values(G.cities)) delete city.buildings?.tradepost;
      playerCities[0].buildings.tradepost = 3;
    });
    await tab.click();
    assert.equal(await page.locator('.dip-tip-wrap button:disabled').filter({ hasText: '\u7f14\u7ed3\u901a\u5546' }).count() > 0, true);
    const before = await read();
    assert.equal(before.gold, 499);
    await page.evaluate(() => diploTradeAgreement('wu'));
    assert.deepEqual(await read(), before);

    await page.evaluate(() => { G.factions.shu.res.gold = 500; });
    await tab.click();
    await page.locator("button[onclick=\"diploTradeAgreement('wu')\"]").click();
    const signed = await read();
    assert.equal(signed.gold, 0);
    assert.equal(signed.rel, 55);
    assert.equal(signed.mirrorRel, 55);
    assert.deepEqual(signed.agreement.factions, ['shu', 'wu']);
    assert.equal(signed.playerIncome, Math.floor(signed.otherCities * 5 * 1.2));
    assert.equal(signed.otherIncome, signed.playerCities * 5);

    await page.locator("button[onclick=\"cancelTradeAgreement('wu')\"]").click();
    const cancelled = await read();
    assert.equal(cancelled.gold, 0);
    assert.equal(cancelled.rel, 47);
    assert.equal(cancelled.mirrorRel, 47);
    assert.equal(cancelled.rep, 77);
    assert.equal(cancelled.agreement, null);
    assert.equal(cancelled.playerIncome, 0);
    assert.equal(cancelled.otherIncome, 0);
    async function runTurn(withAgreement, tradePostLevel = 3) {
      const parallel = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      try {
        await parallel.addInitScript(() => { Math.random = () => 0.5; });
        parallel.on('pageerror', error => errors.push(error.message));
        await parallel.goto(pathToFileURL(game).href);
        await start214ShuViaClicks(parallel);
        await parallel.evaluate(level => {
          G.factions.shu.res.gold = 500;
          G._tradeAgreements = [];
          for (const key of ['shu-wu', 'wu-shu']) {
            Object.assign(G.diplo[key], { status: 'neutral', rel: 50, _actedThisTurn: false });
          }
          const playerCities = Object.values(G.cities).filter(c => c.fac === 'shu');
          for (const city of Object.values(G.cities)) delete city.buildings?.tradepost;
          if (level) playerCities[0].buildings.tradepost = level;
        }, tradePostLevel);
        await parallel.locator('.tab[onclick="switchTab(\'dip\')"]').click();
        if (withAgreement) await parallel.locator("button[onclick=\"diploTradeAgreement('wu')\"]").click();
        await parallel.evaluate(() => {
          G.factions.shu.res.gold = 500;
          for (const key of ['shu-wu', 'wu-shu']) G.diplo[key].rel = 55;
        });
        const signing = withAgreement ? await parallel.evaluate(() => {
          const card = document.querySelector("button[onclick=\"cancelTradeAgreement('wu')\"]").parentElement;
          const log = document.querySelector('#elog > .ev.diplo').textContent;
          const amounts = Array.from(log.matchAll(/\+(\d+)/g), match => Number(match[1]));
          return {
            log,
            playerLogIncome: amounts[0],
            partnerLogIncome: amounts[1],
            badgeIncome: Number(card.textContent.match(/\+(\d+)/)?.[1]),
          };
        }) : null;
        const snapshot = () => parallel.evaluate(() => ({
          turn: G.turn,
          gold: G.factions.shu.res.gold,
          cachedTradeIncome: G.factions.shu._tradeAgrIncome ?? null,
        }));
        const before = await snapshot();
        await parallel.locator('#btnTurn').click();
        await parallel.waitForFunction(() => G.turn === 2 && !document.getElementById('btnTurn').disabled);
        return { before, after: await snapshot(), signing };
      } finally {
        await parallel.close();
      }
    }

    const withTrade = await runTurn(true);
    const withoutTrade = await runTurn(false);
    assert.equal(withTrade.before.gold, withoutTrade.before.gold);
    assert.equal(withTrade.after.cachedTradeIncome, signed.playerIncome);
    assert.equal(withoutTrade.after.cachedTradeIncome, 0);
    const tradeCredit = withTrade.after.gold - withoutTrade.after.gold;
    assert.equal(tradeCredit, signed.playerIncome);

    const offer = await page.evaluate(() => {
      const offer = _getTradeOffers('wu').find(item => item.res === 'wood');
      G.factions.shu.res.gold = offer.cost - 1;
      for (const key of ['shu-wu', 'wu-shu']) G.diplo[key].rel = 30;
      return offer;
    });
    const readPurchase = () => page.evaluate(() => {
      const fac = G.factions.shu;
      const pair = G.diplo['shu-wu'];
      return {
        gold: fac.res.gold,
        wood: fac.res.wood,
        sellerGold: G.factions.wu.res.gold,
        sellerWood: G.factions.wu.res.wood,
        rel: pair.rel,
        mirrorRel: G.diplo['wu-shu'].rel,
        acted: pair._actedThisTurn,
        cooldown: G._tradeCD?.shu_wu ?? null,
        reveals: (G.scoutReveals || []).filter(entry => entry.fid === 'shu'),
        turn: G.turn,
      };
    });
    await tab.click();
    assert.ok(await page.locator('button:disabled').filter({ hasText: '\u8d2d\u6728\u6750' }).count());
    const beforePurchase = await readPurchase();
    await page.evaluate(() => diploTrade('wu', 'wood'));
    assert.deepEqual(await readPurchase(), beforePurchase);

    await page.evaluate(cost => { G.factions.shu.res.gold = cost; }, offer.cost);
    await tab.click();
    await page.locator("button[onclick=\"diploTrade('wu','wood')\"]").click();
    const purchase = await readPurchase();
    assert.equal(purchase.gold, 0);
    assert.equal(purchase.wood, beforePurchase.wood + offer.qty);
    assert.equal(purchase.sellerGold, beforePurchase.sellerGold);
    assert.equal(purchase.sellerWood, beforePurchase.sellerWood);
    assert.equal(purchase.rel, 32);
    assert.equal(purchase.mirrorRel, 32);
    assert.equal(purchase.acted, true);
    assert.equal(purchase.cooldown, purchase.turn + 9);
    assert.equal(purchase.reveals.at(-1).expiresAt, purchase.turn + 3);
    assert.equal(purchase.reveals.length, beforePurchase.reveals.length + 1);

    const tradeCards = await page.evaluate(() => {
      function readCard(partner) {
        const button = [...document.querySelectorAll('button[onclick]')].find(
          item => item.getAttribute('onclick') === "cancelTradeAgreement('" + partner + "')",
        );
        return Number(button?.parentElement.textContent.match(/\+(\d+)/)?.[1]);
      }

      G._tradeAgreements = [{ factions: ['shu', 'wu'], since: G.turn }];
      for (const city of Object.values(G.cities)) delete city.buildings?.tradepost;
      for (const key of ['shu-wu', 'wu-shu']) {
        Object.assign(G.diplo[key], { status: 'neutral', rel: 55, _actedThisTurn: false });
      }
      renderRight();
      const base = { shown: readCard('wu'), settled: calcTradeAgrIncome('shu') };

      Object.values(G.cities).find(city => city.fac === 'shu').buildings.tradepost = 3;
      Object.values(G.cities).find(city => city.fac === 'wu').buildings.tradepost = 1;
      G._tradeAgreements.push({ factions: ['wei', 'shu'], since: G.turn });
      for (const key of ['shu-wei', 'wei-shu']) {
        Object.assign(G.diplo[key], { status: 'ally', rel: 75, _actedThisTurn: false });
      }
      renderRight();
      return {
        base,
        shuAgainstWu: readCard('wu'),
        shuAgainstWei: readCard('wei'),
        shuTotal: calcTradeAgrIncome('shu'),
        wuTotal: calcTradeAgrIncome('wu'),
        weiCities: Object.values(G.cities).filter(city => city.fac === 'wei').length,
      };
    });
    assert.deepEqual(tradeCards.base, { shown: 70, settled: 70 });
    assert.equal(tradeCards.shuAgainstWu, 84);
    assert.equal(tradeCards.shuAgainstWei, Math.floor(tradeCards.weiCities * 5 * 1.2 * 1.2));
    assert.equal(tradeCards.shuTotal, tradeCards.shuAgainstWu + tradeCards.shuAgainstWei);
    assert.equal(tradeCards.wuTotal, 60);


    const assertSigningLog = process.argv.includes('--assert-signing-log');
    if (assertSigningLog || process.argv.includes('--signing-log')) {
      const withBasicTrade = await runTurn(true, 0);
      const withoutBasicTrade = await runTurn(false, 0);
      const basicCredit = withBasicTrade.after.gold - withoutBasicTrade.after.gold;
      assert.equal(withBasicTrade.before.gold, withoutBasicTrade.before.gold);
      assert.equal(basicCredit, 70);
      assert.equal(withBasicTrade.signing.playerLogIncome, basicCredit);
      assert.equal(withBasicTrade.signing.badgeIncome, basicCredit);
      assert.equal(withTrade.signing.badgeIncome, tradeCredit);
      assert.equal(withTrade.signing.partnerLogIncome, signed.otherIncome);
      assert.equal(withBasicTrade.signing.partnerLogIncome, signed.otherIncome);
      console.log(JSON.stringify({
        level3: { withTrade, withoutTrade, credit: tradeCredit },
        noTradePost: { withTrade: withBasicTrade, withoutTrade: withoutBasicTrade, credit: basicCredit },
      }, null, 2));
      if (assertSigningLog) {
        assert.equal(withTrade.signing.playerLogIncome, tradeCredit, 'Signing log must match settled trade income');
      }
    }

    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ before, signed, cancelled, withTrade, withoutTrade, tradeCredit, beforePurchase, purchase, tradeCards }, null, 2));
    if (process.argv.includes("--assert-display")) {
      assert.equal(signed.badgeIncome, tradeCredit, "Diplomacy badge must match settled trade income");
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
