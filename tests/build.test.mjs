import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {createHash} from 'node:crypto'

test('公开示例的资源和下载件均在目录内，校验值对应实际文件',()=>{
  const page=readFileSync('dist/site/index.html','utf8')
  const url=page.match(/data-download="\.\/([^"]+)"/)[1]
  assert.deepEqual(readFileSync('dist/site/'+url),readFileSync('dist/release/'+url))
  const digest=createHash('sha256').update(readFileSync('dist/release/'+url)).digest('hex')
  assert.equal(readFileSync('dist/release/SHA256SUMS.txt','utf8'),digest+'  '+url+'\n')
  const assets=readdirSync('dist/site/assets')
  assert.equal(assets.length,2)
  for(const name of assets) assert.ok(page.includes('./assets/'+name))
  for(const row of readFileSync('dist/build.sha256','utf8').trim().split('\n')) {
    const [sha,path]=row.split('  ')
    assert.equal(createHash('sha256').update(readFileSync('dist/'+path)).digest('hex'),sha)
  }
})

import {validCatalog} from '../src/domain/validation.mjs'

test('清单严格校验课程字段、唯一通知单与每一节课，允许时间待定',()=>{
  const course={id:'X',code:'X',name:'示例',tab:'主修选课',credit:0,slots:[]}
  const check=(...courses)=>validCatalog({term:'2026-2027-2',courses})
  assert.ok(check(course))
  assert.ok(!check(course,course))
  for(const patch of [{id:1},{code:' '},{name:[]},{tab:true},{credit:-1},{credit:Infinity},{credit:'2'},{slots:null},{teacher:3},{enrolled:-1}])
    assert.ok(!check({...course,...patch}))
  const slot={day:7,period:12,weeks:[1,53]}
  assert.ok(check({...course,slots:[slot]}))
  for(const patch of [{day:0},{day:8},{period:13},{period:1.1},{weeks:[]},{weeks:[0]},{weeks:[1,54]},{weeks:['1']}])
    assert.ok(!check({...course,slots:[slot,{...slot,...patch}]}))
})
