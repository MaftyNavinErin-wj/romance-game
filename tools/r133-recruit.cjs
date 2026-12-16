'use strict';

const { setup } = require('../tests/audit/full/r4-battles.cjs');

async function prepare(page) {
  await setup(page, 'field');
  await page.evaluate(() => {
    const fac = G.factions.wei;
    const city = G.cities.xuchang;
    const rich = Object.fromEntries(Object.keys(fac.res).map(resource => [resource, 100000]));
    const names = G.generals.wei.map(g => g.name);
    const [multi, single] = [names.find(n => GEN_CLASS[n]?.length > 1), names.find(n => GEN_CLASS[n]?.length === 1)];
    const [other, extra] = names.filter(n => n !== multi && n !== single).slice(0, 2);
    function eq(actual, expected, label) {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
      }
    }
    function inputEvent(attr, action, value) {
      const el = document.querySelector('[' + attr + '=' + JSON.stringify(action) + ']');
      if (!el || el.disabled) throw Error('Missing enabled control: ' + action);
      if (attr === 'oninput') {
        el.value = value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } else el.click();
    }
    const click = action => inputEvent('onclick', action);
    const toggle = action => inputEvent('onchange', action);
    const input = (action, value) => inputEvent('oninput', action, value);
    const shown = id => document.getElementById(id).style.display === 'flex';
    const squad = (genName = other, type = 'heavy', troops = 1000) =>
      ({ genName, type, troops, maxTroops: troops, morale: 80 });
    const unit = (squads = [squad()]) => Object.assign(createUnit({
      fac: 'wei', spawnCityId: city.id, squads,
    }), { hq: CITY_MAP[city.id].q, hr: CITY_MAP[city.id].r, status: 'garrison', mobilizingTurns: 0 });
    const wallet = () => ({ ...fac.res });
    const beforePayment = () => ({
      resources: wallet(), city: [city.morale, city.popQuality, city.recruitedThisTurn],
      units: G.units.map(u => [u.id, u.mobilizingTurns, u.squads.map(sq => [sq.genName, sq.type, sq.troops, sq.maxTroops])]),
      pools: Object.values(G.cities).filter(c => c.billetPool?.length).map(c => [c.id, c.billetPool.map(e => ({ ...e }))]),
    });
    const denied = (operation, label) => {
      const before = beforePayment();
      operation();
      eq(beforePayment(), before, label);
    };
    const charge = (before, gold, materials, label) => {
      const after = { ...before, gold: before.gold - gold };
      for (const [r, value] of Object.entries(materials)) after[r] -= value;
      eq(wallet(), after, label);
    };
    const billet = (genName, type, troops, level = 3) =>
      ({ genName, type, troops, maxTroops: troops, level, readyTurn: G.turn });
    G.units = [];
    G.genRetainers = {};
    for (const c of Object.values(G.cities)) {
      c.billetPool = [];
      if (c.fac === 'wei' && [multi, single, other, extra].includes(c.prefect)) c.prefect = null;
    }
    if ([multi, single, other, extra].includes(fac.strategist)) fac.strategist = null;
    city.recruitedThisTurn = false;
    city.pop = 80000;
    city.morale = 70;
    city.popQuality = 80;
    city.buildings = { ...city.buildings, barracks: 1 };
    const funds = values => Object.assign(fac.res, rich, values);
    funds();
    window.recruitAudit = { fac, city, eq, click, toggle, input, shown, squad, unit,
      wallet, beforePayment, denied, charge, billet, funds, multi, single, other, extra };
  });
}

