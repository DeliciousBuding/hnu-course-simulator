import {test,expect} from '@playwright/test';
async function mockSite(browser:import('@playwright/test').Page|import('@playwright/test').BrowserContext) {
  await browser.route(site+'assets/*',r=>r.fulfill({path:'dist/site/assets/'+new URL(r.request().url()).pathname.split('/').pop()}));
  await browser.route(site,r=>r.fulfill({path:'dist/site/index.html',contentType:'text/html'}));
}
const site='https://deliciousbuding.github.io/hnu-course-simulator/';
const endpoint='https://hnu-stats.delicious233.com/stats';
test('线上匿名统计只发送计数，关闭后刷新也不再上报',async ({page})=>{
  const writes:unknown[]=[];
  let requests=0;
  await mockSite(page);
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
  expect(writes).toContainEqual({build:expect.stringMatching(/^[a-f0-9]{8}$/),views:1,firstVisits:1,browserDays:1,[screen]:1});
  expect(writes).toContainEqual(expect.objectContaining({normal:1,presets:1}));
  await expect(page.locator('#usage-line')).toHaveText('今日访问约 3 人 · 累计访问约 8 人');
  await page.reload();
  await expect(page.locator('#usage-line')).toBeVisible();
  expect(writes.at(-1)).toEqual({build:expect.any(String),views:1,[screen]:1});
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
  await mockSite(page);
  await page.route(endpoint,r=>r.abort());
  await page.goto(site);
  await expect(page.locator('#usage-line')).toBeHidden();
  await page.locator('#enter').click();
  await page.locator('#candidates button.primary').first().click();
  await expect(page.locator('#enrolled button')).toHaveCount(1);
});

test('首个访问请求未返回时，另一标签页只记浏览且不提前写入日期',async({context,page})=>{
  await mockSite(context)
  const writes:Record<string,unknown>[]=[]
  let release!:()=>void
  const firstResponse=new Promise<void>(resolve=>{release=resolve})
  await context.route(endpoint,async r=>{
    writes.push(r.request().postDataJSON())
    if(writes.length===1) await firstResponse
    await r.fulfill({json:{today:1,total:1},headers:{'access-control-allow-origin':new URL(site).origin}})
  })
  const other=await context.newPage()
  try {
    await page.goto(site)
    await expect.poll(()=>writes.length).toBe(1)
    await other.goto(site)
    await expect(other.locator('#usage-line')).toBeVisible()
    expect(writes[0]).toMatchObject({views:1,firstVisits:1,browserDays:1})
    expect(writes[1]).toEqual({views:1,build:expect.any(String),largeScreen:1})
    expect(await other.evaluate(()=>localStorage.getItem('hnu-simulator:usage:day'))).toBeNull()
  } finally { release() }
  await expect(page.locator('#usage-line')).toBeVisible()
  expect(await page.evaluate(()=>localStorage.getItem('hnu-simulator:usage:day'))).toBeTruthy()
})

test('跨北京时间午夜只增加当日访客，同浏览器两个标签页只算一次',async ({context,page})=>{
  const writes:Record<string,number>[]=[];
  await mockSite(context);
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
  await mockSite(page);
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
  expect(writes[1]).toMatchObject({normal:1,refreshes:3,build:expect.any(String)});
  await page.locator('[data-action=back]').click();
  await expect.poll(()=>writes.length).toBe(3);
  expect(writes[2].seconds).toBeGreaterThanOrEqual(20);
});

test('错误按类别与行号合并，过滤原文和其他站点位置，关闭后不再记录',async({page})=>{
  const writes:Record<string,any>[]=[];
  await page.setViewportSize({width:390,height:820});
  await mockSite(page);
  await page.route(endpoint,r=>{
    writes.push(r.request().postDataJSON());
    return r.fulfill({json:{today:1,total:1},headers:{'access-control-allow-origin':new URL(site).origin}});
  });
  await page.goto(site);
  await expect(page.locator('#usage-line')).toBeVisible();
  await page.locator('#choose-class').click();
  const trigger=()=>page.evaluate(()=>{
    const file=document.querySelector<HTMLScriptElement>('script[type=module][src]')!.src;
    const error=new TypeError('private-value');
    error.stack='TypeError: private-value\n at f ('+file+':127:9)';
    for(let i=0;i<2;i++) window.dispatchEvent(new ErrorEvent('error',{filename:file,lineno:94,colno:345,error,message:'private-value'}));
    window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection',{promise:Promise.resolve(),reason:error}));
    window.dispatchEvent(new ErrorEvent('error',{filename:'https://external.invalid/test',lineno:75,message:'private-value'}));
    window.dispatchEvent(new Event('pagehide'));
  });
  await trigger();
  await expect.poll(()=>writes.length).toBe(2);
  expect(writes[1].errors).toBe(4);
  const build=Object.keys(writes[1].issues)[0].split('/')[0];
  expect(build).toMatch(/^[a-f0-9]{8}$/);
  expect(writes[1].issues).toEqual({
    [build+'/js/TypeError/classes/s/94/345']:2,
    [build+'/promise/TypeError/classes/s/127/9']:1,
    [build+'/js/Other/classes/s/0/0']:1,
  });
  expect(JSON.stringify(writes)).not.toMatch(/private-value|external|https:/);
  await page.keyboard.press('Escape');
  await page.locator('#more').click();
  await page.locator('[data-action=settings]').click();
  await page.locator('#usage-opt').selectOption('off');
  await trigger();
  await page.reload();
  expect(writes).toHaveLength(2);
});

