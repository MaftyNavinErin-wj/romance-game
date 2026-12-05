'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function checkNegativeRelations(page) {
  const result = await page.evaluate(async () => {
    function start() {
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

async function main() {
  const { browser, page } = await launchGame('diplomacy_regression');
  try {
    await checkNegativeRelations(page);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });