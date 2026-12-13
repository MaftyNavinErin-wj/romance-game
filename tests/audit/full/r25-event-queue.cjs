'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r25-event-queue', launch, async () => {
    const { assert, click, def, init, isolate } = eventAudit;
    init();
    isolate('scout_report');
    const city = G.cities.ye;
    const general = G.generals.wei.find(g => g.name === city.prefect) || G.generals.wei[1];
    const unit = G.units.find(u => u.fac === 'wei');
    assert(Boolean(unit && general), true, 'queue references exist in live game');
    const staleCity = Object.values(G.cities).find(c => c.fac !== 'wei');
    const depleted = { ...unit, id: 'depleted', squads: unit.squads.map(squad => ({ ...squad, troops: 0 })) };
    G.units.push(depleted);
    const scout = def('scout_report');
    const fixture = (ctx, fid = 'wei', def = scout) => ({ ctx: { ...ctx, fid }, fid, def });
    const notice = _makeRiotNotice('wei', city);
    const valid = fixture({ unit, genName: general.name });
    G._eventQueue = [
      null, { ctx: {} }, fixture({}, 'wu'), fixture({ city: staleCity }),
      fixture({ cityId: 'missing' }), fixture({ unitId: 'missing' }),
      fixture({ unitId: depleted.id }), fixture({ genName: 'no-longer-serving' }), notice, valid,
    ];
    assert(_popEventQueue(), true, 'queue skips stale entries');
    assert([G._pendingEvent?.def.id, G._eventQueue.length, G._eventQueue[0] === valid], ['_c4_riot', 1, true], 'valid system notice and follower');
    assert(_popEventQueue(), false, 'pending event blocks second pop');
    // A dead field army is removed while the notice is open.
    valid.ctx.unit = undefined;
    valid.ctx.unitId = unit.id;
    G.units = G.units.filter(u => u !== unit);
    click(0);
    await new Promise(resolve => setTimeout(resolve, 180));
    assert([G._pendingEvent, G._eventQueue.length], [null, 0], 'timer drains invalid follower');
    const before = G._eventCooldown.scout_report;
    _autoResolvePlayerEvent(valid);
    assert(G._eventCooldown.scout_report, before, 'automatic resolution cannot consume stale event');

    init();
    const report = def('scout_report');
    const treasury = G.factions.wei.res;
    treasury.gold = 99;
    const scouting = G.units.find(u => u.fac === 'wei');
    scouting.status = 'halt';
    const fog = G.fog.wei;
    delete G.fog.wei;
    assert(report.condition('wei'), false, 'missing fog cannot produce a scout report');
    G.fog.wei = fog;
    fog[fogBFS(scouting.hq, scouting.hr, 4)[1]] = FOG_EXPLORED;
    const ctx = report.condition('wei');
    assert(ctx?.unit.id, scouting.id, 'field army sees an explored hex');
    const personality = _scenarioMaterialized.aiPersonalities.wei;
    const aggression = personality.diploAggro;
    personality.diploAggro = 0.3;
    try {
      delete G._eventCooldown;
      delete G._eventCatCooldown;
      _autoResolvePlayerEvent({ fid: 'wei', def: report, ctx: { ...ctx, fid: 'wei' } });
      assert([treasury.gold, scouting._scoutBonus, G._eventCooldown.scout_report, G._eventCatCooldown.intel],
        [99, undefined, 6, EVENT_CAT_COOLDOWN], 'automation falls back from unaffordable scout and restores cooldown maps');
    } finally {
      personality.diploAggro = aggression;
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
