'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('./visual_common');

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
  const match = remaining?.match(/剩余 (\d+) 旬（(\d+)%）/);
  return match ? { left: Number(match[1]), percent: Number(match[2]) } : null;
}

async function startWei(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('214')"]`).click();
  await page.locator(`[onclick="startAs('wei','214')"]`).click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
  await page.locator(".tab[onclick*='tech']").click();
}

async function runResearch(host, attribute, alternateHost, expectedTurns) {
  const { browser, page: first } = await launchGame('research_host_duration');
  let page = first;
  try {
    await startWei(page);
    const before = await readResearch(page);
    assert.equal(before.turn, 1);
    const card = page.locator(`[onclick="openTechResearchPicker('econ1')"]`);
    assert.match(await card.innerText(), /基础工期 6 旬/);
    await card.click();
    await page.locator('#genericModal [onclick="closeModal()"]').click();
    assert.deepEqual(await readResearch(page), before, '退出选人窗不扣费、不开始研究');
    await card.click();
    const option = page.locator(`[onclick="confirmTechResearch('econ1','${host}')"]`);
    const candidate = await option.innerText();
    assert.match(candidate, new RegExp(`智力${attribute}\\b`));
    assert.match(candidate, new RegExp(`工期 ${expectedTurns} 旬`));

    const initialExp = await page.evaluate(name => G.genStatExp[name]?.int || 0, host);
    await option.click();
    const [notice] = await page.locator('.notif').filter({ hasText: /^开始研究/ }).allTextContents();
    const announced = notice?.match(/(\d+)\s*旬/);
    const start = await readResearch(page);
    assert.equal(start.current?.techId, 'econ1');
    assert.equal(start.current.genName, host);
    assert.equal(start.current.turnsTotal, expectedTurns);
    assert.equal(start.current.turnsLeft, expectedTurns);
    assert.match(await page.locator('#elog').innerText(), new RegExp(`开始研究农桑初兴（${host}主持，${expectedTurns}旬）`));
    const initialRemaining = await readRemaining(page);
    const paid = Object.fromEntries(Object.keys(start.cost).map(resource =>
      [resource, before.balance[resource] - start.balance[resource]]));

    // The current start path rejects an attempt to replace a host while research is active.
    const acceptedReplacement = await page.evaluate(name => startTechResearch('wei', 'econ1', name), alternateHost);
    const afterReplacement = await readResearch(page);
    const replacementCharge = Object.fromEntries(Object.keys(start.cost).map(resource =>
      [resource, start.balance[resource] - afterReplacement.balance[resource]]));

    const steps = [];
    for (let elapsed = 1; elapsed <= expectedTurns; elapsed++) {
      const completionLog = await page.evaluate(async hostName => {
        const originalLog = log;
        let logged = false;
        log = (message, type) => {
          if (message.includes(`农桑初兴研究完成！（${hostName}主持）`)) logged = true;
          originalLog(message, type);
        };
        try {
          await fastForwardTurns(1);
          return logged;
        } finally {
          log = originalLog;
        }
      }, host);
      const turnState = await readResearch(page);
      const { turn, current, done } = turnState;
      if (elapsed === 1 && expectedTurns === 5) {
        await saveSlot(page, 1);
        page = await reopenSlot(page, 1);
        await page.locator(".tab[onclick*='tech']").click();
        assert.deepEqual(await readResearch(page), turnState, '缩短后的总工期和剩余工期应随存档保留');
      }
      steps.push({ turn, done, completionLog, remaining: await readRemaining(page), left: current?.turnsLeft ?? null });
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
    assert.deepEqual(initialRemaining, { left: expectedTurns, percent: 0 }, `${host}应以实际工期开始倒计时`);
    assert.equal(result.announced, expectedTurns, `${host}的开工提示应与实际工期一致`);

    for (const [index, step] of steps.entries()) {
      const elapsed = index + 1;
      const expectedRemaining = expectedTurns - elapsed;
      assert.equal(step.turn, start.turn + elapsed, '每次推进应完成一旬');
      assert.equal(step.done, expectedRemaining === 0, `${host}应在剩余归零时完工`);
      assert.equal(step.completionLog, step.done, `${host}的完成日志应在完工当旬出现`);
      const expectedActiveRemaining = expectedRemaining > 0 ? expectedRemaining : null;
      assert.deepEqual(step.remaining, expectedRemaining > 0 ? {
        left: expectedRemaining, percent: Math.round(elapsed / expectedTurns * 100),
      } : null, `${host}的界面进度应按实际工期逐旬更新`);
      assert.equal(step.left, expectedActiveRemaining, `${host}的研究状态应与界面一致`);
    }

    const finish = steps.at(-1);
    assert.equal(finish.done, true, `${host}的研究应当如期完成`);
    assert.equal(await page.evaluate(name => G.genStatExp[name]?.int || 0, host), initialExp + 5);
    return { elapsed: finish.turn - start.turn, paid };
  } finally {
    await browser.close();
  }
}

async function checkAIAndLegacySave() {
  const { browser, page: first } = await launchGame('research_host_duration');
  let page = first;
  try {
    await startWei(page);
    const results = await page.evaluate(() => {
      const fid = 'wei';
      const { _tech, res } = G.factions[fid];
      const highInt = G.generals[fid].find(g => g.name === '贾诩');
      const highCom = G.generals[fid].find(g => g.name === '牛金');
      Object.assign(highInt, { int: 80, com: 79 });
      Object.assign(highCom, { int: 79, com: 80 });
      G.generals[fid] = [highCom, highInt];
      _tech.researched = new Set(Object.keys(TECH_TREE).filter(id => id !== 'econ1'));
      aiDoTechResearch(fid);
      const ruleAI = _tech.current;

      _tech.researched = new Set();
      Object.assign(res, { gold: 2000, iron: 1000 });
      const command = gen => {
        _tech.current = null;
        const stats = executeClaudeActions(fid, [{ type: 'research', tech: 'mil1', general: gen.name }]);
        return { executed: stats.executed, current: _tech.current };
      };
      const com79 = command(highInt);
      const com80 = command(highCom);
      return { ruleAI, com79, com80 };
    });
    assert.deepEqual(results.ruleAI, { techId: 'econ1', genName: '贾诩', turnsLeft: 5, turnsTotal: 5 });
    for (const [result, genName, turns] of [[results.com79, '贾诩', 6], [results.com80, '牛金', 5]]) {
      assert.deepEqual(result, { executed: 1, current: { techId: 'mil1', genName, turnsLeft: turns, turnsTotal: turns } });
    }

    // 构造旧版高属性主持人已经进行到第 2/6 旬的存档。
    const legacy = { techId: 'econ1', genName: '贾诩', turnsLeft: 4, turnsTotal: 6 };
    await page.evaluate(current => { G.factions.wei._tech.current = current; }, legacy);
    await saveSlot(page, 2);
    page = await reopenSlot(page, 2);
    await page.locator(".tab[onclick*='tech']").click();
    assert.deepEqual((await readResearch(page)).current, legacy);
    assert.deepEqual(await readRemaining(page), { left: 4, percent: 33 });
    await page.evaluate(() => fastForwardTurns(3));
    assert.equal((await readResearch(page)).current?.turnsLeft, 1);
    await page.evaluate(() => fastForwardTurns(1));
    assert.equal((await readResearch(page)).done, true);
  } finally {
    await browser.close();
  }
}

async function main() {
  const high = await runResearch('贾诩', 100, '牛金', 5);
  const low = await runResearch('牛金', 45, '贾诩', 6);
  assert.deepEqual(high.paid, low.paid, '同一科技的费用不随主持人改变');
  assert.ok(high.elapsed < low.elapsed, `同为econ1，贾诩实耗${high.elapsed}旬，应早于牛金的${low.elapsed}旬`);
  await checkAIAndLegacySave();
}

main().catch(error => { console.error(error); process.exitCode = 1; });
