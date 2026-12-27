import {test,expect} from '@playwright/test';
const site='https://deliciousbuding.github.io/hnu-course-simulator/';
const endpoint='https://hnu-course-stats.tokendance.workers.dev/stats';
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
    await r.fulfill({status:204,headers:{'access-control-allow-origin':new URL(site).origin}});
  });
  await page.goto(site);
  await page.locator('#usage-opt').check();
  await page.locator('#choose-class').click();
  await page.locator('#class-name').fill('示例专业2402');
  await page.locator('#class-apply').click();
  await page.locator('#enter').click();
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0]).toEqual({views:1,normal:1,presets:1});
  await page.locator('[data-action=back]').click();
  await page.locator('#usage-opt').uncheck();
  await page.reload();
  await expect(page.locator('#usage-opt')).not.toBeChecked();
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
  await page.locator('#usage-open').click();
  await expect(page.locator('#usage-status')).toContainText('暂时不可用');
  await page.keyboard.press('Escape');
  await page.locator('#enter').click();
  await page.locator('#candidates button.primary').first().click();
  await expect(page.locator('#enrolled button')).toHaveCount(1);
});
