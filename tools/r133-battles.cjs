'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const ambush = battleCase('r133-ambush-choices', async page => {
  const outcomes = await page.evaluate(async () => {
    const { army, field, at, stage, roll } = battleFixture;
    const near = hexNeighbors(...at(field))[0];
    const el = id => document.getElementById(id);
    const rows = [];
    _playAmbushBattleAnim = async () => {};
    // Prevent report timers from competing with the next staged contact.
    _fastForward = true;
    for (const [terrain, action, state] of [
      ['water', 'preview', 'ready'], ['plain', 'preview', 'ready'],
      ['forest', 'fight', 'ready'], ['forest', 'fight', 'miss'],
      ['forest', 'fight', 'spent'], ['forest', 'fight', 'stale'], ['forest', 'abort', 'safe'],
    ]) {
      const own = army('wei', '司马懿', 7000, { status: 'ambush' });
      const enemy = army('shu', '魏延', 4200, { pos: near });
      stage(own, enemy);
      const resources = G.factions.wei.res;
      const cost = getFireCost('wei');
      resources.gold = state === 'spent' ? 0 : cost.gold + 500;
      resources.wood = state === 'spent' ? 0 : cost.wood + 500;
      const before = [resources.gold, resources.wood];
      const decision = { playerSide: [own], enemySide: [enemy], ambushBattle: true,
        ambushTerrain: terrain, nodeLabel: 'R133 ambush' };
      _currentBattleConfirm = decision;
      // Reopen as a contact refresh with an old camp fire widget still present.
      if (state === 'ready' && terrain === 'water') _showCampBattleConfirm([own], [enemy], decision.nodeLabel);
      _showAmbushConfirm([own], [enemy], decision.nodeLabel, terrain);
      const checkbox = el('bcFireCheck');
      const preview = el('bcOdds').textContent;
      const oldFireRemoved = !el('bcFireArea');
      if (state === 'stale') {
        enemy.squads[0].troops = 0;
        own.status = 'halt';
      }
      if (state === 'ready' && terrain === 'forest') checkbox.click();
      roll(state === 'ready' ? .002 : .999);
      if (action === 'fight') el('bcBtnFight').click();
      if (action === 'abort') el('bcBtnRetreat').click();
      await Promise.resolve();
      const report = _battleReports[0];
      rows.push({ terrain, action, state, preview, oldFireRemoved, disabled: checkbox.disabled,
        cleared: !_currentBattleConfirm, troopCount: getUnitTroops(own), status: own.status,
        type: report?.type, hit: report?.ambushHit, fire: report?.fireResult?.success,
        spending: before.map((value, index) => value - [resources.gold, resources.wood][index]),
        cost: [cost.gold, cost.wood] });
    }
    return rows;
  });
  const [water, plain, hot, miss, spent, stale, abort] = outcomes;
  assert.match(water.preview, /水路/);
  assert.equal(water.disabled, false);
  assert.equal(plain.disabled, true);
  assert.equal(water.oldFireRemoved, true);
  assert.deepEqual([hot.type, hot.hit, hot.fire], ['ambush', true, true]);
  assert.deepEqual(hot.spending, hot.cost);
  assert.deepEqual([miss.type, miss.hit, miss.fire], ['ambush', false, undefined]);
  assert.equal(spent.disabled, true);
  assert.deepEqual(spent.spending, [0, 0]);
  for (const row of [stale, abort]) {
    assert.equal(row.cleared, true);
    assert.deepEqual([row.type, row.status, row.troopCount], [undefined, 'halt', 7000]);
  }
});

