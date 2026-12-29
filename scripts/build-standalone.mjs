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
  for (const [index,c] of data.courses.entries()) {
    const validSlots = Array.isArray(c.slots) && c.slots.every(slot =>
      slot && Number.isInteger(slot.day) && slot.day >= 1 && slot.day <= 7 &&
      Number.isInteger(slot.period) && slot.period >= 1 && slot.period <= 12 &&
      Array.isArray(slot.weeks) && slot.weeks.length > 0 &&
      slot.weeks.every(week => Number.isInteger(week) && week >= 1 && week <= 53)
    );
    const validStrings = ['id','code','name','tab'].every(key => typeof c[key] === 'string' && c[key].trim());
    if (!validStrings || ids.has(c.id) || !Number.isFinite(c.credit) || c.credit < 0 || c.credit > 40 || !validSlots) {
      throw Error(`第 ${index + 1} 条课程记录无效或通知单号重复`);
    }
    ids.add(c.id);
  }
  term = data.term;
  const marker = /(<script id="catalog" type="application\/json">).*?(<\/script>)/s;
  if (!marker.test(source)) throw Error('未找到课表插入位置');
  const json = JSON.stringify(data).replaceAll('<', '\\u003c');
  html = source.replace(marker, (_, open, close) => open + json + close);
}
const out = join(root, values.catalog ? '.local' : 'dist');
mkdirSync(out, { recursive: true });
const filename = 'hnu-选课模拟器-' + term + '.html';
writeFileSync(join(out,filename), html);
console.log((values.catalog ? '.local/' : 'dist/') + filename, Buffer.byteLength(html), 'bytes');
