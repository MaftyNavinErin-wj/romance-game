'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function setup(page) {
  await page.reload();
  await start214ShuDirect(page);
  await page.evaluate(() => {
    G.turn = 20;
    G.selFac = 'shu';
    G.wildPool = [];
    for (const fid of ['shu', 'wu']) {
      G.factions[fid].res.gold = 30000;
      G.factions[fid]._aiBudget = { military: 20000 };
    }
    G.recruitableGens = {};
    G.genLoyalty['张辽'] = 30;
    G.genJoinTurn['张辽'] = 1;
    checkLoyaltyThresholds();
    const panel = document.createElement('div');
    panel.id = 'poachAudit';
    document.body.appendChild(panel);
    renderGenTab(panel);
  });
}

const buttons = page => page.locator('#poachAudit button[onclick^="poachGen("]');
const targetButton = page => buttons(page).filter({ hasText: /挖角/ })
  .and(page.locator('[onclick="poachGen(\'张辽\')"]'));

function state(page, name = '张辽') {
  return page.evaluate(name => ({
    holders: Object.keys(G.generals).filter(fid => hasFacGen(fid, name)),
    gold: [G.factions.shu.res.gold, G.factions.wu.res.gold],
    listed: !!G.recruitableGens[name],
    cooldown: G._poachCooldown?.[name] ?? null,
  }), name);
}

async function checkNormal(page, entry, success) {
  await setup(page);
  const before = await state(page);
  await page.evaluate(success => { Math.random = () => success ? 0 : 0.99; }, success);
  assert.equal(await targetButton(page).count(), 1);
  assert.ok(await page.evaluate(() => getGameState('wu').poach.includes('张辽')));
  if (entry === 'player') await targetButton(page).click();
  else if (entry === 'classic') await page.evaluate(() => aiDoRecruitTalent('wu'));
  else assert.equal(await page.evaluate(() => _execPoach('wu', { general: '张辽' })), true);
  const after = await state(page);
  const buyer = entry === 'player' ? 'shu' : 'wu';
  const goldIndex = buyer === 'shu' ? 0 : 1;
  assert.ok(after.gold[goldIndex] < before.gold[goldIndex]);
  assert.equal(after.gold[1 - goldIndex], before.gold[1 - goldIndex]);
  assert.deepEqual(after.holders, [success ? buyer : 'wei']);
  assert.equal(after.listed, !success);
  if (entry === 'player') assert.equal(after.cooldown, 20);
}

async function checkExpired(page, kind) {
  await setup(page);
  const expiry = await page.evaluate(kind => {
    let name = '张辽';
    if (kind === 'surrender') surrenderGen(name, 'wu');
    else if (kind === 'death') killGen(name, null, { trigger: 'natural_age' });
    else {
      for (const g of G.generals.wei) G.recruitableGens[g.name] = { fid: 'wei', since: G.turn };
      killGen('曹操', null, { trigger: 'natural_age' });
      name = getFactionRuler('wei');
      G.recruitableGens = G.recruitableGens[name] ? { [name]: G.recruitableGens[name] } : {};
    }
    const cleared = !G.recruitableGens[name];
    // Simulate a stale record from an earlier save, including low loyalty to isolate identity checks.
    G.genLoyalty[name] = 30;
    G.recruitableGens[name] = { fid: 'wei', since: G.turn - 1 };
    renderGenTab(document.getElementById('poachAudit'));
    Math.random = () => 0;
    return { name, cleared, offered: getGameState('shu').poach?.includes(name) ?? false };
  }, kind);
  assert.equal(expiry.cleared, true);
  assert.equal(expiry.offered, false);
  assert.equal(await page.locator(`#poachAudit button[onclick="poachGen('${expiry.name}')"]`).count(), 0);
  const before = await state(page, expiry.name);
  assert.deepEqual(before.holders, kind === 'surrender' ? ['wu'] : kind === 'death' ? [] : ['wei']);
  const executed = await page.evaluate(name => {
    poachGen(name);
    aiDoRecruitTalent('shu');
    _aiDoPoach(name, 'shu', 'wei', 3000);
    return _execPoach('shu', { general: name });
  }, expiry.name);
  assert.equal(executed, false);
  assert.deepEqual(await state(page, expiry.name), before);

  if (kind === 'surrender') {
    // Even a record pointing to the correct new faction cannot bypass protection.
    await page.evaluate(name => {
      G.recruitableGens[name].fid = 'wu';
      poachGen(name);
      aiDoRecruitTalent('shu');
    }, expiry.name);
    assert.deepEqual(await state(page, expiry.name), before);
  }
  await page.evaluate(() => checkLoyaltyThresholds());
  assert.equal((await state(page, expiry.name)).listed, false);
}

async function run() {
  const { browser, page, consoleCollector } = await launchGame('r8-poach', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    for (const entry of ['player', 'classic', 'claude']) {
      await checkNormal(page, entry, true);
      await checkNormal(page, entry, false);
    }
    for (const kind of ['surrender', 'death', 'succession']) await checkExpired(page, kind);
    consoleCollector.assertClean();
    console.log('PASS r8 poach player, classic AI and Claude AI eligibility');
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