const camp = battleCase('r133-camp-choices', async page => {
  const rows = await page.evaluate(async () => {
    const { army, tile, stage, roll } = battleFixture;
    const forest = tile('forest', ({ col, row }) => hexNeighbors(col, row).some(p =>
      !HEX_CITY[hkey(p.col, p.row)] && getTerrainAt(p.col, p.row) === 'forest'));
    const near = hexNeighbors(forest.col, forest.row).find(p =>
      !HEX_CITY[hkey(p.col, p.row)] && getTerrainAt(p.col, p.row) === 'forest');
    const el = id => document.getElementById(id);
    _playCampBattleAnim = async () => {};
    const results = [];
    for (const [name, mode, resources] of [
      ['司马懿', 'assault', false], ['张辽', 'assault', true], ['张辽', 'raid', true],
    ]) {
      const own = army('wei', name, 12000, { pos: forest });
      const enemy = army('shu', '魏延', 2300, { pos: near, status: 'camp' });
      const res = G.factions.wei.res;
      const cost = getFireCost('wei');
      res.gold = resources ? cost.gold + 500 : 0;
      res.wood = resources ? cost.wood + 500 : 0;
      const before = [res.gold, res.wood];
      stage(own, enemy);
      _aiBattleProcessedThisTurn.clear();
      roll(.001);
      if (!aiInitiateBattle(own, enemy)) throw Error('camp contact failed');
      const challenger = _currentBattleConfirm?._aiPreDuel?.challengerName;
      const usable = !el('bcFireCheck').disabled;
      if (usable) el('bcFireCheck').click();
      roll(.006);
      el(mode === 'assault' ? 'bcBtnFight' : 'bcBtnRetreat').click();
      await Promise.resolve();
      const report = _battleReports.shift();
      results.push({ mode: report.mode, type: report.type, duel: report.activeDuel?.accepted,
        ref: report.activeDuel?.defName, challenger, usable,
        spending: before.map((value, index) => value - [res.gold, res.wood][index]),
        cost: [cost.gold, cost.wood], fire: !!report.fireResult, pending: !!_currentBattleConfirm });
    }
    return results;
  });
  assert.deepEqual(rows.map(row => [row.type, row.mode, row.challenger, row.usable, row.duel, row.pending]), [
    ['camp', 'assault', '魏延', false, undefined, false],
    ['camp', 'assault', '魏延', true, true, false],
    ['camp', 'raid', '魏延', true, undefined, false],
  ]);
  assert.equal(rows[1].ref, '张辽');
  for (const row of rows) assert.deepEqual(row.spending, row.usable ? row.cost : [0, 0]);
  assert.deepEqual(rows.map(row => row.fire), [false, true, true]);
});

const siege = battleCase('r133-siege-choices', async page => {
  const results = await page.evaluate(async () => {
    const { army, stage, roll } = battleFixture;
    const el = id => document.getElementById(id);
    const city = G.cities.shangyong;
    const { q, r } = CITY_MAP[city.id];
    const gate = { col: q, row: r };
    const near = hexNeighbors(q, r).find(p => !isWaterHex(p.col, p.row) && getHexMoveCost(p.col, p.row, 'heavy') < 99);
    _playSiegeBattleAnim = async () => {};
    const rows = [];
    const base = (city.siegeDecay = 0, getSiegeDefMult(city) - 1);
    for (const defending of [false, true]) {
      for (const [decay, multiplier] of [[0, 1 + base], [1 - .10 / base, 1.10], [1, 1]]) {
        city.siegeDecay = decay;
        city.fac = defending ? 'wei' : 'shu';
        city.garrison = decay === 1 ? 0 : 50;
        const own = army('wei', '司马懿', 4000, { pos: defending ? gate : near,
          status: defending ? 'garrison' : 'siege', siegeTarget: defending ? null : city.id });
        const enemy = army('shu', '魏延', 5000, { pos: defending ? near : gate, status: defending ? 'halt' : 'garrison' });
        stage(own, enemy);
        roll(.001);
        if (defending) _showSiegeDefendConfirm(city.garrison ? [own] : [], [enemy], city, city.name);
        else launchSiegeAttack(own.id);
        const odds = el('bcOdds');
        rows.push({ defending, decay, multiplier, odds: odds.textContent,
          color: odds.querySelector('b').style.color, sortieDisabled: el('bcBtnRetreat').disabled,
          challenged: _currentBattleConfirm?._aiPreDuel?.challengerName,
          choices: document.querySelectorAll('.bc-duel-gen').length });
        if (!defending) el('bcBtnRetreat').click();
        if (!defending) rows.at(-1).post = [own.status, own.siegeTarget, _currentBattleConfirm];
      }
    }

    city.fac = 'shu';
    city.garrison = 50;
    const own = army('wei', '张辽', 14000, { pos: near, status: 'siege', siegeTarget: city.id });
    const enemy = army('shu', '魏延', 500, { pos: gate, status: 'garrison' });
    stage(own, enemy);
    roll(.99);
    launchSiegeAttack(own.id);
    el('duelBtn_张辽').click();
    roll(.005);
    el('bcBtnFight').click();
    await Promise.resolve();
    const report = _battleReports[0];
    return { rows, attack: [report.type, report.activeDuel?.accepted, report.activeDuel?.atkName,
      report.activeDuel?.defName, report.atkWins, city.fac] };
  });
  for (const row of results.rows) {
    assert.ok(row.odds.includes(row.multiplier.toFixed(2)), JSON.stringify(row));
    assert.match(row.odds, new RegExp(`${Math.round(row.decay * 100)}%`));
    const colors = row.defending ? ['rgb(224, 112, 64)', 'rgb(138, 112, 64)', 'rgb(26, 138, 69)']
      : ['rgb(224, 112, 64)', 'rgb(138, 112, 48)', 'rgb(26, 138, 69)'];
    assert.equal(row.color, colors[row.decay === 0 ? 0 : row.decay === 1 ? 2 : 1]);
    assert.equal(row.choices, 0);
    if (row.defending) assert.equal(row.sortieDisabled, row.decay === 1);
    else {
      assert.equal(row.challenged, '魏延');
      assert.deepEqual(row.post, ['halt', null, null]);
    }
  }
  assert.deepEqual(results.attack, ['siege', true, '张辽', '魏延', true, 'wei']);
});

