'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = async launch => {
  for (const mode of ['fight', 'retreat']) {
    await battleCase('r58-battle-' + mode, async page => {
      await page.evaluate(mode => {
        const { player, enemy } = window.battleAudit;
        G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(e => [e.id, 50]));
        _playBattleCollisionAnim = async () => {};
        runAI = async () => {
          Math.random = () => mode === 'retreat' ? .01 : .5;
          if (mode === 'retreat') player.squads[0].troops = 100;
          enemy._aiRole = 'attack';
          if (!aiInitiateBattle(enemy)) throw Error('missing attack');
          _pendingPeaceOffer = { from: 'wu', to: player.fac };
          if (mode === 'retreat') {
            _pendingVassalOffer = { vassal: 'shu', suzerain: player.fac, type: 'aiSubmit' };
          }
        };
        window.currentDialogs = () => [!!_currentBattleConfirm, !!_currentBattleReport,
          _pendingPeaceOffer?.from ?? null, _activePeaceOffer?.from ?? null,
          document.getElementById('genericModal').dataset.peaceOffer ?? null,
          !!_activeVassalOffer];
      }, mode);
      await page.locator('#btnTurn').click();
      await page.locator('#battleConfirmModal').waitFor();
      await page.waitForTimeout(820);
      const read = () => page.evaluate(() => currentDialogs());
      assert.deepEqual(await read(), [true, false, 'wu', null, null, false]);
      if (mode === 'fight') {
        await page.locator('#bcBtnFight').click();
        const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
        await close.waitFor();
        await page.waitForTimeout(620);
        assert.deepEqual(await read(), [false, true, 'wu', null, null, false]);
        await close.click();
      } else await page.locator('#bcBtnRetreat').click();
      const offer = page.locator('#genericModal').getByText('拒绝，继续征战');
      await offer.waitFor({timeout: 4000});
      assert.deepEqual((await read()).slice(0, 4), [false, false, null, 'wu']);
      await offer.click();
      if (mode === 'retreat') {
        const next = page.locator('#genericModal[data-vassal-offer]');
        await next.waitFor({timeout: 3000});
        assert.equal((await read())[5], true);
        await next.getByText(/拒绝/).last().click();
      }
      assert.deepEqual(await read(), [false, false, null, null, null, false]);
    })(launch);
  }
};
module.exports = { run };
if (require.main === module) run().catch(e => { console.error(e); process.exitCode = 1; });
