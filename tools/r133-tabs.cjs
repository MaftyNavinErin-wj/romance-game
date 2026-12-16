'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

function checkAll(checks) {
  for (const [name, actual, expected] of checks) assert.deepEqual(actual, expected, name);
}

const diplomacy = battleCase('r133-tabs-diplomacy', async page => {
  checkAll(await page.evaluate(() => {
    const checks = [];
    const check = (label, actual, expected) => checks.push([label, actual, expected]);
    const panel = document.createElement('div');
    const fid = G.playerFac;
    const target = 'wu';
    const third = 'shu';
    const key = `${fid}-${target}`;
    const player = G.factions[fid];
    const relation = (a, b, status, rel, suzerain) => {
      G.diplo[`${a}-${b}`] = { status, rel, suzerain };
      G.diplo[`${b}-${a}`] = { status, rel, suzerain };
    };
    const read = (other = target) => {
      renderDipTab(panel);
      return panel.querySelector(`[onclick="event.stopPropagation();showDiploBreakdown(event,'${other}')"]`).closest('.dip-item');
    };
    const button = (card, text) => [...card.querySelectorAll('button')].find(b => b.textContent.includes(text));
    const state = (card, text) => {
      const b = button(card, text);
      return !b ? null : b.disabled ? b.parentElement.querySelector('.dip-tip')?.textContent || 'disabled' : 'enabled';
    };
    const has = (card, text) => card.textContent.includes(text);

    G.claims = {};
    G.feuds = {};
    G._tradeAgreements = [];
    G._tradeCD = {};
    const sellers = Object.values(G.cities).filter(c => c.fac === target);
    const cityOwners = sellers.map(c => c.fac);
    for (const city of sellers) city.fac = 'none';
    relation(fid, target, 'neutral', 70);
    check('no resource offers without seller holdings', state(read(), '购'), null);
    sellers.forEach((c, index) => { c.fac = cityOwners[index]; });

    const offer = _getTradeOffers(target)[0];
    const buy = `购${offer.label}`;
    const trade = '缔结通商';
    for (const row of [
      [29, 2000, 0, '友好度不足30', '友好度不足50', '交情不够'],
      [50, 2000, 1, '本季已互市', 'enabled', '交情不够'],
      [75, 0, 0, `金币不足（需${offer.cost}）`, '金币不足（需500）', '金币不足'],
      [75, 2000, 0, 'enabled', 'enabled', 'enabled'],
    ]) {
      const [rel, gold, cooldown, buyState, tradeState, allyState] = row;
      relation(fid, target, 'neutral', rel);
      player.res.gold = gold;
      G._tradeCD[`${fid}_${target}`] = G.turn + cooldown;
      const before = JSON.stringify([G.diplo, player.res, G._tradeCD, G._tradeAgreements, G.claims]);
      const card = read();
      check(`market at ${rel}/${gold}/${cooldown}`, state(card, buy), buyState);
      check(`agreement at ${rel}/${gold}/${cooldown}`, state(card, trade), tradeState);
      check(`alliance at ${rel}/${gold}/${cooldown}`, state(card, '缔盟'), allyState);
      check('render preserves diplomacy and resources', JSON.stringify([G.diplo, player.res, G._tradeCD, G._tradeAgreements, G.claims]), before);
    }
    const purchaseGold = player.res.gold;
    const purchaseGoods = player.res[offer.res];
    button(read(), buy).click();
    check('purchase deducts gold and credits materials', [player.res.gold, player.res[offer.res]],
      [purchaseGold - offer.cost, purchaseGoods + offer.qty]);
    check('purchase locks the card for the turn', has(read(), '本旬已行动'), true);
    relation(fid, target, 'neutral', 75);
    const signingGold = player.res.gold;
    button(read(), trade).click();
    check('treaty spends exactly 500 gold', player.res.gold, signingGold - 500);
    check('treaty appears in bilateral ledger', hasTradeAgreement(fid, target), true);
    check('neutral agreement has no alliance bonus', has(read(), '盟友+20%'), false);
    relation(fid, target, 'ally', 80);
    const ally = read();
    check('allied agreement displays bonus', has(ally, '盟友+20%'), true);
    check('allied agreement displays calculated income', has(ally, `+${calcTradeAgrPartnerIncome(fid, target)}金/旬`), true);
    check('alliance can be broken', state(ally, '解盟'), 'enabled');
    check('agreement can be ended', state(ally, '中止'), 'enabled');
    relation(fid, target, 'neutral', 70);
    G._tradeAgreements = [{ factions: [fid, 'nanman'] }, { factions: [fid, third] }];
    check('two existing treaties block the player', state(read(), trade), '我方通商已达上限(2)');
    check('income is read for partners sorted before the player',
      has(read('nanman'), `+${calcTradeAgrPartnerIncome(fid, 'nanman')}金/旬`), true);
    G._tradeAgreements = [{ factions: [target, 'nanman'] }, { factions: [target, third] }];
    check('two existing treaties block the other faction', state(read(), trade), '对方通商已达上限');
    G._tradeAgreements = [];

    relation(fid, target, 'enemy', 20);
    for (const [gold, expected] of [[999, '金币不足'], [1000, 'enabled']]) {
      player.res.gold = gold;
      const card = read();
      check(`peace threshold ${gold}`, state(card, '求和'), expected);
      check('wartime market hidden', state(card, buy), null);
      check('wartime agreement hidden', state(card, trade), null);
    }
    relation(fid, third, 'vassal', 60, third);
    check('vassal cannot negotiate separate peace', has(read(), '不可擅自求和'), true);
    relation(fid, target, 'neutral', 70);
    check('vassal cannot seek alliance', state(read(), '缔盟'), null);
    check('vassal cannot sign agreement', state(read(), trade), '附庸不可通商');
    relation(fid, third, 'neutral', 50);
    relation(target, third, 'vassal', 60, third);
    check('cannot demand submission from another vassal', state(read(), '要求称臣'), '对方已有宗主');
    check('cannot submit to a vassal', state(read(), '请求称臣'), '对方是附庸');
    relation(target, third, 'neutral', 50);
    G[`_diploActed_${fid}`] = true;
    check('submission actions share turn limit', [state(read(), '要求称臣'), state(read(), '请求称臣')], ['本旬已行动', '本旬已行动']);
    G[`_diploActed_${fid}`] = false;

    relation(fid, target, 'vassal', 60, fid);
    setFactionIdentity(fid, 'stage', 'warlord');
    check('nominal vassal pays no tribute', has(read(), '仅名义·无纳贡'), true);
    check('suzerain can release vassal', state(read(), '释放附庸'), 'enabled');
    setFactionIdentity(fid, 'stage', 'regime');
    check('regime tribute shows the percentages', has(read(), '金18%·粮12%'), true);
    for (const [rel, cooldown, acted, expected] of [
      [29, 0, false, '交情不够'], [30, 2, false, '冷却中（2旬）'],
      [30, 0, true, '本旬已行动'], [30, 0, false, 'enabled'],
    ]) {
      relation(fid, target, 'vassal', rel, target);
      G[`_vassalIndepCD_${fid}`] = G.turn + cooldown;
      G[`_diploActed_${fid}`] = acted;
      const card = read();
      check(`independence at ${rel}/${cooldown}/${acted}`, state(card, '请求解除附庸'), expected);
      check('suzerain name remains displayed', has(card, `宗主：${getFactionDef(target).name}`), true);
    }
    G[`_diploActed_${fid}`] = false;
    relation(fid, target, 'neutral', 70);

    for (const [value, label] of [[10, '臭名昭著'], [30, '言而无信'], [50, '毁誉参半'], [65, '信义之名'], [85, '名震四海']]) {
      G.reputation[fid] = value;
      read();
      check(`reputation label at ${value}`, panel.textContent.includes(label), true);
    }
    const holdingType = getFactionIdentity(fid).type;
    setFactionIdentity(fid, 'type', 'emperor_holder');
    check('holder has instant decree claim', state(read(), '奉旨讨逆'), 'enabled');
    check('holder can still declare without a claim', state(read(), '无名出兵'), 'enabled');
    setFactionIdentity(fid, 'type', 'emperor');
    G.emperor = null;
    check('emperor may prepare a one-turn claim', state(read(), '准备【吊民伐罪】'), 'enabled');
    check('emperor sees abolished court and ruler title', [has(panel, '天子已废'), has(panel, '已称帝')], [true, true]);
    startClaimPrep(fid, target, 'punish_tyrant');
    check('claim preparation status shows turns', has(read(), '吊民伐罪 准备中（0/1旬）'), true);
    G.claims[key].ready = true;
    check('ready claim replaces preparation action', state(read(), '以【吊民伐罪】宣战'), 'enabled');
    check('ready claim omits the no-claim action', state(read(), '无名出兵'), null);
    delete G.claims[key];
    setFactionIdentity(fid, 'type', holdingType);
    G.turn = 23;
    G.genPost['华歆'] = ALL_POSTS[0].name;
    read();
    check('Hua Xin in office lowers both enthronement thresholds', state(panel, '称帝'), '需8城·信誉30·非附庸');
    G.turn = 24;
    read();
    check('qualified ruler can enthrone', state(panel, '称帝'), 'enabled');

    const big = battleFixture.army(target, '陆逊', 100000);
    const rival = battleFixture.army(fid, '张辽', 100000);
    const setBalance = (me, them) => {
      rival.squads[0].troops = me;
      big.squads[0].troops = them;
      battleFixture.stage(big, rival);
    };
    const [myCities, theirCities] = [fid, target].map(f => Object.values(G.cities).filter(c => c.fac === f).length);
    for (const [pct, label] of [[0.7, '我方大占优势'], [0.6, '我方略占优势'], [0.5, '势均力敌'], [0.4, '我方略处劣势'], [0.3, '我方明显劣势']]) {
      setBalance(200000 * pct - 2000 * myCities, 200000 * (1 - pct) - 2000 * theirCities);
      check(`military power at ${pct}`, has(read(), label), true);
    }
    setBalance(200000, 0);
    check('dominant faction can demand submission', state(read(), '要求称臣'), 'enabled');
    setBalance(0, 200000);
    check('weaker faction can request submission', state(read(), '请求称臣'), 'enabled');

    relation(fid, target, 'enemy', 20);
    G.reputation[fid] = 85;
    delete G.fog[target];
    for (const [pct, label] of [[0.7, '颇有诚意'], [0.35, '尚可一谈'], [0.2, '态度冷淡'], [0.08, '拒而不纳']]) {
      setBalance(400000 * pct - 2000 * myCities, 400000 * (1 - pct) - 2000 * theirCities);
      check(`armistice intent at ${pct}`, state(read(), `求和·${label}`), 'enabled');
    }
    return checks;
  }));
});

