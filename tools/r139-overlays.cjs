'use strict';
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r139-overlays', async page => {
  await page.evaluate(() => {
    const check = (condition, description) => { if (!condition) throw Error(description); };
    const byId = id => document.getElementById(id);
    const click = selector => {
      const element = document.querySelector(selector);
      check(element, 'missing control: ' + selector);
      element.click();
    };
    const city = G.cities.xuchang;
    const fid = G.playerFac;
    const food = getCityFoodCost(city).total;
    check(food > 0, 'grain fixture requires positive consumption');

    // White-box stock levels exercised through the real map controls.
    click('#ov-btn-food');
    const overlay = byId('ovRoot');
    const center = hexToPixel(CITY_MAP.xuchang.q, CITY_MAP.xuchang.r);
    const transform = 'translate(' + center.x.toFixed(1) + ',' + center.y.toFixed(1) + ')';
    const stock = city.storage;
    for (const [turns, fill] of [[3, '175,50,40'], [30, '165,130,55'], [80, '60,120,70']]) {
      city.storage = Math.ceil(turns * food);
      renderOverlay();
      check([...overlay.querySelectorAll('path')].some(path =>
        path.getAttribute('transform') === transform &&
        path.getAttribute('fill').startsWith('rgba(' + fill + ',')), 'city hex stock color at ' + turns);
    }
    city.storage = stock;
    _mapTx += 20;
    const layer = overlay.firstElementChild;
    renderOverlayTransformOnly();
    check(overlay.firstElementChild === layer && layer.getAttribute('transform') === _overlayTransformAttr(),
      'map pan keeps stock layer and updates transform');
    layer.remove();
    renderOverlayTransformOnly();
    check(overlay.firstElementChild !== layer && overlay.textContent.includes('20~60'), 'missing layer rebuilt');
    click('#ov-btn-food');
    check(!overlay.firstElementChild, 'food overlay toggle clears layer');

    // White-box legacy state without a fog ledger. The supply view still excludes water.
    const fog = G.fog;
    delete G.fog;
    const water = Object.keys(HEX_TERRAIN).find(key => HEX_TERRAIN[key] === 'water');
    check(water && _playerFogLevelAtKey(water) === FOG_VISIBLE, 'legacy fog fallback');
    const river = hparse(water);
    const riverPx = hexToPixel(river.col, river.row);
    const riverTransform = 'translate(' + riverPx.x.toFixed(1) + ',' + riverPx.y.toFixed(1) + ')';
    click('#ov-btn-supply');
    check(overlay.textContent.includes('\u8865\u7ed9\u8986\u76d6'), 'supply legend');
    const riverPaths = [...overlay.querySelectorAll('path')].filter(path => path.getAttribute('transform') === riverTransform);
    check(riverPaths.length <= 1, 'no supply tint over river');
    click('#ov-btn-supply');
    G.fog = fog;

    // A food alert may outlive a donor. Exercise both its fallback and successful action.
    const donor = Object.values(G.cities).find(other => other.id !== city.id &&
      other.fac === fid && cityDist(city.id, other.id) > 2);
    check(donor, 'long-haul donor exists');
    const card = { cityId: city.id, cityName: city.name, turns: Infinity };
    G.foodAlertCards = [card];
    renderFoodAlerts();
    check(byId('foodAlerts').textContent.includes('\u221e') &&
      !byId('foodAlerts').querySelector('[onclick^="confirmFA"]'), 'no donor has no transfer option');
    confirmFALong(city.id);
    check(G.foodAlertCards.length === 1 && _doFATransfer(city.id) === 0, 'no donor leaves state unchanged');
    click('#foodAlerts [onclick^="dismissFA"]');
    check(!G.foodAlertCards.length && !byId('foodAlerts').textContent.trim(), 'dismiss clears card');

    G.foodAlertCards = [{ ...card, donor }];
    delete G.supplyLines;
    donor.storage = 100000;
    donor.transferCD = 0;
    const queueBefore = G.transfers.length;
    renderFoodAlerts();
    click('#foodAlerts [onclick^="confirmFALong"]');
    check(G.transfers.length === queueBefore + 1 && G.supplyLines[city.id]?.fromId === donor.id,
      'long haul schedules grain and stores supply line');
    check(!G.foodAlertCards.length && byId('supplyLinePanel').textContent.includes(donor.name),
      'long haul clears warning and appears in supply list');

    // Controlled unit stack, including the large-troop formatter.
    const name = G.generals[fid].find(g => g.role !== 'ruler').name;
    const unit = battleFixture.army(fid, name, 12300);
    battleFixture.stage(unit);
    showStackPicker({ clientX: 100, clientY: 100 }, [unit]);
    check(byId('stackPickerList').textContent.includes('1.2\u4e07'), 'large stack displays scaled troops');
    click('#stackPickerList .sp-row');
    check(G.selUnitId === unit.id && byId('stackPicker').style.display === 'none', 'stack entry selects and closes');

    // White-box injury/growth and deferred wild definitions rendered in the general list.
    const general = G.generals[fid].find(g => g.name === name);
    G.genWounded = { [name]: G.turn + 1 };
    G.genStatBase = { [name]: { com: general.com - 2 } };
    G.wildPool.push('unavailable-definition');
    G.selFac = fid;
    switchTab('gen');
    const row = [...document.querySelectorAll('.gen-item')].find(el =>
      el.getAttribute('onclick') === "openGenProfile('" + name + "','" + fid + "')");
    check(row && row.textContent.includes('\u91cd\u4f24'), 'general list shows injury');
    const attrs = [...row.querySelectorAll('.attr')].map(el => el.textContent);
    check(attrs[0].endsWith('+2') && attrs[1].endsWith('\u2193') &&
      attrs[2].endsWith('\u2193') && !attrs[3].includes('\u2193'), 'injury and growth on their respective stats');
    check(!document.body.textContent.includes('unavailable-definition'), 'missing wild definition skipped');

    // Appointment preview for early saves missing an individual loyalty entry.
    city.prefect = name;
    delete G.genLoyalty[name];
    const senior = ALL_POSTS.find(post => post.tier === 1);
    const preview = getPostAppointmentPreview(name, senior.name, fid);
    check(preview[0].includes('\u51cf\u534a') && preview[1].includes('+0') &&
      preview[2].includes('\u4e00\u54c1'), 'senior prefect appointment preview');
    showPostAppointmentTip(new MouseEvent('mouseenter', { clientX: 100, clientY: 100 }), name, senior.name, fid);
    check(byId('_tip').textContent.includes('\uff0d') && byId('_tip').textContent.includes('\uff0b'),
      'appointment tooltip marks costs and benefits');
    hideTip();

    // Controlled profile relationships, including the absent optional ledger in older saves.
    G.intimacy = { [name + '|zero']: 0, [name + '|rival']: -30, ['enemy|' + name]: -55 };
    openGenProfile(name, fid);
    const profile = byId('gpmBody');
    check(profile.textContent.includes('rival') && profile.textContent.includes('enemy') &&
      !profile.textContent.includes('zero') && !profile.textContent.includes('\u2500\u2500 \u53cb\u597d'), 'negative-only relationship panel');
    closeGenProfile();
    delete G.intimacy;
    openGenProfile(name, fid);
    check(profile.textContent.includes('\u5c1a\u65e0\u8bb0\u8f7d\u5728\u518c'), 'legacy profile without intimacy shows empty state');
    closeGenProfile();
  });
});

module.exports = { run };
