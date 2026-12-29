import {test,expect} from '@playwright/test'
import {readFileSync} from 'node:fs'
import {hash32} from '../../src/domain/model'

const site='/hnu-course-simulator/'
const shell=readFileSync('dist/site/index.html','utf8')
const courses=[{id:'D1',code:'A',name:'示例',openClass:'示例2401班',credit:2,slots:[],tab:'主修选课'}]
const term='2026-2027-2'
const oldKey='hnu-simulator:v1:'+term+':'+hash32(JSON.stringify(courses))

test('旧版练习自动升级，课表更新后按通知单保留并提醒，清空不复活',async({page})=>{
  let rev=1
  await page.route(/\/hnu-course-simulator\/(?:\?reload=1)?$/,r=>r.fulfill({contentType:'text/html; charset=utf-8',
    body:shell.replace('data-src=""','data-src="./catalog.'+rev+'.json"')}))
  await page.route('**/catalog.*.json',r=>r.fulfill({json:{term,courses:rev===1?courses:[{...courses[0],credit:3}]}}))
  await page.addInitScript(({oldKey})=>{
    if(!localStorage.getItem(oldKey)) localStorage.setItem(oldKey,JSON.stringify({
      group:'示例2401班',round:'2',enrolled:['D1','extra'],extras:[{
        id:'extra',code:'B',name:'导入示例',credit:1,tab:'已导入',slots:[]
      }],scenario:'rush',customLimit:true,maxCredits:28,records:[{at:1,text:'旧记录'}]
    }))
  },{oldKey})
  await page.goto(site)
  await expect(page.locator('#entry-selected')).toContainText('2 门 · 3 学分')
  await expect(page.locator('#source-note')).not.toContainText('核对')
  await expect(page.locator('#choose-class')).toHaveText('示例2401班')
  await expect(page.locator('#round')).toHaveValue('2')
  await expect(page.locator('#entry-limit')).toHaveValue('28')
  await expect(page.locator('[data-mode=rush]')).toHaveAttribute('aria-pressed','true')
  rev=2
  await page.reload()
  await expect(page.locator('#source-note')).toContainText('D1')
  await expect(page.locator('#entry-selected')).toContainText('2 门 · 4 学分')
  await page.locator('#enter').click()
  await expect(page.locator('#enrolled')).toContainText('导入示例')
  await page.locator('[data-action=log]').click()
  await expect(page.locator('#records')).toContainText('旧记录')
  await page.keyboard.press('Escape')
  await page.locator('header [data-action=reset]').click()
  await page.locator('#confirm-ok').click()
  await page.reload()
  await expect(page.locator('#entry-selected')).toBeHidden()
  await expect(page.locator('#choose-class')).toHaveText('示例2401班')
})

test('课表失败不回落示例，恢复后可重新加载',async({page})=>{
  await page.route(/\/hnu-course-simulator\/(?:\?reload=1)?$/,r=>r.fulfill({contentType:'text/html; charset=utf-8',
    body:shell.replace('data-src=""','data-src="./catalog.retry.json"')}))
  await page.route('**/catalog.retry.json',r=>r.abort(),{times:2})
  await page.goto(site)
  await expect(page.locator('#boot')).toContainText('加载失败')
  await expect(page.locator('#enter')).toBeHidden()
  await page.route('**/catalog.retry.json',r=>r.fulfill({json:{term,courses}}))
  await page.locator('#boot a').click()
  await expect(page.locator('#meta-info')).toContainText('1 条')
  await expect(page.locator('#enter')).toBeVisible()
})

test('键盘切换模式、核对唯一匹配班级和定位首末分类',async({page})=>{
  await page.goto(site)
  await page.locator('[data-mode=normal]').focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('[data-mode=super]')).toBeFocused()
  await page.keyboard.press('Home')
  await expect(page.locator('[data-mode=normal]')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[data-mode=rush]')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-mode=rush]')).toHaveAttribute('aria-pressed','true')
  await page.locator('#choose-class').click()
  await page.locator('#class-name').fill('2402')
  await page.keyboard.press('Enter')
  await expect(page.locator('#class-apply')).toBeFocused()
  await page.keyboard.press('Enter')
  await page.locator('#enter').click()
  await page.getByRole('tab').first().press('End')
  await expect(page.getByRole('tab').last()).toHaveAttribute('aria-selected','true')
  await page.keyboard.press('Home')
  await expect(page.getByRole('tab').first()).toHaveAttribute('aria-selected','true')
})

test('重复通知单和零周清单重试后仍无效则停止加载',async({page})=>{
  let attempts=0
  await page.route('**/hnu-course-simulator/',r=>r.fulfill({contentType:'text/html; charset=utf-8',
    body:shell.replace('data-src=""','data-src="./bad.json"')}))
  await page.route('**/bad.json',r=>r.fulfill({json:{term,courses:++attempts===1?[...courses,...courses]:
    [{...courses[0],slots:[{day:1,period:1,weeks:[0]}]}]}}))
  await page.goto(site)
  await expect(page.locator('#boot-message')).toContainText('课程清单加载失败')
  expect(attempts).toBe(2)
})
