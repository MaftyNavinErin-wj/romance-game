'use strict';
// Acceptance replay on the uninstrumented game. Seed coincident decisions, then use the UI.
const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');
const { saveSlot, reopenSlot } = require('../tests/visual_common');

const run = battleCase('r64-popup-chain', async page => {
  await page.evaluate(() => {
    G.turn = 9;
    G._pendingEnvoyIntel = [{ targetFid: 'shu', turn: 9 }];
    rollEventsV2 = () => {};
    _playBattleCollisionAnim = async () => {};
    const propose = _generateCourtProposals;
    _generateCourtProposals = faction => {
      if (faction !== 'wei') return propose(faction);
      const random = Math.random, shuffle = _shuffleFY;
      const draws = [.99, .99, .60, 0];
      Math.random = () => draws.shift() ?? random();
      _shuffleFY = entries => entries.slice();
      try { return propose(faction); }
      finally { _shuffleFY = shuffle; Math.random = random; }
    };
    runAI = async () => {
      const { enemy } = battleAudit;
      Math.random = () => .5;
      enemy._aiRole = 'attack';
      if (!aiInitiateBattle(enemy)) throw Error('no attack');
      _pendingPeaceOffer = { from: 'wu', to: 'wei' };
    };
  });
  const dialog = () => page.evaluate(() => [
    'battleConfirmModal', 'battleModal', 'genericModal', 'courtModal', '_envoyModal', 'prisonerModal'
  ].filter(id => document.getElementById(id)?.getClientRects().length));
  const only = async id => {
    await page.locator('#' + id).waitFor({ timeout: 10000 });
    assert.deepEqual(await dialog(), [id]);
  };
  await page.locator('#btnTurn').click();
  await only('battleConfirmModal');
  await page.waitForTimeout(920);
  await only('battleConfirmModal');
  await page.locator('#bcBtnFight').click();
  await only('battleModal');
  // A prior conquest also awaits disposition. Do not turn this field report into a siege.
  await page.evaluate(() => { G._pendingSiegeAftermath = ['xuchang']; });
  await page.locator('#battleModal button[onclick="closeBattleModal()"]').click();
  await only('genericModal');
  await saveSlot(page, 2);
  page = await reopenSlot(page, 2);
  await only('genericModal');
  await page.locator('#genericModal button[onclick*="pacify"]').click();
  await only('genericModal');
  await page.locator('#genericModal').getByText('拒绝，继续征战').click();
  await only('courtModal');
  const cards = page.locator('#courtModal .court-card');
  await cards.filter({hasText:'军防工程'}).click();
  await cards.filter({hasText:'充员令'}).click();
  await page.locator('#_courtBtnOk').click();
  assert.deepEqual(await dialog(), []);
  assert.deepEqual(await page.evaluate(() => {
    runAI = async () => {};
    rollEventsV2 = () => {};
    return [G.turn, G._pendingSiegeAftermath, !!_activePeaceOffer, !!_activeCourtCouncil,
      G._pendingEnvoyIntel.map(e => e.targetFid)];
  }), [10, null, false, false, ['shu']]);
  await page.locator('#btnTurn').click();
  await only('_envoyModal');
  await page.locator('#_envoyModal').getByRole('button', {name:'知悉'}).click();
  assert.deepEqual(await page.evaluate(() => [G.turn, G._pendingEnvoyIntel.length,
    G.logs.filter(e => e.msg.includes('的使者归来')).length]), [11, 0, 1]);
});
run().catch(e => { console.error(e); process.exitCode = 1; });
