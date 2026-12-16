'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r26-openai-wire-protocol', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(async () => {
      const endpoint = 'https://romance.invalid/openai';
      const proxy = 'https://romance.invalid/proxy';
      Object.assign(_claudeAI, {apiFormat: 'openai', apiKey: 'test-token', model: 'test-model', endpoint, proxyUrl: proxy,
        _strategyMemory: {}, _callCount: 0, _totalTokens: 0});
      const requests = [];
      const fence = String.fromCharCode(96).repeat(3);
      const replies = [
        {choices: [{message: {content: fence + 'json\n' + JSON.stringify({
          thinking: 'forecast', actions: [{type: 'set_tax', level: 'harsh'}],
          strategy_intent: 'hold', stance: 'defend', contingency: {fallback: 'chengdu'},
        }) + '\n' + fence}}], usage: {total_tokens: 31}},
        {choices: [{message: {content: JSON.stringify({stance: 'observe', contingency: 'ignored'})}}]},
        {choices: [{message: {content: 'invalid-json'}}], usage: {total_tokens: 11}},
        null,
      ];
      window.fetch = async (url, options) => {
        const request = JSON.parse(options.body);
        requests.push({url, method: options.method, model: request.model, tokens: request.max_tokens,
          headers: options.headers, roles: request.messages.map(m => m.role),
          tactical: request.messages.at(-1).content.startsWith('本旬状态')});
        const reply = replies.shift();
        return {ok: reply !== null, status: 503, text: async () => 'mock unavailable', json: async () => reply};
      };
      G.turn = 2;
      const taxBefore = G.factions.wei.taxId;
      const full = await callClaudeAPI('wei');
      const delta = await callClaudeAPI('wei');
      const malformed = await callClaudeAPI('wei');
      const httpError = await callClaudeAPI('wei');
      const unknownFaction = await callClaudeAPI('missing-faction');
      return {requests, full, delta, malformed, httpError, unknownFaction, taxBefore, taxAfter: G.factions.wei.taxId,
        counts: [_claudeAI._callCount, _claudeAI._totalTokens], memory: _claudeAI._strategyMemory.wei,
        diagnostic: [_claudeAI._lastThinking.wei, _claudeAI._lastActions.wei]};
    });
    const expectedRequest = {
      url: 'https://romance.invalid/proxy', method: 'POST', model: 'test-model', tokens: 1500,
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer test-token', 'X-Target-URL': 'https://romance.invalid/openai'},
      roles: ['system', 'user'],
    };
    assert.deepEqual(result.requests, [false, true, true, true].map(tactical => ({...expectedRequest, tactical})));
    assert.deepEqual(result.full.actions, [{type: 'set_tax', level: 'harsh'}]);
    assert.deepEqual(result.delta, {stance: 'observe', contingency: 'ignored'});
    assert.deepEqual([result.malformed, result.httpError, result.unknownFaction], [null, null, null]);
    assert.deepEqual(result.counts, [3, 42]);
    assert.deepEqual(result.memory, {strategy_intent: 'hold', intent_set_turn: 2, stance: 'observe',
      contingency: {fallback: 'chengdu'}, recent_actions: [], war_journal: []});
    assert.deepEqual(result.diagnostic, ['', []]);
    assert.equal(result.taxAfter, result.taxBefore);
    assert.deepEqual(errors, []);
    console.log('PASS offline OpenAI request formats, partial memory update and failure accounting');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