const research = battleCase('r133-tabs-research', async page => {
  checkAll(await page.evaluate(() => {
    const checks = [];
    const check = (label, actual, expected) => checks.push([label, actual, expected]);
    const c = document.createElement('div');
    const fid = G.playerFac;
    const f = G.factions[fid];
    const oldTech = f._tech;
    const modal = document.getElementById('genericModal');
    const body = document.getElementById('genericModalBody');
    const visible = () => modal.style.display === 'flex';
    delete f._tech;
    renderTechTab(c);
    check('legacy faction without tech shows fallback', c.textContent.includes('科技系统未初始化'), true);
    f._tech = oldTech;
    const [id, def] = Object.entries(TECH_TREE).find(([, t]) => !t.prereq.length);
    const originalRoster = G.generals[fid];
    const ruler = originalRoster.find(g => g.role === 'ruler');
    const [deployed, prefect, fast, slow] = originalRoster.filter(g => g.role !== 'ruler');
    const originallyControlled = Object.values(G.cities).filter(city => city.fac === fid);
    for (const city of originallyControlled) city.prefect = null;
    originallyControlled[0].prefect = prefect.name;
    const army = battleFixture.army(fid, deployed.name, 1000);
    battleFixture.stage(army);
    G.generals[fid] = [ruler, deployed, prefect];
    for (const [resource, price] of Object.entries(def.cost)) f.res[resource] = price;
    closeModal();
    openTechResearchPicker('missing-tech');
    check('unknown technology cannot open picker', visible(), false);
    renderTechTab(c);
    check('idle officer requirement is shown', c.textContent.includes('无闲置武将可主持研究'), true);
    openTechResearchPicker(id);
    check('ruler, prefect and deployed officers cannot open picker', visible(), false);
    G.generals[fid] = [...G.generals[fid], slow, fast];
    slow[def.stat] = 79;
    fast[def.stat] = 80;
    const resource = Object.keys(def.cost)[0];
    f.res[resource] -= 1;
    openTechResearchPicker(id);
    check('one unit below cost blocks picker', visible(), false);
    confirmTechResearch(id, fast.name);
    check('rejected confirmation leaves no research and no new charge', [f._tech.current, f.res[resource]], [null, def.cost[resource] - 1]);
    f.res[resource] += 1;
    renderTechTab(c);
    c.querySelector(`[onclick="openTechResearchPicker('${id}')"]`).click();
    const choices = [...body.querySelectorAll('[onclick^="confirmTechResearch"]')];
    check('picker excludes busy officers and sorts by research stat', choices.map(ch => ch.getAttribute('onclick')),
      [fast, slow].map(g => `confirmTechResearch('${id}','${g.name}')`));
    const expectedTurns = Math.max(1, def.turns - 1);
    check('80-stat officer shows reduced duration', choices[0].textContent.includes(`工期 ${expectedTurns} 旬`), true);
    choices[0].click();
    check('picker starts selected research', [f._tech.current.techId, f._tech.current.genName, f._tech.current.turnsTotal], [id, fast.name, expectedTurns]);
    check('research pays every displayed resource', Object.keys(def.cost).map(r => f.res[r]), Object.keys(def.cost).map(() => 0));
    for (const [r, amount] of Object.entries(def.cost)) f.res[r] = amount;
    openTechResearchPicker(id);
    check('ongoing research blocks a second picker', visible(), false);
    renderTechTab(c);
    check('ongoing research displays selected host', c.textContent.includes(`主持：${fast.name}`), true);
    f._tech.current.genName = '旧档已退场主持人';
    renderTechTab(c);
    check('missing officer omits bogus stat', c.textContent.includes('主持：旧档已退场主持人 ('), false);
    return checks;
  }));
});

