'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r31-events-court', launch, () => {
    const { assert, click, init, isolate } = eventAudit;
    const relate = (a, b, status, rel) => {
      Object.assign(G.diplo[a + '-' + b], { status, rel });
      Object.assign(G.diplo[b + '-' + a], { status, rel });
    };

    // Recent betrayal and renewed war add their penalties to the ordinary cost of cutting down an envoy.
    for (const [sinceBreak, sincePeace, expectedReputation, betrayal] of [
      [7, 4, 88, false], [6, 4, 68, true], [7, 3, 73, false],
    ]) {
      init('shu');
      isolate('envoy_visit');
      G.turn = 40;
      G.reputation.shu = 100;
      relate('shu', 'wei', 'enemy', -20);
      relate('shu', 'wu', 'neutral', 29);
      rollEventsV2();
      assert(G._pendingEvent, null, 'goodwill below envoy threshold');
      relate('shu', 'wu', 'neutral', 30);
      const outbound = G.diplo['shu-wu'];
      const inbound = G.diplo['wu-shu'];
      outbound._brokenAllyTurn = G.turn - sinceBreak;
      outbound._peaceTurn = G.turn - sincePeace;
      const squad = G.units.find(unit => unit.fac === 'shu').squads[0];
      squad.morale = 97;
      rollEventsV2();
      assert(G._pendingEvent?.ctx.targetFid, 'wu', 'envoy at inclusive goodwill threshold');
      click(2);
      assert([outbound.status, inbound.status, outbound._warDeclaredTurn, inbound._warDeclaredTurn,
        Boolean(outbound._betrayal), Boolean(inbound._betrayal), outbound.rel, inbound.rel, squad.morale,
        G.reputation.shu, G._diploCD_shu_wu, G._diploCD_wu_shu, G._eventCooldown.envoy_visit],
      ['enemy', 'enemy', 40, 40, betrayal, betrayal, -30, -30, 100,
        expectedReputation, 15, 15, 12], 'envoy choice settles both directions with history thresholds');
    }

    for (const gold of [199, 200]) {
      init();
      isolate('distant_alliance');
      relate('wei', 'shu', 'enemy', 20);
      relate('wei', 'wu', 'neutral', 45);
      relate('wu', 'shu', 'neutral', 20);
      const stock = G.factions.wei.res;
      stock.gold = gold;
      _fastForward = true;
      rollEventsV2();
      assert(G._eventCooldown.distant_alliance, undefined, 'exactly 20 goodwill blocks distant approach');
      relate('wu', 'shu', 'neutral', 19);
      rollEventsV2();
      assert([stock.gold, G.diplo['wu-shu'].rel, G._threatBonus?.wu?.shu ?? 0,
        G._eventCooldown.distant_alliance, G._pendingEvent],
      gold === 200 ? [0, -11, 50, 18, null] : [199, 19, 0, 18, null],
      'fast-forward settles affordable approach or waits without spending');
    }

    // A rival's one-time recommendation settles silently and initializes a missing legacy ledger.
    for (const [mandate, expectedMandate, expectedReputation, hanChange, warlordChange] of [
      [34, 31, 60, 2, -2], [35, 50, 55, -4, 3],
    ]) {
      init('shu');
      isolate('quanjin_biao');
      G.factions.wei._eliminated = false;
      G.factions.shu._eliminated = true;
      G.emperor.holder = 'wei';
      G.reputation.wei = 60;
      G.genFactionMod = {};
      delete G._eventFired;
      const han = G.generals.wei.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.politics === 'uniHan');
      const warlord = G.generals.wei.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.politics === 'warlord');
      assert(Boolean(han && warlord), true, 'Wei has both kinds of court official');
      G.factions.wei.ethos.mandate = 19;
      rollEventsV2();
      assert(G._eventCooldown.quanjin_biao, undefined, 'recommendation requires mandate at least 20');
      G.factions.wei.ethos.mandate = mandate;
      rollEventsV2();
      const outcome = () => [G.factions.wei.ethos.mandate, G.reputation.wei, G.genFactionMod[han.name],
        G.genFactionMod[warlord.name], G._eventFired?.quanjin_biao, G._pendingEvent];
      const expected = [expectedMandate, expectedReputation, hanChange, warlordChange, G.turn, null];
      assert(outcome(), expected, 'AI mandate threshold controls choice and records one-time settlement');
      delete G._eventCooldown.quanjin_biao;
      delete G._eventCatCooldown.story;
      rollEventsV2();
      assert(outcome(), expected, 'recommendation stays consumed after cooldowns expire');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
