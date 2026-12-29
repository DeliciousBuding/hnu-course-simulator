import { expect, test } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

const offline = pathToFileURL(resolve('dist/release/hnu-course-simulator-2026-2027-2.html')).href;
test.beforeEach(async ({page,browserName})=>{
  // WebKit 的离线模拟会连 file: 导航一起阻止。加载前拦截网络，加载后进入离线状态。
  if (browserName==='webkit') await page.context().route(/^https?:/,route=>route.abort());
  else await page.context().setOffline(true);
  page.on('pageerror', err=>{throw err;});
  page.on('request', req=>{expect(req.url()).not.toMatch(/^https?:/);});
  await page.goto(offline);
  if (browserName==='webkit') await page.context().setOffline(true);
  await expect(page.locator('#entry')).toBeVisible();
});

test('离线选课、取消退选与确认退选',async ({page})=>{
  await page.locator('#enter').click();
  await page.locator('#candidates td:last-child button').first().click();
  await expect(page.locator('#enrolled')).toContainText('待定');
  await expect(page.locator('#stats')).toContainText('5 学分');
  await expect(page.locator('#grid .block')).toHaveCount(2);
  await page.locator('#enrolled button').click();
  await page.locator('#confirm [data-action=close]').click();
  await expect(page.locator('#enrolled button')).toHaveCount(1);
  await page.locator('#enrolled button').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('#enrolled button')).toHaveCount(0);
  await expect(page.locator('#grid .block')).toHaveCount(0);
});

test('启动倒计时后刷新仍按原截止时间开抢',async ({page})=>{
  await page.locator('#lock-entry').check();
  await page.locator('#enter').click();
  await expect(page.locator('#countdown')).toBeVisible();
  await page.reload();
  await page.locator('#enter').click();
  await page.locator('#candidates td:last-child button').first().click();
  await expect(page.locator('#message')).toContainText('尚未开始');
  await expect(page.locator('#countdown')).toBeHidden({timeout:11500});
  await page.locator('#candidates td:last-child button').first().click();
  await expect(page.locator('#enrolled button')).toHaveCount(1);
});

test('粘贴 Excel、单双周、冲突过滤、导出和重复导入',async ({page})=>{
  await page.locator('[data-action=settings]').click();
  await page.locator('[data-action=import]').click();
  const text='课程编码\t课程名称\t学分\t上课时间\nA01\t已有甲\t3\t1-16双周 星期一 1-2\nA02\t已有乙\t2\t周三第0506节第(1-8单)周';
  await page.locator('#import-text').fill(text);
  await expect(page.locator('#preview')).toContainText('合计 5 学分');
  await page.locator('#apply').click();
  await page.locator('#enter').click();
  await expect(page.locator('#enrolled button')).toHaveCount(2);
  await expect(page.locator('#enrolled')).toContainText('2,4,6,8,10,12,14,16周');
  await expect(page.locator('#candidates')).not.toContainText('DEMO101-01');
  await page.locator('[name=sfct]').uncheck();
  await page.getByRole('button',{name:'查询',exact:true}).click();
  await expect(page.locator('#candidates tr').first()).toContainText('已有甲');
  await page.locator('#candidates td:last-child button').first().click();
  await expect(page.locator('#message')).toContainText('冲突');
  const download = page.waitForEvent('download');
  await page.locator('[data-action=export]').click();
  const file = await download;
  const bytes=readFileSync(await file.path());
  expect(JSON.parse(bytes.toString()).enrolled).toHaveLength(2);
  await page.locator('[data-action=settings]').click();
  await page.locator('[data-action=import]').click();
  await page.locator('#import-file').setInputFiles({ name:'saved.json',mimeType:'application/json',buffer:bytes });
  await expect(page.locator('#preview')).toContainText('跳过重复 2 条');
  await expect(page.locator('#apply')).toBeDisabled();
});

test('CSV 拆学时去重、按通知单导入、错误输入整体拒绝',async ({page})=>{
  await page.locator('[data-action=settings]').click();
  await page.locator('[data-action=import]').click();
  const csv='通知单号,课程名称,课程编码,学分,上课时间\nA-01,课程甲,A,4,"1,3,5周 星期一 1-2"\nA-02,课程甲,A,4,2-4周 星期二 3-4';
  await page.locator('#import-file').setInputFiles({name:'t.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
  await expect(page.locator('#preview')).toContainText('合计 4 学分');
  await page.locator('#apply').click();
  await page.locator('[data-action=settings]').click();
  await page.locator('[data-action=import]').click();
  await page.locator('#import-text').fill('DEMO102-01\ninvalid');
  await expect(page.locator('#apply')).toBeDisabled();
  await expect(page.locator('#preview')).toContainText('第 2 条');
  await page.locator('#import-text').fill('DEMO102-01');
  await page.locator('#apply').click();
  await expect(page.locator('#entry-selected')).toContainText('已选 2 门 · 9 学分');
  await page.locator('#enter').click();
  await expect(page.locator('#enrolled button')).toHaveCount(3);
  await expect(page.locator('#stats')).toContainText('已选 2 门 · 9 学分');
});

test('离线视口边界、全屏和规则弹窗',async ({page})=>{
  await page.locator('#enter').click();
  await page.getByRole('tab',{name:'通识选修课'}).click();
  for (const width of [1440,1280,1024,768,390]) {
    await page.setViewportSize({width,height:800});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    for (const sel of ['header h1','#refresh','#full-screen','.tabbar button.danger']) {
      const r=await page.locator(sel).boundingBox();
      expect(r!.x).toBeGreaterThanOrEqual(0);
      expect(r!.x+r!.width).toBeLessThanOrEqual(width+1);
    }
    const r=await page.locator('#tableDivWarp').boundingBox();
    expect(r!.height).toBeGreaterThan(95);
  }
  await page.setViewportSize({width:1280,height:800});
  await page.locator('#full-screen').click();
  await expect(page.locator('#full-screen')).toHaveText('退出全屏');
  await page.locator('#full-screen').click();
  await page.locator('#workspace [data-action=rules]').click();
  await expect(page.locator('#rules')).toBeVisible();
});

test('离线导入整批拒绝非法周次、节次，修正后可继续',async({page})=>{
  await page.locator('[data-action=settings]').click();
  await page.locator('[data-action=import]').click();
  const input=page.locator('#import-text');
  const csv='课程编码,课程名称,学分,上课时间\nA,示例,1,待定\nB,示例二,2,';
  const json=(weeks:number[],period:number)=>JSON.stringify([{code:'A',name:'示例',credit:1,slots:[{day:1,period,weeks}]}]);
  for(const raw of [csv+'0周 星期一 1',csv+'0-2周 星期一 1',csv+'1周 星期一 13',json([0],1),json([1,54],1),json([1],0),json([1],13)]) {
    await input.fill(raw);
    await expect(page.locator('#apply')).toBeDisabled();
    await expect(page.locator('#preview')).toContainText('第 ');
  }
  await input.fill(json([1,53],12));
  await expect(page.locator('#apply')).toBeEnabled();
});
