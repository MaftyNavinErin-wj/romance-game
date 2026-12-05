// tools/scan_wiring.js — 找"算进了公式但永远算不到"的接线错误
//
// 检查四张表的两端是否对得上：
//   1. 科技效果：TECH_TREE.effect 产出的 key  vs  getTechEffect/hasTechEffect 读的 key
//   2. 官职 buff：ALL_POSTS[].buff 产出的 key  vs  _postBuffs.<key> 读的 key
//   3. 朝议 buff：COURT_PROPOSALS_*.buffKey  vs  getCourtDecreeBuffs 的允许表 + 消费方
//   4. 价值观：applyEthosShock 写的维度  vs  代码里读的维度
//
// 用法: node tools/scan_wiring.js
// 输出: docs/phase0_wiring_audit.md

'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'phase0_wiring_audit.md');

function readAll(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) readAll(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const files = readAll(path.join(ROOT, 'src')).map(f => ({
  rel: path.relative(ROOT, f).replace(/\\/g, '/'),
  txt: fs.readFileSync(f, 'utf8'),
}));
const consts = fs.readFileSync(path.join(ROOT, 'src/data/constants.js'), 'utf8');

function sliceBlock(txt, startMarker) {
  const i = txt.indexOf(startMarker);
  if (i < 0) return '';
  const rest = txt.slice(i + startMarker.length);
  const j = rest.search(/\nconst /);
  return j < 0 ? rest : rest.slice(0, j);
}

function keysFromEffectGroups(block) {
  const keys = new Set();
  for (const m of block.matchAll(/effect:\s*\{([^}]*)\}/g)) {
    for (const k of m[1].matchAll(/([A-Za-z_$][\w$]*)\s*:/g)) keys.add(k[1]);
  }
  return keys;
}

function refs(txt, re) {
  const out = [];
  for (const m of txt.matchAll(re)) out.push(m[1]);
  return out;
}

