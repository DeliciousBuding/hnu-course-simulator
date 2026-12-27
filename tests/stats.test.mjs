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
  for (const data of [{views:1,super:1},{attempts:3,successes:1,conflicts:2,seconds:150},{super:1,imports:1}]) {
    assert.equal((await call(data)).status,204);
  }
  const r=await call();
  assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
  const {today,total}=await r.json();
  assert.equal(today.practices,2);
  assert.equal(total.practices,4);
  assert.equal(total.views,4);
  assert.equal(total.seconds,150);
  assert.equal(today.conflicts,2);
  assert.equal(db.prepare('SELECT count(*) AS n FROM daily').get().n,2);
});
test('reject extra fields, bad counts, cross-origin and throttled writes',async t=>{
  const {call,env}=api(t);
  for(const bad of [{views:1,course:'abc'},{name:'test'},{errors:-1},{normal:1.4},{successes:2,attempts:1},{seconds:86401},null,[]]){
    assert.equal((await call(bad)).status,400);
  }
  assert.equal((await call({views:1},'https://example.org')).status,403);
  assert.equal((await (await call()).json()).today.views,0);
  env.LIMIT.limit=async()=>({success:false});
  assert.equal((await call({views:1})).status,429);
});
