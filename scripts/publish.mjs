// Both targets share one catalog upload, one manifest and one workflow dispatch.
import { requireCheck } from './require-check.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { brotliCompressSync } from 'node:zlib';

const cli = (command, args, input) => execFileSync(command, args, { encoding: 'utf8', input }).trim();
const gh = (...args) => cli('gh', args);
const git = (...args) => cli('git', args);
const {values,positionals}=parseArgs({allowPositionals:true,options:{'pages-only':{type:'boolean'}}});
const workflow='pages.yml';
const [file]=positionals;
if (positionals.length!==1) throw Error('Usage: pnpm run release data/<term>.json [--pages-only]');
const catalog = readFileSync(file);
const { term, courses } = JSON.parse(catalog);
const head = git('rev-parse','HEAD');
if (git('status','--porcelain') || gh('api','repos/{owner}/{repo}/commits/main','--jq','.sha') !== head)
  throw Error('Publish from a clean checkout matching the remote main branch');
requireCheck(head);
cli(process.execPath, ['scripts/check-public-hygiene.mjs']);
cli(process.execPath, ['scripts/build.mjs','--catalog',file]);
const manifest=readFileSync('.local/build.sha256','utf8');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=sha(manifest);
const parts = brotliCompressSync(catalog).toString('base64').match(/.{1,44000}/g);
if (parts.length > 4) throw Error('Catalog exceeds the temporary upload capacity');
const env = ['--env','github-pages'];
const names = gh('secret','list',...env,'--json','name','--jq','.[].name');
if (/^PAGES_CATALOG_/m.test(names)) throw Error('An earlier Pages upload is still present');
console.log(term, courses.length, 'courses', digest);
const uploaded = [];
try {
  for (const [i, part] of parts.entries()) {
    const key = 'PAGES_CATALOG_' + (i+1);
    cli('gh',['secret','set',key,...env], part);
    uploaded.push(key);
  }
  const previous=new Set(JSON.parse(gh('run','list','--workflow',workflow,'--commit',head,'--json','databaseId')).map(r=>r.databaseId));
  const started=Date.now();
  const url=gh('workflow','run',workflow,'--ref','main','-f','sha256='+digest,'-f','pages_only='+!!values['pages-only']);
  console.log(url);
  const runId=url.match(/\/runs\/(\d+)/)?.[1];
  for (;;) {
    const runs = JSON.parse(gh('run','list','--workflow',workflow,'--commit',head,'--json','databaseId,status,conclusion,url'));
    const run=runs.find(r=>runId?String(r.databaseId)===runId:!previous.has(r.databaseId));
    if (run?.status === 'completed') {
      console.log(run.url, run.conclusion);
      const {artifacts}=JSON.parse(gh('api','repos/{owner}/{repo}/actions/runs/'+run.databaseId+'/artifacts'));
      for (const artifact of artifacts) {
        if (['github-pages','offline-release'].includes(artifact.name)) gh('api','-X','DELETE','repos/{owner}/{repo}/actions/artifacts/'+artifact.id);
      }
      if (run.conclusion !== 'success') throw Error('Publication failed');
      break;
    }
    if (Date.now()-started > 600000) throw Error('Publication timed out');
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
} finally {
  const failed=uploaded.filter(key=>{
    try { gh('secret','delete',key,...env); return false; }
    catch { return true; }
  });
  if (failed.length) throw Error('Check temporary secrets: '+failed.join(', '));
}

const base=gh('api','repos/{owner}/{repo}/pages','--jq','.html_url');
for (const line of manifest.trim().split('\n')) {
  const [expected,path]=line.split('  ');
  if (!path.startsWith('site/')) continue;
  const url=new URL(path.slice(5),base);
  if (path==='site/index.html') url.searchParams.set('verify',head);
  const response=await fetch(url,{signal:AbortSignal.timeout(30000)});
  if (!response.ok || sha(new Uint8Array(await response.arrayBuffer()))!==expected)
    throw Error('Published file mismatch: '+path);
  console.log('Verified',path);
}
