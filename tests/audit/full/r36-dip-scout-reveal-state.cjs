'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r36-dip-scout-reveal-state', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const coastal = CITIES_DEF.map(def => ({ def, water: fogBFS(def.q, def.r, getCityVisionRadius(def))
        .filter(key => ['coastal_water', 'deep_water'].includes(HEX_TERRAIN[key])) }))
        .find(({ def, water }) => G.cities[def.id] && water.length);
      const { def, water } = coastal;
      const center = hkey(def.q, def.r);
      const originalCity = G.cities[def.id];
      const originalFog = G.fog.shu;
      const originalSnap = G.fogSnap.shu;
      const originalRandom = Math.random;
      const fogAndSnap = () => ({ fog: { ...G.fog.shu }, snap: { ...G.fogSnap.shu } });
      let geometry;
      try {
        delete G.fog.shu;
        delete G.fogSnap.shu;
        _applyScoutReveal('shu', def.id);
        const missingFog = { hasFog: Boolean(G.fog.shu), hasSnap: Boolean(G.fogSnap.shu) };

        G.fog.shu = Object.fromEntries(water.map(key => [key, FOG_EXPLORED]));
        const beforeMissingDef = fogAndSnap();
        _applyScoutReveal('shu', 'missing-city');
        const afterMissingDef = fogAndSnap();

        delete G.cities[def.id];
        _applyScoutReveal('shu', def.id);
        const missingCity = { center: G.fog.shu[center], snapshot: G.fogSnap.shu?.[def.id] ?? null };

        G.cities[def.id] = originalCity;
        delete G.fogSnap.shu;
        _applyScoutReveal('shu', def.id);
        geometry = { missingFog, beforeMissingDef, afterMissingDef, missingCity, waterCount: water.length,
          waterUnchanged: water.every(key => G.fog.shu[key] === FOG_EXPLORED),
          presentCity: { center: G.fog.shu[center], snapshot: G.fogSnap.shu[def.id] },
          owner: originalCity.fac, visible: FOG_VISIBLE };
      } finally {
        G.cities[def.id] = originalCity;
        G.fog.shu = originalFog;
        G.fogSnap.shu = originalSnap;
      }

      const adjacentTarget = fid => Object.values(G.cities).filter(city => city.fac === fid)
        .flatMap(city => ROAD_ADJ[city.id] ?? []).map(id => G.cities[id])
        .find(city => city?.fac && city.fac !== fid);
      const read = (fid, target) => ({
        gold: G.factions[fid].res.gold, cooldown: G.strategyCD[fid].scout,
        reveals: G.scoutReveals ?? null, current: getCityFogLevel(fid, target.id),
      });
      const stage = (fid, target) => {
        const { q, r } = CITY_MAP[target.id];
        G.fog[fid][hkey(q, r)] = FOG_EXPLORED;
        invalidateFogCache();
        G.factions[fid].res.gold = 1000;
        G.strategyCD[fid].scout = 0;
        delete G.scoutReveals;
        return read(fid, target);
      };
      const playerTarget = adjacentTarget('shu');
      const aiTarget = adjacentTarget('wei');
      try {
        Math.random = () => 0;
        const playerBefore = stage('shu', playerTarget);
        stratScout(Object.values(G.cities).find(city => city.fac === 'shu').id);
        const playerBlocked = read('shu', playerTarget);
        const discounted = hasFacGen('shu', '张松') && genHasOffice('张松', 'shu');
        stratScout(playerTarget.id);
        const playerAfter = read('shu', playerTarget);

        const aiBefore = stage('wei', aiTarget);
        const aiOwnCity = Object.values(G.cities).find(city => city.fac === 'wei').id;
        const refused = executeClaudeActions('wei', [{ type: 'scheme_scout', city: aiOwnCity }]);
        const aiBlocked = read('wei', aiTarget);
        const accepted = executeClaudeActions('wei', [{ type: 'scheme_scout', city: aiTarget.id }]);
        const aiAfter = read('wei', aiTarget);

        G.factions.shu.res.gold = 600;
        G.diplo['shu-wu'] = { status: 'neutral', rel: 20 };
        G.diplo['wu-shu'] = { status: 'neutral', rel: 20 };
        G._pendingEnvoyIntel = [];
        delete G.scoutReveals;
        stratEnvoy('wu');
        const envoy = { ledger: G.scoutReveals, reports: G._pendingEnvoyIntel,
          gold: G.factions.shu.res.gold, cd: G.strategyCD.shu.envoy,
          relations: [G.diplo['shu-wu'].rel, G.diplo['wu-shu'].rel] };
        return { geometry, turn: G.turn, playerTarget: playerTarget.id, aiTarget: aiTarget.id, discounted,
          playerBefore, playerBlocked, playerAfter, aiBefore, aiBlocked, aiAfter,
          aiCounts: [refused.executed, refused.skipped, accepted.executed, accepted.skipped], envoy };
      } finally {
        Math.random = originalRandom;
      }
    });

    const geo = result.geometry;
    assert.deepEqual(geo.missingFog, { hasFog: false, hasSnap: false });
    assert.deepEqual(geo.afterMissingDef, geo.beforeMissingDef);
    assert.deepEqual(geo.missingCity, { center: geo.visible, snapshot: null });
    assert.ok(geo.waterCount > 0);
    assert.equal(geo.waterUnchanged, true);
    assert.deepEqual(geo.presentCity, { center: geo.visible, snapshot: { fac: geo.owner, turn: result.turn } });
    assert.deepEqual(result.playerBlocked, result.playerBefore);
    assert.deepEqual(result.aiBlocked, result.aiBefore);
    assert.deepEqual(result.aiCounts, [0, 1, 1, 0]);
    const scout = (fid, cityId, gold) => ({ gold, cooldown: 6, current: geo.visible,
      reveals: [{ fid, cityId, expiresAt: result.turn + 3 }] });
    assert.deepEqual(result.playerAfter, scout('shu', result.playerTarget, result.discounted ? 600 : 200));
    assert.deepEqual(result.aiAfter, scout('wei', result.aiTarget, 200));
    assert.deepEqual(result.envoy, { ledger: [{ fid: 'shu', cityId: 'jianye', expiresAt: result.turn + 4 }],
      reports: [{ targetFid: 'wu', turn: result.turn }], gold: 0, cd: 8, relations: [28, 28] });
    consoleCollector.assertClean();
    console.log('PASS absent reveal ledgers, missing fog/definition/city, water visibility, scout and envoy settlement');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
