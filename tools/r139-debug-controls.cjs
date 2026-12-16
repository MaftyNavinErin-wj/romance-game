'use strict';

const { isolated } = require('./local-dom.cjs');

async function run(launch = isolated) {
  const { page, browser } = await launch('r139-debug-controls', {
    bootstrap: `
      history.replaceState(null, '', '#debug');
      const debugTestStorage = new Map();
      window.debugTestStorageBlocked = false;
      Object.defineProperty(window, 'localStorage', { value: {
        getItem(key) {
          if (window.debugTestStorageBlocked) throw Error('fixture: storage blocked');
          return debugTestStorage.get(key) ?? null;
        },
        setItem(key, value) { debugTestStorage.set(key, String(value)); },
        removeItem(key) { debugTestStorage.delete(key); },
      } });
    `,
  });
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    await page.waitForFunction(() => window._debug?.ready);

    await page.evaluate(async () => {
      const node = id => document.getElementById(id);
      const click = id => node(id).click();
      const input = (id, value) => { node(id).value = value; };
      const text = id => node(id).textContent;
      const equal = (actual, expected, label) => {
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
          throw Error(label + ': ' + JSON.stringify(actual) + ' expected ' + JSON.stringify(expected));
        }
      };
      const toast = fragment => equal(text('_dbg_toast').includes(fragment), true, fragment);
      const errors = [];
      const consoleError = console.error;
      console.error = (...args) => errors.push(args.map(String).join(' '));
      try {
        const panel = node('_dbg_panel');
        equal(panel.classList.contains('dbg-visible'), false, 'collapsed by default');
        click('_dbg_corner');
        equal(panel.classList.contains('dbg-visible'), true, 'corner opens');
        const resourceSection = panel.querySelector('[data-sec="rs"]');
        resourceSection.querySelector('.dbg-section-header').click();
        equal(resourceSection.classList.contains('dbg-open'), true, 'section opens');

        // Resource fields compare relative, absolute, blank and invalid inputs together.
        input('_dbg_rs_fac', 'wei');
        const res = G.factions.wei.res;
        const food = G.cities.xuchang.storage;
        const otherFood = G.cities.chengdu.storage;
        const { gold, wood, iron } = res;
        input('_dbg_rs_gold', ' +12.5 ');
        input('_dbg_rs_wood', '');
        input('_dbg_rs_iron', '-Infinity');
        input('_dbg_rs_horse', '14.9');
        input('_dbg_rs_rep', '150');
        input('_dbg_rs_food', '+10');
        click('_dbg_rs_apply');
        equal([res.gold, res.wood, res.iron, res.horses, G.reputation.wei,
          G.cities.xuchang.storage, G.cities.chengdu.storage],
        [Math.floor(gold + 12.5), wood, iron, 14, 100, food + 10, otherFood], 'resource writes');
        for (const key of ['gold', 'wood', 'iron', 'horse', 'rep', 'food']) input('_dbg_rs_' + key, 'x');
        click('_dbg_rs_apply');
        toast('没有有效输入');
        equal(res.gold, Math.floor(gold + 12.5), 'invalid input preserves money');
        input('_dbg_rs_a', 'wei');
        input('_dbg_rs_b', 'wei');
        click('_dbg_rs_setrel');
        toast('两势力相同');
        input('_dbg_rs_b', 'shu');
        input('_dbg_rs_status', 'ally');
        input('_dbg_rs_rel', '+10');
        click('_dbg_rs_setrel');
        equal(['wei-shu', 'shu-wei'].map(key => [G.diplo[key].status, G.diplo[key].rel]),
          [['ally', 50], ['ally', 50]], 'symmetric relation and relative fallback');

        // Drive a controlled event through the actual panel without running AI or event effects.
        const eventSelect = node('_dbg_ev_id');
        eventSelect.add(new Option('R139 event fixture', 'r139-debug'));
        input('_dbg_ev_id', 'r139-debug');
        input('_dbg_ev_fac', 'wei');
        const originalRandom = Math.random;
        const originalShow = _showEventToPlayer;
        const shown = [];
        _showEventToPlayer = ({ def, ctx }) => shown.push([def.id, ctx.fid]);
        const event = { id: 'r139-debug', name: 'R139 event fixture', condition: () => null };
        EVENT_DEFS.push(event);
        try {
          click('_dbg_ev_fire');
          const box = node('_dbg_ev_diag_box');
          equal([box.style.display, box.textContent.includes('0/100'), shown.length],
            ['block', true, 0], 'failed condition diagnosis');
          eventSelect.dispatchEvent(new Event('change'));
          equal([box.style.display, box.textContent], ['none', ''], 'selection clears diagnostics');
          event.condition = () => Math.random() === 0.001 ? {} : null;
          node('_dbg_ev_luck').checked = true;
          click('_dbg_ev_fire');
          equal([shown, Math.random === originalRandom], [[['r139-debug', 'wei']], true],
            'forced roll delivered and restored');
          event.condition = () => { throw Error('fixture: condition failed'); };
          click('_dbg_ev_diag');
          equal(box.textContent.includes('抛异常'), true, 'probe reports condition exceptions');
          equal(Math.random === originalRandom, true, 'probe restored random');
          input('_dbg_ev_id', '');
          click('_dbg_ev_fire');
          toast('事件不存在');
        } finally {
          EVENT_DEFS.pop();
          _showEventToPlayer = originalShow;
        }

        // Stub only the turn engine while exercising the panel's async state machine.
        const originalFastForward = fastForwardTurns;
        let release;
        const calls = [];
        try {
          fastForwardTurns = n => {
            calls.push(n);
            return new Promise(resolve => { release = resolve; });
          };
          input('_dbg_tt_n', '0');
          click('_dbg_tt_go');
          toast('无效数字');
          equal(calls, [], 'invalid count never reaches engine');
          panel.querySelector('[data-ff="5"]').click();
          equal([_debug.fastForwardActive, text('_dbg_tt_status').includes('5')],
            [true, true], 'running status');
          click('_dbg_tt_go');
          panel.querySelector('[data-ff="1"]').click();
          toast('已在快进中');
          equal(calls, [5], 'duplicate starts blocked');
          release();
          await Promise.resolve();
          equal([_debug.fastForwardActive, text('_dbg_tt_status')], [false, '已完成 +5 旬'],
            'completed status');
          fastForwardTurns = async () => { throw Error('fixture: turn failed'); };
          input('_dbg_tt_n', '3');
          click('_dbg_tt_go');
          await Promise.resolve();
          equal([_debug.fastForwardActive, text('_dbg_tt_status')], [false, '出错: fixture: turn failed'],
            'failed status unlocks panel');
          fastForwardTurns = undefined;
          click('_dbg_tt_go');
          toast('fastForwardTurns不存在');
        } finally {
          fastForwardTurns = originalFastForward;
        }

        const slot = (op, n) => panel.querySelector('[data-sv="' + op + '"][data-n="' + n + '"]').click();
        equal(text('_dbg_sv_label_1'), '(空)', 'fresh memory slot');
        slot('load', 2);
        toast('槽位为空');
        const savedMoney = G.factions.wei.res.gold;
        slot('save', 1);
        toast('Slot1 已存');
        const meta = JSON.parse(localStorage.getItem('_dbg_slot_meta_1'));
        equal([meta.fac, meta.turn, text('_dbg_sv_label_1').includes('第' + meta.turn + '旬')],
          ['wei', G.turn, true], 'saved metadata and label');
        G.factions.wei.res.gold += 777;
        slot('load', 1);
        toast('Slot1 已读');
        equal(G.factions.wei.res.gold, savedMoney, 'memory slot restored game data');

        const originalConfirm = window.confirm;
        try {
          window.confirm = () => false;
          slot('del', 1);
          equal(Boolean(localStorage.getItem('_dbg_slot_1')), true, 'cancel deletion preserves data');
          localStorage.setItem('_dbg_slot_meta_2', '{');
          window.confirm = () => true;
          slot('del', 1);
          equal([localStorage.getItem('_dbg_slot_1'), localStorage.getItem('_dbg_slot_meta_1'),
            text('_dbg_sv_label_1'), text('_dbg_sv_label_2')],
          [null, null, '(空)', '(损坏)'], 'confirmed deletion and malformed metadata label');
          window.debugTestStorageBlocked = true;
          slot('save', 2);
          toast('localStorage不可用');
          slot('load', 2);
          toast('localStorage不可用');
        } finally {
          window.debugTestStorageBlocked = false;
          window.confirm = originalConfirm;
        }
        equal(errors.map(error => error.split('Error: ').at(-1)),
          ['没有有效输入', '两势力相同', 'fixture: turn failed', '槽位为空',
            'localStorage不可用', 'localStorage不可用'], 'reported failures');
      } finally {
        console.error = consoleError;
      }
    });
    console.log('PASS r139-debug-controls');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
