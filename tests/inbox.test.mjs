import test from 'node:test';
import assert from 'node:assert/strict';
import {newOrder,publicRow} from '../src/workflow.mjs';
import {available,eligible,finishStation} from '../server/inbox.mjs';
import {config} from '../server/config.mjs';
const row={...newOrder({id:'b'.repeat(32),owner:'a',mode:'demo',pages:3,copies:2,paper:'A4',sides:'double',now:10}),
  stationReady:true,stationConsent:true,state:'queued',stationSession:'session1',stationUntil:500};

test('station access is separate from agent and remains off in production',()=>{
  const env={PNP_LOCAL:'1',PNP_PILOT_MODE:'emulator',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099',
    FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',PNP_STATION_TOKEN:'t'.repeat(40)};
  assert.equal(config(env).station,true);
  assert.equal(config({...env,PNP_AGENT_TOKEN:env.PNP_STATION_TOKEN}).station,false);
  assert.equal(config({...env,VERCEL:'1',VERCEL_ENV:'production'}),null);
});
test('only released, opted-in, matching station jobs are eligible',()=>{
  assert.ok(available(row,'session1','demo',100));
  assert.ok(!available(row,'session2','demo',100));
  assert.ok(available(row,'session2','demo',500));
  assert.ok(!available(row,'session1','razorpay-test',100));
  for(const change of [{paper:'Legal'},{copies:4},{pages:6}])assert.ok(!eligible({...row,...change}));
  for(const change of [{state:'paid'},{stationConsent:false},{expires:100},{stationReady:false}])
    assert.ok(!available({...row,...change},'session1','demo',100));
  for(const property of ['stationSession','stationUntil','stationReady'])assert.ok(!(property in publicRow(row)));
});
test('a stale session cannot finish another job or duplicate pickup',()=>{
  assert.throws(()=>finishStation(row,'session2',100));
  assert.throws(()=>finishStation(row,'session1',500));
  assert.throws(()=>finishStation({...row,sheets:2},'session1',100));
  const done=finishStation(row,'session1',100);
  assert.equal(done.state,'simulated');
  assert.equal(done.stationReady,false);
  assert.equal(finishStation(done,'session1',700),done);
  assert.equal(finishStation({...done,state:'collected'},'session1',800).state,'collected');
});
