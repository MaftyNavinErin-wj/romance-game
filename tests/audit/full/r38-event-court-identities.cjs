'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r38-event-court-identities', launch, () => {
    const { assert, click, init, isolate } = eventAudit;

    for (const [id, option, first, expected] of [
      ['quanjin_biao', 0, 'uniHan', [50, 55, -4, 3]],
      ['quanjin_biao', 1, 'warlord', [32, 60, 2, -2]],
      ['return_emperor', 0, 'uniHan', [25, 65, 4, -3]],
    ]) {
      init();
      isolate(id);
      G.turn = 24;
      const ruler = G.generals.wei.find(g => g.role === 'ruler');
      const han = G.generals.wei.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.politics === 'uniHan');
      const warlord = G.generals.wei.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.politics === 'warlord');
      G.generals.wei = first === 'uniHan' ? [ruler, han, warlord] : [ruler, warlord, han];
      G.emperor.holder = 'wei';
      G.reputation.wei = 60;
      G.factions.wei.ethos.mandate = 35;
      if (id === 'return_emperor') {
        G.emperor.holder = 'shu';
        rollEventsV2();
        assert(G._pendingEvent, null, 'the return petition requires possession of the emperor');
        G.emperor.holder = 'wei';
      } else {
        setFactionIdentity('wei', 'type', 'emperor');
        rollEventsV2();
        assert(G._pendingEvent, null, 'already-enthroned rulers receive no recommendation to enthrone');
      }
      setFactionIdentity('wei', 'type', 'emperor_holder');
      rollEventsV2();
      assert([G._pendingEvent?.def.id, G._pendingEvent?.ctx.genName],
        [id, id === 'return_emperor' ? han.name : warlord.name], 'the correct political camp issues the offer');
      delete G.genFactionMod;
      click(option);
      assert([G.factions.wei.ethos.mandate, G.reputation.wei, G.genFactionMod[han.name],
        G.genFactionMod[warlord.name]], expected, 'either political camp may initialize a missing ledger');
      assert([getFactionIdentity('wei').type, G.emperor.holder, G.genFactionMod[ruler.name], G._eventFired?.[id]],
        ['emperor_holder', 'wei', undefined, id === 'quanjin_biao' ? 24 : undefined],
        'the memorial settles politics and reputation separately from imperial identity');
    }

    for (const option of [0, 1]) {
      init('shu');
      isolate('gen_referral');
      G.turn = (218 - G.startYear) * 36 + 1;
      const pool = getAllWildGenDefs().filter(g => (g.minTurn || 1) <= G.turn &&
        !getAllRecruitedNames().has(g.name));
      const relationTypes = ['义兄弟', '义友', '同乡', '同窗', '挚友', '同僚', '同谋'];
      const relation = g => getGenMeta(g.name).relations?.find(r => relationTypes.includes(r.type) &&
        G.generals.shu.some(own => own.name === r.name));
      const candidate = pool.find(g => relation(g));
      assert(Boolean(candidate), true, 'the historical pool contains an actual referral');
      const noRelations = pool.find(g => g !== candidate && !relation(g));
      const meta = getGenMeta(noRelations.name);
      const savedRelations = meta.relations;
      const referrer = relation(candidate).name;
      for (const officer of G.generals.shu) G.genLoyalty[officer.name] = G.loyaltyAccum[officer.name] = 69;
      G.genLoyalty[referrer] = G.loyaltyAccum[referrer] = 70;
      delete meta.relations;
      try {
        G.wildPool = [noRelations.name];
        rollEventsV2();
        assert(G._pendingEvent, null, 'a candidate with no relationship metadata cannot open a referral');
        G.wildPool.push(candidate.name);
        rollEventsV2();
      } finally {
        if (savedRelations !== undefined) meta.relations = savedRelations;
      }
      assert([G._pendingEvent?.ctx.wildName, G._pendingEvent?.ctx.referrerName], [candidate.name, referrer],
        'the metadata gap is skipped without blocking the next valid candidate');
      const originalLoyalty = G.genLoyalty[candidate.name];
      click(option);
      const member = G.generals.shu.find(g => g.name === candidate.name);
      assert([G.wildPool.includes(noRelations.name), G.wildPool.includes(candidate.name), Boolean(member),
        G.genJoinSource[candidate.name], G.genLoyalty[candidate.name], G.genLoyalty[referrer]],
      option === 0 ? [true, false, true, 'referral', 56, 73] : [true, true, false, undefined, originalLoyalty, 62],
      'only acceptance moves the historical candidate from the wild pool into the faction');
      if (member) assert([GEN_MAP[candidate.name] === member, G.genOrigFac[candidate.name], G.genJoinTurn[candidate.name]],
        [true, 'shu', G.turn], 'the accepted candidate becomes the live roster identity');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
