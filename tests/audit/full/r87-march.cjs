'use strict';

const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const saveButton = 'button[title="存档/读档"]';
const menuButton = 'button[title="返回主菜单"]';
const closePanel = '#saveOverlay button[onclick="closeSaveLoadPanel()"]';
const rowFor = (page, slot) => page.locator(`.save-slot[data-slot="${slot}"]`);

async function save(page, slot, allowed = true) {
  await page.locator(saveButton).click();
  const row = rowFor(page, slot);
  await row.waitFor();
  await row.click();
  await page.locator('#spBtnAction').click();
  if (allowed) await row.locator('.slot-fac').waitFor();
  else {
    await page.waitForFunction(() => [...document.querySelectorAll('.notif')].some(el =>
      el.textContent.includes('行军结束后再存档')));
    assert.equal(await row.locator('.slot-fac').count(), 0);
  }
  await page.locator(closePanel).click();
  await page.locator('#saveOverlay').waitFor({state: 'detached'});
}

async function load(page, slot) {
  await page.locator(menuButton).click();
  await page.waitForFunction(() => document.getElementById('tsLoadBtn')?.disabled === false);
  await page.locator('#tsLoadBtn').click();
  await rowFor(page, slot).locator('.slot-fac').waitFor();
  await rowFor(page, slot).click();
  await page.locator('#spBtnAction').click();
  await page.locator('#titleScreen').waitFor({state: 'detached'});
  await page.locator('#saveOverlay').waitFor({state: 'detached'});
}

async function stage(page) {
  return page.evaluate(() => {
    const {army, stage, roll} = battleFixture;
    const town = CITY_MAP.xuchang;
    const commander = army('wei', '张辽', 3600, {
      type: 'heavy', pos: {col: town.q, row: town.r}, status: 'garrison',
    });
    stage(commander);
    G.selUnitId = commander.id;
    runAI = async () => {};
    runRebelAI = rollEventsV2 = () => {};
    roll(0.99);
    window.confirm = () => true;
    const exec = _execInstantMarch;
    const calls = window.marchCalls = [];
    let starting = null;

    // Hold exactly the first sleep in each genuine march. Later waits complete immediately.
    // Game entry points, path calculation, AP writes, rendering, storage and tick code stay live.
    sleep = ms => {
      if (!starting) return Promise.resolve();
      starting.firstSleep = ms;
      const call = starting;
      return new Promise(resolve => { call.release = resolve; });
    };
    _execInstantMarch = (unit, walkPath, apLeftAfter, remainPath, ...args) => {
      const call = {
        unit,
        walk: walkPath.map(({col, row}) => [col, row]),
        rest: remainPath.map(({col, row}) => [col, row]),
        apLeftAfter,
        epoch: _claudeAIGameEpoch,
        done: false,
      };
      calls.push(call);
      starting = call;
      const motion = exec(unit, walkPath, apLeftAfter, remainPath, ...args);
      starting = null;
      return motion.finally(() => {
        call.done = true;
        call.exitEpoch = _claudeAIGameEpoch;
        call.actorIsCurrent = G.units.includes(unit);
      });
    };
    updateFog('wei');
    renderAll();
    return commander.id;
  });
}

function read(page, id) {
  return page.evaluate(id => {
    const u = G.units.find(u => u.id === id);
    return {
      epoch: _claudeAIGameEpoch,
      turn: G.turn,
      march: _marchAnimating,
      disabled: document.getElementById('btnTurn').disabled,
      pos: [u.hq, u.hr],
      troops: getUnitTroops(u),
      ap: u._apRemaining ?? null,
      status: u.status,
      path: u.hexPath.map(p => [p.col, p.row]),
      target: u.movePath.slice(),
    };
  }, id);
}

function traces(page) {
  return page.evaluate(() => window.marchCalls.map(({unit, release, ...trace}) => ({
    ...trace, actor: [unit.hq, unit.hr, unit._apRemaining],
  })));
}

const stable = ({epoch, march, disabled, ...data}) => data;

async function marchTo(page, id, destination, index = 0) {
  await page.evaluate(id => {
    G.selUnitId = id;
  }, id);
  await page.locator(`.city-g[data-city-id="${destination}"]`).waitFor();
  await page.evaluate(destination => {
    const click = () => document.querySelector('.city-g[data-city-id="' + destination + '"]')
      .dispatchEvent(new MouseEvent('click', {bubbles: true}));
    click();
    if (!_marchAnimating) click();
  }, destination);
  await page.waitForFunction(index => !!window.marchCalls[index]?.release, index);
}

async function release(page, index) {
  await page.evaluate(index => window.marchCalls[index].release(), index);
  await page.waitForFunction(index => window.marchCalls[index].done, index);
}

async function advance(page) {
  await page.locator('#btnTurn').click();
  await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);
}

const saveDuringMarch = battleCase('r87-march-save', async page => {
  const id = await stage(page);
  const origin = await read(page, id);
  await marchTo(page, id, 'xuzhou');
  const first = await read(page, id);
  const [trace] = await traces(page);
  assert.equal(trace.firstSleep, 140);
  assert.ok(trace.walk.length > 1 && trace.rest.length > 0);
  assert.deepEqual(first.pos, trace.walk[0]);
  assert.deepEqual([first.status, first.path, first.target, first.march, first.disabled],
    ['march', [], ['xuzhou'], true, true]);
  await save(page, 1, false);
  await release(page, 0);

  const settled = await read(page, id);
  assert.deepEqual(settled.pos, trace.walk.at(-1));
  assert.deepEqual(settled.path, trace.rest);
  assert.equal(settled.ap, trace.apLeftAfter);
  await save(page, 2);
  await advance(page);
  const direct = await read(page, id);

  await load(page, 2);
  assert.deepEqual(stable(await read(page, id)), stable(settled));
  await advance(page);
  assert.deepEqual(stable(await read(page, id)), stable(direct));

  assert.deepEqual(direct.pos, [62, 24]);
  assert.equal(direct.path.length, 4);
  console.log(JSON.stringify({phase: 'mid-save', origin, trace, first, settled, direct}));
});

async function run(launch) {
  await saveDuringMarch(launch);
}

module.exports = {run};