for(const [kind,pattern] of [['loadScript','**/assets/*.js'],['loadStyle','**/assets/*.css'],['loadCatalog','**/broken.json']] as const) {
  test(kind+' 失败只上报类别，关闭后静默',async({page})=>{
    const writes:Record<string,unknown>[]=[]
    await mockSite(page)
    if(kind==='loadCatalog') {
      const {readFileSync}=await import('node:fs')
      await page.route(site,r=>r.fulfill({contentType:'text/html; charset=utf-8',
        body:readFileSync('dist/site/index.html','utf8').replace('data-src=""','data-src="./broken.json"')}))
    }
    await page.route(pattern,r=>r.abort())
    await page.route(endpoint,r=>{
      writes.push(r.request().postDataJSON())
      return r.fulfill({json:{today:1,total:1},headers:{'access-control-allow-origin':new URL(site).origin}})
    })
    await page.goto(site)
    await expect.poll(()=>writes.filter(v=>v.metrics)).toEqual([{build:expect.stringMatching(/^[a-f0-9]{8}$/),metrics:kind==='loadCatalog'?{loadCatalog:1,first_network:1,retry_network:1}:{[kind]:1}}])
    if(kind!=='loadStyle') await expect(page.locator('#boot-message')).toContainText('加载失败')
    await page.evaluate(()=>localStorage.setItem('hnu-simulator:usage','off'))
    writes.length=0
    await page.reload()
    expect(writes).toEqual([])
  })
}

test('交互只记录固定耗时档位，迁移写入后只报告一次',async({page})=>{
  const writes:Record<string,any>[]=[]
  await mockSite(page)
  const {readFileSync}=await import('node:fs')
  const term='2026-2027-2'
  const data={term,courses:[{id:'private-id',code:'A',name:'private-name',tab:'主修选课',slots:[],credit:2}]}
  const {hash32}=await import('../../src/domain/model')
  const key='hnu-simulator:v1:'+term+':'+hash32(JSON.stringify(data.courses))
  await page.addInitScript(key=>localStorage.setItem(key,JSON.stringify({enrolled:['private-id'],extras:[]})),key)
  await page.route(site,r=>r.fulfill({contentType:'text/html; charset=utf-8',
    body:readFileSync('dist/site/index.html','utf8').replace('data-src=""','data-src="./courses.json"')}))
  await page.route('**/courses.json',r=>r.fulfill({json:data}))
  await page.route(endpoint,r=>{
    writes.push(r.request().postDataJSON())
    return r.fulfill({json:{today:1,total:1},headers:{'access-control-allow-origin':new URL(site).origin}})
  })
  for(let i=0;i<2;i++){
    await page.goto(site)
    await page.locator('#enter').click()
    await page.locator('[name=sfym]').uncheck()
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    await page.locator('[data-action=back]').click()
    await expect.poll(()=>writes.filter(v=>v.normal).length).toBe(i+1)
  }
  const [first,second]=writes.filter(v=>v.normal)
  expect(first.metrics.migrated).toBe(1)
  expect(second.metrics.migrated).toBeUndefined()
  for(const action of ['enter','query']) expect(Object.keys(second.metrics).some(k=>new RegExp('^'+action+'_(fast|medium|slow|long)_l$').test(k))).toBe(true)
  expect(JSON.stringify(writes)).not.toContain('private-')
})

test('单个 React 区域出错后其余页面可用，切换分类可恢复',async({page})=>{
  const writes:Record<string,any>[]=[]
  await mockSite(page)
  const {readFileSync}=await import('node:fs')
  await page.route(site,r=>r.fulfill({contentType:'text/html; charset=utf-8',
    body:readFileSync('dist/site/index.html','utf8').replace('data-src=""','data-src="./react.json"')}))
  // 输入校验现在会提前拒绝非字符串教师，改在课堂行渲染时注入异常。
  await page.addInitScript(()=>{
    const split=String.prototype.split
    String.prototype.split=function(...args:Parameters<typeof split>) {
      if(String(this)==='private-teacher') throw new TypeError('private-render-error')
      return split.apply(this,args)
    }
  })
  await page.route('**/react.json',r=>r.fulfill({json:{term:'2026-2027-2',courses:[
    {id:'B',code:'B',tab:'主修选课',teacher:'private-teacher',name:'private-title',credit:1,slots:[]},
    {id:'C',code:'C',tab:'通识选修课',teacher:'示例',name:'正常课堂',credit:1,slots:[]}
  ]}}))
  await page.route(endpoint,r=>{
    writes.push(r.request().postDataJSON())
    return r.fulfill({json:{today:1,total:1},headers:{'access-control-allow-origin':new URL(site).origin}})
  })
  await page.goto(site)
  await page.locator('#enter').click()
  await expect(page.locator('#candidates')).toContainText('显示失败')
  await expect(page.locator('#schedule tr')).toHaveCount(5)
  await page.getByRole('tab',{name:'通识选修课'}).click()
  await expect(page.locator('#candidates')).toContainText('正常课堂')
  await page.locator('[data-action=back]').click()
  await expect.poll(()=>writes.some(w=>w.issues)).toBe(true)
  const key=Object.keys(writes.find(w=>w.issues).issues)[0]
  expect(key).toMatch(/\/react\/TypeError\/courses\/[sml]\/[1-9]\d*\/[1-9]\d*$/)
  expect(JSON.stringify(writes)).not.toContain('private-')
})