async function recruit(page) {
  await page.evaluate(() => {
    const { fac, city, eq, click, toggle, input, shown, unit, wallet, denied, charge, billet, funds,
      multi, single, other, extra } = recruitAudit;
    const open = () => openRecruitModal(city.id);
    const select = (slot, gen) => click("rmPickGen('" + slot + "','" + gen + "')");
    const type = (slot, tid) => click("rmPickType('" + slot + "','" + tid + "')");
    const edit = slot => click("rmEditSlot('" + slot + "')");
    const enable = slot => toggle("rmToggleSub('" + slot + "',this.checked)");
    const fill = (slot, n) => input("rmSetTroops('" + slot + "',this.value,this)", n);

    denied(() => openRecruitModal('missing'), 'missing recruit city');
    city.recruitedThisTurn = true;
    denied(open, 'city already recruited');
    eq(shown('recruitModal'), false, 'invalid recruitment kept modal closed');
    city.recruitedThisTurn = false;
    city._yibingBuff = { expiresAt: G.turn + 2 };
    const discountedTech = Object.entries(TECH_TREE).find(([, tech]) => tech.effect?.recruitCostMult < 0);
    if (discountedTech) fac._tech.researched.add(discountedTech[0]);
    open();
    denied(confirmRecruit, 'incomplete selection');
    edit('sub1');
    edit('sub2');
    eq(_rm.editSlot, 'main', 'inactive slots cannot be edited');

    for (const [slot, name] of [['main', multi], ['sub1', single], ['sub2', other]]) {
      if (slot !== 'main') enable(slot);
      setRetainers(name, 700, 'heavy');
      select(slot, name);
      eq(_rm[slot + 'Type'], 'heavy', 'retainer type on ' + slot);
      rmPickType(slot, 'light');
      eq(_rm[slot + 'Type'], 'heavy', 'stale incompatible type click rejected');
      setRetainers(name, 0);
      if (slot !== 'main') enable(slot);
    }
    click('closeRecruitModal()');
    denied(confirmRecruit, 'closed modal cannot confirm');

    const farCity = Object.values(G.cities).find(c => CITY_MAP[c.id] &&
      hexDist(CITY_MAP[c.id].q, CITY_MAP[c.id].r, CITY_MAP[city.id].q, CITY_MAP[city.id].r) > 10);
    city.billetPool = [billet(multi, 'heavy', 2300), billet(single, 'heavy', 800)];
    farCity.billetPool = [billet(other, 'heavy', 800)];
    open();
    select('main', multi);
    eq(_rm.mainTroops, 2300, 'main billet minimum');
    rmPickType('main', 'light');
    eq(_rm.mainType, 'heavy', 'billet type remains locked');
    fill('main', '100');
    eq(_rm.mainTroops, 2300, 'editor cannot discard billet retainers');
    enable('sub1');
    select('sub1', single);
    eq(_rm.sub1Troops, 800, 'first auxiliary billet minimum');
    enable('sub2');
    select('sub2', other);
    eq(_rm.sub2Troops, 800, 'second auxiliary billet minimum');
    click("rmAdjTroops('sub2',500)");
    fill('sub2', '1000');
    eq(_rm.sub2Troops, 1000, 'second auxiliary edited');
    // White-box cap change while editing exercises each slot's clamp.
    const maxUnit = getUnitMax;
    try {
      getUnitMax = () => 4300;
      for (const slot of ['main', 'sub1', 'sub2']) {
        edit(slot);
        fill(slot, '5000');
        eq(_rm.mainTroops + _rm.sub1Troops + _rm.sub2Troops, 4300, 'total limit clamps ' + slot);
      }
    } finally { getUnitMax = maxUnit; }
    edit('main');
    fill('main', '2800');
    edit('sub1');
    fill('sub1', '900');
    edit('sub2');
    fill('sub2', '1000');

    city.billetPool[0].readyTurn++;
    denied(confirmRecruit, 'in-transit retainers');
    city.billetPool[0].readyTurn--;
    const army = unit();
    G.units = Array(MAX_FIELD_UNITS_ABS).fill(army);
    denied(confirmRecruit, 'field unit limit');
    G.units = [];
    funds({ gold: 0, iron: 0 });
    renderRecruitModal();
    eq(document.querySelector('#recruitModal .rm-cost-bad') !== null, true, 'shortages are shown');
    denied(confirmRecruit, 'recruit gold insufficient');
    funds({ iron: 0 });
    denied(confirmRecruit, 'recruit iron insufficient');
    funds();
    renderRecruitModal();
    const before = wallet();
    const gold = calcRecruitCost('wei', city.id, 800, 1);
    const materials = mergeMatCosts(...[500, 100, 200].map(n => calcSlotMatCost('heavy', n)));
    click('confirmRecruit()');
    eq(shown('recruitModal'), false, 'paid recruitment closes');
    eq(G.units.at(-1).squads.map(sq => [sq.genName, sq.maxTroops]), [[multi, 2800], [single, 900], [other, 1000]], 'three-squad roster');
    eq([city.billetPool.length, farCity.billetPool.length, getRetainers(multi), getRetainers(other)], [0, 0, 2300, 800], 'billet transfer');
    eq(G.units.at(-1).mobilizingTurns > 1, true, 'distant billet adds mobilization time');
    charge(before, gold, materials, 'only new recruits cost gold and materials');
    denied(() => { confirmRecruit(); open(); }, 'replay and per-turn cooldown');

    city.recruitedThisTurn = false;
    // A short draft without billet reserves also exercises cancellation.
    open();
    select('main', extra);
    if (!_rm.mainType) type('main', 'light');
    fill('main', '500');
    denied(() => click('closeRecruitModal()'), 'cancel recruit preserves all state');
  });
}

