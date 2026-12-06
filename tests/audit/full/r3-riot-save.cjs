'use strict';

const assert = require('node:assert/strict');
const { prepare } = require('../../player_event_matrix');
const { launchGame, reopenSlot, saveSlot } = require('../../visual_common');

const cities = ['ye', 'xuchang'];
const choice = (page, index) => page.locator(`#eventModal [onclick="resolveEventChoice(${index})"]`);

const state = page => page.evaluate(ids => ({
  turn: G.turn,
  active: G._pendingEvent?.def.id ?? null,
  queue: G._eventQueue.map(evt => evt.def.id),
  text: G._pendingEvent ? document.getElementById('eventModalBody').innerText : null,
  cities: ids.map(id => {
    const { garrison, morale, pop, gentry } = G.cities[id];
    return { garrison, morale, pop, gentry };
  }),
  penalties: G.logs.filter(log => log.msg.includes('豪族暴动！')).length,
  confirmations: G.logs.filter(log => log.msg.includes('豪族暴动——知道了')).length,
}), cities);

async function run(mixed) {
  const { browser, page: initialPage } = await launchGame('../../audit/full/r3-riot-browser');
  let page = initialPage;
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    if (mixed) await page.evaluate(prepare, { id: 'scout_report', choiceIndex: 0 });
    const count = mixed ? 2 : 1;
    const before = await state(page);
    await page.evaluate(ids => {
      for (const id of ids) {
        const city = G.cities[id];
        city.gentry = 1;
        city.counties.forEach(county => { county.loyalty = 1; });
        G._eventPromises.push({ fid: G.playerFac, type: 'C4_unrest', deadline: G.turn - 1,
          _c4data: { cityId: id } });
      }
      if (ids.length === 2) {
        G._eventPromises.push({ fid: G.playerFac, type: 'G7_office', genName: '贾诩', deadline: G.turn + 1 });
      }
      checkEventPromises();
    }, cities.slice(0, count));

    const live = await state(page);
    assert.equal(live.penalties, count);
    assert.deepEqual(live.cities.slice(0, count).map(city => [city.garrison, city.gentry]), Array.from({ length: count }, () => [0, 0]));
    for (const [index, city] of live.cities.slice(0, count).entries()) {
      assert.equal(city.morale, Math.max(0, before.cities[index].morale - 25));
      assert.equal(city.pop, Math.floor(before.cities[index].pop * 0.95));
    }
    await saveSlot(page, 1);
    page = await reopenSlot(page, 1);
    const cold = await state(page);
    console.log(JSON.stringify({ mixed, live, cold }));
    if (!mixed && !cold.active) {
      await page.evaluate(() => { Math.random = () => 0.95; });
      await page.locator('#btnTurn').click();
      await page.waitForFunction(turn => G.turn > turn, cold.turn);
      console.log('Cold load bypassed the riot notice and advanced the turn');
    }
    assert.equal(live.active, mixed ? 'scout_report' : '_c4_riot', '暴动通知不得覆盖当前事件');
    assert.deepEqual(live.queue, mixed ? ['_c4_riot', '_c4_riot', '_promise_reminder'] : []);
    assert.deepEqual(cold, live, '读档后应恢复相同的通知和队列');
    await page.locator('#btnTurn').press('Enter');
    assert.deepEqual(await state(page), cold);

    if (mixed) {
      await choice(page, 1).click();
      await page.waitForFunction(() => G._pendingEvent?.def.id === '_c4_riot');
    } else {
      await page.evaluate(async () => {
        const { value } = await _store.get(SAVE_KEY_PREFIX + 1);
        const old = JSON.parse(value);
        delete old._pendingEvent.fid;
        delete old._pendingEvent.ctx.cityId;
        await _store.set(SAVE_KEY_PREFIX + 2, JSON.stringify(old));
        old.cities.xuchang.name = old._pendingEvent.ctx.genName;
        await _store.set(SAVE_KEY_PREFIX + 5, JSON.stringify(old));
        delete old._pendingEvent.ctx.genName;
        await _store.set(SAVE_KEY_PREFIX + 3, JSON.stringify(old));
      });
      page = await reopenSlot(page, 2);
      assert.deepEqual(await state(page), live, '旧档仅有明确城名也可恢复');
    }

    for (const [index, name] of ['邺城', '许昌'].slice(0, count).entries()) {
      await page.waitForFunction(name => G._pendingEvent?.ctx.genName === name, name);
      assert.match(await page.locator('#eventModalBody').innerText(), new RegExp(name));
      await choice(page, 0).click();
      const acknowledged = await state(page);
      assert.deepEqual(acknowledged.cities, cold.cities);
      assert.equal(acknowledged.penalties, count);
      assert.equal(acknowledged.confirmations, index + 1);
    }
    if (mixed) {
      await page.waitForFunction(() => G._pendingEvent?.def.id === '_promise_reminder');
      await choice(page, 0).click();
    }
    await page.evaluate(() => resolveEventChoice(0));
    const finished = await state(page);
    assert.deepEqual(finished, { ...cold, active: null, queue: [], text: null, confirmations: count });
    await saveSlot(page, 4);
    page = await reopenSlot(page, 4);
    assert.deepEqual(await state(page), finished, '已确认通知不会重新出现');
    await page.evaluate(() => { Math.random = () => 0.95; });
    await page.locator('#btnTurn').click();
    await page.waitForFunction(turn => G.turn > turn, finished.turn);

    if (!mixed) {
      page = await reopenSlot(page, 3);
      assert.deepEqual(await state(page), { ...cold, active: null, text: null }, '缺少明确城市时不补造通知');
      page = await reopenSlot(page, 5);
      assert.deepEqual(await state(page), { ...cold, active: null, text: null }, '重名城市旧档不补造通知');
      await page.evaluate(() => { Math.random = () => 0.95; });
      await page.locator('#btnTurn').click();
      await page.waitForFunction(turn => G.turn > turn, cold.turn);
    }
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const mixed of [false, true]) {
    try { await run(mixed); }
    catch (error) { console.error(error); process.exitCode = 1; }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