// ── 1. 科技 ──
const techBlock = sliceBlock(consts, 'const TECH_TREE');
const techProduced = keysFromEffectGroups(techBlock);
const techConsumedNumeric = new Map(), techConsumedBool = new Map();
files.forEach(f => {
  refs(f.txt, /getTechEffect\([^,]+,\s*'([\w]+)'/g).forEach(k => {
    if (!techConsumedNumeric.has(k)) techConsumedNumeric.set(k, []);
    techConsumedNumeric.get(k).push(f.rel);
  });
  refs(f.txt, /hasTechEffect\([^,]+,\s*'([\w]+)'/g).forEach(k => {
    if (!techConsumedBool.has(k)) techConsumedBool.set(k, []);
    techConsumedBool.get(k).push(f.rel);
  });
});
const techSilentZero = [...techConsumedNumeric.keys()].filter(k => !techProduced.has(k));
const techDeadResearch = [...techProduced].filter(k => !techConsumedNumeric.has(k) && !techConsumedBool.has(k));

// ── 2. 官职 buff ──
// ALL_POSTS 是 MIL_POSTS/CIV_POSTS 的展开，真正的 buff 定义在这两张表里
const postBlock = sliceBlock(consts, 'const MIL_POSTS') + sliceBlock(consts, 'const CIV_POSTS');
const postProduced = new Set();
for (const m of postBlock.matchAll(/buff:\s*\{([^}]*)\}/g)) {
  for (const k of m[1].matchAll(/([A-Za-z_$][\w$]*)\s*:/g)) postProduced.add(k[1]);
}
const postConsumed = new Map();
files.forEach(f => {
  // 消费方有三种写法：直接 _postBuffs.x / 别名 pb.x / 局部变量 postBuffs.x
  const pats = [
    /_postBuffs\??\.([\w]+)/g,
    /\bpb\??\.([\w]+)/g,
    /\bpbM\??\.([\w]+)/g,
    /\bpostBuffs\??\.([\w]+)/g,
    /_postBuffs\[['"]([\w]+)['"]\]/g,
    /getCourtDecreeBuffs\([^)]*\)\??\.([\w]+)/g,
  ];
  pats.forEach(re => {
    refs(f.txt, re).forEach(k => {
      if (!postConsumed.has(k)) postConsumed.set(k, new Set());
      postConsumed.get(k).add(f.rel);
    });
  });
});
const postSilentZero = [...postConsumed.keys()].filter(k => !postProduced.has(k));
const postDead = [...postProduced].filter(k => !postConsumed.has(k));

// ── 3. 朝议 ──
const courtBlock = sliceBlock(consts, 'const COURT_PROPOSALS_MIL');
const courtKeys = new Set(refs(courtBlock, /buffKey:\s*'([\w]+)'/g));
const politicsTxt = fs.readFileSync(path.join(ROOT, 'src/chains/politics.js'), 'utf8');
const courtFnAt = politicsTxt.indexOf('function getCourtDecreeBuffs');
const courtFnBody = politicsTxt.slice(courtFnAt, courtFnAt + 700);
const courtAllowed = new Set(refs(courtFnBody, /\b([A-Za-z_$][\w$]*)\s*:\s*0/g));
const courtRejected = [...courtKeys].filter(k => !courtAllowed.has(k));

// ── 4. 价值观维度 ──
// 注意变量名不统一：ethos / _eth / _ethos / eth 都在用
const dims = ['mandate', 'power', 'civil', 'military', 'strategy'];
const ethWrites = {}, ethReads = {};
dims.forEach(d => { ethWrites[d] = 0; ethReads[d] = 0; });
files.forEach(f => {
  dims.forEach(d => {
    ethWrites[d] += (f.txt.match(new RegExp("applyEthosShock\\([^)]*,\\s*'" + d + "'", 'g')) || []).length;
    ethReads[d] += (f.txt.match(new RegExp('(?:ethos|_eth|_ethos|eth)\\??\\.' + d + '\\b', 'g')) || []).length;
  });
});

// ── 输出 ──
const L = [];
L.push('# 阶段 0 · 接线审计：哪些 key 产出了但没人读，哪些读了但永远为 0');
L.push('');
L.push(`> ${new Date().toISOString()} · 扫描 ${files.length} 个 js 文件`);
L.push('');
L.push('## 1. 科技效果');
L.push('');
L.push(`- 科技树产出的效果 key：**${techProduced.size}** 个`);
L.push(`- 代码读取的数字 key：**${techConsumedNumeric.size}** 个；布尔 key：**${techConsumedBool.size}** 个`);
L.push('');
L.push('### 1a. 读了但从来没人产出 → `getTechEffect` 永远返回 0（静默失效）');
L.push('');
if (!techSilentZero.length) L.push('无。');
else {
  L.push('| key | 读它的文件 |');
  L.push('|---|---|');
  techSilentZero.forEach(k => L.push(`| \`${k}\` | ${[...new Set(techConsumedNumeric.get(k))].join(', ')} |`));
}
L.push('');
L.push('### 1b. 产出了但没有任何消费方 → 研究出来不生效');
L.push('');
if (!techDeadResearch.length) L.push('无。');
else techDeadResearch.forEach(k => L.push(`- \`${k}\``));
L.push('');
L.push('## 2. 官职 / 朝议 buff');
L.push('');
L.push(`- 官职表产出 key：**${postProduced.size}** 个；消费方读取 key：**${postConsumed.size}** 个`);
L.push('');
L.push('### 2a. 读取了但官职表里没有（需确认是否来自朝议 buff）');
L.push('');
if (!postSilentZero.length) L.push('无。');
else {
  postSilentZero.forEach(k => {
    const src = [...postConsumed.get(k)].join(', ');
    const note = (k === 'milBuildCost' || k === 'recruitWild')
      ? '（由朝议 decree 提供，不是官职 buff —— 正常）'
      : (k === 'hasOwnProperty' ? '（扫描伪影，忽略）' : '（**无人产出，恒为 0**）');
    L.push(`- \`${k}\` ← ${src} ${note}`);
  });
}
L.push('');
L.push('### 2b. 官职表产出但没人读');
L.push('');
if (!postDead.length) L.push('无。');
else postDead.forEach(k => L.push(`- \`${k}\``));
L.push('');
L.push('### 2c. 朝议提案的 buffKey 是否会被 `getCourtDecreeBuffs` 静默丢弃');
L.push('');
L.push(`- 提案用到的 key：${[...courtKeys].map(k => '`' + k + '`').join(', ')}`);
L.push(`- 接受列表：${[...courtAllowed].map(k => '`' + k + '`').join(', ')}`);
L.push(`- **会被丢弃的**：${courtRejected.length ? courtRejected.map(k => '`' + k + '`').join(', ') : '无'}`);
L.push('');
L.push('## 3. 价值观五维：写入 vs 读取');
L.push('');
L.push('| 维度 | 写入次数 | 读取次数 | 判读 |');
L.push('|---|---:|---:|---|');
dims.forEach(d => {
  let verdict;
  if (ethReads[d] === 0) verdict = '**写了但从不读 → 完全空转**';
  else if (ethReads[d] <= 2) verdict = '**几乎不读 → 实质空转**';
  else if (ethWrites[d] === 0) verdict = '只读不写 → 常量';
  else verdict = '正常';
  L.push(`| ${d} | ${ethWrites[d]} | ${ethReads[d]} | ${verdict} |`);
});
L.push('');
L.push('## 4. 人工复核：名字对得上、但公式没接上的地方');
L.push('');
L.push('自动扫描只能发现"key 不存在"。下面这几条是逐个看代码确认的语义错配，每一条都意味着某个机制在空转。');
L.push('');
const MANUAL = [
  ['剧本 aiPersonality 完全没接入',
   '190 剧本里 14 个势力各写了 5 个 AI 参数（atkThreshold / siegeThreshold / diploAggro / deployBias / budgetBias）。但 `initGame` 不把这个字段放进 `G.factions`，`scenario_loader` 也不物化它。军事 AI 用的是 `military.js:621` 里一张硬编码 4 行表，且 `AI_PERSONALITY[fid] || AI_PERSONALITY.wei` —— 不在表里的势力**全部按魏国（最好战）跑**。'],
  ['迁民的性格守卫是死代码',
   '`economy.js:524` 写 `const pers = fac.aiPersonality || \'balanced\'; if(pers === \'reckless\') return;`。`aiPersonality` 即使存在也是对象，永远不等于字符串；实际字段根本不存在，所以永远走 \'balanced\'。这条守卫从未生效。'],
  ['科技「火攻秘术」研究出来没用',
   '`constants.js:252` 定义 `effect:{fireCostMult:-0.30}`，但全仓库没有任何 `getTechEffect(fid,\'fireCostMult\')`。火攻消耗在 `military.js:4182/4210/4553/5321` 四处直接扣 `FIRE_COST`，不打折。'],
  ['火攻提示里的「粮」是 undefined',
   '`FIRE_COST` 只有 `{gold:300, wood:200}`，没有 `food` 字段；但 `battle_modals.js:198/215/441/449/1133` 都在拼接 `FIRE_COST.food`，界面上会出现「粮undefined」。'],
  ['势力特质 traits 没人读',
   '190/214 的 `factions[fid].traits`（暴主、凉州军、四世三公、盟主……）在 `src/` 里 0 处读取，既不影响 AI，也不影响 UI。纯装饰数据。'],
  ['价值观的 power / civil 写完没人用',
   '`power` 被写 24 次、只被读 2 次（两个事件条件）；`civil` 被写 23 次、只被读 2 次（迁民与火攻各一处）。外交距离 `_ethosDistance` 只算 `mandate` 与 `strategy` 两维。所以「五点价值观」实际只有三点在影响局势。'],
];
MANUAL.forEach(([title, body], i) => {
  L.push(`### 4.${i + 1} ${title}`);
  L.push('');
  L.push(body);
  L.push('');
});
L.push('## 说明');
L.push('');
L.push('- 本扫描只看"名字对不上"这一类空转。公式本身算错（例如恒等于 1、阈值永远达不到）不在此列，需要人工看公式。');
L.push('- `getTechEffect` 对未知 key 返回 0，不报错——这就是 1a 类问题能长期潜伏的原因。');

fs.writeFileSync(OUT, L.join('\n'), 'utf8');

console.log(`[wiring] 科技: 产出 ${techProduced.size} / 读数字 ${techConsumedNumeric.size} / 读布尔 ${techConsumedBool.size}`);
console.log(`[wiring] 静默失效(读不到产出): ${techSilentZero.join(', ') || '无'}`);
console.log(`[wiring] 死研究(产出无消费): ${techDeadResearch.join(', ') || '无'}`);
console.log(`[wiring] 官职 buff: 产出 ${postProduced.size} / 消费 ${postConsumed.size}`);
console.log(`[wiring] 官职静默失效: ${postSilentZero.join(', ') || '无'}`);
console.log(`[wiring] 官职死产出: ${postDead.join(', ') || '无'}`);
console.log(`[wiring] 朝议被丢弃 key: ${courtRejected.join(', ') || '无'}`);
console.log('[wiring] 价值观 写/读:', dims.map(d => `${d} ${ethWrites[d]}/${ethReads[d]}`).join('  '));
console.log(`[wiring] 输出 ${OUT}`);