const ethosAndStats = battleCase('r133-tabs-ethos-stats', async page => {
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
      if (value === 0) {
        const comparator = [...c.querySelectorAll('span')].find(s => s.textContent === getFactionDef('wu').name).parentElement.parentElement;
        check('neutral comparator labels its five dimensions',
          [...comparator.querySelectorAll('span')].filter(s => s.textContent.endsWith(':不偏不倚')).length, 5);
      }
      check('missing faction data skips comparison row', [...c.querySelectorAll('span')].some(s => s.textContent === getFactionDef('shu').name), false);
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

const decisions = battleCase('r133-tabs-court-decisions', async page => {
  checkAll(await page.evaluate(() => {
    const checks = [];
    const check = (label, actual, expected) => checks.push([label, actual, expected]);
    const fid = G.playerFac;
    const modal = document.getElementById('genericModal');
    const court = document.getElementById('courtModal');
    const generals = G.generals[fid].filter(g => g.role !== 'ruler').slice(0, 3);
    const posts = ALL_POSTS.filter(p => p.tier <= 2);
    const definitions = [COURT_PROPOSALS_CIV[0], ...COURT_PROPOSALS_MIL.slice(0, 2)];
    const proposals = definitions.map((proposal, i) => ({
      proposal, proposer: generals[i], postDef: posts[i], factionId: getGenFaction(generals[i].name, fid), effectVal: proposal.baseVal,
    }));
    showCourtCouncil([]);
    check('no proposals leaves court closed', [court.style.display, _activeCourtCouncil], ['none', null]);
    G.courtDecrees = [];
    showCourtCouncil(proposals);
    const confirm = () => document.getElementById('_courtBtnOk');
    const clickCard = i => court.querySelector(`[data-cidx="${i}"]`).click();
    clickCard(0);
    clickCard(0);
    check('second click deselects court proposal', confirm().textContent, '批准（0/2）');
    confirm().click();
    check('incomplete selection cannot apply any decree', G.courtDecrees.length, 0);
    clickCard(1);
    clickCard(2);
    clickCard(0);
    confirm().click();
    check('court applies exactly the two selected decrees', G.courtDecrees.map(d => [d.name, d.expiresAt]),
      proposals.slice(1).map(p => [p.proposal.name, G.turn + 3]));
    check('approval clears court', [court.style.display, _activeCourtCouncil], ['none', null]);

    closeModal();
    showDiploSueForPeace(null);
    showDiploSueForPeace({ from: 'wu', to: 'shu' });
    showSiegeAftermathChoice('missing city', fid);
    check('invalid offer and city leave modal closed', [modal.style.display, _activePeaceOffer], ['none', null]);
    setFactionIdentity('wu', 'stage', 'warlord');
    showDiploVassal({ vassal: fid, suzerain: 'wu' });
    check('incoming lord offer shows nominal tribute and acknowledgement',
      [modal.textContent.includes('无纳贡'), modal.querySelector('#genericModalBody button').textContent.trim()], [true, '知晓']);
    check('submission notification has no accept/reject control', modal.querySelector('[data-vassal-answers]'), null);
    _pendingPeaceOffer = { from: 'shu', to: fid };
    _checkPendingCourtAfterPopup();
    check('active diplomatic modal defers queued offers', [_activePeaceOffer, _pendingPeaceOffer.from], [null, 'shu']);
    _pendingPeaceOffer = null;
    closeModal();

    const captives = G._pendingPrisoners;
    const captive = G.generals.wu.find(g => g.role !== 'ruler').name;
    G._pendingPrisoners = [{ name: captive, capturerFid: fid }];
    _pendingPeaceOffer = { from: 'shu', to: fid };
    _checkPendingCourtAfterPopup();
    check('prisoner decision blocks diplomacy queue',
      [document.getElementById('prisonerModal')?.style.display, _activePeaceOffer, _pendingPeaceOffer?.from], ['flex', null, 'shu']);
    document.getElementById('prisonerModal').remove();
    G._pendingPrisoners = [{ name: '失效俘虏记录', capturerFid: fid }];
    _checkPendingCourtAfterPopup();
    check('discarded prisoner record releases diplomacy queue',
      [G._pendingPrisoners.length, _activePeaceOffer?.from, _pendingPeaceOffer], [0, 'shu', null]);
    G._pendingPrisoners = captives;
    _activePeaceOffer = null;
    return checks;
  }));
});

const officials = battleCase('r133-tabs-office-slots', async page => {
  checkAll(await page.evaluate(() => {
    const checks = [];
    const check = (label, actual, expected) => checks.push([label, actual, expected]);
    const c = document.createElement('div');
    const fid = G.playerFac;
    const cities = Object.values(G.cities);
    const owners = cities.map(city => city.fac);
    const has = text => c.textContent.includes(text);
    G.genPost = {};
    G.courtDecrees = [];
    for (const [stage, count, cap, next, highest, firstRank] of [
      ['warlord', 10, true, false, false, false],
      ['warlord', 1, false, false, false, false],
      ['regional', 3, false, true, false, false],
      ['regime', 10, false, false, true, true],
    ]) {
      setFactionIdentity(fid, 'stage', stage);
      cities.forEach((city, i) => { city.fac = i < count ? fid : owners[i] === fid ? 'none' : owners[i]; });
      renderPostTab(c);
      check(`office tier UI at ${stage}/${count}`, [has('阶段限制'), has('下一档'), has('已达最高档位'), has('一品官已解锁')],
        [cap, next, highest, firstRank]);
      check('unfilled offices have no salary or faction bonus',
        [has('官俸支出: 0金/旬'), has('势力加成汇总\n      无')], [true, true]);
    }
    cities.forEach((city, i) => { city.fac = owners[i]; });
    const fields = [
      ['goldProd', '金+', 1], ['foodProd', '粮+', 1], ['recruitCost', '征兵', 0],
      ['reinforce', '补员+', 0], ['upkeep', '维护', 0], ['foodCost', '粮耗', 0],
      ['buildSpeed', '建设+', 0], ['stratRate', '计谋+', 0], ['giftEffect', '送礼+', 0],
    ];
    const assigned = [...new Set(fields.map(([field]) => ALL_POSTS.find(p => p.buff?.[field])))];
    const staff = G.generals[fid].filter(g => g.role !== 'ruler');
    assigned.forEach((post, i) => {
      staff[i][post.buffStat] = 100;
      G.genPost[staff[i].name] = post.name;
    });
    G.courtDecrees = [{ fid, buffKey: 'goldProd', effectVal: 0.05, expiresAt: G.turn + 1 }];
    const before = JSON.stringify([G.genPost, G.courtDecrees]);
    for (let i = 0; i < 2; i++) {
      renderPostTab(c);
      for (const [field, label, digits] of fields) {
        const amount = assigned.reduce((sum, post) => sum + (post.buff[field] || 0), field === 'goldProd' ? 0.05 : 0);
        check(`combined office bonus ${field}`, has(`${label}${(100 * amount).toFixed(digits)}%`), true);
      }
      const salary = assigned.reduce((sum, post) => sum + post.salary, 0);
      check('salary sums assigned positions', has(`官俸支出: ${salary}金/旬`), true);
      check('re-render preserves offices and decrees', JSON.stringify([G.genPost, G.courtDecrees]), before);
    }
    return checks;
  }));
});

async function run(launch) {
  await diplomacy(launch);
  await research(launch);
  await ethosAndStats(launch);
  await decisions(launch);
  await officials(launch);
}

module.exports = { run };
