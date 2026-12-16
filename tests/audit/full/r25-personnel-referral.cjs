'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r25-personnel-referral', launch, async () => {
    const { assert, click, def, init, isolate } = eventAudit;
    for (const mode of ['hired-before-click', 'definition-missing', 'join', 'decline']) {
      init('shu');
      isolate('gen_referral');
      const event = def('gen_referral');
      G.turn = (218 - G.startYear) * 36 + 1;
      Math.random = () => 0.42;
      refreshWildPool();
      const originalPool = getAllWildGenDefs().filter(g => (g.minTurn || 1) <= G.turn &&
        !getAllRecruitedNames().has(g.name)).map(g => g.name);
      for (const gen of G.generals.shu) G.genLoyalty[gen.name] = 80;
      Math.random = () => 0;
      let ctx;
      for (const name of originalPool) {
        G.wildPool = [name];
        ctx = event.condition('shu');
        if (ctx) break;
      }
      assert(Boolean(ctx), true, 'valid historical referral');
      const { wildName, referrerName } = ctx;
      G.genLoyalty[referrerName] = 80;
      const oldIntimacy = getIntimacy(referrerName, wildName);
      const before = G.generals.shu.length;
      const wild = getWildGenDef(wildName);
      delete G._wildGenDefs[wildName];
      assert(event.condition('shu'), false, 'stale referral candidate without a definition is skipped');
      G._wildGenDefs[wildName] = wild;
      rollEventsV2();
      assert(G._pendingEvent?.ctx.wildName, wildName, 'referral shown');
      if (mode === 'hired-before-click') G.wildPool = [];
      if (mode === 'definition-missing') delete G._wildGenDefs[wildName];
      if (mode === 'join' || mode === 'decline') delete G.genLoyalty[referrerName];
      delete G.loyaltyAccum;
      click(mode === 'decline' ? 1 : 0);
      const joined = mode === 'join';
      assert(G.generals.shu.length, before + Number(joined), 'stale or declined referral never duplicates roster');
      assert(G.genLoyalty[referrerName], mode === 'join' || mode === 'decline' ? undefined : 80, 'missing referrer loyalty is preserved');
      assert(getIntimacy(referrerName, wildName), joined ? Math.min(100, oldIntimacy + 15) : oldIntimacy, 'kinship changes only after hiring');
      assert(G.loyaltyAccum, undefined, 'old accumulator can be absent');
      if (joined) assert([G.genLoyalty[wildName], G.genJoinSource[wildName], G.wildPool.length], [64, 'referral', 0], 'referral creates join metadata');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
