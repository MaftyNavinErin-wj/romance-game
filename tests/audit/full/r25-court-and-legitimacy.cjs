'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r25-court-and-legitimacy', launch, async () => {
    const { assert, click, def, init, isolate, show } = eventAudit;
    for (const [id, index, mandate, expectedMandate, expectedRep, hanMod, warlordMod] of [
      ['quanjin_biao', 0, 35, 50, 40, -4, 3],
      ['quanjin_biao', 1, 34, 31, undefined, 2, -2],
      ['return_emperor', 0, 39, 29, 50, 4, -3],
      ['return_emperor', 1, 40, 43, undefined, -3, undefined],
    ]) {
      init();
      isolate(id);
      const ruler = G.generals.wei.find(g => g.role === 'ruler');
      const eligible = tag => G.generals.wei.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.politics === tag);
      const warlord = eligible('warlord');
      const han = eligible('uniHan');
      assert(Boolean(warlord && han), true, 'court has both political camps');
      G.turn = 24;
      G.emperor = { ...G.emperor, holder: 'wei' };
      setFactionIdentity('wei', 'type', 'emperor_holder');
      const owned = Object.values(G.cities).filter(c => c.fac === 'wei');
      assert(owned.length >= 10, true, 'enthronement has ten cities');
      G.factions.wei.ethos.mandate = mandate;
      const event = def(id);
      if (id === 'quanjin_biao') {
        setFactionIdentity('wei', 'type', 'emperor');
        assert(event.condition('wei'), false, 'emperor cannot be urged again');
        setFactionIdentity('wei', 'type', 'emperor_holder');
        G.generals.wei = [ruler, han];
        assert(event.condition('wei'), false, 'no warlord proposer');
      }
      G.generals.wei = [ruler, index === 0 ? warlord : han, index === 0 ? han : warlord];
      const ctx = event.condition('wei');
      assert(ctx?.genName, id === 'quanjin_biao' ? warlord.name : han.name, 'political proposer');
      assert(event.aiChoose({ fid: 'wei' }), index, 'mandate threshold');
      if (id === 'quanjin_biao' && index === 0) {
        delete G._eventFired;
        delete G._eventCooldown;
        delete G._eventCatCooldown;
      }
      show(id, ctx);
      delete G.reputation;
      delete G.genFactionMod;
      click(index);
      assert([G.factions.wei.ethos.mandate, G.reputation?.wei, G.genFactionMod[han.name], G.genFactionMod[warlord.name]],
        [expectedMandate, expectedRep, hanMod, warlordMod], id + ' faction, reputation and mandate settlement');
      assert(G._eventCooldown[id], event.cooldown, 'court cooldown');
      if (id === 'quanjin_biao') assert(G._eventFired[id], G.turn, 'court memorial one-time stamp');
    }

    init();
    const anti = def('anti_corruption');
    const proposer = G.generals.wei.find(g => g.role !== 'ruler');
    G.factions.wei.ethos.power = 0;
    assert(anti.aiChoose({ fid: 'wei' }), 1, 'moderate court uses local reform');
    show('anti_corruption', { genName: proposer.name });
    click(1);
    const decree = G.courtDecrees.at(-1);
    assert([decree.fid, decree.buffKey, decree.effectVal, decree.expiresAt, G.factions.wei.ethos.power],
      ['wei', 'corruptReduce', -0.05, G.turn + 9, -3], 'reform has nine-turn corruption effect');
    for (const index of [0, 1]) {
      init();
      const event = def('juxiaolian');
      const offer = event.condition('wei');
      assert(Boolean(offer), true, 'civil examination petition qualifies');
      const eligible = G.generals.wei.filter(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.origin === 'gentry');
      G._juxiaolianBonus = { wei: 4 };
      delete G.genFactionMod;
      show(event.id, offer);
      click(index);
      assert([G._juxiaolianBonus.wei, eligible.every(g => G.genFactionMod[g.name] === (index === 0 ? 3 : -2))],
        [index === 0 ? 6 : 4, true], 'recruitment token and gentry reaction');
    }

    init();
    const tower = def('bronze_tower');
    const cities = Object.values(G.cities);
    cities.forEach((city, index) => { city.fac = index < 14 ? 'wei' : 'rebel'; });
    assert(tower.condition('wei'), false, 'tower needs fifteen cities');
    cities[14].fac = 'wei';
    const proposal = tower.condition('wei');
    assert(proposal?.cityCount, 15, 'tower qualifies at fifteen');
    G.factions.wei.res.gold = 799;
    const context = { ...proposal, fid: 'wei' };
    show(tower.id, context);
    click(0);
    assert([G.factions.wei.res.gold, G._pendingEvent?.def.id], [799, tower.id], 'gold threshold leaves modal open');
    eventAudit.close();
    delete G._eventFired;
    _autoResolvePlayerEvent({ fid: 'wei', def: tower, ctx: context });
    assert([G.factions.wei.res.gold, G._eventFired.bronze_tower, G._eventCooldown.bronze_tower],
      [799, G.turn, 9999], 'automatic decline retains gold and consumes one-time story');
    isolate(tower.id);
    rollEventsV2();
    assert(G._pendingEvent, null, 'one-time stamp prevents retrigger after removing cooldown');
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
