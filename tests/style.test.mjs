import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync('index.html', 'utf8');
const style = source.slice(source.indexOf('<style>') + 7, source.indexOf('</style>'));
const root = style.match(/:root\{([\s\S]*?)\}/)[1];
const declared = new Set([...root.matchAll(/--([\w-]+)\s*:/g)].map(m => m[1]));
const body = style.replace(/:root\{[\s\S]*?\}/, '');

test('样式只使用已定义的 CSS 变量，token 均有使用', () => {
  const used = new Set([...style.matchAll(/var\(--([\w-]+)\)/g)].map(m => m[1]));
  assert.ok(used.size > 0);
  assert.deepEqual([...used].filter(name => !declared.has(name)), []);
  assert.deepEqual([...declared].filter(name => !used.has(name)), [], '存在未使用的 token');
});

test(':root 之外不出现裸色值', () => {
  const raw = [...body.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map(m => m[0]);
  assert.deepEqual(raw, []);
});

test('圆角只用 token 或 0，阴影只用 token 或 none', () => {
  for (const decl of body.matchAll(/border-radius\s*:\s*([^;}]+)/g)) {
    const value = decl[1].trim();
    assert.ok(/^(0|var\(--radius-[a-z]+\))(\s+(0|var\(--radius-[a-z]+\)))*$/.test(value), '裸圆角：' + value);
  }
  for (const decl of body.matchAll(/box-shadow\s*:\s*([^;}]+)/g)) {
    const value = decl[1].trim();
    assert.ok(value === 'none' || /^var\(--[\w-]*shadow[\w-]*\)$/.test(value), '非 token 阴影：' + value);
  }
});

test('媒体查询按从宽到窄排列且断点不重复', () => {
  const widths = [...style.matchAll(/@media\(max-width:\s*(\d+)px\)/g)].map(m => Number(m[1]));
  assert.ok(widths.length > 0);
  assert.deepEqual(widths, [...widths].sort((a, b) => b - a));
  assert.equal(new Set(widths).size, widths.length, '存在重复断点');
});
