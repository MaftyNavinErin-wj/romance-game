'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r26-anthropic-offline-responses', context => context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(async () => {
      Object.assign(_claudeAI, {apiFormat: 'anthropic', apiKey: 'test-key', model: 'mock-model',
        endpoint: 'https://romance.invalid/anthropic', proxyUrl: '', _strategyMemory: {}, _callCount: 0, _totalTokens: 0});
      G.turn = 2;
      const requests = [];
      const messages = [
        { content: [{text: '{"strategy_intent":"hold",'}, {type: 'non-text'},
          {text: '"contingency":{},"actions":[]}'}], usage: {input_tokens: 5, output_tokens: 7} },
        { content: [{text: '{"stance":"guard"}'}] },
        { content: [{text: 'not-json'}], usage: {input_tokens: 2} },
      ];
      window.fetch = async (url, options) => {
        const body = JSON.parse(options.body);
        requests.push({url, method: options.method, headers: options.headers, model: body.model,
          system: typeof body.system === 'string', role: body.messages[0].role,
          tactical: body.messages[0].content.startsWith('本旬状态')});
        const data = messages.shift();
        return {ok: Boolean(data), status: 502, text: async () => 'fixture refused', json: async () => data};
      };
      const first = await callClaudeAPI('wei');
      const tactical = await callClaudeArtifact('wei');
      const invalid = await callClaudeArtifact('wu');
      const httpError = await callClaudeArtifact('wu');
      const missing = await callClaudeArtifact('unavailable');
      const aborter = new AbortController();
      window.fetch = async () => ({ok: true, json: async () => {
        aborter.abort();
        return {content: [{text: '{"strategy_intent":"discarded"}'}]};
      }});
      const aborted = await callClaudeArtifact('wu', aborter.signal);
      window.fetch = async () => { throw new Error('fixture offline'); };
      const networkError = await callClaudeArtifact('wu');
      const ordinaryAPIError = await callClaudeAPI('wu');
      const abortedAPI = await callClaudeAPI('wu', aborter.signal);
      const abortedArtifact = await callClaudeArtifact('wu', aborter.signal);
      return { first, tactical, invalid, httpError, missing, aborted, networkError, ordinaryAPIError,
        abortedAPI, abortedArtifact, requests, counters: [_claudeAI._callCount, _claudeAI._totalTokens],
        wei: _claudeAI._strategyMemory.wei, wu: _claudeAI._strategyMemory.wu ?? null };
    });
    assert.deepEqual(result.first, {strategy_intent: 'hold', contingency: {}, actions: []});
    assert.deepEqual(result.tactical, {stance: 'guard'});
    for (const key of ['invalid','httpError','missing','aborted','networkError','ordinaryAPIError','abortedAPI','abortedArtifact','wu']) {
      assert.equal(result[key], null, key);
    }
    const base = {method: 'POST', system: true, role: 'user'};
    const artifact = {...base, url: 'https://api.anthropic.com/v1/messages', headers: {'Content-Type': 'application/json'},
      model: 'claude-sonnet-4-20250514'};
    assert.deepEqual(result.requests, [
      {...base, url: 'https://romance.invalid/anthropic', model: 'mock-model', tactical: false,
        headers: {'Content-Type': 'application/json', 'x-api-key': 'test-key', 'anthropic-version': '2023-06-01'}},
      {...artifact, tactical: true}, {...artifact, tactical: false}, {...artifact, tactical: false},
    ]);
    assert.deepEqual(result.counters, [3, 14]);
    assert.equal(result.wei.strategy_intent, 'hold');
    assert.equal(result.wei.stance, 'guard');
    assert.deepEqual(errors, []);
    console.log('PASS offline Anthropic and Artifact contracts, aborted responses and failures');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