const field = battleCase('r133-field-previews', async page => {
  const result = await page.evaluate(async () => {
    const { army, stage, roll, field, at } = battleFixture;
    const near = hexNeighbors(...at(field))[0];
    const el = id => document.getElementById(id);
    const hints = new Set();
    const close = () => {
      _currentBattleConfirm = null;
      el('battleConfirmModal').style.display = 'none';
    };
    for (const troops of [100, 2500, 3000, 3500, 3800, 4000, 4200, 4500, 4800, 5000, 5400, 5800, 6300, 8000, 18000]) {
      const own = army('wei', '司马懿', troops);
      const enemy = army('shu', '魏延', 5000, { pos: near });
      stage(own, enemy);
      _aiBattleProcessedThisTurn.clear();
      let seed = 133;
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
      if (!aiInitiateBattle(own, enemy)) throw Error('field preview contact failed');
      hints.add(el('bcRetreatHint').textContent.split('——')[0]);
      close();
    }

    _playBattleCollisionAnim = async () => {};
    const rows = [];
    for (const [ownName, enemyName, enemyChallenges] of [
      ['司马懿', '魏延', true], ['张辽', '诸葛亮', false],
    ]) {
      const own = army('wei', ownName, 6000);
      const enemy = army('shu', enemyName, enemyChallenges ? 9200 : 4200, { pos: near });
      stage(own, enemy);
      _aiBattleProcessedThisTurn.clear();
      roll(enemyChallenges ? .001 : .999);
      if (!aiInitiateBattle(own, enemy)) throw Error('field contact failed');
      const preDuel = _currentBattleConfirm._aiPreDuel?.challengerName;
      const button = el(`duelBtn_${ownName}`);
      button?.click();
      const hint = el('bcDuelHint')?.textContent;
      roll(.999);
      el('bcBtnFight').click();
      await Promise.resolve();
      const report = _battleReports.shift();
      rows.push({ preDuel, canSelect: !!button, hint, type: report?.type, duel: report?.activeDuel,
        selection: _duelChallenger, pending: !!_currentBattleConfirm });
    }
    return { hints: [...hints], rows };
  });
  for (const text of ['我军略占上风，可战', '势均力敌，胜负难料', '敌强我弱，苦战方有一线生机']) {
    assert.ok(result.hints.includes(text), JSON.stringify(result.hints));
  }
  assert.deepEqual(result.rows.map(row => [row.preDuel, row.canSelect, row.type, row.duel, row.selection, row.pending]), [
    ['魏延', false, 'battle', null, null, false], [undefined, true, 'battle', null, null, false],
  ]);
  assert.match(result.rows[1].hint, /55%/);
});