for(const reason of ['network','http503','parse','invalid','timeout'] as const) {
  test('清单首次失败后绕缓存恢复：'+reason,async({page})=>{
    const writes:Record<string,any>[]=[]
    const {readFileSync}=await import('node:fs')
    await page.setViewportSize({width:390,height:844})
    await mockSite(page)
    await page.route(site,r=>r.fulfill({contentType:'text/html; charset=utf-8',
      body:readFileSync('dist/site/index.html','utf8').replace('data-src=""','data-src="./retry.json"')}))
    await page.route(endpoint,r=>{
      writes.push(r.request().postDataJSON())
      return r.fulfill({json:{today:1,total:1},headers:{'access-control-allow-origin':new URL(site).origin}})
    })
    if(reason==='timeout') await page.clock.install()
    await page.addInitScript(reason=>{
      const original=window.fetch.bind(window)
      const attempts:string[]=[]
      Object.assign(window,{attempts})
      window.fetch=(url,opts)=>{
        if(String(url).endsWith('/retry.json')){
          attempts.push(opts!.cache!)
          if(attempts.length===1&&reason==='timeout') return new Promise((_,reject)=>{
            opts!.signal!.addEventListener('abort',()=>reject(new DOMException('aborted','AbortError')))
          })
        }
        return original(url,opts)
      }
    },reason)
    const data={term:'2026-2027-2',courses:[{id:'T1',name:'示例',code:'A',tab:'主修选课',credit:1,slots:[]}]}
    let requests=0
    await page.route('**/retry.json',r=>{
      requests++
      if(requests===1) {
        if(reason==='network') return r.abort()
        if(reason==='http503') return r.fulfill({status:503})
        if(reason==='parse') return r.fulfill({body:'<bad>'})
        if(reason==='invalid') return r.fulfill({json:{...data,term:'2025-2026-1'}})
      }
      return r.fulfill({json:data})
    })
    await page.goto(site)
    if(reason==='timeout') await page.clock.fastForward(8100)
    await expect(page.locator('#meta-info')).toContainText('1 条')
    expect(await page.evaluate(()=>Reflect.get(window,'attempts'))).toEqual(['force-cache','reload'])
    await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
    await expect.poll(()=>writes.some(w=>w.metrics)).toBe(true)
    const metrics=writes.find(w=>w.metrics).metrics
    expect(metrics['first_'+reason]).toBe(1)
    expect(metrics.loadCatalog).toBeUndefined()
    expect(Object.keys(metrics).some(k=>/^catalog_retry_(fast|medium|slow|long)_s$/.test(k))).toBe(true)
  })
}

test('只上报操作类别，倒计时内的尝试与成功各计一次',async({page})=>{
  const writes:Record<string,any>[]=[]
  await mockSite(page)
  await page.route(endpoint,r=>{
    writes.push(r.request().postDataJSON())
    return r.fulfill({json:{today:1,total:1},headers:{'access-control-allow-origin':new URL(site).origin}})
  })
  await page.goto(site)
  await page.locator('#choose-class').click()
  await page.locator('#class-name').fill('private-search')
  await page.keyboard.press('Escape')
  await page.locator('#enter').click()
  await page.locator('#filters [type=submit]').click()
  await page.locator('#candidates .course-name').first().click()
  await page.keyboard.press('Escape')
  const first=page.locator('#candidates td:last-child button.primary').first()
  await first.click()
  await page.locator('#timer-start').click()
  await first.click()
  await expect(page.locator('#message')).toContainText('尚未开始')
  await page.locator('[data-action=back]').click()
  await expect.poll(()=>writes.some(w=>w.metrics)).toBe(true)
  const report=writes.find(w=>w.metrics)
  expect(report.metrics).toMatchObject({classOpen:1,classCancel:1,classMiss:1,queryTab_0:1,courseDetail:1,
    countdown:1,result_normal_early:1,result_normal_successes:1})
  expect(report.attempts).toBeUndefined()
  expect(JSON.stringify(writes)).not.toContain('private-search')
})
