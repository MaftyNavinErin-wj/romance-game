'use strict';

const assert = require('node:assert/strict');
const {start214ShuDirect} = require('../tests/visual_common');

async function run(launch) {
  const {page, browser} = await launch('r146-offers');
  try {
    await start214ShuDirect(page);
    const failures = await page.evaluate(async () => {
      const baseline = _serializeG();
      const originalRandom = Math.random;
      const failures = [];
      const check = (ok, message) => { if (!ok) throw Error(message); };
      const setup = landless => {
        _deserializeG(baseline);
        Math.random = () => 0;
        for (const city of Object.values(G.cities)) {
          if (city.fac === landless) city.fac = 'wei';
        }
        for (const key of ['wu-shu', 'shu-wu']) G.diplo[key] = {status:'neutral', rel:60};
        for (const key of ['_diploActed_shu', '_diploCD_shu_wu', '_diploCD_wu_shu']) delete G[key];
      };
      const state = () => JSON.stringify([
        G.diplo, G._diploActed_shu, G._diploCD_shu_wu, G._diploCD_wu_shu, G.logs
      ]);
      const offer = {vassal:'wu', suzerain:'shu', type:'aiSubmit'};
      const modal = document.getElementById('genericModal');
      const button = value => modal.querySelector('[data-vassal-answers] button[value="' + value + '"]');
      const cleared = () => !_pendingVassalOffer && !_activeVassalOffer && !modal.dataset.vassalOffer;
      const exercise = async (label, fn) => {
        try { await fn(); } catch (error) { failures.push(label + ': ' + error.message); }
      };

      for (const [name, perform, landless, vassal, suzerain] of [
        ['demand', diploDemandVassal, 'shu', 'wu', 'shu'],
        ['submit', diploSubmitVassal, 'wu', 'shu', 'wu'],
      ]) {
        await exercise(name + ' landless suzerain', () => {
          setup(landless);
          const before = state();
          perform('shu', 'wu');
          check(state() === before, 'invalid action changed diplomacy, action use, cooldown or logs');
        });
        await exercise(name + ' landed suzerain', () => {
          // The submitting player can be landless.
          setup(name === 'submit' ? 'shu' : null);
          perform('shu', 'wu');
          check(getSuzerain(vassal) === suzerain && G._diploActed_shu, 'valid action failed');
        });
      }

      for (const [action, landless, shuPower, wuPower] of [
        ['diploDemandVassal', 'shu', 300, 100],
        ['diploSubmitVassal', 'wu', 100, 300],
      ]) {
        const draw = () => {
          const panel = document.createElement('div');
          const originalPower = powerIndex;
          powerIndex = fid => fid === 'wu' ? wuPower : shuPower;
          try { renderDipTab(panel); } finally { powerIndex = originalPower; }
          return panel.querySelector('button[onclick^="' + action + '(\'shu\', \'wu\')"]');
        };
        await exercise(action + ' panel', () => {
          setup(null);
          const old = draw();
          check(old && !old.disabled, 'landed action missing from diplomacy panel');
          setup(landless);
          check(!draw(), 'panel still enables action towards a landless suzerain');
          const before = state();
          old.click();
          check(state() === before, 'old diplomacy panel button changed state');
        });
      }
      for (const choice of ['accept', 'reject']) {
        await exercise('old ' + choice + ' button after last city loss', () => {
          setup(null);
          showDiploVassal(offer);
          const answer = button(choice);
          check(answer, 'valid offer did not display');
          for (const city of Object.values(G.cities)) if (city.fac === 'shu') city.fac = 'wei';
          const before = state();
          answer.click();
          check(cleared() && state() === before, 'invalid answer changed state or left an offer blocking play');
        });
      }

      for (const phase of ['pending', 'active']) {
        for (const landless of ['shu', null]) {
          await exercise(phase + ' save, ' + (landless ? 'landless' : 'landed'), async () => {
            setup(landless);
            if (phase === 'pending') _pendingVassalOffer = offer;
            else _activeVassalOffer = offer;
            const before = state();
            const payload = JSON.parse(JSON.stringify(_serializeG()));
            _deserializeG(payload);
            if (landless) {
              check(cleared() && state() === before, 'invalid restored offer remained or changed diplomacy');
            } else {
              if (phase === 'pending') {
                check(_activeVassalOffer || _pendingVassalOffer, 'valid pending offer lost on load');
                await new Promise(resolve => setTimeout(resolve, 680));
              }
              check(_activeVassalOffer && button('accept'), 'valid restored offer did not display');
              button('accept').click();
              check(cleared() && getSuzerain('wu') === 'shu', 'valid restored offer was not accepted');
            }
          });
        }
      }
      Math.random = originalRandom;
      return failures;
    });
    assert.deepEqual(failures, []);
    console.log('PASS r146-offers');
  } finally {
    await browser.close();
  }
}

module.exports = {run};
