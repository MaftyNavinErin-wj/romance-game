'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../visual_common');

const cases = [
  { type: 'border_conflict', strength: 'weak', changes: [3] },
  { type: 'blood_feud', strength: 'medium', changes: [] },
  { type: 'imperial_decree', strength: 'strong', changes: [-5] },
  { type: null, strength: 'none', changes: [] , blocked: true },
  { type: null, strength: 'none', changes: [4] },
  { type: 'border_conflict', strength: 'strong', changes: [-5], emperor: true },
];

async function declareWar(page, automatic, fixture) {
  await page.reload();
  await start214ShuDirect(page);
  return page.evaluate(({ automatic, fixture }) => {
    const { type, blocked, emperor } = fixture;
    const fid = 'wu', target = 'wei';
    for (const other of getScenarioFactions()) {
      if (other === fid) continue;
      G.diplo[fid + '-' + other] = { status: 'neutral', rel: other === target ? 25 : 50 };
      G.diplo[other + '-' + fid] = { ...G.diplo[fid + '-' + other] };
      G['_diploCD_' + fid + '_' + other] = other === target ? 0 : 1;
    }
    const key = fid + '-' + target;
    if (type === 'blood_feud') (G.feuds ??= {})[key] = true;
    if (type === 'imperial_decree') setFactionIdentity(fid, 'type', 'emperor_holder');
    if (emperor) setFactionIdentity(fid, 'type', 'emperor');
    if (!type) {
      for (const city of Object.values(G.cities)) {
        if (city.fac === target) city.fac = 'shu';
      }
      G.reputation[fid] = 80;
      if (getAvailableClaims(fid, target).length) throw new Error('Unexpected available claim');
    }
    if (type && !blocked) {
      const claim = getAvailableClaims(fid, target).find(option => option.id === type);
      if (!claim) throw new Error('Expected available claim ' + type);
      startClaimPrep(fid, target, type);
      for (let i = 0; i < claim.prepTime; i++) processClaimPrep();
    }

    const fac = G.factions[fid];
    fac.ethos.mandate = 50;
    fac._ethosLog = [];
    if (blocked) G['_diploCD_wu_wei'] = 1;
    Math.random = () => 0;
    let executed = null;
    if (automatic) aiDoDiplo(fid);
    else executed = executeClaudeActions(fid, [{ type: 'declare_war', target, claim: type }]).executed;
    return {
      executed,
      status: G.diplo[key].status,
      reverseStatus: G.diplo[target + '-' + fid].status,
      strength: G._warClaimStrength?.[key],
      mandate: fac.ethos.mandate,
      changes: fac._ethosLog.filter(entry => entry.dim === 'mandate').map(entry => entry.delta),
    };
  }, { automatic, fixture });
}

async function main() {
  const { browser, page, consoleCollector } = await launchGame('declare-mandate-repro', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    for (const fixture of cases) {
      for (const automatic of [true, false]) {
        const result = await declareWar(page, automatic, fixture);
        const status = fixture.blocked ? 'neutral' : 'enemy';
        const expected = {
          executed: automatic ? null : Number(!fixture.blocked),
          status, reverseStatus: status,
          strength: fixture.blocked ? undefined : fixture.strength,
          mandate: fixture.changes.reduce((mandate, delta) => mandate + delta, 50),
          changes: fixture.changes,
        };
        console.log(JSON.stringify({ fixture, automatic, result }));
        assert.deepEqual(result, expected);
      }
    }
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
