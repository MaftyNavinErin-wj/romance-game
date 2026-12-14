'use strict';
const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r34-core-claude-fallbacks');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(async () => {
      const fid = 'wei';
      delete G.fog[fid];
      _updateIntelHistory(fid);
      const unseen = Object.keys(_claudeAI._intelHistory[fid].lastSeen);
      const before = _parseClaudeResponse({ content: [{text: JSON.stringify({
        thinking: 'initial', strategy_intent: 'hold the line', stance: 'defend', actions: []
      })}] }, fid);
      const memory = JSON.stringify(_claudeAI._strategyMemory[fid]);
      const tacticalPayload = JSON.stringify({ thinking: 'tactical only', actions: [] });
      const anthropic = _parseClaudeResponse({content: [{text: tacticalPayload}]}, fid);
      const openai = _parseOpenAIResponse({choices: [{message: {content: tacticalPayload}}]}, fid);
      const preserved = JSON.stringify(_claudeAI._strategyMemory[fid]) === memory;
      const originalFetch = window.fetch;
      let requests = 0;
      window.fetch = async () => { requests++; return new Response('offline', {status: 503}); };
      try {
        const failed = await testClaudeAI(fid, false);
        return { unseen, before, anthropic, openai, preserved, failed, requests };
      } finally { window.fetch = originalFetch; }
    });
    assert.deepEqual(result.unseen, []);
    assert.equal(result.before.thinking, 'initial');
    assert.equal(result.anthropic.thinking, 'tactical only');
    assert.equal(result.openai.thinking, 'tactical only');
    assert.equal(result.preserved, true);
    assert.equal(result.requests, 1);
    assert.equal(result.failed, null);
    console.log('PASS missing visibility, tactical-only responses, and failed Claude call');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
