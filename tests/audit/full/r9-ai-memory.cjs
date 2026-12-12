'use strict';

// Exercise the action history and fog inputs used by both AI decision modes, entirely offline.
const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r9-memory');
  try {
    await start214ShuDirect(page);
    const r = await page.evaluate(() => {
      const f = 'wei';
      const result = executeClaudeActions(f, [{type:'bad'}, {type:'set_corvee',level:'mid'}]);
      _recordActionSummary(f, result._executedActions);
      const mem = _claudeAI._strategyMemory[f];
      const empty = mem.recent_actions.length;
      mem.strategy_intent = '守';
      // Fixed successful action payloads isolate formatting from order eligibility.
      const actions = [
        { type:'move', leader:'张辽', target:'xinye' },
        { type:'attack', army_leader:'曹操', target_city:'hanzhong' },
        { type:'recruit', city:'luoyang' }, { type:'build', city:'xuchang', building:'farm' },
        { type:'declare_war', target:'wu' }, { type:'propose_alliance', target:'shu' },
        { type:'research', tech:'irrigation' }, { type:'set_prefect', general:'荀彧', city:'xuchang' },
        { type:'appoint_post', general:'贾诩', post:'主簿' }, { type:'scheme_spy' }
      ];
      _recordActionSummary(f, actions);
      const summary = mem.recent_actions[0].summary;
      for (G.turn = 2; G.turn <= 13; G.turn++) {
        _recordActionSummary(f, actions.slice(0, 1));
        _recordWarJournal(f, '记录' + G.turn);
      }
      const unit = G.units.find(u => u.fac === 'shu' && GEN_MAP[u.squads[0]?.genName]);
      const name = unit.squads[0].genName;
      const fogKey = hkey(unit.hq,unit.hr);
      G.units = G.units.filter(u => u.fac !== 'shu' || u === unit);
      unit.squads = [unit.squads[0]];
      G.fog[f] = {[fogKey]:FOG_VISIBLE};
      const sample = total => {
        unit.squads[0].troops = total;
        _updateIntelHistory(f);
        const warnings = _buildIntelWarnings(f);
        G.turn++;
        return warnings;
      };
      sample(10000);
      sample(6500);
      const equal = sample(6500);
      const down = sample(4000);
      const up = sample(12000);
      const last = G.turn - 1;
      G.fog[f] = {};
      G.turn = last + 3;
      _updateIntelHistory(f);
      const early = _buildIntelWarnings(f);
      G.turn++;
      const own = Object.values(G.cities).filter(c => c.fac === f);
      const other = own.flatMap(c => ROAD_ADJ[c.id] || []).find(id => G.cities[id] && G.cities[id].fac !== f);
      G.fogSnap[f] = {[other]:{turn:G.turn-10,fac:G.cities[other].fac}};
      _updateIntelHistory(f);
      const alerts = _buildIntelWarnings(f);
      const rounds = () => ({
        strategic: getGameState(f).strategy_context.recent_actions.map(x=>x.turn),
        tactical: _buildDeltaSnapshot(f).recent_actions.map(x=>x.turn),
        events: _claudeAI._strategyMemory[f].war_journal.map(x=>x.turn),
        history: _claudeAI._strategyMemory[f].recent_actions.map(x=>x.turn)
      });
      const before = rounds();
      _deserializeG(_serializeG());
      return {empty, summary, equal, down, up, early, alerts, name, before, after:rounds()};
    });
    assert.equal(r.empty,0);
    assert.equal(r.summary,'张辽部→xinye，曹操部→hanzhong，luoyang征兵，xuchang建farm，对wu宣战，与shu结盟，研究irrigation，荀彧任xuchang太守，贾诩封主簿，计谋:scheme_spy');
    assert.equal(r.equal.some(l=>l.includes('降至')),false);
    assert.ok(r.down.some(l=>l.includes('6500降至约4000')));
    assert.ok(r.up.some(l=>l.includes('6500增至约12000')));
    assert.ok(!r.early.some(l=>l.includes('旬未见')));
    assert.ok(r.alerts.some(l=>l.includes(r.name) && l.includes('4旬未见')));
    assert.ok(r.alerts.some(l=>l.includes('10旬无情报')));
    assert.deepEqual(r.before,{strategic:[10,11,12,13],tactical:[11,12,13],
      events:[4,5,6,7,8,9,10,11,12,13],history:[8,9,10,11,12,13]});
    assert.deepEqual(r.after,r.before);
    console.log('PASS action summaries, visibility thresholds and history after load');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
