'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-imperial-proclamation', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const others = getScenarioFactions().filter(f => f !== fid);
      const [holder, contender] = others;
      const faction = G.factions[fid];
      const give = count => Object.values(G.cities).forEach((c, index) => {
        c.fac = index < count ? fid : index < count + 4 ? contender : holder;
      });
      const relations = () => Object.fromEntries(others.map(other => [
        other, [G.diplo[fid + '-' + other].rel, G.diplo[other + '-' + fid].rel],
      ]));
      const account = () => ({
        type: getFactionIdentity(fid).type,
        holder: getFactionIdentity(holder).type,
        emperor: G.emperor?.cityId ?? null,
        reputation: G.reputation[fid],
        mandate: faction.ethos.mandate,
        relations: relations(),
      });
      const issue = () => executeClaudeActions(fid, [{ type: 'enthrone' }]).executed;
      give(10);
      G.turn = 23;
      G.reputation[fid] = 60;
      faction.ethos.mandate = 29;
      setFactionIdentity(fid, 'type', 'han_royal');
      setFactionIdentity(holder, 'type', 'emperor_holder');
      setFactionIdentity(contender, 'type', 'emperor');
      G.emperor = { cityId: 'luoyang' };
      for (const pair of Object.values(G.diplo)) pair.rel = 50;
      const initial = account();
      const premature = issue();
      G.turn = 24;
      const lowMandate = issue();
      aiConsiderEnthrone(fid);
      const blocked = account();
      faction.ethos.mandate = 75;
      G.reputation[fid] = 39;
      doEnthrone(fid);
      const lowRep = account();
      G.reputation[fid] = 60;
      G.diplo[fid + '-' + holder].status = 'vassal';
      G.diplo[fid + '-' + holder].suzerain = holder;
      const asVassal = issue();
      G.diplo[fid + '-' + holder].status = 'neutral';
      delete G.diplo[fid + '-' + holder].suzerain;
      const proclaimed = issue();
      const after = account();
      const repeated = issue();
      return { initial, premature, lowMandate, blocked, lowRep, asVassal, proclaimed, after, repeated,
        final: account(), holder, contender };
    });
    assert.deepEqual([state.premature, state.lowMandate, state.asVassal], [0, 0, 0]);
    assert.deepEqual(state.blocked, state.initial);
    assert.deepEqual(state.lowRep, { ...state.initial, mandate: 75, reputation: 39 });
    assert.equal(state.proclaimed, 1);
    assert.equal(state.after.type, 'emperor');
    assert.equal(state.after.holder, 'warlord');
    assert.equal(state.after.emperor, null);
    assert.equal(state.after.reputation, 70);
    assert.ok(state.after.mandate > 75);
    assert.deepEqual(state.after.relations[state.holder], [35, 35]);
    assert.deepEqual(state.after.relations[state.contender], [25, 25]);
    assert.equal(state.repeated, 0);
    assert.deepEqual(state.final, state.after);
    const stage = await page.evaluate(() => {
      const fid = 'shu';
      setFactionIdentity(fid, 'stage', 'warlord');
      setFactionIdentity(fid, 'anchorState', null);
      G.factions[fid]._stateAnchorClock = {};
      const qualified = Object.keys(STATE_CITIES).filter(id => STATE_TIER[id] !== 'small');
      const large = qualified.find(id => STATE_TIER[id] === 'large' && STATE_CITIES[id].length >= 3);
      const medium = qualified.find(id => STATE_TIER[id] === 'medium' && STATE_CITIES[id].length >= 3);
      const largeCities = STATE_CITIES[large].slice(0, 3);
      const mediumCities = STATE_CITIES[medium].slice(0, 3);
      const spread = new Set(qualified.slice(0, 5).map(id => STATE_CITIES[id][0]));
      const grant = ids => {
        const owned = new Set(ids);
        for (const city of Object.values(G.cities)) city.fac = owned.has(city.id) ? fid : 'wei';
      };
      const title = () => getStageNarrative(fid);
      G.turn = 40;
      grant([]);
      const short = title();
      grant(spread);
      processStageEvolution();
      const scattered = title();
      grant(largeCities);
      processStageEvolution();
      const scarce = title();
      G.turn++;
      grant([...largeCities, ...mediumCities]);
      processStageEvolution();
      G.turn += 18;
      const older = checkStagePromotion(fid)?.anchorState;
      G.factions[fid]._stateAnchorClock[large] = G.factions[fid]._stateAnchorClock[medium];
      const larger = checkStagePromotion(fid)?.anchorState;
      const eligible = title();
      processStageEvolution();
      const regional = getStageBadgeText(fid);
      setFactionIdentity(fid, 'anchorState', null);
      const noAnchor = title();
      const unqualifiedRegime = [...largeCities,
        ...qualified.filter(id => id !== large).map(id => STATE_CITIES[id][0])].slice(0, 10);
      grant(unqualifiedRegime);
      const needsSecond = title();
      const postponed = checkStagePromotion(fid);
      grant([...unqualifiedRegime.filter(id => id !== mediumCities[0]).slice(0, 8), ...mediumCities.slice(0, 2)]);
      const ready = title();
      const promoted = promoteStage(fid);
      const missing = checkStagePromotion('absent');
      return { short, scattered, scarce, eligible, older, larger, regional, missing, noAnchor,
        large, label: STATE_NAMES[large], needsSecond, postponed, ready, promoted,
        final: getStage(fid), anchor: getAnchorState(fid) };
    });
    assert.match(stage.short, /总城数不足/);
    assert.doesNotMatch(stage.scattered, /总城数不足/);
    assert.match(stage.scarce, /但总城数不足/);
    assert.match(stage.eligible, /条件已满足/);
    assert.deepEqual([stage.older, stage.larger], [stage.large, stage.large]);
    assert.ok(stage.regional.includes(stage.label));
    assert.match(stage.noAnchor, /一方之主·—/);
    assert.match(stage.needsSecond, /当前 1\/2/);
    assert.equal(stage.postponed, null);
    assert.match(stage.ready, /条件已满足/);
    assert.equal(stage.promoted, true);
    assert.equal(stage.final, 'regime');
    assert.equal(stage.anchor, null);
    assert.equal(stage.missing, null);
    console.log('PASS imperial action restrictions, relation settlement and stage progression');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
