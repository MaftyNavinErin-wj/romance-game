'use strict';
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r139-prefects', async page => {
  await page.evaluate(() => {
    const check = (value, label) => { if (!value) throw Error(label); };
    const city = G.cities.xuchang;
    const fid = G.playerFac;
    const roster = G.generals[fid].filter(g => g.role !== 'ruler' && GEN_MAP[g.name]);
    const [candidate, predecessor] = roster;
    const name = candidate.name;
    city.prefect = predecessor.name;

    // White-box fixture for an exact political-stat boundary and faction support thresholds.
    GEN_MAP[name].pol = 50;
    GEN_MAP[predecessor.name].pol = 50;
    const faction = getGenFaction(name, fid);
    check(faction, 'candidate has a faction');
    const peers = roster.filter(g => getGenFaction(g.name, fid) === faction);
    const snapshot = () => JSON.stringify([city.prefect, G.genPost, G.genLoyalty, G.genFactionMod, G._dutyChanges]);
    const preview = () => getPrefectAppointmentPreview(city.id, name).lines;
    const contains = (lines, value, tone) => lines.some(line => line.text.includes(value) && line.tone === tone);
    for (const [level, value, tone] of [
      [-15, '本城金产可能下降', 'bad'], [-14, '本城金产无额外修正', 'neutral'],
      [14, '本城金产无额外修正', 'neutral'], [15, '本城金产可能提高', 'good'],
    ]) {
      peers.forEach(g => { G.genFactionMod[g.name] = level; });
      const before = snapshot();
      check(contains(preview(), value, tone), 'support boundary ' + level);
      check(snapshot() === before, 'support preview preserves state');
    }
    check(contains(preview(), '腐败压制都会受益', 'good') &&
      contains(preview(), '与原太守相近', 'neutral'), 'politics 50 and equal replacement');
    GEN_MAP[name].pol = 49;
    check(contains(preview(), '腐败压力难降', 'mixed') && contains(preview(), '低于原太守', 'mixed'),
      'politics 49 and weaker replacement');
    GEN_MAP[name].pol = 51;
    check(contains(preview(), '较原太守提高', 'good'), 'stronger replacement');

    // White-box birthplace and social ties isolate the two independent county modifiers.
    const county = Object.keys(COUNTY_NAME_TO_CITY).find(key => COUNTY_NAME_TO_CITY[key] === city.id);
    const cityState = CITY_TO_STATE[city.id];
    check(county && STATE_TO_GENTRY_FAC[cityState], 'capital has county and gentry circle');
    const originalTags = GEN_TAGS[name];
    const originalHomeLookup = getGenHomeCity;
    try {
      getGenHomeCity = who => who === name ? city.id : originalHomeLookup(who);
      GEN_TAGS[name] = { ...originalTags, origin: 'gentry', state: cityState, clique: undefined, temperament: 'generous' };
      check(contains(preview(), '本县 +0.5/旬', 'good') &&
        contains(preview(), '同一士族圈', 'good') && contains(preview(), '性情仁厚', 'good'), 'local gentry');
      GEN_TAGS[name] = { ...GEN_TAGS[name], origin: 'clan' };
      check(contains(preview(), '本地宗亲', 'good'), 'local outside gentry circle');
      getGenHomeCity = who => who === name ? null : originalHomeLookup(who);
      GEN_TAGS[name] = { ...GEN_TAGS[name], origin: 'gentry' };
      check(contains(preview(), '籍贯不在本郡', 'good') && contains(preview(), '-0.1/旬', 'good'), 'nonlocal same circle');
      GEN_TAGS[name] = { ...GEN_TAGS[name], origin: 'humble' };
      check(contains(preview(), '-0.2/旬', 'mixed'), 'nonlocal humble');
      GEN_TAGS[name] = { ...GEN_TAGS[name], origin: 'clan' };
      check(contains(preview(), '-0.1/旬', 'mixed'), 'nonlocal clan');
    } finally {
      GEN_TAGS[name] = originalTags;
      getGenHomeCity = originalHomeLookup;
    }
    city.prefect = name;
    check(contains(preview(), '无新增忠诚', 'neutral'), 'incumbent no appointment bonus');
    city.prefect = predecessor.name;
    G._dutyChanges = { turn: G.turn, names: { [predecessor.name]: true } };
    check(preview().length === 1 && contains(preview(), '本旬已任免', 'bad'), 'incumbent duty lock');
    const locked = snapshot();
    confirmSetPrefect(city.id, name);
    const modal = document.getElementById('genericModalBody');
    const confirmation = [...modal.querySelectorAll('button')].find(button => button.textContent === '确认');
    check(confirmation && modal.textContent.includes('本旬已任免') && snapshot() === locked,
      'confirmation displays locked warning and preserves appointment: ' + [!!confirmation, modal.textContent, snapshot() === locked].join(' | '));
    confirmation.click();
    check(snapshot() === locked, 'confirm cannot bypass lock');
    closeModal();

    // Controlled missing merit/post rows and all four relationship color bands.
    G.genMerit = {};
    const post = ALL_POSTS.find(p => p.merit > 0 && p.tier === 3);
    check(post, 'third tier post requires merit');
    openPostAppoint(post.name, fid);
    check([...document.querySelectorAll('.notif')].some(n => n.textContent.includes('无合适人选任' + post.name)),
      'no merit notifies no eligible officer');
    delete G.genPost[name];
    openPostAction(name, fid);
    G.genPost[name] = post.name;
    openPostAction(name, '__missing_faction__');
    check(!document.querySelector('[onclick*="dismissGenPost("]'), 'missing officer cannot open dismissal');
    G.intimacy = {
      [name + '|friend50']: 50, [name + '|friend20']: 20, [name + '|friend19']: 19,
      [name + '|enemy50']: -50, [name + '|enemy20']: -20, [name + '|enemy19']: -19,
    };
    const beforeProfile = snapshot();
    openGenProfile(name, fid);
    const body = document.getElementById('gpmBody');
    check(body.textContent.includes('三品') && body.textContent.includes(post.name), 'third tier appointment badge');
    for (const label of ['friend50', 'friend20', 'enemy50', 'enemy20']) {
      check(body.textContent.includes(label), 'relationship includes ' + label);
    }
    check(!body.textContent.includes('friend19') && !body.textContent.includes('enemy19'),
      'weak ties omitted from profile');
    check(snapshot() === beforeProfile, 'profile leaves appointment and allegiance intact');
  });
});

module.exports = { run };
