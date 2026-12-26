import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({ options: { catalog: { type: 'string' } } });
const source = readFileSync(join(root, 'index.html'), 'utf8');
let term = source.match(/<meta name="demo-term" content="([\d-]+)">/)[1];
let html = source;
if (values.catalog) {
  const data = JSON.parse(readFileSync(values.catalog, 'utf8'));
  if (!/^\d{4}-\d{4}-\d+$/.test(data.term) || !Array.isArray(data.courses) || !data.courses.length) {
    throw Error('无效的学期或课程清单');
  }
  const ids = new Set();
  for (const c of data.courses) {
    if (!c.id || ids.has(c.id) || !c.code || !c.name || !c.tab || !Number.isFinite(c.credit) || !Array.isArray(c.slots)) {
      throw Error('发现重复通知单号或无效课程记录');
    }
    ids.add(c.id);
  }
  term = data.term;
  const marker = '<script id="catalog" type="application/json">null</script>';
  if (!source.includes(marker)) throw Error('未找到课表插入位置');
  const json = JSON.stringify(data).replaceAll('<', '\\u003c');
  html = source.replace(marker, () => marker.replace('null', () => json));
}
const out = join(root, values.catalog ? '.local' : 'dist');
mkdirSync(out, { recursive: true });
const filename = 'hnu-选课模拟器-' + term + '.html';
writeFileSync(join(out,filename), html);
console.log((values.catalog ? '.local/' : 'dist/') + filename, Buffer.byteLength(html), 'bytes');