async function expand(page) {
  await page.evaluate(() => {
    const { city, eq, click, input, shown, squad, unit, wallet, denied, charge, funds } = recruitAudit;
    const army = unit();
    const [sq] = army.squads;
    G.units = [army];
    const open = () => openExpandModal(army.id, 0);
    const fill = n => input('exSet(this.value,this)', n);
    const status = () => shown('expandModal');
    denied(() => openExpandModal('missing', 0), 'missing army');
    denied(() => openExpandModal(army.id, 6), 'missing squad');
    sq._musterTarget = 1200;
    denied(open, 'mustering expansion blocked');
    sq._musterTarget = null;
    army.status = 'halt';
    denied(open, 'marching army expansion blocked');
    army.status = 'garrison';
    city.fac = 'shu';
    denied(open, 'hostile city expansion blocked');
    city.fac = 'wei';
    sq.maxTroops = getSquadMax('wei');
    denied(open, 'squad cap blocks expansion');
    sq.maxTroops = 1000;
    army.squads.push(squad(), squad());
    army.squads[1].maxTroops = getUnitMax('wei') - 2000;
    denied(open, 'unit cap blocks expansion');
    army.squads.splice(1);
    eq(status(), false, 'all guards left it closed');
    open();
    denied(() => click('closeExpandModal()'), 'cancel expansion');
    denied(() => { exAdj(500); exSet(2000); confirmExpand(); }, 'stale controls after cancellation');

    city._yibingBuff = { expiresAt: G.turn + 1 };
    open();
    fill('500');
    const expectQuickGold = calcRecruitCost('wei', city.id, 500, 1);
    const quick = wallet();
    click('confirmExpand()');
    eq([sq.troops, sq.maxTroops, !!sq._musterTarget], [1500, 1500, false], 'immediate expansion');
    charge(quick, expectQuickGold, calcSlotMatCost('heavy', 500), 'immediate expansion paid once');
    denied(confirmExpand, 'repeat immediate expansion');

    open();
    const stale = document.querySelector('#expandModal [onclick="confirmExpand()"]');
    army.squads = [];
    denied(() => { exAdj(500); exSet(2000); stale.click(); }, 'squad removed while editing');
    army.squads = [sq];
    sq.maxTroops = getSquadMax('wei');
    denied(() => stale.click(), 'cap reached while editing');
    sq.maxTroops = 1500;
    funds({ gold: 0, iron: 0 });
    renderExpandModal();
    eq(document.querySelectorAll('#expandModal .rm-cost-bad').length, 2, 'shortage preview');
    denied(() => stale.click(), 'gold expired while editing');
    funds({ iron: 0 });
    denied(() => stale.click(), 'iron expired while editing');
    funds();
    renderExpandModal();
    click('exAdj(500)');
    fill('6000');
    const amt = Math.min(getSquadMax('wei') - 1500, 6000);
    const rate = getMusterRate(city.id);
    const large = wallet();
    const largeGold = calcRecruitCost('wei', city.id, amt, 1);
    click('confirmExpand()');
    eq([sq.troops, sq.maxTroops, sq._musterTarget], [1500 + rate, 1500 + amt, 1500 + amt], 'deferred expansion tracks remaining troops');
    charge(large, largeGold, calcSlotMatCost('heavy', amt), 'deferred expansion paid once');
    denied(confirmExpand, 'repeat deferred expansion');
  });
}

