'use strict';

const assert = require('node:assert/strict');
const { runEconomyCase, setTech, fail } = require('../economy-case.cjs');

const materials = ['wood', 'iron', 'horses'];
const titles = ['全势力木产', '全势力铁产', '全势力马产'];
const cap = 99999;
const fixtures = [
  // Ungated base output, an over-capacity wood city, an iron city, and a horse city with stables.
  { id: 'luocheng', pop: 250000, base: [31, 20, 5], unresearched: [31, 18, 5], ironResearched: 21 },
  { id: 'bazhong', pop: 360000, base: [100, 14, 1], unresearched: [144, 9, 0], ironResearched: 10 },
  { id: 'tianshui', pop: 360000, base: [25, 100, 2], unresearched: [21, 129, 1], ironResearched: 155 },
  { id: 'chengdu', pop: 250000, base: [24, 25, 20], unresearched: [24, 22, 84], ironResearched: 27 },
];

function keyed(values) {
  return Object.fromEntries(materials.map((material, index) => [material, values[index]]));
}

function click(document, selector) {
  const el = document.querySelector(selector);
  assert.ok(el, 'Missing player control: ' + selector);
  el.click();
  return el;
}

function breakdown(document, selector) {
  click(document, selector);
  const panel = document.querySelector('#bdTip');
  assert.notEqual(panel.style.display, 'none');
  return [...panel.querySelectorAll('.bd-row')]
    .filter(line => line.children.length === 2)
    .map(line => [...line.children].map(cell => cell.textContent.trim()));
}

function perTurn(text) {
  const match = text?.match(/(?:^|[+=]\s*)([\d,]+)\/旬$/);
  assert.ok(match, 'Missing per-turn amount in ' + text);
  return Number(match[1].replaceAll(',', ''));
}

function playerCitySelector(type, id) {
  return `#rightContent [onclick="showBreakdown(event,'${type}','${id}')"]`;
}

function snapshot(stock) {
  return materials.map(material => stock[material]);
}

function checkCityBreakdowns(document, g, tech) {
  if (g.selCity) click(document, '#rightContent [onclick*="G.selCity=null"]');
  click(document, '#rightContent [onclick="selCity(\'bazhong\')"]');
  const gold = breakdown(document, playerCitySelector('gold', 'bazhong'));
  assert.equal(gold.find(([label]) => label === '人口系数')?.[1], '×0.720');
  for (const [material, title, expected] of [['wood', '本旬木产', 144], ['iron', '本旬铁产', tech ? 10 : 9]]) {
    const rows = breakdown(document, playerCitySelector(material, 'bazhong'));
    assert.equal(perTurn(rows.find(([label]) => label === title)?.[1]), expected, 'Bazhong ' + title);
    const factor = rows.find(([label]) => label === '人口系数')?.[1];
    // 山地承载 180,000，100% 质量，产出人口系数 = 180,000 / 250,000。
    assert.equal(factor, '×0.720');
    if (material === 'iron') {
      const bonus = rows.find(([label]) => label.includes('盐铁官营'));
      assert.equal(bonus?.[1], tech ? '×1.20' : undefined, 'iron technology bonus');
    }
  }
}

async function checkLedger(mode) {
  await runEconomyCase(async (w, g) => {
    const document = w.document;
    const res = g.factions.shu.res;
    // Use fixed inputs and hand-calculated outcomes. An unmodified test seed can change pop/quality
    // during the city phase before the faction stage and mask which production formula diverged.
    g.cities.tianshui.fac = 'shu';
    const cities = Object.values(g.cities).filter(city => city.fac === 'shu');
    for (const city of cities) {
      const fixture = fixtures.find(item => item.id === city.id);
      city.base = { ...city.base, ...keyed(fixture?.base ?? [0, 0, 0]) };
      if (!fixture) continue;
      city.pop = fixture.pop;
      city.popQuality = 100;
      city.storage = 100000;
      city.buildings.stable = city.id === 'chengdu' ? 1 : 0;
    }
    setTech(w, 'shu', mode.tech ? ['econ9'] : []);
    g.generals.shu.push({ ...w.eval('GEN_MAP["费祎"]') });
    if (mode.office) g.genPost['费祎'] = '大将军';
    else delete g.genPost['费祎'];
    Object.assign(res, keyed(mode.stock));
    w.invalidateLeftCache();
    w.renderLeft();

    for (const [index, material] of materials.entries()) {
      const action = `[onclick="showFacBreakdown(event,'${material}','shu')"]`;
      if (material !== 'horses') {
        const card = document.querySelector('#factionList .fc.shu .fc-netitem ' + action);
        assert.equal(perTurn(card.textContent), mode.production[index], `${mode.label} ${material} card`);
      }
      const rows = breakdown(document, '#factionList .fc.shu .sr ' + action);
      assert.equal(perTurn(rows.find(([label]) => label === titles[index])?.[1]), mode.production[index],
        `${mode.label} ${material} total production`);
      assert.equal(rows.some(([label, value]) => label.includes('费祎') && value === '+5%'),
        mode.office && material !== 'horses', `${mode.label} ${material} Fei Yi modifier`);
      for (const city of cities) {
        const fixture = fixtures.find(item => item.id === city.id);
        const expected = mode.tech && material === 'iron' ? fixture?.ironResearched ?? 0
          : fixture?.unresearched[index] ?? 0;
        const row = rows.find(([label]) => label === city.name || label.startsWith(city.name + ' '));
        assert.equal(perTurn(row?.[1]), expected, `${mode.label} ${material} ${city.name}`);
      }
    }
    if (mode.details) checkCityBreakdowns(document, g, mode.tech);

    const settle = w.processFacEconomy;
    let ledger;
    w.processFacEconomy = () => {
      const before = snapshot(res);
      settle();
      ledger = { before, after: snapshot(res) };
    };
    const turn = g.turn;
    const nextTurn = w.nextTurn;
    let pendingTurn;
    w.nextTurn = () => { pendingTurn = nextTurn(); return pendingTurn; };
    click(document, '#btnTurn');
    assert.ok(pendingTurn, 'Turn button starts settlement');
    await pendingTurn;
    assert.equal(g.turn, turn + 1);
    assert.deepEqual(ledger?.before, mode.stock, mode.label + ' ledger entry');
    const credit = ledger.after.map((stock, index) => stock - ledger.before[index]);
    assert.deepEqual(credit, mode.credit, mode.label + ' actual production credit');
    assert.ok(ledger.after.every(stock => stock <= cap), mode.label + ' warehouse limit');
    console.log(JSON.stringify({ case: mode.label, production: mode.production, ...ledger, credit }));
  });
}

async function main() {
  const modes = [
    { label: 'unappointed', office: false, tech: false, stock: [120, 130, 140],
      production: [220, 178, 90], credit: [220, 178, 90], details: true },
    { label: 'exact room', office: true, tech: false, stock: [99768, 99813, 99909],
      production: [231, 186, 90], credit: [231, 186, 90] },
    { label: 'partial room', office: true, tech: true, stock: [99998, 99997, 99996],
      production: [231, 223, 90], credit: [1, 2, 3], details: true },
    { label: 'full', office: true, tech: true, stock: [99999, 99999, 99999],
      production: [231, 223, 90], credit: [0, 0, 0] },
  ];
  for (const mode of modes) await checkLedger(mode);
}

if (require.main === module) main().catch(fail);
