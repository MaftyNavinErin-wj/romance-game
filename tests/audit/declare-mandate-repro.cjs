'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../visual_common');

async function declareWar(page, automatic) {
  await start214ShuDirect(page);
  return page.evaluate(automatic => {
    const fid = 'wu', target = 'wei', type = 'border_conflict';
    for (const other of getScenarioFactions()) {
      if (other === fid) continue;
      G.diplo[`${fid}-${other}`] = { status: 'neutral', rel: other === target ? 25 : 50 };
      G.diplo[`${other}-${fid}`] = { ...G.diplo[`${fid}-${other}`] };
      G[`_diploCD_${fid}_${other}`] = other === target ? 0 : 1;
    }
    const claim = getAvailableClaims(fid, target).find(option => option.id === type);
    if (!claim) throw new Error(`Expected ${type} to be available for ${fid} against ${target}`);
    startClaimPrep(fid, target, type);
    for (let i = 0; i < claim.prepTime; i++) processClaimPrep();

    const fac = G.factions[fid];
    fac.ethos.mandate = 50;
    fac._ethosLog = [];
    Math.random = () => 0;
    let executed = null;
    if (automatic) aiDoDiplo(fid);
    else executed = executeClaudeActions(fid, [{ type: 'declare_war', target, claim: type }]).executed;
    const key = `${fid}-${target}`;
    return {
      executed, status: G.diplo[key].status, strength: G._warClaimStrength[key], mandate: fac.ethos.mandate,
      changes: fac._ethosLog.filter(entry => entry.dim === 'mandate').map(entry => entry.delta),
    };
  }, automatic);
}

async function main() {
  const { browser, page, consoleCollector } = await launchGame('declare-mandate-repro', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    const automatic = await declareWar(page, true);
    await page.reload();
    const ordered = await declareWar(page, false);
    console.log(JSON.stringify({ automatic, ordered }));
    consoleCollector.assertClean();
    assert.equal(ordered.executed, 1);
    for (const declaration of [automatic, ordered]) {
      assert.equal(declaration.status, 'enemy');
      assert.equal(declaration.strength, 'weak');
    }
    assert.deepEqual({ mandate: ordered.mandate, changes: ordered.changes }, { mandate: 53, changes: [3] });
    assert.deepEqual({ mandate: automatic.mandate, changes: automatic.changes },
      { mandate: ordered.mandate, changes: ordered.changes },
      'The same weak claim should apply the mandate change once on both AI paths');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
