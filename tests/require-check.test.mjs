import {test} from 'node:test'
import assert from 'node:assert/strict'
import {requireCheck} from '../scripts/require-check.mjs'

const sha='a'.repeat(40)
const run={id:42,run_attempt:2,head_sha:sha,head_branch:'main',event:'push',status:'completed',conclusion:'success',html_url:'example'}
const gate=(runs,jobs=[{name:'test',conclusion:'success'}])=>requireCheck(sha,path=>{
  if(path.endsWith('/42/attempts/2/jobs')) return {jobs}
  return {workflow_runs:runs}
})

test('发布只接受同一提交的最新主线 push 和对应尝试的成功 test',()=>{
  gate([run])
  assert.throws(()=>gate([]),/not passed/)
  for(const change of [{head_sha:'b'.repeat(40)},{event:'pull_request'},{event:'workflow_dispatch'},
    {head_branch:'other'},{status:'in_progress'},{conclusion:'failure'},{conclusion:'cancelled'}])
    assert.throws(()=>gate([{...run,...change},run]),/not passed/)
  for(const jobs of [[],[{name:'test',conclusion:'skipped'}],[{name:'other',conclusion:'success'}]])
    assert.throws(()=>gate([run],jobs),/test job/)
  assert.throws(()=>requireCheck(sha,()=>{throw Error('unavailable')}),/unavailable/)
})
