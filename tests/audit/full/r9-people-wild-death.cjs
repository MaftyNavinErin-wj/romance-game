'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot, start214ShuDirect } = require('../../visual_common');

async function begin(page) {
  await page.reload();
  await start214ShuDirect(page);
  return page.evaluate(() => {
    const name = G.wildPool[0];
    const random = Math.random;
    Math.random = () => 0;
    try {
      G.factions.shu.res.gold = 30000;
      G.factions.shu._aiBudget = { military: 15000 };
      recruitWild(name);
      return { name, recruited: hasFacGen('shu', name) };
    } finally {
      Math.random = random;
    }
  });
}

async function advance(page) {
  const turn = await page.evaluate(() => G.turn);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(turn => G.turn === turn + 1 && !document.getElementById('btnTurn').disabled, turn);
}

async function checkAbsent(page, name) {
  const state = await page.evaluate(name => {
    const random = Math.random;
    Math.random = () => 0;
    try {
      const before = {
        listed: G.wildPool.includes(name),
        recruitable: getAllWildGenDefs().some(gen => gen.name === name),
        gold: G.factions.shu.res.gold,
      };
      const oldPool = G.wildPool;
      G.wildPool = [name]; // A stale recruit panel or order must also be harmless.
      try {
        recruitWild(name);
        aiDoRecruitTalent('shu');
        const accepted = _execRecruitWild('shu', { general: name });
        return {
          ...before, accepted, spent: before.gold - G.factions.shu.res.gold,
          holders: Object.keys(G.generals).filter(fid => hasFacGen(fid, name)),
        };
      } finally {
        G.wildPool = oldPool;
      }
    } finally {
      Math.random = random;
    }
  }, name);
  assert.equal(typeof state.gold, 'number');
  assert.deepEqual(state, { listed: false, recruitable: false, gold: state.gold, accepted: false, spent: 0, holders: [] });
}

async function checkDeath(page, mode) {
  const { name, recruited } = await begin(page);
  assert.equal(recruited, true);
  if (mode === 'natural') {
    await page.evaluate(name => {
      // Exercise a legacy save with no recorded deaths through the normal tick death scheduler.
      const legacy = JSON.parse(_serializeG());
      delete legacy.deadGenerals;
      _deserializeG(JSON.stringify(legacy));
      G.genNaturalDeathTurn[name] = G.turn + 1;
      G.wildPoolTurn = G.turn - WILD_POOL_INTERVAL + 1;
    }, name);
    await advance(page);
    assert.equal(await page.evaluate(() => G.wildPoolTurn === G.turn), true);
  } else {
    await page.evaluate(name => {
      // A recruit who changed sides can subsequently be taken prisoner.
      surrenderGen(name, 'wei');
      resolvePrisoners([name], 'shu', true);
      showNextPrisonerModal();
    }, name);
    await page.locator('#prisonerModal button[onclick*="execute"]').click();
    await page.evaluate(() => refreshWildPool());
  }
  await checkAbsent(page, name);
  await saveSlot(page, 1);
  const reopened = await reopenSlot(page, 1);
  await reopened.evaluate(() => refreshWildPool());
  await checkAbsent(reopened, name);
  const fresh = await reopened.evaluate(name => {
    initGame('214');
    const eligible = !!getWildGenDef(name);
    G.wildPool = [name];
    G.factions.shu.res.gold = 30000;
    const random = Math.random;
    Math.random = () => 0;
    try {
      return { eligible, recruited: _execRecruitWild('shu', { general: name }) };
    } finally {
      Math.random = random;
    }
  }, name);
  assert.deepEqual(fresh, { eligible: true, recruited: true });
  console.log(JSON.stringify({ mode, name, absentAfterRefresh: true, absentAfterLoad: true, recruitableInNewGame: true }));
  return reopened;
}

async function checkLivingDefector(page) {
  const { name, recruited } = await begin(page);
  assert.equal(recruited, true);
  const outcome = await page.evaluate(name => {
    G.turn += 9;
    G.genLoyalty[name] = 24;
    checkLoyaltyThresholds();
    const listed = G.wildPool.includes(name);
    const defection = getWildGenDef(name);
    const random = Math.random;
    Math.random = () => 0;
    try {
      const accepted = _execRecruitWild('wei', { general: name });
      return { listed, from: defection?.defectedFrom, accepted, holds: hasFacGen('wei', name) };
    } finally {
      Math.random = random;
    }
  }, name);
  assert.deepEqual(outcome, { listed: true, from: 'shu', accepted: true, holds: true });
  console.log(JSON.stringify({ name, ...outcome }));
}

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r9-people-wild-death', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    const afterNatural = await checkDeath(page, 'natural');
    const afterExecution = await checkDeath(afterNatural, 'execution');
    await checkLivingDefector(afterExecution);
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
