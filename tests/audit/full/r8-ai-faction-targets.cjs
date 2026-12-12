'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r8-ai-faction-targets');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const fac = G.factions[fid];
      fac.res.gold = 5000;
      const gift = { type: 'diplo_gift', level: 2 };
      const wolf = { type: 'scheme_drive_wolf', targetA: 'wu', targetB: 'toString' };
      const invalid = ['toString', 'constructor', ['shu'], 'not-a-faction'];
      const snapshot = () => ({ gold: fac.res.gold, wolf: G.strategyCD[fid].driveWolf,
        relations: [G.diplo['wei-shu'].rel, G.diplo['shu-wei'].rel] });
      const before = snapshot();
      const rejected = executeClaudeActions(fid, [
        ...invalid.map(target => ({ ...gift, target })), wolf,
        ...['toString', 0, 4, null].map(level => ({ ...gift, target: 'shu', level })),
      ]);
      const after = snapshot();
      G.diplo['wei-shu'].rel = 0;
      G.diplo['shu-wei'].rel = 0;
      const gain = Math.max(1, Math.round(10 * _repGiftMult(fid) * (1 + (fac._postBuffs?.giftEffect || 0))));
      const accepted = executeClaudeActions(fid, [{ ...gift, target: getFactionDef('shu').name }]);
      return { before, rejected, after, accepted, gain, gold: fac.res.gold,
        relations: [G.diplo['wei-shu'].rel, G.diplo['shu-wei'].rel] };
    });
    assert.equal(result.rejected.executed, 0);
    assert.equal(result.rejected.skipped, 9);
    assert.deepEqual(result.after, result.before);
    assert.equal(result.accepted.executed, 1);
    assert.equal(result.gold, result.before.gold - 1000);
    assert.deepEqual(result.relations, [result.gain, result.gain]);

    const historical = await page.evaluate(() => {
      startAs('caocao', '190');
      const fid = G.playerFac;
      const target = getScenarioFactions().find(other => other !== fid && G.diplo[fid + '-' + other]);
      G.factions[fid].res.gold = 5000;
      return executeClaudeActions(fid, [{ type: 'diplo_gift', target: getFactionDef(target).full }]).executed;
    });
    assert.equal(historical, 1);
    console.log('PASS AI rejects malformed faction targets and keeps faction aliases in both scenarios');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
