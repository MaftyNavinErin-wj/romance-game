'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function checkNegativeRelations(page) {
  const result = await page.evaluate(async () => {
    function start() {
      document.getElementById('titleScreen')?.remove();
      startAs('dongzhuo', '190');
      if (document.getElementById('tutOverlay')) closeTutorial();
    }

    const targets = ['yuanshu', 'yuanshao', 'sunjian'];
    const readRelations = () => targets.map(target => [
      G.diplo['dongzhuo-' + target].rel, G.diplo[target + '-dongzhuo'].rel,
      G.diplo['dongzhuo-' + target].status, G.diplo[target + '-dongzhuo'].status,
    ]);
    start();
    const before = readRelations();
    await nextTurn();
    const after = readRelations();

    start();
    const gold = G.factions.dongzhuo.res.gold;
    const random = Math.random;
    Math.random = () => 0.999;
    try {
      diploArmistice('yuanshu');
    } finally {
      Math.random = random;
    }
    const refused = readRelations()[0];
    const cost = gold - G.factions.dongzhuo.res.gold;
    addDiplo('dongzhuo', 'yuanshu', -99);
    const lowerBound = readRelations()[0];
    addDiplo('dongzhuo', 'yuanshu', 999);
    const upperBound = readRelations()[0];
    return { before, after, refused, cost, lowerBound, upperBound };
  });

  console.log('#50 190 董卓首旬、求和失败及友好度上下限', result);
  assert.deepEqual(result.before.map(pair => pair[0]), [-75, -80, -78]);
  for (const [index, pair] of result.after.entries()) {
    assert.ok(pair[0] < result.before[index][0], '敌对关系应衰减');
    assert.ok(pair[0] >= result.before[index][0] - 0.3, '应保留原有负值');
    assert.deepEqual(pair, [pair[0], pair[0], 'enemy', 'enemy']);
  }
  assert.deepEqual(result.refused, [-72, -72, 'enemy', 'enemy']);
  assert.equal(result.cost, 300);
  assert.deepEqual(result.lowerBound, [-100, -100, 'enemy', 'enemy']);
  assert.deepEqual(result.upperBound, [100, 100, 'enemy', 'enemy']);
}

async function checkPeacePreview(page) {
  const scenarios = [
    { withOffice: true, accept: true },
    { withOffice: false, accept: true },
    { withOffice: true, accept: false },
  ];
  for (const scenario of scenarios) {
    await page.evaluate(({ withOffice }) => {
      startAs('wei', '214');
      if (document.getElementById('tutOverlay')) closeTutorial();
      if (!withOffice) dismissGenPost('诸葛瑾', 'wu', true);
      showDiploSueForPeace({ from: 'wu', to: 'wei' });
    }, scenario);

    const modal = page.locator('#genericModal');
    const advertised = Number((await modal.innerText()).match(/友好度重置为(\d+)/)[1]);
    const snapshot = () => page.evaluate(() => ({
      relations: ['wei-wu', 'wu-wei'].map(key => [G.diplo[key].status, G.diplo[key].rel]),
      cooldowns: [G._diploCD_wei_wu, G._diploCD_wu_wei],
      gold: G.factions.wu.res.gold,
    }));
    const before = await snapshot();
    await modal.getByRole('button', { name: scenario.accept ? '接受停战' : '拒绝，继续征战' }).click();
    const after = await snapshot();

    console.log('#52 214 魏响应吴使者', { ...scenario, advertised, before, after });
    const expected = scenario.withOffice ? 45 : 40;
    assert.equal(advertised, expected);
    if (scenario.accept) {
      assert.deepEqual(after.relations, [['neutral', expected], ['neutral', expected]]);
      assert.deepEqual(after.cooldowns, [15, 15]);
      assert.equal(after.gold, before.gold);
    } else {
      assert.deepEqual(after.relations, before.relations.map(([status, relation]) => [status, relation - 5]));
      assert.deepEqual(after.cooldowns, before.cooldowns);
      assert.equal(after.gold, before.gold + 700);
    }
  }
}

async function main() {
  const { browser, page } = await launchGame('diplomacy_regression');
  try {
    await checkNegativeRelations(page);
    await checkPeacePreview(page);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });