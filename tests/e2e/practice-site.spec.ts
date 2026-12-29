import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const first = (page:Page) => page.locator('#candidates td:last-child button').first();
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

test('Pages 子路径下载经过构建的离线单文件', async ({page}) => {
  await page.goto('/hnu-course-simulator/');
  const promise = page.waitForEvent('download');
  await page.locator('#download').click();
  const file = await promise;
  expect(file.suggestedFilename()).toBe('hnu-选课模拟器-2026-2027-2.html');
  expect(readFileSync(await file.path())).toEqual(readFileSync('dist/release/hnu-course-simulator-2026-2027-2.html'));
});

test('三种场景入口、六个分类、翻页、筛选和重置', async ({page}) => {
  await enter(page);
  const table=page.locator('#tableDivWarp');
  await table.evaluate(el=>el.scrollTop=el.scrollHeight);
  expect(await table.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
  await page.locator('#next').click();
  await expect(page.locator('#candidates tr')).toHaveCount(20);
  expect(await table.evaluate(el=>el.scrollTop)).toBe(0);
  await page.locator('#prev').click();
  for (const tab of await page.getByRole('tab').all()) {
    await tab.click();
    if (await tab.innerText()==='方案外选课') {
      await expect(page.locator('#candidates tr')).toHaveCount(0);
    } else if (await tab.innerText()==='辅修选课') {
      await expect(first(page)).toHaveCount(0);
      await expect(page.locator('#candidates')).toContainText('暂无个人辅修方案');
    } else await expect(first(page)).toBeVisible();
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
  await page.locator('#candidates td:last-child button').nth(1).click();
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
    if (expected) await expect(page.locator('#entry-selected')).toContainText('已选 '+expected+' 门');
    else await expect(page.locator('#entry-selected')).toBeHidden();
  });
}

test('用户数据隔离，预置、清空和切换轮次保留正确状态',async ({browser,page})=>{
  await enter(page);
  await page.locator('[data-action=settings]').click();
  await page.locator('#settings [data-action=preset]').click();
  await expect(page.locator('#enrolled button')).toHaveCount(5);
  const other=await browser.newPage();
  await other.goto(page.url());
  await expect(other.locator('#entry-selected')).toBeHidden();
  await other.close();
  await page.locator('header [data-action=reset]').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('#enrolled button')).toHaveCount(0);
});

test('排队期间可翻页，回到原页后仅目标按钮等待并在拒绝后恢复',async ({page})=>{
  await page.clock.install();
  await enter(page,'reject');
  await page.clock.pauseAt(new Date(Date.now()+1000));
  const other=page.locator('#candidates td:last-child button').nth(1);
  const neighbor=await other.elementHandle();
  await first(page).click();
  expect(await neighbor!.evaluate(el=>el.isConnected)).toBe(true);
  await expect(first(page)).toBeDisabled();
  await page.locator('#next').click();
  await expect(first(page)).toBeEnabled();
  await page.locator('#prev').click();
  await expect(first(page)).toBeDisabled();
  await expect(other).toBeEnabled();
  await page.clock.fastForward(2400);
  await expect(first(page)).toBeEnabled();
  await expect(page.locator('#message')).toContainText('排队失败');
  await expect(page.locator('#enrolled button')).toHaveCount(0);
});

test('普通选课与热门抢课在操作当次更新筛选、已选和课表',async ({page})=>{
  for (const mode of ['normal','rush']) {
    await enter(page,mode);
    const result=await page.evaluate(()=>{
      const click=(selector:string)=>document.querySelector<HTMLButtonElement>(selector)!.click();
      const count=(selector:string)=>document.querySelectorAll(selector).length;
      const selected=()=>[count('#enrolled button'),count('#grid .block')];
      if(!document.querySelector<HTMLInputElement>('[name=sfym]')!.checked) throw Error('默认过滤已满未生效');
      const full=count('#candidates .seat-count.full');
      click('#candidates td:last-child button.primary');
      const added=selected();
      click('#enrolled button');
      click('#confirm-ok');
      return {full,added,dropped:selected()};
    });
    expect(result).toEqual({full:0,added:[1,2],dropped:[0,0]});
  }
});

test('清空倒计时后立即恢复开抢，原截止时间不再触发提示',async ({page})=>{
  await page.clock.install();
  await enter(page);
  await page.locator('#timer-start').click();
  await page.locator('header [data-action=reset]').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('#timer-start')).toBeVisible();
  await expect(page.locator('#countdown')).toBeHidden();
  await first(page).click();
  await expect(page.locator('#enrolled button')).toHaveCount(1);
  await page.clock.fastForward(11000);
  await expect(page.locator('#message')).toBeHidden();
});

test('旧页面不会在清空后通过延迟操作重新选入',async ({page})=>{
  await enter(page,'slow');
  await first(page).click();
  await page.locator('header [data-action=reset]').click();
  await page.locator('#confirm-ok').click();
  await page.waitForTimeout(1700);
  await expect(page.locator('#enrolled button')).toHaveCount(0);
  await expect(page.locator('#stats')).toContainText('已选 0');
});

test('顶栏仓库链接在手机和桌面均可用，新标签页不打断练习',async ({ page, context })=>{
  const repo='https://github.com/DeliciousBuding/hnu-course-simulator';
  await context.route(repo,route=>route.fulfill({contentType:'text/html',body:'<title>Repository</title>'}));
  await page.goto('/hnu-course-simulator/');
  const link=page.getByRole('link',{name:/GitHub/});
  for (const width of [1440, 1024, 390, 320]) {
    await page.setViewportSize({ width, height:800 });
    await expect(link).toBeInViewport({ratio:1});
    await expect(link.locator('svg')).toBeVisible();
    expect(await page.locator('header').evaluate(h=>h.scrollWidth<=h.clientWidth)).toBe(true);
  }
  await page.locator('#enter').click();
  await first(page).click();
  await page.evaluate(()=>window.scrollTo(0,0));
  await expect(link).toBeInViewport({ratio:1});
  const opened=page.waitForEvent('popup');
  await link.focus();
  await page.keyboard.press('Enter');
  const popup=await opened;
  await expect(popup).toHaveURL(repo);
  expect(await popup.evaluate(()=>window.opener===null)).toBe(true);
  await popup.close();
  await expect(page.locator('#enrolled button')).toHaveCount(1);
});

test('进入练习后只有一行顶栏，窄屏的更多菜单可以使用',async ({page})=>{
  await enter(page,'rush');
  for (const width of [1600,1440,1366,1280,1181,1151,1024,768,390,320]) {
    await page.setViewportSize({width,height:800});
    const rects=await page.locator('header').evaluate(el=>{
      const r=el.getBoundingClientRect();
      const visible=[...el.querySelectorAll('button,a,#stats,#mode-name,#heading')].map(e=>e.getBoundingClientRect()).filter(b=>b.width>0);
      return {height:r.height,overflow:el.scrollWidth-el.clientWidth,
        overlap:visible.some((b,i)=>visible.slice(i+1).some(t=>Math.min(b.right,t.right)>Math.max(b.left,t.left)+1)),
        centers:visible.map(b=>Math.abs((b.top+b.bottom-r.top-r.bottom)/2))};
    });
    if (width>=1024) expect(await page.locator('#heading').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    expect(rects.height).toBeLessThanOrEqual(56);
    expect(rects.overflow).toBeLessThanOrEqual(1);
    expect(rects.overlap).toBe(false);
    expect(Math.max(...rects.centers)).toBeLessThan(2);
    expect((await page.locator('#catalog-card').boundingBox())!.y).toBeLessThanOrEqual(68);
  }
  await page.locator('#more').click();
  await page.locator('header [data-action=log]').click();
  await expect(page.locator('#log')).toBeVisible();
  await expect(page.locator('#extras')).toBeHidden();
});

test('无容量依据的课堂开局均可练习，竞争仅压缩余量',async ({page})=>{
  await page.addInitScript(()=>{ Math.random=()=>0.99; });
  await enter(page);
  const filter=page.locator('[name=sfym]');
  await expect(filter).toBeChecked();
  await filter.uncheck();
  const seats=()=>page.locator('#candidates .seat-count').evaluateAll(nodes=>nodes.map(el=>Number(el.textContent)));
  const initial=await seats();
  expect(initial).toHaveLength(100);
  expect(initial.every(n=>n>0)).toBe(true);
  expect(initial.some(n=>n>3)).toBe(true);
  for (const mode of ['rush','super']) {
    await page.locator('[data-action=settings]').click();
    await page.locator('#entry-mode').selectOption(mode);
    await page.getByRole('button',{name:'完成'}).click();
    await expect(filter).toBeChecked();
    const current=await seats();
    expect(current).toHaveLength(initial.length);
    expect(current.every((n,i)=>n>0 && n<=Math.min(3,initial[i]))).toBe(true);
  }
});

test('容量快照、超额与估算均按教学班计算，选退课可逆', async ({page})=>{
  const rows = [10,12,15,18,20,21].map((enrolled,i)=>({
    id:'T'+i, name:'示例课'+i, code:'A'+i, enrolled, slots:[], credit:2, tab:'主修选课',
  }));
  const data={term:'2026-2027-2',courses:rows,capacity:{reference:{T0:12,T1:12,T2:12},estimated:{T3:25,T5:20}}};
  await page.route('**/sample',route=>route.fulfill({
    contentType:'text/html; charset=utf-8',
    body:readFileSync('dist/release/hnu-course-simulator-2026-2027-2.html','utf8').replace('type="application/json">null', 'type="application/json">'+JSON.stringify(data)),
  }));
  await page.goto('/sample');
  await page.locator('#enter').click();
  const seats=page.locator('#candidates .seat-count');
  const filter=page.locator('[name=sfym]');
  await expect(filter).toBeChecked();
  await expect(page.locator('#candidates tr td:first-child')).toHaveText(['T0','T3','T4','T5']);
  await expect(page.locator('#capacity-note')).toContainText('已隐藏 2 个');
  await expect(seats.last()).toHaveText('1');
  await filter.uncheck();
  const fullButton=page.locator('#candidates tr').nth(1).getByRole('button',{name:'选课',exact:true});
  await fullButton.press('Enter');
  await expect(fullButton).toBeFocused();
  await expect(page.locator('#message')).toContainText('模拟名额已满');
  await expect(page.locator('#enrolled button')).toHaveCount(0);
  expect((await seats.allTextContents()).slice(0,4)).toEqual(['2','0','0','7']);
  for(const [i,text] of ['汇总表参考容量','汇总表参考容量','已选超过容量','同类课堂估算容量','模拟器生成'].entries()) {
    await seats.nth(i).click();
    await expect(page.locator('#seat-detail')).toContainText(text);
    await page.locator('#seats .primary').click();
  }
  await first(page).click();
  await expect(seats.first()).toHaveText('1');
  await page.locator('#enrolled button').click();
  await page.locator('#confirm-ok').click();
  await expect(seats.first()).toHaveText('2');
  await page.locator('#filters [type=reset]').click();
  await expect(filter).toBeChecked();
  await expect(seats).toHaveCount(4);
});

test('超级模拟方案外先空表，提交筛选才加载，刷新、清空及过期查询不越过限制',async ({page})=>{
  await page.addInitScript(()=>{ Math.random=()=>.2; });
  await enter(page,'super');
  const outside=page.getByRole('tab',{name:'方案外选课'});
  const rows=page.locator('#candidates tr');
  const submit=page.locator('#filters [type=submit]');
  await outside.click();
  await expect(page.locator('#dataView th')).toHaveCount(13);
  await expect(rows).toHaveCount(0);
  await expect(page.locator('#query-hint')).toBeVisible();
  await page.locator('#refresh').click();
  await submit.click();
  await expect(rows).toHaveCount(0);
  await expect(page.locator('[name=kcxx]')).toBeFocused();
  await page.locator('[name=kcxx]').fill('DEMO');
  await expect(rows).toHaveCount(0);
  await page.evaluate(()=>{ Math.random=()=>.04; });
  await page.locator('[name=kcxx]').press('Enter');
  await expect(page.locator('#message')).toContainText('查询超时');
  await expect(rows).toHaveCount(0);
  await page.evaluate(()=>{ Math.random=()=>.2; });
  await page.locator('[name=kcxx]').press('Enter');
  await expect(first(page)).toBeVisible();
  await page.locator('[type=reset]').click();
  await expect(rows).toHaveCount(0);
  await page.locator('[name=skxq]').selectOption('1');
  await expect(page.locator('#loading')).toBeVisible();
  await expect(first(page)).toBeVisible();
  await submit.click();
  await page.getByRole('tab',{name:'主修选课'}).click();
  await outside.click();
  await page.waitForTimeout(950);
  await expect(rows).toHaveCount(0);
  await expect(submit).toBeEnabled();
  await page.locator('[name=sfym]').uncheck();
  await expect(rows).toHaveCount(0);
  await page.locator('[name=skls]').fill('示例教师');
  await submit.click();
  await expect(first(page)).toBeVisible();
  await page.locator('header [data-action=reset]').click();
  await page.locator('#confirm-ok').click();
  await expect(rows).toHaveCount(0);
});

test('排队期间余量归零，成功后课表可能延迟，刷新可立即核对',async ({page})=>{
  await enter(page,'super');
  await page.evaluate(()=>{ Math.random=()=>.7; });
  await first(page).click();
  await expect(page.locator('#message')).toContainText('排队期间');
  await expect(page.locator('#candidates')).not.toContainText('DEMO101-01');
  await page.evaluate(()=>{ Math.random=()=>.2; });
  await page.locator('[name=sfym]').uncheck();
  await expect(page.locator('.seat-count').first()).toHaveText('0');
  await expect(page.locator('#enrolled button')).toHaveCount(0);
  await page.evaluate(()=>{ Math.random=()=>.89; });
  await page.locator('#candidates td:last-child button').nth(1).click();
  await expect(page.locator('#enrolled button')).toHaveCount(1);
  await expect(page.locator('#grid .block')).toHaveCount(0);
  await page.locator('#refresh').click();
  await expect(page.locator('#grid .block')).toHaveCount(1);
});

test('笔记本屏幕同时看到候选、余量、操作、结果和课表',async ({page})=>{
  await enter(page);
  for (const [width,height] of [[1440,900],[1366,768],[1280,720],[1024,640]]) {
    await page.setViewportSize({width,height});
    await expect(page.locator('.seat-count').first()).toBeInViewport({ratio:1});
    await expect(first(page)).toBeInViewport({ratio:1});
    await expect(page.locator('#overview')).toBeInViewport({ratio:.99});
    expect(await page.evaluate(()=>document.documentElement.scrollHeight)).toBeLessThanOrEqual(height+1);
    await expect.poll(()=>page.locator('#tableDivWarp').evaluate(e=>e.clientHeight)).toBeGreaterThan(150);
  }
});

test('竞争模式退课后名额可以被占用，退选前先提示', async ({page})=>{
  await enter(page,'rush');
  await page.locator('[name=sfym]').uncheck();
  await page.evaluate(()=>{ Math.random=()=>.15; });
  const seat=page.locator('.seat-count').first();
  const n=Number(await seat.innerText());
  expect(n).toBeGreaterThan(0);
  await first(page).click();
  await expect(seat).toHaveText(String(n-1));
  await page.locator('#enrolled button').click();
  await expect(page.locator('#confirm-detail')).toContainText('名额');
  await page.locator('#confirm-ok').click();
  await expect(seat).toHaveText(String(n-1));
  await expect(page.locator('#enrolled button')).toHaveCount(0);
});

test('课表延迟后自动显示，已选记录只算一次',async ({page})=>{
  await enter(page,'super');
  await page.evaluate(()=>{ Math.random=()=>.89; });
  await first(page).click();
  await expect(page.locator('#enrolled button')).toHaveCount(1);
  await expect(page.locator('#grid .block')).toHaveCount(0);
  await expect(page.locator('#grid .block')).toHaveCount(2, {timeout:6000});
  await expect(page.locator('#stats')).toContainText('已选 1 门 · 5 学分');
});

test('行政班范围匹配，核对后追加并去重',async ({page})=>{
  await enter(page);
  const open=async()=>{
    await page.locator('[data-action=settings]').click();
    await page.locator('[data-action=import]').click();
    await page.locator('#import [data-action=class]').click();
    await page.locator('#class-name').fill('示例专业2402');
  };
  await open();
  await expect(page.locator('#class-list input')).toHaveCount(4);
  await page.locator('#class-name').fill('示例专业2403班');
  await expect(page.locator('#class-list input:checked')).toHaveCount(3);
  await page.locator('#class-list input').first().uncheck();
  await page.locator('#class-apply').click();
  await expect(page.locator('#enrolled button')).toHaveCount(2);
  await open();
  await expect(page.locator('#class-list input:disabled')).toHaveCount(2);
  await page.locator('#class-apply').click();
  await expect(page.locator('#enrolled button')).toHaveCount(4);
});

test('选退课局部刷新，冲突行消失并恢复，重修按标记分列',async ({page})=>{
  await enter(page);
  const count=page.locator('#count');
  await expect(count).toHaveText('共 120 条');
  await first(page).click();
  await expect(page.locator('#enrolled button')).toHaveCount(1);
  await expect(count).not.toHaveText('共 120 条');
  await page.locator('#enrolled button').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('#loading')).toBeHidden();
  await expect(count).toHaveText('共 120 条');
  await page.getByRole('tab',{name:'重修选课'}).click();
  await expect(page.locator('#candidates tr')).toHaveCount(1);
  await expect(page.locator('#candidates')).toContainText('示例重修班');
});

test('选班后保留批次和跨班主修，只有实际冲突被过滤',async ({page})=>{
  await page.goto('/hnu-course-simulator/');
  await page.locator('#choose-class').click();
  await page.locator('#class-name').fill('示例专业2402班');
  await page.locator('#class-apply').click();
  await expect(page.locator('#round')).toHaveValue('2');
  await expect(page.locator('#round option')).toHaveCount(3);
  await page.locator('#round').selectOption('5b');
  await page.reload();
  await expect(page.locator('#round')).toHaveValue('5b');
  await page.locator('#enter').click();
  const filters=page.locator('#filters');
  await expect(page.locator('#enrolled button')).toHaveCount(4);
  await expect(filters.getByRole('checkbox')).toHaveCount(3);
  await expect(filters.locator('[name=sfym]')).toBeChecked();
  await expect(filters.locator('[name=sfct]')).toBeChecked();
  await expect(filters.getByRole('checkbox',{name:/过滤限选课程/})).toBeDisabled();
  await expect(page.locator('#candidates')).toContainText('示例专业2404班');
  const initial=await page.locator('#count').innerText();
  await filters.locator('[name=sfct]').uncheck();
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#count')).toHaveText('共 6 条');
  await expect(page.locator('#candidates td.conflict:not(:empty)').first()).toBeVisible();
  await filters.locator('[type=reset]').click();
  await expect(page.locator('#count')).toHaveText(initial);
  await expect(page.locator('#candidates')).toContainText('示例专业2404班');
  await page.getByRole('tab',{name:'通识选修课'}).click();
  await expect(page.locator('#count')).toHaveText('共 27 条');
  await page.locator('[name=sfct]').uncheck();
  await expect(page.locator('#count')).toHaveText('共 32 条');
});

test('清空练习保留班级、手选批次和上限，刷新后换班按年级更新',async ({page})=>{
  await page.goto('/hnu-course-simulator/');
  await page.locator('#choose-class').click();
  await page.getByRole('button',{name:'示例专业2601班'}).click();
  await page.locator('#class-apply').click();
  await page.locator('#round').selectOption('5a');
  const title=await page.locator('#batch-title').innerText();
  await page.locator('#enter').click();
  await expect(page.locator('#enrolled button')).toHaveCount(1);
  await page.locator('header [data-action=reset]').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('#total')).toHaveText('总学分 0 / 27.5');
  await expect(page.locator('#heading')).toHaveText(title);
  await page.reload();
  await expect(page.locator('#choose-class')).toHaveText('示例专业2601班');
  await expect(page.locator('#round')).toHaveValue('5a');
  await expect(page.locator('#entry-selected')).toBeHidden();
  await page.locator('#choose-class').click();
  await page.locator('#class-name').fill('2402');
  await page.locator('#class-apply').click();
  await expect(page.locator('#entry-limit')).toHaveValue('26.75');
  await expect(page.locator('#round')).toHaveValue('2');
});

test('旧存档识别年级默认上限，手动上限跨刷新和换班保留',async ({page})=>{
  await page.goto('/hnu-course-simulator/');
  const choose=async (name:string)=>{
    await page.locator('#choose-class').click();
    await page.locator('#class-name').fill(name);
    await page.locator('#class-apply').click();
  };
  await choose('2601');
  await page.evaluate(()=>{
    const key=Object.keys(localStorage).find(k=>k.endsWith(':demo'))!;
    const saved=JSON.parse(localStorage[key]);
    delete saved.customLimit;
    localStorage[key]=JSON.stringify(saved);
  });
  await page.reload();
  await choose('2402');
  await expect(page.locator('#entry-limit')).toHaveValue('26.75');
  await page.locator('[data-action=settings]').click();
  await page.locator('#entry-limit').fill('27.5');
  await page.getByRole('button',{name:'完成'}).click();
  await choose('2601');
  await page.reload();
  await choose('2402');
  await expect(page.locator('#entry-limit')).toHaveValue('27.5');
});

test('高数改选按班级限定课程，退课后可重新选课',async ({page})=>{
  await page.goto('/hnu-course-simulator/');
  await page.locator('#choose-class').click();
  await page.locator('#class-name').fill('示例专业2601班');
  await page.locator('#class-apply').click();
  await expect(page.locator('#round')).toHaveValue('4');
  await expect(page.locator('#entry-limit')).toHaveValue('27.5');
  await page.locator('#round').selectOption('math');
  await page.locator('#enter').click();
  await expect(page.getByRole('tab',{name:'通识选修课'})).toBeDisabled();
  await expect(page.locator('#candidates tr')).toHaveCount(1);
  await expect(page.locator('#candidates')).toContainText('高等数学AⅡ');
  await page.locator('#enrolled button').click();
  await page.locator('#confirm-ok').click();
  await expect(page.locator('#enrolled button')).toHaveCount(0);
  await expect(page.locator('#candidates button.primary')).toHaveCount(1);
});

test('超级模拟新窗口使旧窗口的排队请求失效',async ({page,context})=>{
  await enter(page,'super');
  const other=await context.newPage();
  await other.goto(page.url());
  await page.evaluate(()=>{Math.random=()=>.8;});
  await first(page).click();
  await expect(first(page)).toBeDisabled();
  await other.locator('#enter').click();
  await expect(page.locator('#expired')).toBeVisible();
  await expect(other.locator('#workspace')).toBeVisible();
  await page.locator('#reenter').click();
  await expect(page.locator('#entry-selected')).toBeHidden();
  await expect(other.locator('#expired')).toBeHidden();
});

test('超级模拟查询繁忙保持列表，十分钟空闲失效可重进',async ({page})=>{
  await page.clock.install();
  await enter(page,'super');
  await page.evaluate(()=>{Math.random=()=>.15;});
  await page.locator('[name=kcxx]').fill('不会匹配');
  await page.locator('#filters [type=submit]').click();
  await expect(page.locator('#message')).toContainText('服务器繁忙');
  await expect(page.locator('#count')).toHaveText('共 120 条');
  await page.clock.fastForward(601000);
  await expect(page.locator('#expired')).toBeVisible();
  await page.locator('#reenter').click();
  await expect(page.locator('#entry')).toBeVisible();
});


test('手机选班可滚到末尾，输入法组词时保留列表，提交后搜索全部班级',async ({page})=>{
  const data={term:'2026-2027-2',courses:[{
    id:'X',code:'X',name:'示例',openClass:'测试2401-2499班',category:'专业核心',
    credit:2,teacher:'教师',tab:'主修选课',slots:[{day:1,period:1,weeks:[1]}]
  }]};
  await page.route('**/sample',r=>r.fulfill({contentType:'text/html; charset=utf-8',
    body:readFileSync('dist/release/hnu-course-simulator-2026-2027-2.html','utf8').replace('type="application/json">null','type="application/json">'+JSON.stringify(data))}));
  await page.setViewportSize({width:320,height:640});
  await page.goto('/sample');
  await page.locator('#choose-class').click();
  const list=page.locator('#class-names'), buttons=list.locator('button');
  const initial=await buttons.count();
  expect(initial).toBeGreaterThan(0);
  expect(initial).toBeLessThan(99);
  await expect.poll(async()=>{
    await list.evaluate(el=>el.scrollTop=el.scrollHeight);
    return buttons.count();
  }).toBe(99);
  await buttons.last().click();
  await expect(page.locator('#class-summary')).toContainText('测试2499班');
  const search=page.locator('#class-name');
  await search.fill('');
  await search.evaluate((input:HTMLInputElement)=>{
    input.value='2498';
    input.dispatchEvent(new InputEvent('input',{isComposing:true}));
  });
  await expect(list).toBeVisible();
  await search.dispatchEvent('compositionend');
  await expect(page.locator('#class-summary')).toContainText('测试2498班');
  await page.locator('#class-apply').click();
  await expect(page.locator('#choose-class')).toHaveText('测试2498班');
});

test('行政班列表、搜索和键盘可用，换班只移除旧班自动预置',async ({page})=>{
  await page.goto('/hnu-course-simulator/');
  const search=page.locator('#class-name');
  await page.locator('#choose-class').click();
  await expect(search).toBeFocused();
  await search.press('ArrowDown');
  await expect(page.locator('#class-names button').first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button',{name:'示例专业2402班'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#class-list input:checked')).toHaveCount(4);
  await page.locator('#class-apply').click();
  await page.locator('[data-action=settings]').click();
  await page.locator('[data-action=import]').click();
  await page.locator('#import-text').fill('课程编码,课程名称,学分,上课时间\nCUSTOM,自选课,1,1-8周 星期日 11-12');
  await page.locator('#apply').click();
  await page.reload();
  await page.locator('#choose-class').click();
  await expect(search).toHaveValue('示例专业2402班');
  await page.locator('#class-name').fill('无匹配');
  await expect(page.locator('#class-summary')).toContainText('没有匹配');
  await expect(page.locator('#class-apply')).toBeDisabled();
  await page.locator('#class-name').fill('２４０３');
  await expect(page.locator('#class-summary')).toContainText('示例专业2403班');
  await expect(page.locator('#class-summary')).toContainText('移除原班自动预置的 1 个课堂');
  await page.locator('#class-apply').press('Enter');
  await page.locator('#enter').click();
  await expect(page.locator('#enrolled button')).toHaveCount(4);
  await expect(page.locator('#enrolled')).toContainText('自选课');
  await page.locator('[name=kcxx]').fill('示例专业2403班');
  await page.locator('[name=kcxx]').press('Enter');
  await expect(page.locator('#count')).toHaveText('共 3 条');
});

test('只设置班级不强制选课，取消换班保留批次和已选',async ({page})=>{
  await page.goto('/hnu-course-simulator/');
  await page.locator('#choose-class').click();
  await page.locator('#class-name').fill('示例专业2601班');
  await page.locator('#class-list input').uncheck();
  await page.locator('#class-apply').click();
  await expect(page.locator('#entry-selected')).toBeHidden();
  await page.locator('#round').selectOption('5a');
  await page.locator('#choose-class').click();
  await page.locator('#class-name').fill('示例专业2402班');
  await page.keyboard.press('Escape');
  await expect(page.locator('#round')).toHaveValue('5a');
  await expect(page.locator('#choose-class')).toHaveText('示例专业2601班');
  await page.locator('#choose-class').click();
  await page.locator('#class-apply').click();
  await expect(page.locator('#round')).toHaveValue('5a');
});

