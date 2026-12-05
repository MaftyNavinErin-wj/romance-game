// tools/scan_stubs.js — 静态扫"空壳"与死代码
//
// 目的：找出三类东西
//   1. 定义了但全仓库没有任何调用方的函数（死代码 / 只有 UI onclick 引用 / 忘了接线）
//   2. 函数体里没有任何状态写入的空壳（只有 log / return / 常量）
//   3. 源码里明写"未实装 / 暂未开放 / placeholder"的位置
//
// 用法: node tools/scan_stubs.js
// 输出: 控制台 + docs/phase0_static_scan.md

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT_MD = path.join(ROOT, 'docs', 'phase0_static_scan.md');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(js|html)$/.test(e.name)) out.push(p);
  }
  return out;
}

const files = walk(path.join(ROOT, 'src')).concat([path.join(ROOT, 'project_romance_v181.html')]);
const texts = new Map();
files.forEach(f => texts.set(path.relative(ROOT, f).replace(/\\/g, '/'), fs.readFileSync(f, 'utf8')));

// 收集函数定义（只认顶层 function 声明）
const defs = [];
for (const [rel, txt] of texts) {
  if (!rel.endsWith('.js')) continue;
  const lines = txt.split('\n');
  const re = /^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(re);
    if (!m) continue;
    // 取到下一个顶格 } 为止
    let j = i, depth = 0, started = false;
    for (; j < lines.length; j++) {
      const l = lines[j];
      for (const ch of l) { if (ch === '{') { depth++; started = true; } else if (ch === '}') depth--; }
      if (started && depth <= 0) break;
    }
    defs.push({ name: m[1], file: rel, line: i + 1, body: lines.slice(i, j + 1).join('\n'), len: j - i + 1 });
    i = j;
  }
}

// 引用计数（全仓库出现的 name( 次数，减去定义本身）
const refCount = new Map();
for (const d of defs) {
  let n = 0;
  for (const [, txt] of texts) {
    const re = new RegExp('\\b' + d.name.replace(/\$/g, '\\$') + '\\s*\\(', 'g');
    n += (txt.match(re) || []).length;
  }
  refCount.set(d.name, n - 1); // 减去定义行
}

const dead = defs.filter(d => (refCount.get(d.name) || 0) <= 0);
const noop = defs.filter(d => {
  const b = d.body;
  const writes = /(G\.[\w.\[\]'"]+\s*(=|\+=|-=|\+\+|--))|(\.push\()|(\.splice\()|(delete\s)/.test(b);
  const calls = /[A-Za-z_$][\w$]*\s*\(/.test(b.split('\n').slice(1).join('\n'));
  return !writes && (!calls || d.len <= 4);
});
const stubStrings = [];
for (const [rel, txt] of texts) {
  txt.split('\n').forEach((l, i) => {
    if (/未实装|暂未开放|暂不支持|尚未实装|placeholder|not implemented|TODO|FIXME/.test(l)) {
      stubStrings.push({ file: rel, line: i + 1, text: l.trim().slice(0, 120) });
    }
  });
}

// 事件定义的选项数量（单选项 = 纯提示，不算空壳，但值得知道）
let evTxt = texts.get('src/data/events.js') || '';
const evCount = (evTxt.match(/^\s*\{?\s*id:\s*'/gm) || []).length;

const lines = [];
lines.push('# 阶段 0 静态扫描：空壳与死代码');
lines.push('');
lines.push(`> 生成时间 ${new Date().toISOString()} · 扫描 ${texts.size} 个文件 · 顶层函数 ${defs.length} 个`);
lines.push('');
lines.push('## 1. 无调用方的函数（死代码候选）');
lines.push('');
lines.push('判据：全仓库 `name(` 出现次数 ≤ 1（只有定义本身）。注意：可能由 UI `onclick="..."` 字符串调用，或作为将来接线的预留。');
lines.push('');
lines.push('| 函数 | 位置 | 行数 |');
lines.push('|---|---|---:|');
dead.slice(0, 80).forEach(d => lines.push(`| \`${d.name}\` | ${d.file}:${d.line} | ${d.len} |`));
lines.push('');
lines.push(`合计 ${dead.length} 个。`);
lines.push('');
lines.push('## 2. 无状态写入的函数（多为纯 getter，需人工筛）');
lines.push('');
lines.push('判据：函数体里没有对 G / 对象属性的写入，没有 push/splice/delete，且不调用其他函数（或总行数 ≤ 4）。');
lines.push('');
lines.push('| 函数 | 位置 | 行数 |');
lines.push('|---|---|---:|');
noop.slice(0, 60).forEach(d => lines.push(`| \`${d.name}\` | ${d.file}:${d.line} | ${d.len} |`));
lines.push('');
lines.push(`合计 ${noop.length} 个。`);
lines.push('');
lines.push('## 3. 源码里明写未实装 / TODO 的位置');
lines.push('');
lines.push('| 文件 | 行 | 内容 |');
lines.push('|---|---:|---|');
stubStrings.slice(0, 80).forEach(s => lines.push(`| ${s.file} | ${s.line} | ${s.text.replace(/\|/g, '\\|')} |`));
lines.push('');
lines.push(`合计 ${stubStrings.length} 处。`);
lines.push('');
lines.push('## 4. 备注');
lines.push('');
lines.push(`- 事件定义约 ${evCount} 个；单选项事件属于"纯提示"，不在本表判定为空壳。`);
lines.push('- 本扫描是**静态**的，只说明"没有调用方"或"没有写入"，不等于运行时一定无效（可能由数据驱动或字符串触发）。需要与 `tests/phase0_inventory.js` 的运行期触发率交叉验证。');

fs.writeFileSync(OUT_MD, lines.join('\n'), 'utf8');

console.log(`[scan] 函数 ${defs.length}，无调用方 ${dead.length}，空壳候选 ${noop.length}，未实装标记 ${stubStrings.length}`);
console.log(`[scan] 输出 ${OUT_MD}`);
console.log('\n[无调用方 top 20]');
dead.slice(0, 20).forEach(d => console.log(`  ${d.name}  ${d.file}:${d.line} (${d.len} 行)`));
console.log('\n[未实装标记]');
stubStrings.slice(0, 12).forEach(s => console.log(`  ${s.file}:${s.line}  ${s.text}`));
