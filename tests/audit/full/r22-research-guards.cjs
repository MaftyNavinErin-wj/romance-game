'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-research-guards', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const faction = G.factions[fid];
      const tech = faction._tech;
      const host = G.generals[fid].find(g => g.role !== 'ruler');
      G.units = [];
      G.turn = 42;
      for (const city of Object.values(G.cities)) if (city.fac === fid) city.prefect = null;
      host.pol = 80;
      delete G.genPost['董允'];
      faction.res.gold = 400;
      tech.researched = new Set();
      tech.current = null;

      const direct = id => startTechResearch(fid, id, host.name);
      const issue = action => executeClaudeActions(fid, [{ type: 'research', ...action }]).executed;
      const account = () => [faction.res.gold, tech.current && { ...tech.current }, [...tech.researched]];
      const initial = account();
      const denied = [direct('stale-tech'), direct('civ2'), startTechResearch(fid, 'civ1', 'absent')];
      faction._tech = null;
      const noTechnologyLedger = issue({ tech: 'civ1', general: host.name });
      faction._tech = tech;
      const noTech = startTechResearch('absent', 'civ1', host.name);
      const noFunds = canAffordTech('absent', 'civ1');
      const unknownTech = canAffordTech(fid, 'stale-tech');
      const missingActionField = issue({ general: host.name });
      const unknownActionTech = issue({ tech: 'stale-tech', general: host.name });
      const unknownActionHost = issue({ tech: 'civ1', general: 'absent' });
      const blockedPrerequisite = issue({ tech: 'civ2', general: host.name });
      G.cities.chengdu.prefect = host.name;
      denied.push(direct('civ1'));
      const researchWithPrefect = issue({ tech: 'civ1', general: host.name });
      G.cities.chengdu.prefect = null;
      G.units = [createUnit({ fac: fid, spawnCityId: 'chengdu',
        squads: [{ genName: host.name, troops: 200, maxTroops: 200, morale: 80, type: 'heavy' }] })];
      denied.push(direct('civ1'));
      const researchWithCommander = issue({ tech: 'civ1', general: host.name });
      G.units = [];
      const beforeStart = account();
      faction.res.gold--;
      denied.push(direct('civ1'));
      faction.res.gold++;

      const started = direct('civ1');
      const afterStart = account();
      const duplicate = issue({ tech: 'civ1', general: host.name });
      const afterDuplicate = account();
      const key = Object.keys(TECH_TREE.civ1.effect)[0];
      const cold = getTechEffect(fid, key);
      const initialExp = G.genStatExp?.[host.name]?.pol ?? 0;
      for (let turn = 0; turn < 5; turn++) processTechResearch();
      const researched = account();
      const gainedExp = (G.genStatExp[host.name]?.pol ?? 0) - initialExp;
      const warm = getTechEffect(fid, key);
      const alreadyResearched = [direct('civ1'), issue({ tech: 'civ1', general: host.name })];
      tech.researched.add('stale-tech');
      G.turn++;
      const legacyEffect = getTechEffect(fid, key);
      return { noTech, noFunds, unknownTech, missingActionField, unknownActionTech, unknownActionHost,
        noTechnologyLedger, researchWithPrefect, researchWithCommander,
        blockedPrerequisite, denied, initial, beforeStart, started, afterStart, duplicate, afterDuplicate,
        host: host.name, cold, warm, expectedEffect: TECH_TREE.civ1.effect[key], gainedExp,
        researched, alreadyResearched, legacyEffect };
    });
    assert.deepEqual([state.noTech, state.noFunds, state.unknownTech], [false, false, false]);
    assert.deepEqual([state.missingActionField, state.unknownActionTech, state.unknownActionHost, state.blockedPrerequisite], [0, 0, 0, 0]);
    assert.deepEqual([state.noTechnologyLedger, state.researchWithPrefect, state.researchWithCommander], [0, 0, 0]);
    assert.deepEqual(state.denied, Array(6).fill(false));
    assert.deepEqual(state.initial, [400, null, []]);
    assert.deepEqual(state.beforeStart, state.initial);
    assert.equal(state.started, true);
    assert.equal(state.duplicate, 0);
    assert.deepEqual(state.afterStart, [0, { techId: 'civ1', genName: state.host, turnsLeft: 5, turnsTotal: 5 }, []]);
    assert.deepEqual(state.afterDuplicate, state.afterStart);
    assert.deepEqual(state.researched, [0, null, ['civ1']]);
    assert.deepEqual(state.alreadyResearched, [false, 0]);
    assert.equal(state.cold, 0);
    assert.equal(state.warm, state.expectedEffect);
    assert.equal(state.legacyEffect, state.warm);
    assert.equal(state.gainedExp, 5);
    console.log('PASS research guards, sole fee and immediate completion cache');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