test('按课号归属，跨班讲授和指导同属主修，换专业后转为方案外',async ({page})=>{
  const rows=[
    ['A','同班课','甲班2401班','专业核心','正常'],
    ['B','配套课','甲班2401-2402班','专业选修','正常'],
    ['B','配套课','甲班2401班','专业选修','指导'],
    ['B','配套课','甲班2402班','专业选修','指导'],
    ['C','其他核心','乙班2401班','专业核心','正常'],
    ['D','仅方案中有','乙班2401班','专业选修','正常'],
    ['E','外语专项','甲班2401班','通识必修','正常'],
    ['F','其他基础','乙班2401班','专业基础','正常']
  ].map(([code,name,openClass,category,noticeType],i)=>({
    id:'T'+i,code,name,openClass,category,noticeType,credit:2,teacher:'教师',
    tab:category==='专业选修'?'方案外选课':'主修选课',slots:[{day:1,period:i+1,weeks:[1]}]
  }));
  const data={term:'2026-2027-2',courses:rows,curriculum:{plans:{'甲班24':['D']},special:{E:'second'}},
    capacity:{reference:{},estimated:{}}};
  await page.route('**/sample',r=>r.fulfill({contentType:'text/html; charset=utf-8',
    body:readFileSync('dist/release/hnu-course-simulator-2026-2027-2.html','utf8').replace('type="application/json">null','type="application/json">'+JSON.stringify(data))}));
  await page.goto('/sample');
  await page.locator('#choose-class').click();
  await page.locator('#class-name').fill('甲班2401班');
  await expect(page.locator('#class-list input')).toHaveCount(3);
  await page.locator('#class-list input').nth(1).check();
  await page.locator('#class-apply').click();
  await page.locator('#enter').click();
  const ids=page.locator('#candidates tr td:first-child');
  await expect(ids).toHaveText(['T0','T1','T2','T3','T5']);
  await expect(page.locator('#enrolled')).toContainText('待核对指导课');
  await expect(page.locator('#grid .block.alt')).toHaveCount(0);
  await page.getByRole('tab',{name:'方案外选课'}).click();
  await expect(ids).toHaveCount(0);
  await page.locator('[name=skxq]').selectOption('1');
  await expect(ids).toHaveText(['T4']);
  await page.getByRole('tab',{name:/四史/}).click();
  await expect(ids).toHaveText(['T6']);
  await page.getByRole('button',{name:'返回轮次'}).click();
  await page.locator('#choose-class').click();
  await page.locator('#class-name').fill('乙班2401班');
  await page.locator('#class-apply').click();
  await page.locator('#enter').click();
  await expect(ids).toHaveText(['T4','T5','T7']);
  await page.getByRole('tab',{name:'方案外选课'}).click();
  await expect(ids).toHaveCount(0);
  await page.locator('[name=skxq]').selectOption('1');
  await expect(ids).toHaveText(['T0','T1','T2','T3']);
  await expect(page.locator('#grid .block.alt')).toHaveCount(1);
});

test('开课对象优先，预置参考必修属性，两版通选分类独立查询',async ({page})=>{
  const rows=[
    ['A','示例讲授','甲2401班','专业选修','正常'],
    ['A','示例讲授','甲2401班','专业选修','指导'],
    ['A','示例讲授','甲2402班','专业选修','正常'],
    ['A','示例讲授','乙2401班','专业选修','正常'],
    ['B','其他年级必修','甲2501班','专业核心','正常'],
    ['C','跨班选修','乙2401班','专业选修','正常'],
    ['D','外专业课','乙2401班','专业核心','正常'],
    ['E','科学入门','教学班','通识选修','通选'],
    ['F','美术入门','教学班','通识选修','通选'],
    ['G','运动课','甲2401班','通识必修','体育课']
  ].map(([code,name,openClass,category,noticeType],i)=>({
    id:'S'+i,code,name,openClass,category,noticeType,credit:2,teacher:'教师',
    tab:category==='通识选修'?'通识选修课':'主修选课',slots:[{day:1,period:i+1,weeks:[1]}]
  }));
  const attr={exam:'考试',attribute:'必修',verified:true};
  const data={term:'2026-2027-2',courses:rows,curriculum:{plans:{'甲24':['A','B','C']}},
    teaching:{S0:attr,S1:attr,S7:{2024:'自然',2020:'写作'},S8:{2024:'艺术',2020:'历史'},S9:{sport:'网球'}}};
  await page.route('**/example',r=>r.fulfill({
    contentType:'text/html; charset=utf-8',
    body:readFileSync('dist/release/hnu-course-simulator-2026-2027-2.html','utf8').replace('type="application/json">null','type="application/json">'+JSON.stringify(data))
  }));
  await page.goto('/example');
  await page.locator('#choose-class').click();
  await page.locator('#class-name').fill('甲2401班');
  await expect(page.locator('#class-list input:checked')).toHaveCount(2);
  await page.locator('#class-apply').click();
  await page.locator('#enter').click();
  const ids=page.locator('#candidates tr td:first-child');
  await expect(ids).toHaveText(['S0','S1','S2','S5','S9']);
  await expect(page.locator('#total')).toContainText('总学分 2');
  await page.locator('#candidates .course-name').first().click();
  await expect(page.locator('#seat-detail')).toContainText('考试');
  await expect(page.locator('#seat-detail')).toContainText('对应指导课堂：S1');
  await page.keyboard.press('Escape');
  await page.locator('[name=kcxx]').fill('网球');
  await page.locator('[name=kcxx]').press('Enter');
  await expect(ids).toHaveText(['S9']);
  await page.getByRole('tab',{name:'方案外选课'}).click();
  await expect(ids).toHaveCount(0);
  await page.locator('[name=skxq]').selectOption('1');
  await expect(ids).toHaveText(['S6']);
  await page.getByRole('tab',{name:'通识选修课'}).click();
  await page.locator('#module').selectOption('2024:自然');
  await expect(ids).toHaveText(['S7']);
  await page.locator('#module').selectOption('2020:历史');
  await expect(ids).toHaveText(['S8']);
  await page.locator('#filters [type=reset]').click();
  await expect(ids).toHaveText(['S7','S8']);
});

