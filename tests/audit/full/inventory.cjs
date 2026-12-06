'use strict';

// Run with the Node version shipped for this project: node --expose-internals tests/audit/full/inventory.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '../../..');
const html = 'project_romance_v181.html';
const output = path.join(root, 'tests/artifacts/full-audit');
const areas = {
  army: 'military battle_anim battle_modals recruit_modals',
  economy: 'economy diplomacy claude_ai diplo_modals notifications',
  people: 'general politics ethos gentry gen_profile ceremonies generals general_base tags factions faction_base',
  events: 'event events tick persist modals boot_screens project_romance_v181',
  scenario: 'state helpers main hubs scenario_loader scenario_accessors constants cities city_base state_county 190 214 index',
  map_ui: 'map map_render map_interaction overlay render_cache tabs ui_panels tooltips audit debug',
};
function owner(file) {
  const stem = path.basename(file, path.extname(file));
  const owners = Object.entries(areas).filter(([, names]) => names.split(' ').includes(stem));
  assert.equal(owners.length, 1, 'Check ownership of ' + file);
  return owners[0][0];
}
const rows = [];
const fileCounts = [];
const eventOptions = [];
const functionTypes = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
function visit(node, parent, context, depth, record) {
  if (!node || !node.type) return;
  let scope = context;
  let nextDepth = depth;
  if (functionTypes.has(node.type)) {
    const name = node.id?.name || parent?.key?.name || parent?.key?.value ||
      (parent?.type === 'VariableDeclarator' ? parent.id.name : null) || '<callback>';
    record(node, name, context, depth);
    scope = context + '/' + name;
    nextDepth++;
  }
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) {
      for (const item of child) visit(item, node, scope, nextDepth, record);
    } else if (child?.type) {
      visit(child, node, scope, nextDepth, record);
    }
  }
}
function parseScript(file, code, lineOffset) {
  const ast = acorn.parse(code, { ecmaVersion: 'latest', locations: true });
  if (file === 'src/data/events.js') {
    const def = ast.body.flatMap(node => node.declarations || []).find(v => v.id.name === 'EVENT_DEFS');
    for (const item of def.init.elements) {
      const fields = Object.fromEntries(item.properties.map(prop => [prop.key.name, prop.value]));
      const choices = [];
      // List option object declarations independently of whether a fixture can currently select them.
      function inspect(node) {
        if (!node || !node.type) return;
        if (node.type === 'Property' && node.key.name === 'label') {
          choices.push({line: node.loc.start.line, labelSource: code.slice(node.value.start, node.value.end)});
        }
        for (const child of Object.values(node)) {
          if (Array.isArray(child)) child.forEach(inspect);
          else if (child?.type) inspect(child);
        }
      }
      inspect(fields.choices);
      eventOptions.push({id: fields.id.value, playerOnly: fields.playerOnly?.value === true, choices});
    }
  }
  const previousTop = new Set();
  for (const item of ast.body) {
    if (item.type === 'FunctionDeclaration') previousTop.add(item);
    if (item.type === 'VariableDeclaration') {
      for (const v of item.declarations) if (v.id.type === 'Identifier' && functionTypes.has(v.init?.type)) previousTop.add(v.init);
    }
  }
  let count = 0;
  visit(ast, null, '', 0, (node, name, context, depth) => {
    count++;
    rows.push([owner(file), file, node.loc.start.line + lineOffset, node.loc.start.column + 1,
      node.loc.end.line + lineOffset, previousTop.has(node) ? 'top-declaration' : node.type,
      context, name, depth]);
  });
  fileCounts.push({ file, area: owner(file), declarations: previousTop.size, functions: count });
}
const dom = new JSDOM(fs.readFileSync(path.join(root, html), 'utf8'), {includeNodeLocations: true});
const document = dom.window.document;
const loaded = new Set();
for (const script of document.querySelectorAll('script')) {
  const file = script.getAttribute('src');
  if (file) {
    assert(!loaded.has(file), 'Duplicate script: ' + file);
    loaded.add(file);
    parseScript(file, fs.readFileSync(path.join(root, file), 'utf8'), 0);
  } else {
    parseScript(html, script.textContent, dom.nodeLocation(script).startTag.endLine - 1);
  }
}
function jsFiles(relative) {
  return fs.readdirSync(path.join(root, relative), {withFileTypes: true}).flatMap(entry => {
    const file = relative + '/' + entry.name;
    return entry.isDirectory() ? jsFiles(file) : (file.endsWith('.js') ? [file] : []);
  });
}
assert.deepEqual([...loaded].sort(), jsFiles('src').sort(), 'Unloaded or unexpected runtime source');
let handlers = 0;
for (const el of document.querySelectorAll('*')) {
  for (const attr of el.getAttributeNames().filter(key => /^on/i.test(key))) {
    const loc = dom.nodeLocation(el).attrs[attr];
    rows.push([owner(html), html, loc.startLine, loc.startCol, loc.endLine, 'html-attribute', el.id || el.tagName, attr, '']);
    handlers++;
  }
}
const styles = [...document.querySelectorAll('link[rel="stylesheet"]')].map(el => el.getAttribute('href'));
for (const href of styles.filter(value => !/^https?:/.test(value))) {
  assert(fs.existsSync(path.join(root, href)) && owner(href), 'Missing stylesheet: ' + href);
}
dom.window.close();
fs.mkdirSync(output, {recursive: true});
const header = ['area','file','line','column','endLine','kind','enclosing','name','nesting'];
fs.writeFileSync(path.join(output, 'source-index.tsv'), [header, ...rows].map(row => row.join('\t')).join('\n') + '\n');
const counts = {
  scripts: loaded.size, inline: fileCounts.length - loaded.size, styles, handlers,
  topDeclarations: fileCounts.reduce((n, f) => n + f.declarations, 0),
  functions: fileCounts.reduce((n, f) => n + f.functions, 0),
  files: fileCounts,
};
fs.writeFileSync(path.join(output, 'source-counts.json'), JSON.stringify(counts, null, 2) + '\n');
fs.writeFileSync(path.join(output, 'event-option-declarations.json'), JSON.stringify(eventOptions, null, 2) + '\n');
const { files, ...totals } = counts;
console.log(totals);
for (const flag of [true, false]) {
  const events = eventOptions.filter(e => e.playerOnly === flag);
  console.log('playerOnly', flag, 'definitions', events.length, 'option sites', events.reduce((n, e) => n + e.choices.length, 0));
}
for (const area of Object.keys(areas)) {
  const group = files.filter(file => file.area === area);
  console.log(area, group.length, group.reduce((n, f) => n + f.functions, 0));
}
