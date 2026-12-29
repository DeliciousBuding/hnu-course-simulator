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
