import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const first = (page:Page) => page.locator('#candidates button').first();
async function enter(page: Page, mode='normal') {
  await page.goto('/hnu-course-simulator/');
  await expect(page.locator('#workspace')).toBeHidden();
  if (mode!=='normal') {
    await page.locator('[data-action=settings]').click();
    await page.locator('#entry-mode').selectOption(mode);
    await page.getByRole('button',{name:'完成'}).click();
  }
  await page.locator('#enter').click();
  await expect(first(page)).toBeVisible();
}

test('Pages 子路径下载的单文件与站点完全一致', async ({page}) => {
  await page.goto('/hnu-course-simulator/');
  const promise = page.waitForEvent('download');
  await page.locator('#download').click();
  const file = await promise;
  expect(file.suggestedFilename()).toBe('hnu-选课模拟器-2026-2027-2.html');
  expect(readFileSync(await file.path())).toEqual(readFileSync('index.html'));
});

test('三种场景入口、六个分类、翻页、筛选和重置', async ({page}) => {
  await enter(page);
  await page.locator('#next').click();
  await expect(page.locator('#candidates tr')).toHaveCount(20);
  await page.locator('#prev').click();
  for (const tab of await page.getByRole('tab').all()) {
    await tab.click();
    await expect(first(page)).toBeVisible();
  }
  await page.getByRole('tab',{name:'主修选课'}).click();
  await page.locator('[name=skxq]').selectOption('1');
  await page.locator('[name=skjc]').selectOption('1');
  await page.locator('[name=endJc]').selectOption('2');
  await page.getByRole('button',{name:'查询',exact:true}).click();
  await expect(page.locator('#candidates tr')).toHaveCount(4);
  await page.getByRole('button',{name:'重置'}).click();
  await page.locator('[name=kcxx]').fill('C++程序设计语言');
  await page.locator('[name=kcxx]').press('Enter');
  await expect(page.locator('#candidates tr')).toHaveCount(1);
  await expect(page.locator('#candidates')).toContainText('C++');
  await page.getByRole('button',{name:'重置'}).click();
  await expect(page.locator('#candidates tr')).toHaveCount(100);
  await page.getByRole('button',{name:'返回轮次'}).click();
  await expect(page.locator('#entry')).toBeVisible();
});

test('超级模拟确实可以随机进入无响应、回执丢失和正常提交', async ({page}) => {
  await page.goto('/');
  await page.locator('[data-mode=super]').click();
  await page.locator('#enter').click();
  await expect(page.locator('#enter .spin')).toBeVisible();
  await expect(first(page)).toBeVisible();
  await page.evaluate(()=>{Math.random=()=>0.05;});
  await first(page).click();
  await expect(page.locator('#message')).toBeHidden();
  await expect(page.locator('#stats')).toContainText('已选 0');
  await page.evaluate(()=>{Math.random=()=>0.5;});
  await first(page).click();
  await expect(first(page)).toBeDisabled();
  await expect(page.locator('#message')).toContainText('结果未知');
  await expect(page.locator('#stats')).toContainText('已选 0');
  await page.locator('#refresh').click();
  await expect(page.locator('#stats')).toContainText('已选 1');
  await page.evaluate(()=>{Math.random=()=>0.99;});
  await page.locator('#candidates button').nth(1).click();
  await expect(page.locator('#stats')).toContainText('已选 2');
});

for (const [mode,expected,msg] of [
  ['silent',0,'点击无响应'],['reject',0,'排队失败'],['lost',0,'请求丢失'],['receipt',1,'回执丢失'],
  ['slow',1,'选课成功'],['conflict',0,'冲突'],['credit-cap',0,'上限']
] as const) {
  test(mode+' 故障与实际结果一致',async ({page})=>{
    await enter(page,mode);
    await first(page).click();
    if (['lost','receipt','reject','slow'].includes(mode)) {
      await expect(page.locator('#candidates .spin')).toBeVisible();
      await expect(page.locator('#candidates .spin')).toHaveCount(0,{timeout:6500});
    }
    if (mode==='lost'||mode==='receipt') {
      await expect(page.locator('#message')).toContainText('结果未知');
      await expect(page.locator('#stats')).toContainText('已选 0');
      await first(page).click();
      await expect(page.locator('#message')).toContainText('先刷新');
      await page.locator('#refresh').click();
    }
    await expect(page.locator('#stats')).toContainText('已选 '+expected+' 门');
    await expect(page.locator('#enrolled button')).toHaveCount(expected);
    await page.locator('[data-action=log]').click();
    await expect(page.locator('#records')).toContainText(msg);
    await page.reload();
    await expect(page.locator('#entry-selected')).toContainText('已选 '+expected+' 门');
  });
}

test('用户数据隔离，预置、清空和切换轮次保留正确状态',async ({browser,page})=>{
  await enter(page);
  await page.locator('[data-action=settings]').click();
  await page.locator('#settings [data-action=preset]').click();
  await expect(page.locator('#enrolled button')).toHaveCount(5);
  const other=await browser.newPage();
  await other.goto(page.url());
  await expect(other.locator('#entry-selected')).toContainText('已选 0');
  await other.close();
  await page.locator('#workspace [data-action=reset]').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('#enrolled button')).toHaveCount(0);
});

test('旧页面不会在清空后通过延迟操作重新选入',async ({page})=>{
  await enter(page,'slow');
  await first(page).click();
  await page.locator('#workspace [data-action=reset]').click();
  await page.locator('#confirm-ok').click();
  await page.waitForTimeout(1700);
  await expect(page.locator('#enrolled button')).toHaveCount(0);
  await expect(page.locator('#stats')).toContainText('已选 0');
});
