// Run from the checkout root. Only the verified single HTML is deployed.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';

const cli = (command, args, input) => execFileSync(command, args, { encoding: 'utf8', input }).trim();
const gh = (...args) => cli('gh', args);
const git = (...args) => cli('git', args);
const file = process.argv[2];
if (!file) throw Error('Usage: node scripts/publish-pages.mjs data/<term>.json');
const catalog = readFileSync(file);
const { term, courses } = JSON.parse(catalog);
const head = git('rev-parse','HEAD');
if (git('status','--porcelain') || gh('api','repos/{owner}/{repo}/commits/main','--jq','.sha') !== head)
  throw Error('Publish from a clean checkout matching the remote main branch');
cli(process.execPath, ['scripts/check-public-hygiene.mjs']);
cli(process.execPath, ['scripts/build-standalone.mjs','--catalog',file]);
const digest = createHash('sha256').update(readFileSync('.local/hnu-选课模拟器-'+term+'.html')).digest('hex');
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
  const started = Date.now();
  console.log(gh('workflow','run','pages.yml','--ref','main','-f','sha256='+digest));
  for (;;) {
    const runs = JSON.parse(gh('run','list','--workflow','pages.yml','--commit',head,'--json','databaseId,status,conclusion,createdAt,url'));
    const run = runs.find(r => Date.parse(r.createdAt) >= started-10000);
    if (run?.status === 'completed') {
      console.log(run.url, run.conclusion);
      if (run.conclusion !== 'success') throw Error('Pages deployment failed');
      break;
    }
    if (Date.now()-started > 600000) throw Error('Pages deployment timed out');
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
} finally {
  for (const key of uploaded) gh('secret','delete',key,...env);
}
