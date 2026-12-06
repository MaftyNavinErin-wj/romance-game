'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('../../visual_common');

async function snapshot(page) {
  return page.evaluate(() => ({
    turn: G.turn,
    poolTurn: G.wildPoolTurn,
    wildCount: G.wildPool.length,
    baseSlots: WILD_POOL_SIZE,
    bonus: G._juxiaolianBonus?.wei || 0,
    power: G.factions.wei.ethos.power,
    mods: Object.fromEntries(G.generals.wei.filter(g =>
      g.role !== 'ruler' && GEN_TAGS[g.name]?.origin === 'gentry'
    ).map(g => [g.name, G.genFactionMod?.[g.name] || 0])),
    pending: G._pendingEvent?.def.id || null,
    cooldown: G._eventCooldown.juxiaolian || 0,
    categoryCooldown: G._eventCatCooldown.daily || 0,
  }));
}

async function run({ accept, reload }) {
  const { browser, page: startPage } = await launchGame('../../audit/full/events-browser');
  let page = startPage;
  try {
    const pageErrors = [];
    const collect = p => p.on('pageerror', error => pageErrors.push(error.message));
    collect(page);
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const fixture = await page.evaluate(() => {
      const def = EVENT_DEFS.find(({ id }) => id === 'juxiaolian');
      const random = Math.random;
      let roll;
      let ctx;
      try {
        Math.random = () => 0.08;
        roll = def.condition('wei');
        Math.random = () => 0.079;
        ctx = def.condition('wei');
      } finally {
        Math.random = random;
      }
      if (!ctx) throw Error('Initial Wei does not qualify for nomination');
      ctx.fid = 'wei';
      G.wildPoolTurn = G.turn + 1 - WILD_POOL_INTERVAL;
      for (const other of EVENT_DEFS) {
        if (other !== def) G._eventCooldown[other.id] = 100;
      }
      G._eventQueue.push({ def, ctx, fid: 'wei', forPlayer: true });
      if (!_popEventQueue()) throw Error('Production queue failed to display nomination');
      return { roll, ctx };
    });
    assert.equal(fixture.roll, false);
    assert.ok(fixture.ctx.gentryCount >= 3);
    const event = page.locator('#eventModal');
    assert.equal(await event.isVisible(), true);
    const choice = event.locator('[onclick^="resolveEventChoice"]').nth(accept ? 0 : 1);
    const forecast = (await choice.innerText()).trim().replace(/\s+/g, ' ');
    assert.match(forecast, accept ? /下次在野刷新\+2人.*士族派系\+3.*共治/ : /士族派系-2.*集权/);
    const before = await snapshot(page);
    await choice.click();
    const after = await snapshot(page);
    assert.equal(after.turn, before.turn);
    assert.equal(after.bonus, accept ? 2 : 0);
    assert.equal(after.power - before.power, accept ? -2 : 1);
    assert.equal(after.cooldown, 18);
    assert.equal(after.categoryCooldown, 3);
    assert.equal(after.pending, null);
    assert.equal(await event.isVisible(), false);
    for (const [name, value] of Object.entries(before.mods)) {
      assert.equal(after.mods[name], Math.min(20, Math.max(-20, value + (accept ? 3 : -2))), name);
    }
    if (reload) {
      await saveSlot(page, 1);
      page = await reopenSlot(page, 1);
      collect(page);
      assert.deepEqual(await snapshot(page), after);
    }
    // Keep AI randomness from affecting the visible count independently of the nominated extra slots.
    await page.evaluate(() => { Math.random = () => 0.95; });
    await page.locator('#btnTurn').click();
    await page.waitForFunction(t => G.wildPoolTurn === t + 1, before.turn);
    const refreshed = await snapshot(page);
    assert.equal(refreshed.bonus, 0);
    assert.equal(refreshed.wildCount, refreshed.baseSlots + (accept ? 2 : 0));
    assert.deepEqual(pageErrors, []);
    console.log(JSON.stringify({ accept, reload, forecast, fixture, before, after, refreshed }));
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const options of [{ accept: false, reload: false }, { accept: true, reload: false }, { accept: true, reload: true }]) {
    await run(options);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
