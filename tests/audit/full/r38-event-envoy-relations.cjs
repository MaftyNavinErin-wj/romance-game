'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r38-event-envoy-relations', launch, () => {
    const { assert, click, init, isolate } = eventAudit;

    for (const missing of ['outbound', 'inbound', null]) {
      init('shu');
      isolate('envoy_visit');
      G.turn = 40;
      G.reputation.shu = 100;
      G.diplo['shu-wei'].status = G.diplo['wei-shu'].status = 'enemy';
      const outgoing = 'shu-wu';
      const incoming = 'wu-shu';
      Object.assign(G.diplo[outgoing], { status: 'neutral', rel: 30, _brokenAllyTurn: 34 });
      Object.assign(G.diplo[incoming], { status: 'neutral', rel: 30 });
      const squad = G.units.find(unit => unit.fac === 'shu').squads[0];
      squad.morale = 80;
      rollEventsV2();
      assert(G._pendingEvent?.ctx.targetFid, 'wu', 'a valid outgoing record qualifies the envoy');
      if (missing === 'outbound') delete G.diplo[outgoing];
      if (missing === 'inbound') delete G.diplo[incoming];
      click(2);
      const records = [outgoing, incoming].map(key => {
        const rel = G.diplo[key];
        return rel ? [rel.status, rel.rel, rel._warDeclaredTurn, Boolean(rel._betrayal)] : null;
      });
      assert(records, [
        missing === 'outbound' ? null : ['enemy', -30, 40, true],
        missing === 'inbound' ? null : ['enemy', -30, 40, missing !== 'outbound'],
      ], 'cutting down the envoy updates available directions and recognizes recorded betrayal');
      assert([G.reputation.shu, G._diploCD_shu_wu, G._diploCD_wu_shu, squad.morale, G._eventCooldown.envoy_visit],
        [missing === 'outbound' ? 88 : 68, 15, 15, 85, 12],
        'the war and cooldown settle even when a relationship record is missing at choice time');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
