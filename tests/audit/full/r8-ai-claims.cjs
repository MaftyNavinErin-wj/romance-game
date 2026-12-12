'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r8-ai-claims');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei', target = 'shu';
      const key = fid + '-' + target;
      G.diplo[key].status = 'neutral';
      G.diplo[target + '-' + fid].status = 'neutral';
      delete G['_diploCD_' + fid + '_' + target];
      G.feuds[key] = {};
      const execute = action => executeClaudeActions(fid, [action]).executed;
      const claim = { type: 'start_claim', target, claim_type: 'blood_feud' };
      const war = { type: 'declare_war', target, claim: claim.claim_type };
      const started = execute(claim);
      const before = JSON.stringify(G.claims);
      const self = execute({ ...claim, target: fid });
      const unavailable = execute({ ...claim, claim_type: 'tribal_raid' });
      const after = JSON.stringify(G.claims);
      const early = execute(war);
      const earlyStatus = G.diplo[key].status;
      processClaimPrep();
      processClaimPrep();
      const ready = getReadyClaim(fid, target)?.type;
      const declared = execute(war);
      return { started, self, unavailable, before, after, early, earlyStatus, declared, ready,
        warStatus: G.diplo[key].status, reverse: G.diplo[target + '-' + fid].status,
        journal: _claudeAI._strategyMemory[fid]?.war_journal };
    });
    assert.equal(result.started, 1);
    assert.equal(result.self, 0);
    assert.equal(result.unavailable, 0);
    assert.equal(result.after, result.before);
    assert.equal(result.early, 0);
    assert.equal(result.earlyStatus, 'neutral');
    assert.equal(result.ready, 'blood_feud');
    assert.equal(result.declared, 1);
    assert.equal(result.warStatus, 'enemy');
    assert.equal(result.reverse, 'enemy');
    assert.equal(result.journal.length, 1);
    console.log('PASS AI claims preserve pending work and only a valid, ready claim can justify war');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