async function addSquad(page) {
  await page.evaluate(() => {
    const { city, eq, click, input, shown, squad, unit, wallet, denied, charge, funds,
      multi, single, other } = recruitAudit;
    const army = unit();
    const [first] = army.squads;
    G.units = [army];
    const open = () => openAddSquadModal(army.id);
    const pick = name => click("asPickGen('" + name + "')");
    const type = tid => click("asPickType('" + tid + "')");
    const fill = n => input('asSetTroops(this.value,this)', n);
    const status = () => shown('addSquadModal');
    denied(() => openAddSquadModal('missing'), 'missing army');
    army.fac = 'shu';
    denied(open, 'foreign army');
    army.fac = 'wei';
    army.squads.push(squad(), squad());
    denied(open, 'three squads at opening');
    army.squads.splice(1);
    army.status = 'halt';
    denied(open, 'outside garrison');
    army.status = 'garrison';
    army.mobilizingTurns = 1;
    denied(open, 'mobilizing army');
    army.mobilizingTurns = 0;
    first._musterTarget = 2000;
    first._mustered = 1000;
    denied(open, 'mustering army');
    first._musterTarget = null;
    city.fac = 'shu';
    denied(open, 'foreign city');
    city.fac = 'wei';
    const roster = G.generals.wei;
    G.generals.wei = roster.filter(g => g.name === other);
    denied(open, 'no idle candidates');
    G.generals.wei = roster;
    eq(status(), false, 'all guards left it closed');

    city._yibingBuff = { expiresAt: G.turn + 1 };
    open();
    type('light');
    denied(confirmAddSquad, 'missing candidate');
    setRetainers(multi, 850, 'heavy');
    pick(multi);
    type('light');
    eq(_as.type, 'heavy', 'renamed type remains locked');
    click('asAdjTroops(-500)');
    denied(() => click('closeAddSquadModal()'), 'cancel adding squad');
    denied(() => { asAdjTroops(500); asSetTroops(2000); confirmAddSquad(); }, 'stale controls after cancellation');

    open();
    pick(single);
    type('heavy');
    const stale = document.querySelector('#addSquadModal [onclick="confirmAddSquad()"]');
    army.squads.push(squad(), squad());
    denied(() => stale.click(), 'slot filled while editing');
    army.squads.splice(1);
    city.fac = 'shu';
    renderAddSquadModal();
    denied(() => stale.click(), 'city lost while editing');
    city.fac = 'wei';
    city.prefect = single;
    denied(() => stale.click(), 'candidate assigned while editing');
    city.prefect = null;
    first.maxTroops = getUnitMax('wei') - 499;
    denied(() => stale.click(), 'fewer than 500 vacancies');
    first.maxTroops = 1000;
    funds({ gold: 0, iron: 0 });
    renderAddSquadModal();
    eq(document.querySelectorAll('#addSquadModal .rm-cost-bad').length, 2, 'shortages shown');
    denied(() => stale.click(), 'insufficient gold');
    funds({ iron: 0 });
    denied(() => stale.click(), 'insufficient iron');
    funds();
    renderAddSquadModal();
    fill('500');
    const quick = wallet();
    const quickGold = calcRecruitCost('wei', city.id, 500, 1);
    click('confirmAddSquad()');
    eq(army.squads.slice(1).map(sq => [sq.genName, sq.troops, sq.maxTroops, !!sq._musterTarget]),
      [[single, 500, 500, false]], 'new squad at strength');
    charge(quick, quickGold, calcSlotMatCost('heavy', 500), 'add squad paid once');
    denied(confirmAddSquad, 'repeat immediate add');
    army.mobilizingTurns = 0;

    open();
    pick(multi);
    fill('4000');
    const large = wallet();
    const largeGold = calcRecruitCost('wei', city.id, 4000, 1);
    click('confirmAddSquad()');
    eq(army.squads.slice(2).map(sq => [sq.genName, sq.troops, sq.maxTroops, sq._musterTarget]),
      [[multi, getMusterRate(city.id), 4000, 4000]], 'new squad progressively musters');
    charge(large, largeGold, calcSlotMatCost('heavy', 4000), 'deferred addition paid once');
    denied(confirmAddSquad, 'repeat deferred add');
  });
}

