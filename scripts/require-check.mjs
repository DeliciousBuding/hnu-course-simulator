import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'

// Only the latest main push for this exact commit can authorize a release.
export function requireCheck(sha,query=path=>JSON.parse(execFileSync('gh',['api',path],{encoding:'utf8'}))) {
  if(!/^[0-9a-f]{40}$/.test(sha)) throw Error('Expected a full commit SHA')
  const repo='repos/{owner}/{repo}'
  const run=query(repo+'/actions/workflows/check.yml/runs?branch=main&event=push&head_sha='+sha+'&per_page=1').workflow_runs[0]
  if(run?.head_sha!==sha || run.head_branch!=='main' || run.event!=='push' ||
    run.status!=='completed' || run.conclusion!=='success')
    throw Error('Check on main has not passed for '+sha)
  const jobs=query(repo+'/actions/runs/'+run.id+'/attempts/'+run.run_attempt+'/jobs').jobs
  if(!jobs.some(job=>job.name==='test' && job.conclusion==='success'))
    throw Error('Missing successful test job for '+sha)
  console.log('Verified Check',run.html_url)
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) requireCheck(process.argv[2])