test('连续切换筛选只应用最后一次，节次配齐后刷新，重置可取消',async ({page})=>{
  await enter(page);
  const busy=page.locator('#loading');
  const full=page.locator('[name=sfym]');
  await full.check();
  await expect(busy).toBeHidden();
  await full.uncheck();
  await expect(busy).toBeHidden();
  await expect(page.locator('#count')).toHaveText('共 120 条');
  await full.check();
  await expect(busy).toBeHidden();
  await expect(page.locator('#candidates .seat-count.full')).toHaveCount(0);
  await page.locator('#filters [type=reset]').click();
  await page.locator('[name=skjc]').selectOption('1');
  await expect(busy).toBeHidden();
  await page.locator('[name=skxq]').selectOption('1');
  await page.locator('[name=endJc]').selectOption('2');
  await expect(page.locator('#candidates tr')).toHaveCount(4);
  await full.check();
  await page.locator('#filters [type=reset]').click();
  await expect(page.locator('#count')).toHaveText('共 120 条');
  await expect(busy).toBeHidden();
});

test('手机首屏可查课、看完整时间、选退课，旧内核不依赖较新的数组方法',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const page=await context.newPage();
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    Reflect.deleteProperty(Array.prototype,'at');
    Reflect.deleteProperty(Object,'hasOwn');
    Reflect.deleteProperty(window,'structuredClone');
  });
  await page.goto('/hnu-course-simulator/');
  await expect(page.locator('#enter')).toBeInViewport({ratio:1});
  await page.locator('#enter').tap();
  await expect(page.locator('#schedule tr')).toHaveCount(5);
  for(const width of [320,360,390,430,768]){
    await page.setViewportSize({width,height:800});
    expect(await page.locator('#tableDivWarp').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await expect(page.locator('#candidates .course-name').first()).toBeInViewport();
    await expect(page.locator('#candidates .compact-info').first()).toContainText('示例教师');
    await expect(first(page)).toBeInViewport();
    expect((await first(page).boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }
  await page.setViewportSize({width:390,height:844});
  await page.locator('#candidates .course-name').first().tap();
  await expect(page.locator('#seat-detail')).toContainText('星期一');
  await expect(page.locator('#seat-detail')).toContainText('通知单号');
  await page.locator('#seats .primary').tap();
  await first(page).tap();
  await expect(page.locator('#enrolled')).toContainText('星期一');
  await page.locator('#enrolled button').tap();
  await page.locator('#confirm-ok').tap();
  await expect(page.locator('#enrolled button')).toHaveCount(0);
  await page.getByRole('tab',{name:'方案外选课'}).tap();
  await expect(page.getByRole('tab',{name:'方案外选课'})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#query-hint')).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test('窄桌面到宽屏头部操作不溢出，字号随断点有序收窄',async ({page})=>{
  await page.goto('/hnu-course-simulator/');
  for (const width of [1024,1080,1180,1240,1330,1440,1540,1600]) {
    await page.setViewportSize({width,height:800});
    const layout=await page.evaluate(()=>({
      overflow:document.documentElement.scrollWidth-innerWidth,
      heading:parseFloat(getComputedStyle(document.querySelector('header h1')).fontSize),
      more:getComputedStyle(document.querySelector('#more')).display,
    }));
    expect(layout.overflow).toBeLessThanOrEqual(0);
    expect(layout.heading).toBe(width<=1330?15:18);
    if (width<=1180) expect(layout.more).not.toBe('none');
  }
});

test('手机首屏可选班或直接进入，切换模式后保留当前选择',async ({page})=>{
  await page.goto('/hnu-course-simulator/');
  for (const width of [320,390]) {
    await page.setViewportSize({width,height:640});
    await expect(page.locator('#choose-class')).toBeInViewport({ratio:1});
    await expect(page.locator('#enter')).toBeInViewport({ratio:1});
    const tops=await page.locator('[data-mode]').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await expect(page.locator('#entry-selected')).toBeHidden();
  const help=await page.locator('#scenario-help').innerText();
  await page.locator('[data-mode=rush]').click();
  await page.reload();
  await expect(page.locator('[data-mode=rush]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#scenario-help')).not.toHaveText(help);
});