async function redeploy(page) {
  await page.evaluate(() => {
    const { city, eq, click, toggle, shown, unit, wallet, denied, billet, multi, single, other, extra } = recruitAudit;
    const open = index => openRedeployModal(city.id, index);
    const pick = (index, name) => click("_rdpPickGen(" + index + ",'" + name + "')");
    const aux = (slot, i) => click('_rdpPickAux(' + slot + ',' + i + ')');
    const toggleSlot = slot => toggle('_rdpToggleSub(' + slot + ',this.checked)');
    const submit = () => click('_confirmRedeploy()');
    city.billetPool = [billet(multi, 'heavy', 1000), billet(null, 'light', 700),
      billet(null, 'heavy', 900), billet(other, 'light', 1100)];
    setRetainers(single, 500, 'siege');
    denied(() => open(9), 'missing billet batch');
    city.billetPool[0].readyTurn++;
    denied(() => open(0), 'batch in transit');
    city.billetPool[0].readyTurn--;
    open(1);
    _rdpEditSlot(2);
    eq(_rdp.editSlot, 0, 'inactive slot cannot open');
    pick(0, single);
    eq(document.getElementById('genericModalBody').textContent.includes('无同兵种辅兵可用'), true, 'wrong types filtered');
    pick(0, single);
    denied(submit, 'main general absent');
    denied(() => click('closeModal()'), 'cancel redeploy is free');
    open(0);
    aux(0, 2);
    aux(0, 2);
    aux(0, 2);
    toggleSlot(1);
    pick(1, extra);
    toggleSlot(1);
    toggleSlot(1);
    toggleSlot(2);
    pick(2, single);
    const army = unit();
    G.units = Array(MAX_FIELD_UNITS_ABS).fill(army);
    denied(submit, 'field cap during redeploy');
    G.units = [];
    // External changes between opening and confirmation may alter a reserved entry.
    city.billetPool[0].genName = single;
    denied(submit, 'billet ownership changed');
    city.billetPool[0].genName = multi;
    const before = wallet();
    submit();
    eq(wallet(), before, 'redeploy does not charge');
    eq(shown('genericModal'), false, 'redeploy closes modal');
    eq(G.units.at(-1).squads.map(sq => [sq.genName, sq.troops]), [[multi, 1900]], 'undeployed auxiliary slots skipped');
    eq(city.billetPool.map(e => e.troops), [700, 1100], 'only selected billet batches consumed');
    eq(G.units.at(-1).mobilizingTurns, 2, 'redeploy mobilizes two turns');
  });
}

async function run(launch) {
  const errors = [];
  for (const audit of [recruit, redeploy, expand, addSquad]) {
    const name = 'r133-' + audit.name;
    const { browser, page, consoleCollector } = await launch(name, { templateEvents: true });
    try {
      await prepare(page);
      await audit(page);
      consoleCollector.assertClean();
      console.log('PASS', name);
    } catch (error) {
      errors.push(new Error(name, { cause: error }));
    } finally { await browser.close(); }
  }
  if (errors.length) throw new AggregateError(errors, 'Recruitment modal audit');
}

module.exports = { run };
