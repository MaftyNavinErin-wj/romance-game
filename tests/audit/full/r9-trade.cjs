'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r9-trade');
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await start214ShuViaClicks(page);
    const target = page.locator('#rightContent .dip-item').filter({
      has: page.locator('[onclick*="showDiploBreakdown(event,\'wei\')"]')
    });
    const sign = target.getByRole('button', { name: /缔结通商/ });
    const buy = target.getByRole('button', { name: /购马匹/ });
    const stage = async (rel, gold = 2000, status = 'neutral') => {
      await page.evaluate(({ rel, gold, status }) => {
        for (const key of ['shu-wei','wei-shu']) G.diplo[key] = { rel, status };
        G.factions.shu.res.gold = gold;
        switchTab('dip');
      }, { rel, gold, status });
    };
    const read = () => page.evaluate(() => [
      G.factions.shu.res.gold, G.factions.shu.res.horses,
      G.diplo['shu-wei'].rel, G.diplo['wei-shu'].rel,
      hasTradeAgreement('shu','wei'), G.reputation.shu
    ]);
    const edge = [];
    for (const [rel, button, status] of [[29.999, buy, 'neutral'], [49.999, sign, 'neutral'],
      [49.999, sign, 'ally'], [74.999, target.getByRole('button', {name:/^缔盟/}), 'neutral']]) {
      await stage(rel, 2000, status);
      assert.equal(await button.isDisabled(), true);
      edge.push(await target.locator('.clickable-val').first().innerText());
    }
    console.log({ edge });
    await stage(30, 799);
    assert.equal(await buy.isDisabled(), true);
    await stage(30, 800);
    const before = await read();
    await buy.click();
    const after = await read();
    assert.deepEqual(after.slice(0,5), [0, before[1]+500, 32, 32, false]);
    const cd = await page.evaluate(() => {
      const t = G.turn;
      _deserializeG(_serializeG());
      G.factions.shu.res.gold = 800;
      const balance = () => [G.factions.shu.res.gold, G.factions.shu.res.horses];
      diploTrade('wei','horses');
      const same = balance();
      G.diplo['shu-wei']._actedThisTurn = false;
      G.turn = t + 8;
      diploTrade('wei','horses');
      const early = balance();
      G.turn++;
      diploTrade('wei','horses');
      return [same, early, balance(), G._tradeCD.shu_wei - G.turn];
    });
    assert.deepEqual(cd, [[800,after[1]],[800,after[1]],[0,after[1]+500],9]);

    await stage(50,499);
    assert.equal(await sign.isDisabled(), true);
    await stage(50,500);
    await sign.click();
    const signed = await read();
    assert.deepEqual(signed.slice(0,5), [0,after[1]+500,55,55,true]);
    await page.evaluate(() => {
      _deserializeG(_serializeG());
      diploTradeAgreement('wei');
      switchTab('dip');
    });
    assert.deepEqual(await read(),signed);
    await target.getByRole('button',{ name:/中止/ }).click();
    const cancelled = await read();
    assert.deepEqual(cancelled,[0,after[1]+500,47,47,false,signed[5]-3]);
    await page.evaluate(() => cancelTradeAgreement('wei'));
    assert.deepEqual(await read(),cancelled);
    const failed = await page.evaluate(() => {
      const out = [];
      for(const [rel, status, gold, full] of [[50,'enemy',500], [49.999,'neutral',500],
        [50,'neutral',499], [50,'neutral',500,'shu'], [50,'neutral',500,'wei']]){
        G.diplo['shu-wei'] = {status, rel};
        G._tradeAgreements = full ? ['wu','nanman'].map(f => ({factions:[f,full]})) : [];
        G.factions.shu.res.gold = gold;
        diploTradeAgreement('wei');
        out.push([G.factions.shu.res.gold - gold, hasTradeAgreement('shu','wei')]);
      }
      G._tradeAgreements = [{factions:['shu','wei']}];
      G.diplo['shu-wei'] = {status:'neutral',rel:20};
      _cleanTradeAgreements();
      const survived = hasTradeAgreement('shu','wei');
      for(const c of Object.values(G.cities)) if(c.fac === 'wei') c.fac='wu';
      _cleanTradeAgreements();
      return [out, survived, hasTradeAgreement('shu','wei')];
    });
    assert.deepEqual(failed,[Array(5).fill([0,false]),true,false]);
    assert.deepEqual(errors,[]);
    assert.deepEqual(edge,['29.99','49.99','49.99','74.99']);
    console.log('PASS trade limits, payment, save, expiry and cancellation');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
