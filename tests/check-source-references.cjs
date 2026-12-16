'use strict';

// Checks unqualified variable reads across the classic scripts loaded by the game.
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('internal/deps/acorn/acorn/dist/acorn');
const { JSDOM } = require('jsdom');
const { launchGame } = require('./visual_common');
const root = path.resolve(__dirname, '..');

async function audit() {
  const local = process.argv.includes('--local-dom');
  const launch = local ? require('../tools/local-dom.cjs').isolated : launchGame;
  const { browser, page } = await launch('source-references');
  let windowNames;
  try {
    windowNames = await page.evaluate(() => {
      const names = [];
      for (let object = window; object; object = Object.getPrototypeOf(object)) names.push(...Object.getOwnPropertyNames(object));
      return names;
    });
  } finally { await browser.close(); }
  const global = { names: new Set(windowNames), parent: null, functionScope: true };
  const declarations = new WeakSet();
  const reads = [];
  let functions = 0;
  function declare(pattern, scope) {
    if (!pattern) return;
    if (pattern.type === 'Identifier') {
      declarations.add(pattern);
      scope.names.add(pattern.name);
    } else if (pattern.type === 'AssignmentPattern') declare(pattern.left, scope);
    else if (pattern.type === 'RestElement') declare(pattern.argument, scope);
    else if (pattern.type === 'ArrayPattern') pattern.elements.forEach(p => declare(p, scope));
    else if (pattern.type === 'ObjectPattern') pattern.properties.forEach(p => declare(p.value || p.argument, scope));
  }
  function scan(node, parent, key, scope, file, enclosing) {
    const type = node.type;
    if (type === 'FunctionDeclaration' || type === 'ClassDeclaration') declare(node.id, scope);
    if (/^(?:FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(type)) {
      functions++;
      enclosing = node.id?.name || parent?.key?.name || (parent?.type === 'VariableDeclarator' ? parent.id.name : null) || enclosing;
      scope = { parent: scope, names: new Set(), functionScope: true };
      if (type !== 'ArrowFunctionExpression') scope.names.add('arguments');
      declare(node.id, scope);
      node.params.forEach(p => declare(p, scope));
    } else if (['BlockStatement','CatchClause','ForStatement','ForOfStatement','ForInStatement','SwitchStatement','ClassDeclaration','ClassExpression','StaticBlock'].includes(type)) {
      scope = { parent: scope, names: new Set(), functionScope: type === 'StaticBlock' };
      if (type === 'CatchClause') declare(node.param, scope);
      if (type.startsWith('Class')) declare(node.id, scope);
    } else if (type === 'VariableDeclaration') {
      let target = scope;
      if (node.kind === 'var') while (!target.functionScope) target = target.parent;
      node.declarations.forEach(d => declare(d.id, target));
    }
    if (type === 'Identifier' && !declarations.has(node)) {
      const literalKey = !parent.computed && ((parent.type === 'MemberExpression' && key === 'property') ||
        (['Property','MethodDefinition','PropertyDefinition'].includes(parent.type) && key === 'key'));
      if (!literalKey && key !== 'label' && parent.type !== 'MetaProperty') {
        reads.push({ name: node.name, file, enclosing, line: node.loc.start.line, scope,
          typeofCheck: parent.type === 'UnaryExpression' && parent.operator === 'typeof' });
      }
    }
    for (const [childKey, child] of Object.entries(node)) {
      if (Array.isArray(child)) {
        for (const item of child) if (item?.type) scan(item, node, childKey, scope, file, enclosing);
      } else if (child?.type) scan(child, node, childKey, scope, file, enclosing);
    }
  }
  const html = 'project_romance_v181.html';
  const dom = new JSDOM(fs.readFileSync(path.join(root, html), 'utf8'), { includeNodeLocations: true });
  for (const script of dom.window.document.scripts) {
    const src = script.getAttribute('src');
    const code = src ? fs.readFileSync(path.join(root, src), 'utf8') : script.textContent;
    const firstLine = src ? 1 : dom.nodeLocation(script).startTag.endLine;
    const ast = parse(code, { ecmaVersion: 'latest', locations: true });
    const start = reads.length;
    scan(ast, null, '', global, src || html, '(script)');
    if (!src) for (let i = start; i < reads.length; i++) reads[i].line += firstLine - 1;
  }
  dom.window.close();
  const unknown = [];
  for (const { scope, ...reference } of reads) {
    let owner = scope;
    while (owner && !owner.names.has(reference.name)) owner = owner.parent;
    if (!owner) unknown.push(reference);
  }
  const dir = local ? fs.mkdtempSync(path.join(__dirname, 'artifacts', 'accept76', 'refs-'))
    : path.join(__dirname, 'artifacts', 'reference-audit');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'references.json'), JSON.stringify(unknown, null, 2));
  console.log(JSON.stringify({ functions, reads: reads.length, unresolved: unknown.length,
    names: [...new Set(unknown.map(r => r.name))].sort() }));
}

audit().catch(err => { console.error(err); process.exitCode = 1; });
