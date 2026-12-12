'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r8-ai-offline');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(async () => {
      const fid = 'wei';
      const fac = G.factions[fid];
      const nativeFetch = window.fetch;
      const requests = [];
      const reply = { thinking: 'offline fixture', strategy_intent: '保境', stance: '守',
        contingency: { lost_city: '增援' }, actions: [{ type: 'set_corvee', level: 'mid' }] };
      window.fetch = async (url, request) => {
        const body = JSON.parse(request.body);
        const content = body.messages.at(-1).content;
        requests.push({
          url, state: JSON.parse(content.split('\n')[1]),
          authorization: request.headers.Authorization, proxyTarget: request.headers['X-Target-URL'],
        });
        const fence = String.fromCharCode(96).repeat(3);
        const fenced = [fence + 'json', JSON.stringify(reply), fence].join('\n');
        return {
          ok: true,
          json: async () => body.system
            ? { content: [{ type: 'text', text: fenced }], usage: { input_tokens: 7, output_tokens: 4 } }
            : { choices: [{ message: { content: fenced } }], usage: { total_tokens: 13 } },
        };
      };
      try {
        const initial = inspectState(fid);
        const artifact = await testClaudeAI(fid, false);
        const mem = _claudeAI._strategyMemory[fid];
        G.turn = 2;
        const lost = ['nanyang', 'xinye'];
        for (const id of lost) G.cities[id].fac = 'shu';
        _updateIntelHistory(fid);
        const lossTurnIsStrategic = _isStrategicTurn(fid);
        const lossTurnIntel = _buildIntelWarnings(fid);
        G.turn = 3;
        const city = G.cities.xuchang;
        city.buildQueue.push({ id: 'farm', turnsLeft: 2 });
        const unit = G.units.find(u => u.fac === fid);
        unit.mobilizingTurns = 2;
        _recordWarJournal(fid, '上一旬前线停战');
        Object.assign(_claudeAI, { apiFormat: 'openai', endpoint: 'https://fixture.invalid/decisions',
          proxyUrl: 'https://fixture.invalid/proxy' });
        setClaudeKey('fixture-key');
        const tactical = await testClaudeAI(fid, true);
        const applied = executeClaudeActions(fid, tactical.actions);
        const corvee = fac.corveeId;
        const forms = [initial.fid, artifact.thinking, tactical.thinking, corvee, applied.executed,
          mem.strategy_intent, mem.stance, mem.contingency, _claudeAI._totalTokens];
        return { forms, requests, lossTurnIsStrategic, lossTurnIntel };
      } finally {
        window.fetch = nativeFetch;
      }
    });
    assert.deepEqual(result.forms, ['wei', 'offline fixture', 'offline fixture', 'mid', 1, '保境', '守',
      { lost_city: '增援' }, 24]);
    assert.equal(result.requests.length, 2);
    const [strategic, tactical] = result.requests;
    assert.equal(strategic.state.fid, 'wei');
    assert.ok(strategic.state.cities.some(city => city.id === 'xuchang'));
    assert.equal(tactical.url, 'https://fixture.invalid/proxy');
    assert.equal(tactical.proxyTarget, 'https://fixture.invalid/decisions');
    assert.equal(tactical.authorization, 'Bearer fixture-key');
    assert.equal(tactical.state.mode, 'tactical');
    assert.equal(tactical.state.strategy, '保境');
    assert.ok(tactical.state.pending.includes('xuchang建farm(剩2旬)'));
    assert.ok(tactical.state.pending.some(entry => entry.includes('集结中(剩2旬)')));
    assert.equal(result.lossTurnIsStrategic, true);
    assert.ok(result.lossTurnIntel.some(warning => warning.includes('进攻轴线')));
    assert.equal(tactical.state.since_last_turn.recent_events.filter(event => event.startsWith('失守')).length, 2);
    assert.ok(tactical.state.since_last_turn.recent_events.includes('上一旬前线停战'));
    console.log('PASS offline Artifact and proxied replies cover strategic and tactical prompts');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
