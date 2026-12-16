'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const shortcuts = battleCase('r139-shortcuts-and-previews', async page => {
  const seen = await page.evaluate(() => {
    const el = id => document.getElementById(id);
    const press = (key, target = document.body) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const rows = [];
    const { army, stage, field, at } = battleFixture;
    const name = '\u5f20\u8fbd';
    const player = army('wei', name, 6500);
    const enemy = army('shu', '\u9b4f\u5ef6', 4200, { pos: hexNeighbors(...at(field))[0] });
    stage(player, enemy);
    const city = Object.values(G.cities).find(c => c.fac === G.playerFac && canMigrate(c.id).ok);
    if (!city) throw Error('Missing eligible migration source');
    const dst = G.cities[getMigrateTargets(city.id)[0]];
    const keyReport = { type: 'retreat', node: 'R139 keyboard report', atkFac: 'wei', defFac: 'shu',
      atkNames: name, defNames: 'Enemy', _atkUnitIds: [], _defUnitIds: [] };
    for (const key of ['Enter', ' ', 'Escape']) {
      _battleReports.push({ ...keyReport });
      showNextBattleReport();
      if (el('battleModal').style.display !== 'flex') throw Error('Keyboard report did not open');
      const prevented = press(key, el('battleModal').querySelector('button'));
      rows.push([key, prevented, !_currentBattleReport && el('battleModal').style.display === 'none']);
    }

    openRecruitModal(city.id);
    // Stage generic content, then open a real battle confirmation. The
    // keyboard listener is the inline body listener throughout this test.
    el('genericModal').style.display = 'flex';
    const decision = { playerSide: [player], enemySide: [enemy], playerIsAttacker: true,
      nodeLabel: 'R139 keyboard confirmation' };
    _pendingBattleConfirms.push(decision);
    _showNextBattleConfirm();
    press('Escape', el('bcBtnFight'));
    const blocked = _currentBattleConfirm === decision && el('battleConfirmModal').style.display === 'flex' &&
      el('genericModal').style.display === 'flex' && el('recruitModal').style.display === 'flex';
    _currentBattleConfirm = null;
    el('battleConfirmModal').style.display = 'none';
    press('Escape');
    const genericFirst = el('genericModal').style.display === 'none' && el('recruitModal').style.display === 'flex';
    press('Escape');
    const recruitClosed = el('recruitModal').style.display === 'none' && !_rm.open;

    G.activeTab = 'city';
    G.selCity = city.id;
    city.pop = 90000;
    updateFog(G.playerFac);
    renderRight();
    const smallQueue = el('rightContent').textContent.includes('\u961f\u5217' + city.buildQueue.length + '/1');
    city.pop = 120000;
    renderRight();
    const largerQueue = el('rightContent').textContent.includes('\u961f\u5217' + city.buildQueue.length + '/2');
    const button = el('rightContent').querySelector('button[onclick^="showMigrateDialog("]');
    if (!button) throw Error('Missing city migration action');
    const startingPop = [city.pop, dst.pop];
    const startingStorage = dst.storage;
    // Derive stores for a seven-turn warning from the live city economy.
    dst.garrison = 200000;
    const deficit = getMigrationPlan(city, .5).arrivedPop * .0004 - getCityFoodNet(dst);
    if (!(deficit > 0)) throw Error('Fixture destination must have negative food income');
    dst.storage = deficit * 7;
    button.click();
    if (el('_migDst')?.value !== dst.id) throw Error('Unexpected destination in migration dialog');
    const preview = el('_migPreview');
    const amber = [...preview.querySelectorAll('span')].some(node =>
      node.textContent.startsWith('7.0') && node.style.color === 'rgb(138, 106, 16)');
    preview.querySelector('span').click();
    const insideKeptOpen = preview.isConnected;
    el('_migCancel').click();
    dst.storage = 0;
    button.click();
    const zeroPreview = el('_migPreview');
    const red = [...zeroPreview.querySelectorAll('span')].some(node =>
      node.textContent.startsWith('0.0') && node.style.color === 'rgb(192, 48, 48)');
    const slider = el('_migSlider');
    slider.value = '30';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    const sliderUpdated = el('_migRatio').textContent === '30%' &&
      el('_migPreview').textContent.includes(fmt(getMigrationPlan(city, .3).arrivedPop));
    let overlay = slider;
    while (overlay.parentElement !== document.body) overlay = overlay.parentElement;
    overlay.click();
    const cancelled = !el('_migPreview') && city.pop === startingPop[0] && dst.pop === startingPop[1] &&
      !G._migratedThisTurn;
    dst.storage = startingStorage;

    // Stage diplomacy states and exercise the rendered faction-card link.
    const relation = G.diplo['wei-shu'];
    relation.status = 'enemy';
    renderLeft();
    const hostileHidden = !el('factionList').querySelector('.fc.shu');
    relation.status = 'ally';
    renderLeft();
    const ally = el('factionList').querySelector('.fc.shu');
    const allyVisible = !!ally?.querySelector('.fc-stage') &&
      ally.querySelectorAll('.fc-s .clickable-val').length === 5;
    ally.click();
    const allySelected = G.selFac === 'shu' && !!el('factionList').querySelector('.fc.shu.active');
    const alliedCity = Object.values(G.cities).find(c => c.fac === 'shu');
    G.selCity = alliedCity.id;
    const { q, r } = CITY_MAP[alliedCity.id];
    G.fog[G.playerFac][hkey(q, r)] = FOG_VISIBLE;
    renderRight();
    const alliedDetails = el('rightContent').textContent.includes(alliedCity.name) &&
      el('rightContent').textContent.includes('\u961f\u5217') &&
      !el('rightContent').querySelector('button[onclick^="showMigrateDialog("]');
    relation.status = 'enemy';
    renderLeft();
    const renewedHostility = !el('factionList').querySelector('.fc.shu');
    return { rows, blocked, genericFirst, recruitClosed, smallQueue, largerQueue, amber, red,
      insideKeptOpen, sliderUpdated, cancelled, hostileHidden, allyVisible, allySelected, alliedDetails, renewedHostility };
  });
  assert.deepEqual(seen.rows, [['Enter', true, true], [' ', true, true], ['Escape', false, true]]);
  for (const [key, value] of Object.entries(seen)) {
    if (key !== 'rows') assert.equal(value, true, key);
  }
});

async function run(launch) {
  await shortcuts(launch);
}

module.exports = { run };