const report = battleCase('r133-battle-report-rendering', async page => {
  const rows = await page.evaluate(() => {
    const { army, stage, roll } = battleFixture;
    const own = army('wei', '张辽', 10000);
    const enemy = army('shu', '赵云', 2700);
    stage(own, enemy);
    roll(.5);
    const resolved = resolveBattle([own], [enemy], 'plain');
    const base = { ...resolved, type: 'battle', atkFac: 'wei', defFac: 'shu', atkNames: '张辽', defNames: '赵云',
      playerWasAttacker: true, node: 'R133 report' };
    // Replay report payloads for outcomes handled by the renderer. The underlying duel and battle use live resolvers.
    const refused = { accepted: false, challengerName: '赵云', refuserName: '张辽', refuserWar: GEN_MAP['张辽'].war,
      aiWasChallenger: true };
    const passive = { ...resolveDuel('张辽', '赵云', 'passive'), outcome: 'draw', atkMoraleDelta: 0, defMoraleDelta: 0 };
    const wounded = { ...passive, duelKillResult: { result: 'wounded', loser: '赵云' } };
    const killed = { ...passive, duelKillResult: { result: 'dead', loser: '赵云' } };
    const captureReports = [
      { name: '魏延', action: 'surrender' }, { name: '王平', action: 'execute' }, { name: '马谡', action: 'release' },
    ];
    const results = [];
    for (const fixture of [
      { atkWins: true, captureReports, activeDuel: refused, passiveDuel: killed },
      { atkWins: false, captureReports, passiveDuel: wounded },
      { type: 'retreat', activeDuel: killed, captureReports },
    ]) {
      _battleReports.push({ ...base, ...fixture });
      _battleAnimating = true;
      showNextBattleReport();
      const blockedAnimation = !_currentBattleReport && _battleReports.length === 1;
      _battleAnimating = false;
      _pendingBattleAnimations.push({ kind: 'battle' });
      showNextBattleReport();
      const blockedQueue = !_currentBattleReport && _battleReports.length === 1;
      _pendingBattleAnimations.length = 0;
      showNextBattleReport();
      _battleReports.push(base);
      const opened = _currentBattleReport;
      showNextBattleReport();
      const blockedActive = _currentBattleReport === opened && _battleReports.length === 1;
      _battleReports.length = 0;
      results.push({ blockedAnimation, blockedQueue, blockedActive,
        rows: [...document.querySelectorAll('#brBody .br-result-row')].map(node => node.textContent),
        result: document.getElementById('brResult').className,
        duel: document.querySelector('#brBody .br-duel-title')?.textContent });
      closeBattleModal();
    }
    return results;
  });
  for (const row of rows) assert.ok(row.blockedAnimation && row.blockedQueue && row.blockedActive);
  for (const [index, outcome] of ['我方俘获', '被敌俘获'].entries()) {
    for (const [name, fate] of [['魏延', '归降'], ['王平', '遭处决'], ['马谡', '获释']]) {
      assert.ok(rows[index].rows.some(row => row.includes(`${outcome}${name} 被俘后${fate}`)), JSON.stringify(rows[index]));
    }
  }
  assert.match(rows[0].duel, /敌方叫阵/);
  assert.ok(rows[0].rows.some(row => row.includes('赵云 被斩于马下（永久）')));
  assert.ok(rows[1].rows.some(row => row.includes('赵云 被击落马下，身负重伤')));
  assert.deepEqual([rows[2].result, rows[2].rows], ['br-result draw', []]);
});

const prisoners = battleCase('r133-prisoner-choices', async page => {
  const rows = await page.evaluate(() => {
    const { stage, roll } = battleFixture;
    const results = [];
    for (const [mode, random, alive] of [['recruit', .001, true], ['refuse', .999, true],
      ['wander', .999, false], ['ruler', .001, true]]) {
      initGame('214');
      stage();
      const name = mode === 'ruler' ? '刘备' : '魏延';
      const source = getGenOrigFac(name);
      if (!alive) G.generals[source] = [];
      G._pendingPrisoners = [{ name: 'R133 unavailable officer', capturerFid: 'wei' }, { name, capturerFid: 'wei' }];
      const displayed = showNextPrisonerModal();
      const modal = document.getElementById('prisonerModal');
      const first = modal.querySelector('button');
      const original = modal.innerHTML;
      const reopened = showNextPrisonerModal() && modal.innerHTML === original && modal.querySelector('button') === first;
      roll(random);
      // A stale/forged request for a captured ruler must release the ruler, even though the button is disabled.
      if (mode === 'ruler') playerDisposePrisoner('surrender', first);
      else first.click();
      results.push({ displayed, reopened, shownName: original.includes(name), disabled: first.disabled,
        pending: G._pendingPrisoners.length, hidden: modal.style.display === 'none',
        own: hasFacGen('wei', name), source: hasFacGen(source, name), wild: G.wildPool.includes(name) });
    }
    return results;
  });
  for (const row of rows) assert.ok(row.displayed && row.reopened && row.shownName && row.hidden && row.pending === 0);
  assert.deepEqual(rows.map(row => [row.disabled, row.own, row.source, row.wild]), [
    [false, true, false, false], [false, false, true, false], [false, false, false, true], [true, false, true, false],
  ]);
});

async function run(launch) {
  for (const scenario of [ambush, camp, siege, field, report, prisoners]) await scenario(launch);
}

module.exports = { run };
