import {test,expect} from '@playwright/test';
const site='https://deliciousbuding.github.io/hnu-course-simulator/';
const endpoint='https://hnu-stats.delicious233.com/stats';
test('线上匿名统计只发送计数，关闭后刷新也不再上报',async ({page})=>{
  const writes:unknown[]=[];
  let requests=0;
  await page.route(site,r=>r.fulfill({path:'index.html',contentType:'text/html'}));
  await page.route(endpoint,async r=>{
    requests++;
    const req=r.request();
    if(req.method()==='POST'){
      expect(req.headers()['cookie']).toBeUndefined();
      expect(req.headers()['referer']).toBeUndefined();
      writes.push(req.postDataJSON());
    }
    await r.fulfill({json:{today:3,total:8},headers:{'access-control-allow-origin':new URL(site).origin}});
  });
  await page.goto(site);
  await expect(page.locator('#usage-opt')).toHaveValue('on');
  await expect(page.locator('#usage-opt')).toBeHidden();
  await page.locator('#choose-class').click();
  await page.locator('#class-name').fill('示例专业2402');
  await page.locator('#class-apply').click();
  await page.locator('#enter').click();
  await expect(page.locator('#workspace')).toBeVisible();
  await expect.poll(()=>writes.length).toBe(1);
  await page.locator('[data-action=back]').click();
  await expect.poll(()=>writes.length).toBe(2);
  const screen=await page.evaluate(()=>innerWidth<=600?'smallScreen':innerWidth<=1024?'mediumScreen':'largeScreen');
  expect(writes).toContainEqual({views:1,firstVisits:1,browserDays:1,[screen]:1});
  expect(writes).toContainEqual(expect.objectContaining({normal:1,presets:1}));
  await expect(page.locator('#usage-line')).toHaveText('今日访问约 3 人 · 累计访问约 8 人');
  await page.reload();
  await expect(page.locator('#usage-line')).toBeVisible();
  expect(writes.at(-1)).toEqual({views:1,[screen]:1});
  await page.locator('[data-action=settings]').click();
  await page.locator('#usage-opt').selectOption('off');
  await page.reload();
  await expect(page.locator('#usage-opt')).toHaveValue('off');
  const before=requests;
  await page.locator('#enter').click();
  await page.locator('[data-action=back]').click();
  await page.reload();
  expect(requests).toBe(before);
});

test('统计不可达仍可进入模拟并选课',async ({page})=>{
  await page.route(site,r=>r.fulfill({path:'index.html',contentType:'text/html'}));
  await page.route(endpoint,r=>r.abort());
  await page.goto(site);
  await expect(page.locator('#usage-line')).toBeHidden();
  await page.locator('#enter').click();
  await page.locator('#candidates button.primary').first().click();
  await expect(page.locator('#enrolled button')).toHaveCount(1);
});

test('跨北京时间午夜只增加当日访客，同浏览器两个标签页只算一次',async ({context,page})=>{
  const writes:Record<string,number>[]=[];
  await context.route(site,r=>r.fulfill({path:'index.html',contentType:'text/html'}));
  await context.route(endpoint,async r=>{
    writes.push(r.request().postDataJSON());
    await r.fulfill({json:{today:1,total:1},headers:{'access-control-allow-origin':new URL(site).origin}});
  });
  await page.clock.setFixedTime(new Date('2026-12-27T15:59:00Z'));
  const b=await context.newPage();
  await Promise.all([page.goto(site),b.goto(site)]);
  await expect(page.locator('#usage-line')).toBeVisible();
  await expect(b.locator('#usage-line')).toBeVisible();
  expect(writes.filter(x=>x.firstVisits)).toHaveLength(1);
  expect(writes.filter(x=>x.browserDays)).toHaveLength(1);
  await page.clock.setFixedTime(new Date('2026-12-27T16:01:00Z'));
  await page.reload();
  await expect(page.locator('#usage-line')).toBeVisible();
  expect(writes.at(-1)?.browserDays).toBe(1);
  expect(writes.at(-1)?.firstVisits).toBeUndefined();
});

test('频繁操作合并为一次上报，结束时补交剩余计数',async({page})=>{
  const writes:Record<string,number>[]=[];
  await page.clock.install();
  await page.route(site,r=>r.fulfill({path:'index.html',contentType:'text/html'}));
  await page.route(endpoint,r=>{
    writes.push(r.request().postDataJSON());
    return r.fulfill({json:{today:1,total:1},headers:{'access-control-allow-origin':new URL(site).origin}});
  });
  await page.goto(site);
  await expect(page.locator('#usage-line')).toBeVisible();
  await page.locator('#enter').click();
  for (let i=0;i<3;i++) {
    await page.locator('#refresh').click();
    await page.clock.fastForward(5200);
  }
  expect(writes).toHaveLength(1);
  await page.clock.fastForward(5000);
  await expect.poll(()=>writes.length).toBe(2);
  expect(writes[1]).toEqual({normal:1,refreshes:3});
  await page.locator('[data-action=back]').click();
  await expect.poll(()=>writes.length).toBe(3);
  expect(writes[2].seconds).toBeGreaterThanOrEqual(20);
});
