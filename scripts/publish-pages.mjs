// The two workflows share the same temporary catalog and build checks.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';

const cli = (command, args, input) => execFileSync(command, args, { encoding: 'utf8', input }).trim();
const gh = (...args) => cli('gh', args);
const git = (...args) => cli('git', args);
const file = process.argv[2];
const release=process.argv.includes('--release');
const workflow=release?'release.yml':'pages.yml';
if (!file) throw Error('Usage: node scripts/publish-pages.mjs data/<term>.json [--release]');
const catalog = readFileSync(file);
const { term, courses } = JSON.parse(catalog);
const head = git('rev-parse','HEAD');
if (git('status','--porcelain') || gh('api','repos/{owner}/{repo}/commits/main','--jq','.sha') !== head)
  throw Error('Publish from a clean checkout matching the remote main branch');
cli(process.execPath, ['scripts/check-public-hygiene.mjs']);
cli(process.execPath, ['scripts/build.mjs','--catalog',file]);
const digest = createHash('sha256').update(readFileSync(release?'.local/SHA256SUMS.txt':'.local/site.sha256')).digest('hex');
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
  const prior=new Set(JSON.parse(gh('run','list','--workflow',workflow,'--commit',head,'--json','databaseId')).map(r=>r.databaseId));
  const started = Date.now();
  console.log(gh('workflow','run',workflow,'--ref','main','-f','sha256='+digest));
  for (;;) {
    const runs = JSON.parse(gh('run','list','--workflow',workflow,'--commit',head,'--json','databaseId,status,conclusion,createdAt,url'));
    const run = runs.find(r => !prior.has(r.databaseId));
    if (run?.status === 'completed') {
      console.log(run.url, run.conclusion);
      if (run.conclusion !== 'success') throw Error('Publication failed');
      break;
    }
    if (Date.now()-started > 600000) throw Error('Publication timed out');
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
} finally {
  for (const key of uploaded) gh('secret','delete',key,...env);
}
