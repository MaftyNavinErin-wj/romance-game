'use strict';

const { auditEvent } = require('./event-branches.cjs');
const { launchGame } = require('../visual_common');

function run(launch = launchGame) {
  return auditEvent('r34-econ-invalid-policy', launch, () => {
    const { init, assert } = eventAudit;
    init('shu');
    const faction = G.factions.shu;
    for (const [setter, field, row, defs] of [
      [setPolicy, 'policyId', 'polRow', POLICY],
      [setCorvee, 'corveeId', 'corveeRow', CORVEE],
    ]) {
      const valid = defs.find(o => o.id !== faction[field]);
      setter(valid.id);
      const el = document.getElementById(row);
      assert([faction[field], el.querySelectorAll('.active').length], [valid.id, 1], 'valid ' + field);
      const html = el.innerHTML;
      setter('__unknown_policy_fixture__');
      assert([faction[field], el.innerHTML === html], [valid.id, true], 'ignored invalid ' + field);
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
