'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

function checkAll(checks) {
  for (const [name, actual, expected] of checks) assert.deepEqual(actual, expected, name);
}

const run = battleCase('r138-neutral', async page => {
  checkAll(await page.evaluate(() => {
    const checks = [];
    const check = (label, actual, expected) => checks.push([label, actual, expected]);
    const c = document.createElement('div');
    const f = G.factions[G.playerFac];
    const enemy = G.factions.wu;
    const third = G.factions.shu;
    delete f.ethos;
    renderEthosTab(c);
    check('missing ethos shows initialization fallback', c.textContent, '价值观数据未初始化');
    const neutral = Object.fromEntries(ETHOS_DIMS.map(dim => [dim, 0]));
    f.ethos = { ...neutral, power: 25, civil: -25 };
    delete third.ethos;
    for (const [value, label] of [[0, '志同道合'], [20, '和而不同'], [40, '貌合神离'], [60, '道不同不相为谋']]) {
      enemy.ethos = { ...neutral, mandate: value, strategy: value };
      f._ethosLog = [-8, -2, 9].map(delta => ({ dim: 'power', delta, turn: 1, source: '朝议' }));
      renderEthosTab(c);
      check(`comparison at distance ${value}`, c.textContent.includes(label), true);
      const comparator = [...c.querySelectorAll('span')].find(s => s.textContent === getFactionDef('wu').name).parentElement.parentElement;
      check('neutral rows suppressed', comparator.textContent.includes('不偏不倚'), false);
      check('summary only when all neutral', comparator.textContent.includes('各维度中立'), value === 0);
      check('missing faction data skips comparison row', [...c.querySelectorAll('span')].some(s => s.textContent === getFactionDef('shu').name), false);
    }
    for (const v of [-15,-14,0,14,15]) {
      enemy.ethos = {...neutral, power:v};
      const before = JSON.stringify(enemy.ethos);
      renderEthosTab(c);
      const row = [...c.querySelectorAll('span')].find(s => s.textContent === getFactionDef('wu').name).parentElement.parentElement;
      check('tier boundary '+v,row.lastElementChild.textContent,Math.abs(v)<15?'各维度中立':'权柄:'+_ethosTierLabel(v,'power'));
      check('render is read-only',JSON.stringify(enemy.ethos),before);
    }
    for (const [delta, sign, color] of [[-8, '', 'rgb(42, 106, 154)'], [-2, '', 'rgba(92, 74, 50, 0.45)'], [9, '+', 'rgb(176, 64, 48)']]) {
      const row = [...c.querySelectorAll('div')].find(div => div.firstChild?.textContent.startsWith(`第1旬 ${ETHOS_DIM_NAMES.power} ${sign}${delta} `));
      check(`ethos log sign and color for ${delta}`, row?.style.color, color);
    }
    _statsHistory.length = 0;
    for (const turns of [20, 40, 100, 360]) {
      _ffTurns = turns;
      renderStatsTab(c);
      check(`fast-forward default ${turns}`, c.querySelector('#ffSelect').value, String(turns));
      check('empty history asks player to advance time', c.textContent.includes('推进旬数后显示走势图'), true);
    }
    return checks;
  }));
});

module.exports={run};
