'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

const WEI = 'wei';
const SHU = 'shu';

function action(page, call) {
  return page.locator(`button[onclick="${call}"]`);
}

async function read(page) {
  return page.evaluate(() => ({
    turn: G.turn,
    gold: G.factions.wei.res.gold,
    links: ['wei-shu', 'shu-wei'].map(key => {
      const { status, rel, suzerain, _actedThisTurn } = G.diplo[key];
      return { status, rel, suzerain: suzerain ?? null, acted: !!_actedThisTurn };
    }),
    usedVassalAction: !!G._diploActed_wei,
    independenceCooldown: G._vassalIndepCD_wei ?? 0,
    diplomacyLog: G.logs.filter(entry => entry.type === 'diplo').map(entry => entry.msg),
  }));
}

async function fixture(page, { status = 'neutral', suzerain, roll = 0, playerGold = 50000, otherGold = 50000, rel = 55 } = {}) {
  await page.evaluate(({ status, suzerain, roll, playerGold, otherGold, rel }) => {
    for (const key of ['wei-shu', 'shu-wei']) G.diplo[key] = { status, suzerain, rel };
    G.factions.wei.res.gold = playerGold;
    G.factions.shu.res.gold = otherGold;
    delete G._diploActed_wei;
    delete G._vassalIndepCD_wei;
    Math.random = () => roll;
  }, { status, suzerain, roll, playerGold, otherGold, rel });
  await page.locator('.tab[onclick="switchTab(\'dip\')"]').click();
}

async function expectActionBlocked(page, name, reason) {
  const button = page.getByRole('button', { name });
  const blocked = page.locator('.dip-tip-wrap').filter({ has: button }).first();
  assert.ok(await blocked.getByRole('button').isDisabled());
  assert.equal(await blocked.locator('.dip-tip').textContent(), reason);
  const box = await blocked.getByRole('button').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

function expectPair(state, status, rel, suzerain = null) {
  assert.deepEqual(state.links.map(edge => [edge.status, edge.rel, edge.suzerain]),
    Array(2).fill([status, rel, suzerain]));
}

async function main() {
  const { browser, page } = await launchGame('full-audit-r4-diplomacy');
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    // 推到门槛以上只为隔离按钮，成功和拒绝均由真实外交通路结算。
    const demand = action(page, "diploDemandVassal('wei', 'shu')");
    const release = action(page, "playerReleaseVassal('wei', 'shu')");
    await fixture(page, { playerGold: 80_000_000, roll: 0.9999 });
    const demandBefore = await read(page);
    await demand.click();
    const demandRejected = await read(page);
    expectPair(demandRejected, 'neutral', 40);
    assert.equal(demandRejected.gold, demandBefore.gold);
    assert.equal(demandRejected.usedVassalAction, true);
    const repeatDemandVisible = await demand.isVisible();
    if (repeatDemandVisible) await demand.click();
    else {
      await expectActionBlocked(page, /要求称臣/, '本旬已行动');
      await expectActionBlocked(page, /请求称臣/, '本旬已行动');
      await page.evaluate(() => diploDemandVassal('wei', 'shu'));
      assert.ok(await action(page, "diploGift('shu',1)").isEnabled());
    }
    assert.deepEqual(await read(page), demandRejected);

    await fixture(page, { playerGold: 80_000_000 });
    await demand.click();
    const accepted = await read(page);
    expectPair(accepted, 'vassal', 60, WEI);
    assert.equal(accepted.gold, demandBefore.gold);
    assert.equal(accepted.usedVassalAction, true);
    await release.click();
    const released = await read(page);
    expectPair(released, 'neutral', 65);
    assert.equal(released.gold, accepted.gold);
    assert.equal(await release.isVisible(), false);

    const independence = action(page, "requestVassalIndependence('shu')");
    const submit = action(page, "diploSubmitVassal('wei', 'shu')");
    await fixture(page, { otherGold: 80_000_000 });
    await submit.click();
    const submitted = await read(page);
    expectPair(submitted, 'vassal', 65, SHU);
    assert.equal(submitted.usedVassalAction, true);
    const sameTurnIndependenceVisible = await independence.isVisible();
    if (sameTurnIndependenceVisible) {
      await independence.click();
      expectPair(await read(page), 'neutral', 60);
    } else {
      await expectActionBlocked(page, /请求解除附庸/, '本旬已行动');
      await page.evaluate(() => requestVassalIndependence('shu'));
      assert.deepEqual(await read(page), submitted);
    }
    await fixture(page, { status: 'vassal', suzerain: SHU, roll: 0.9999 });
    const independenceBefore = await read(page);
    await independence.click();
    const refused = await read(page);
    expectPair(refused, 'vassal', 47, SHU);
    assert.equal(refused.gold, independenceBefore.gold);
    assert.equal(refused.independenceCooldown, independenceBefore.turn + 12);
    assert.equal(refused.usedVassalAction, true);
    await expectActionBlocked(page, /请求解除附庸/, '冷却中（12旬）');
    assert.deepEqual(await read(page), refused);

    await fixture(page, { status: 'vassal', suzerain: SHU });
    await independence.click();
    const independent = await read(page);
    expectPair(independent, 'neutral', 50);
    assert.equal(independent.gold, independenceBefore.gold);
    assert.equal(independent.independenceCooldown, independenceBefore.turn + 12);
    assert.equal(await independence.isVisible(), false);

    const armistice = action(page, "diploArmistice('shu')");
    await fixture(page, { status: 'enemy', playerGold: 1200, roll: 0.9999 });
    await armistice.click();
    const peaceRejected = await read(page);
    expectPair(peaceRejected, 'enemy', 58);
    assert.equal(peaceRejected.gold, 900);
    assert.equal(peaceRejected.links[0].acted, true);
    assert.equal(await armistice.isVisible(), false);
    const gift = action(page, "diploGift('shu',1)");
    assert.equal(await gift.isVisible(), false);
    assert.deepEqual(pageErrors, []);
    if (process.argv.includes('--verify')) {
      assert.equal(repeatDemandVisible, false, '同旬要求称臣按钮应禁用');
      assert.equal(sameTurnIndependenceVisible, false, '同旬称臣后应禁用独立申请');
    }
    console.log(JSON.stringify({ repeatDemandVisible, sameTurnIndependenceVisible, demandRejected, accepted, released, refused, independent, peaceRejected }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
