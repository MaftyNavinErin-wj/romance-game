'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r25-diplomatic-repercussions', launch, async () => {
    const { assert, click, def, init, isolate, show } = eventAudit;
    init('shu');
    isolate('envoy_visit');
    const visit = def('envoy_visit');
    const local = 'shu';
    const target = 'wei';
    const third = 'wu';
    const forward = local + '-' + target, reverse = target + '-' + local;
    const thirdKey = local + '-' + third;
    const relation = (a, b, state, rel) => {
      G.diplo[a + '-' + b] = { status: state, rel };
      G.diplo[b + '-' + a] = { status: state, rel };
    };
    relation(local, third, 'enemy', 20);
    delete G.diplo[forward];
    assert(visit.condition(local), false, 'missing diplomatic relation skips envoy');
    relation(local, target, 'neutral', 50);
    G.diplo[reverse] = { status: 'vassal', suzerain: local, rel: 50 };
    assert(visit.condition(local), false, 'vassal envoy excluded');
    relation(local, target, 'neutral', 50);
    const ctx = visit.condition(local);
    assert(ctx?.targetFid, target, 'eligible neutral envoy');
    const res = G.factions[local].res;
    res.gold = 299;
    show(visit.id, ctx);
    click(0);
    assert([res.gold, G.diplo[forward].rel, G._pendingEvent?.def.id], [299, 50, visit.id], 'insufficient gift cash');
    res.gold = 300;
    assert(visit.aiChoose({ ...ctx, fid: local }, { diploAggro: 0.8 }), 0, 'hawk buys goodwill during another war');
    relation(local, third, 'neutral', 60);
    assert(visit.aiChoose({ ...ctx, fid: local }, { diploAggro: 0.8 }), 1, 'hawk maintains neutrality without other fronts');
    G.turn = 20;
    G.reputation[local] = 90;
    G.diplo[forward]._brokenAllyTurn = 14;
    G.diplo[forward]._peaceTurn = 17;
    const army = G.units.find(u => u.fac === local);
    army.squads[0].morale = 98;
    click(2);
    const none = CLAIM_EFFECTS.none;
    assert([G.diplo[forward].status, G.diplo[reverse].status,
      G.diplo[forward]._warDeclaredTurn, G.diplo[reverse]._warDeclaredTurn,
      G.diplo[forward]._betrayal, G.diplo[reverse]._betrayal],
      ['enemy', 'enemy', 20, 20, true, true], 'bilateral war and betrayal at time-window edges');
    assert([G.reputation[local], G.diplo[thirdKey].rel, army.squads[0].morale, G._warClaimStrength[forward], res.gold],
      [90 - 20 - 15 + none.repCost, 60 + none.thirdPartyRel, 100, 'none', 300], 'cumulative diplomacy, army and treasury');
    assert([G['_diploCD_shu_wei'], G['_diploCD_wei_shu']], [15, 15], 'bilateral diplomatic cooldown');

    init();
    isolate('distant_alliance');
    relation('wei', 'shu', 'enemy', 20);
    relation('wu', 'shu', 'neutral', 10);
    relation('wu', 'wei', 'neutral', 40);
    G.factions.wei.strategist = G.generals.wei.find(g => g.role !== 'ruler').name;
    const distant = def('distant_alliance').condition('wei');
    assert(distant?.advisorName, G.factions.wei.strategist, 'assigned strategist advises');
    G._threatBonus = { wu: { shu: 10 } };
    G.factions.wei.res.gold = 200;
    show('distant_alliance', distant);
    click(0);
    assert([G._threatBonus.wu.shu, G.diplo['wu-shu'].rel, G.diplo['shu-wu'].rel, G.factions.wei.res.gold],
      [60, -20, -20, 0], 'existing third-party threat ledger accumulates');

    for (const [index, roll, reputation, hawkChange, morale, officerLoss] of [
      [0, 0, 48, 2, 100, 0],
      [0, 0.99, 43, -2, 98, 3],
      [1, 0, undefined, 0, 98, 3],
    ]) {
      init();
      relation('wei', 'shu', 'enemy', 20);
      const event = def('propaganda_war');
      const proposal = event.condition('wei');
      const hawks = G.generals.wei.filter(g => GEN_TAGS[g.name]?.combat === 'hawk');
      assert(Boolean(proposal && hawks.length), true, 'eligible propaganda author and affected generals');
      const army = G.units.find(u => u.fac === 'wei');
      army.squads[0].morale = 98;
      G.genLoyalty[proposal.genName] = 60;
      const beforeHistory = G.genChronicle[proposal.genName]?.length ?? 0;
      show(event.id, proposal);
      Math.random = () => roll;
      delete G.reputation;
      delete G.genFactionMod;
      delete G.genFactionModLog;
      delete G.loyaltyAccum;
      click(index);
      assert([G.reputation?.wei, army.squads[0].morale, G.genLoyalty[proposal.genName]], [reputation, morale, 60 - officerLoss], 'propaganda resolves reputation, troops and author');
      assert(hawks.every(g => (G.genFactionMod?.[g.name] ?? 0) === hawkChange), true, 'hawk faction relationship applies uniformly');
      assert(hawks.every(g => (G.genFactionModLog?.[g.name]?.at(-1)?.delta ?? 0) === hawkChange), true, 'hawk ledger describes applied result');
      assert((G.genChronicle[proposal.genName]?.length ?? 0) - beforeHistory, index === 0 ? 1 : 0, 'publication records author chronicle');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
