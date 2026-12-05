'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

// 491c129 基线：214 魏两局均在第 1 旬开工，预告 6 旬，在第 7 旬完工。
async function readResearch(page) {
  return page.evaluate(() => {
    const { _tech, res } = G.factions.wei;
    const cost = TECH_TREE.econ1.cost;
    return {
      turn: G.turn,
      current: _tech.current,
      done: _tech.researched.has('econ1'),
      cost,
      balance: Object.fromEntries(Object.keys(cost).map(resource => [resource, res[resource]])),
    };
  });
}

async function readRemaining(page) {
  const [remaining] = await page.locator('#rightContent').getByText(/^剩余 \d+ 旬（/).allTextContents();
  const match = remaining?.match(/剩余 (\d+) 旬/);
  return match ? Number(match[1]) : null;
}

async function runResearch(host, attribute, alternateHost) {
  const { browser, page } = await launchGame('research_host_duration');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator(`[onclick="onScenarioSelect('214')"]`).click();
    await page.locator(`[onclick="startAs('wei','214')"]`).click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    await page.locator(".tab[onclick*='tech']").click();
    await page.locator(`[onclick="openTechResearchPicker('econ1')"]`).click();
    const option = page.locator(`[onclick="confirmTechResearch('econ1','${host}')"]`);
    const candidate = await option.innerText();
    assert.match(candidate, new RegExp(`智力${attribute}\\b`));

    const before = await readResearch(page);
    await option.click();
    const [notice] = await page.locator('.notif').filter({ hasText: /^开始研究/ }).allTextContents();
    const announced = notice?.match(/(\d+)\s*旬/);
    const start = await readResearch(page);
    assert.equal(start.current?.techId, 'econ1');
    assert.equal(start.current.genName, host);
    assert.ok(Number.isInteger(start.current.turnsLeft) && start.current.turnsLeft > 0);
    const initialRemaining = await readRemaining(page);
    const paid = Object.fromEntries(Object.keys(start.cost).map(resource =>
      [resource, before.balance[resource] - start.balance[resource]]));

    // The current start path rejects an attempt to replace a host while research is active.
    const acceptedReplacement = await page.evaluate(name => startTechResearch('wei', 'econ1', name), alternateHost);
    const afterReplacement = await readResearch(page);
    const replacementCharge = Object.fromEntries(Object.keys(start.cost).map(resource =>
      [resource, start.balance[resource] - afterReplacement.balance[resource]]));

    const steps = [];
    for (let elapsed = 1; elapsed <= start.current.turnsLeft; elapsed++) {
      await page.evaluate(() => fastForwardTurns(1));
      const { turn, current, done } = await readResearch(page);
      steps.push({ turn, done, remaining: await readRemaining(page), left: current?.turnsLeft ?? null });
      if (done) break;
    }

    const result = {
      host, attribute, startTurn: start.turn, announced: announced ? Number(announced[1]) : null,
      initialRemaining, paid, acceptedReplacement, replacementCharge, steps,
    };
    console.log(JSON.stringify(result));

    assert.deepEqual(paid, start.cost, `${host}应实扣该科技的标价资源`);
    assert.equal(acceptedReplacement, false, `研究期间改用${alternateHost}重新启动应被拒绝`);
    assert.deepEqual(afterReplacement, start, '尝试换人后研究状态和资源余额应保持一致');
    assert.equal(initialRemaining, start.current.turnsLeft, `${host}的剩余旬数应与实际工期一致`);
    assert.equal(result.announced, initialRemaining, `${host}的开工提示应与剩余旬数一致`);

    for (const [index, step] of steps.entries()) {
      const elapsed = index + 1;
      const expectedRemaining = initialRemaining - elapsed;
      assert.equal(step.turn, start.turn + elapsed, '每次推进应完成一旬');
      assert.equal(step.done, expectedRemaining === 0, `${host}应在剩余归零时完工`);
      const expectedActiveRemaining = expectedRemaining > 0 ? expectedRemaining : null;
      assert.equal(step.remaining, expectedActiveRemaining, `${host}的界面剩余旬数应逐旬更新`);
      assert.equal(step.left, expectedActiveRemaining, `${host}的研究状态应与界面一致`);
    }

    const finish = steps.at(-1);
    assert.equal(finish.done, true, `${host}的研究应当如期完成`);
    return { elapsed: finish.turn - start.turn, paid };
  } finally {
    await browser.close();
  }
}

async function main() {
  const high = await runResearch('贾诩', 100, '牛金');
  const low = await runResearch('牛金', 45, '贾诩');
  assert.deepEqual(high.paid, low.paid, '同一科技的费用不随主持人改变');
  assert.ok(high.elapsed < low.elapsed, `同为econ1，贾诩实耗${high.elapsed}旬，应早于牛金的${low.elapsed}旬`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
