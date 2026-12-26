import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function build(t) {
  const root = mkdtempSync(join(tmpdir(),'hnu-course-build-'));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  mkdirSync(join(root,'scripts'));
  for (const src of ['index.html','scripts/build-standalone.mjs']) copyFileSync(src,join(root,src));
  const run = (...args) => execFileSync(process.execPath,['scripts/build-standalone.mjs',...args],{cwd:root,stdio:'pipe'});
  return {root,run};
}
test('分发件与 Pages 入口逐字节一致',t=>{
  const {root,run}=build(t);
  run();
  assert.deepEqual(readFileSync(join(root,'dist/hnu-选课模拟器-2026-2027-2.html')),readFileSync('index.html'));
});
test('自有清单只写入本地目录，保留特殊字符并拒绝重复通知单号',t=>{
  const {root,run}=build(t);
  const row={id:'DEMO-01',code:'DEMO',name:'A&B </script> <b>Test</b>',tab:'主修选课',credit:1,slots:[]};
  const bundle=rows=>writeFileSync(join(root,'list.json'),JSON.stringify({term:'2027-2028-1',courses:rows}));
  bundle([row]);
  run('--catalog','list.json');
  const raw=readFileSync(join(root,'.local/hnu-选课模拟器-2027-2028-1.html'),'utf8');
  const data=JSON.parse(raw.split('<script id="catalog" type="application/json">')[1].split('</script>')[0]);
  assert.deepEqual(data.courses,[row]);
  assert.deepEqual(readFileSync(join(root,'index.html')),readFileSync('index.html'));
  bundle([row,row]);
  assert.throws(()=>run('--catalog','list.json'));
});
