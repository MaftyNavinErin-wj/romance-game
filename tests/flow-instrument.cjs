'use strict';

// Run only on a disposable copy. Keep the original source positions for the report.
const { parse } = require('internal/deps/acorn/acorn/dist/acorn');

function instrument(source, file, points) {
  const ast = parse(source, { ecmaVersion: 'latest', locations: true });
  const edits = [];
  const lines = new Map();
  function point(node, kind, detail) {
    const { line, column } = node.loc.start;
    points.push({ file, line, column: column + 1, kind, detail });
    return points.length - 1;
  }
  function insert(at, text) {
    edits.push({ at, text });
  }
  function lineHit(node) {
    const line = node.loc.start.line;
    if (!lines.has(line)) lines.set(line, point(node, 'line', node.type));
    return '__romHit(' + lines.get(line) + ')';
  }
  function visit(node, parent, predicate = false) {
    const suffix = [];
    function wrap(left, right) {
      insert(node.start, left);
      suffix.unshift(right);
    }
    const list = ['BlockStatement', 'Program', 'SwitchCase'].includes(parent?.type);
    const statement = /Statement$/.test(node.type) || node.type === 'VariableDeclaration';
    if (statement && !node.directive && !['BlockStatement', 'EmptyStatement'].includes(node.type)) {
      if (list) insert(node.start, ';' + lineHit(node) + ';');
      else if (parent.type === 'IfStatement' || (parent.body === node && /(?:While|For|ForOf|ForIn)Statement$/.test(parent.type))) {
        wrap('{' + lineHit(node) + ';', '}');
      }
    }
    if (node.type === 'ArrowFunctionExpression' && node.expression) {
      insert(node.body.start, '(' + lineHit(node.body) + ',(');
      suffix.push('))');
    }
    if (parent?.test === node && ['IfStatement', 'ConditionalExpression', 'ForStatement', 'WhileStatement', 'DoWhileStatement'].includes(parent.type)) {
      wrap('__romBool(' + point(node, 'decision', parent.type) + ',(', '))');
      predicate = true;
    }
    // A logical operator's left operand decides whether its right side runs.
    // Return the original value, including undefined, objects, NaN and zero.
    if (parent?.type === 'LogicalExpression' && parent.left === node) {
      const op = parent.operator;
      wrap((op === '??' ? '__romNull(' : '__romBool(') + point(node, 'shortCircuit', op) + ',(', '))');
    }
    if (predicate && node.type !== 'LogicalExpression' && !(node.type === 'UnaryExpression' && node.operator === '!')) {
      wrap('__romBool(' + point(node, 'condition', node.type) + ',(', '))');
    }
    if (node.type === 'SwitchCase') {
      const start = node.consequent[0]?.start ?? node.end;
      insert(start, ';__romHit(' + point(node, 'caseEntry', node.test ? 'case' : 'default') + ');');
    }
    const children = [];
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type) children.push(child);
      } else if (value?.type) children.push(value);
    }
    for (const child of children) {
      const nested = predicate && ((node.type === 'LogicalExpression' && node.operator !== '??') ||
        (node.type === 'UnaryExpression' && node.operator === '!'));
      visit(child, node, nested);
    }
    for (const text of suffix) insert(node.end, text);
  }
  visit(ast, null);
  let pos = 0;
  const parts = [];
  for (const edit of edits.sort((a, b) => a.at - b.at)) {
    parts.push(source.slice(pos, edit.at), edit.text);
    pos = edit.at;
  }
  parts.push(source.slice(pos));
  const result = parts.join('');
  parse(result, { ecmaVersion: 'latest' });
  return result;
}

function bootstrap(count) {
  return [
    'const __romHits = globalThis.__romHits = new Uint8Array(' + count + ');',
    'function __romHit(i){ __romHits[i] = 1; }',
    'function __romBool(i,v){ __romHits[i] |= v ? 2 : 1; return v; }',
    'function __romNull(i,v){ __romHits[i] |= (v === null || v === undefined) ? 2 : 1; return v; }',
  ].join('\n');
}

module.exports = { instrument, bootstrap };
