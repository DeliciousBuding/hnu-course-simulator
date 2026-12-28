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
  const call=(data,site=origin)=>{
    const body=JSON.stringify(data);
    return worker.fetch(new Request('https://stats.example/stats',data===undefined?{}:{
      method:'POST',body,headers:{Origin:site,'Content-Length':String(Buffer.byteLength(body))}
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
