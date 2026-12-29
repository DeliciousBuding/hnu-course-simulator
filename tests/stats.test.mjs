import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker/index.mjs';

const origin='https://deliciousbuding.github.io';
function api(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(readFileSync('worker/schema.sql','utf8'));
  db.exec("INSERT INTO daily(day,normal,views) VALUES('2001-01-01',2,3)");
  const env={DB:{prepare(sql){return {bind(...values){
    const q=db.prepare(sql);
    return {run:()=>q.run(...values),all:()=>({results:q.all(...values)})};
  }}}},LIMIT:{limit:async()=>({success:true})}};
  env.DB.batch=queries=>queries.map(q=>q.run());
  const call=(data,site=origin,ua='')=>{
    const body=JSON.stringify(data);
    return worker.fetch(new Request('https://stats.example/stats',data===undefined?{}:{
      method:'POST',body,headers:{Origin:site,'User-Agent':ua,'Content-Length':String(Buffer.byteLength(body))}
    }),env);
  };
  return {db,env,call};
}
test('daily increments aggregate without event records',async t=>{
  const {call,db}=api(t);
  const visit=await call({views:1,super:1,browserDays:1,firstVisits:1,smallScreen:1});
  assert.deepEqual(await visit.json(),{today:1,total:1});
  for (const data of [{attempts:3,successes:1,conflicts:2,seconds:150},{super:1,imports:1,queries:3,queryFailures:1}]) {
    assert.equal((await call(data)).status,204);
  }
  db.exec("UPDATE daily SET browserDays=4, firstVisits=2 WHERE day='2001-01-01'");
  const r=await call();
  assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
  assert.deepEqual(await r.json(),{today:1,total:3});
  assert.deepEqual(await (await call({views:1})).json(),{today:1,total:3});
  assert.deepEqual(await (await call({views:1,browserDays:1})).json(),{today:2,total:3});
  const values=db.prepare('SELECT * FROM daily WHERE imports=1').get();
  assert.equal(values.super,2);
  assert.equal(values.seconds,150);
  assert.equal(values.conflicts,2);
  assert.equal(values.queryFailures,1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM daily').get().n,2);
});
test('reject extra fields, bad counts, cross-origin and throttled writes',async t=>{
  const {call,env}=api(t);
  for(const bad of [{views:1,course:'abc'},{name:'test'},{firstVisits:1},{views:1,browserDays:2},{errors:-1},{normal:1.4},{successes:2,attempts:1},{seconds:86401},null,[]]){
    assert.equal((await call(bad)).status,400);
  }
  assert.equal((await call({views:1},'https://example.org')).status,403);
  assert.deepEqual(await (await call()).json(),{today:0,total:0});
  env.LIMIT.limit=async()=>({success:false});
  assert.equal((await call({views:1})).status,429);
});

test('client errors aggregate by source site without exposing details on GET',async t=>{
  const {call,db}=api(t);
  const key='a0b132df/promise/TypeError/classes/s/122';
  for (const n of [2,1]) assert.equal((await call({errors:n,issues:{[key]:n}})).status,204);
  for (const issues of [{[key]:3},{[key+'/payload']:1},{raw:'reason'},[],{[key]:-1}])
    assert.equal((await call({errors:2,issues})).status,400);
  assert.equal((await call({errors:2})).status,204);
  const rows=db.prepare('SELECT hits, line FROM client_errors').all();
  assert.deepEqual(rows.map(r=>[r.hits,r.line]),[[3,122]]);
  assert.equal(db.prepare('SELECT SUM(errors) AS n FROM daily').get().n,5);
  assert.deepEqual(await (await call()).json(),{today:0,total:0});
});

test('build counts, timing buckets and source columns aggregate without changing legacy counts',async t=>{
  const {call,db}=api(t);
  t.mock.method(Date,'now',()=>Date.parse('2026-12-28T06:30:00Z'))
  const build='abcd1234', key=build+'/react/TypeError/courses/l/20/';
  await call({build,views:1,browserDays:1,firstVisits:1});
  for (const col of [8,8,12]) {
    assert.equal((await call({build,errors:1,issues:{[key+col]:1},metrics:{page_fast:2,migrated:1}})).status,204);
  }
  assert.equal((await call({build,metrics:{loadScript:1}})).status,204);
  assert.equal((await call({errors:1,issues:{[key.slice(0,-1)]:1}})).status,204);
  assert.deepEqual(db.prepare('select col,hits from all_client_errors order by col').all().map(r=>[r.col,r.hits]),[[0,1],[8,2],[12,1]]);
  assert.deepEqual(Object.fromEntries(db.prepare('select metric,hits from build_metrics').all().map(r=>[r.metric,r.hits])),
    {views:1,errors:3,page_fast:6,migrated:3,loadScript:1,os_other:1,env_other:1,browser_other:1,device_unknown:1,hour_14:1});
  for (const bad of [{build},{build:'private',views:1},{build,metrics:{views:1}},{metrics:{loadStyle:1}},
    {build,metrics:{loadStyle:101}},{build,metrics:{user:'a'}},{build,errors:1,issues:{[key+'12345678']:1}},
    {build:'aaaaaaaa',errors:1,issues:{[key+'3']:1}}]) assert.equal((await call(bad)).status,400);
  assert.deepEqual(await (await call()).json(),{today:1,total:1});
});

test('accept coarse timing and retry diagnostics, reject free text dimensions',async t=>{
  const {call,db}=api(t)
  const build='1234abcd'
  const metrics={catalog_network_slow_s:1,catalog_cache_fast_m:2,catalog_retry_long_l:3,enter_medium_l:1,
    first_http404:1,first_network:1,retry_http503:1,retry_timeout:1,first_parse:1,retry_invalid:1}
  assert.equal((await call({build,metrics})).status,204)
  assert.deepEqual(Object.fromEntries(db.prepare('SELECT metric,hits FROM build_metrics').all().map(r=>[r.metric,r.hits])),metrics)
  for(const key of ['first_http200','retry_http600','query_fast_390','catalog_cache_slow','first_some-url'])
    assert.equal((await call({build,metrics:{[key]:1}})).status,400)
})

test('one view increments separate coarse groups and Beijing hour without persisting raw UA',async t=>{
  const {call,db}=api(t)
  t.mock.method(Date,'now',()=>Date.parse('2026-12-28T16:30:00Z'))
  for(const ua of [
    'iPhone Mobile AppleWebKit MicroMessenger/8.0 private-test',
    'Android Mobile Chrome/100 QQ/9.0',
    'Windows NT Chrome/100 Edg/123',
    'iPad Mobile AppleWebKit Version/17 Safari/605',
    'Android 14; wv) Chrome/123 Mobile',
    'Linux Firefox/120',
    'Macintosh Chrome/120',
    ''
  ]) assert.equal((await call({views:1,build:'deadbeef'},origin,ua)).status,200)
  const metrics=Object.fromEntries(db.prepare("SELECT metric,hits FROM build_metrics WHERE day='2026-12-29'").all().map(r=>[r.metric,r.hits]))
  assert.deepEqual(metrics,{
    views:8,hour_00:8,env_wechat:1,env_qq:1,env_other:5,env_webview:1,
    os_ios:2,os_android:2,os_linux:1,os_mac:1,os_windows:1,os_other:1,
    device_phone:3,device_tablet:1,device_desktop:3,device_unknown:1,
    browser_embedded:3,browser_chrome:1,browser_firefox:1,browser_edge:1,browser_safari:1,browser_other:1
  })
  for(const key of ['browser_edge','hour_00','env_qq','device_phone','queryTab_6','result_normal_private'])
    assert.equal((await call({build:'deadbeef',metrics:{[key]:1}})).status,400)
})

test('result totals have one denominator, including lost requests and successful missing receipts',async t=>{
  const {call,db}=api(t)
  const build='abcdef12'
  const metrics={result_normal_early:2,result_rush_duplicate:1,result_normal_wrongRound:1,result_normal_mathHeld:1,
    result_super_successes_receipt:2,result_super_lost:1,result_drills_rejected:1,result_rush_full:4,queryTab_2:5}
  assert.equal((await call({build,metrics})).status,204)
  for(const bad of [{build,metrics,attempts:13},{build,metrics:{result_super_lost:100,result_normal_early:1}}])
    assert.equal((await call(bad)).status,400)
  const row=db.prepare('SELECT * FROM daily WHERE attempts>0').get()
  assert.deepEqual([row.attempts,row.successes,row.timeouts,row.full,row.rejected],[13,2,3,4,1])
  assert.equal(db.prepare("SELECT SUM(hits) AS n FROM build_metrics WHERE metric LIKE 'result_%'").get().n,13)
  assert.equal((await call({build,attempts:1,full:1})).status,204)
  assert.equal(db.prepare('SELECT SUM(attempts) AS n FROM daily').get().n,14)
})
