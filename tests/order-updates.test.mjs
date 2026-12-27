import {test} from 'node:test';
import assert from 'node:assert/strict';
import {updateText,updateURL,closedOrder,visibleWatch} from '../station/ui/order-updates.mjs';

const job={ref:'PN-123456789ABC',status:'waiting',tracking:'never-include',file:'private-file',
  pin:'987625',name:'other-untrusted-input',confirmedBy:'operator-name',receipt:'upi',amount:1337};
test('WhatsApp drafts use only the reference and bilingual fixed status text',()=>{
  for(const status of ['waiting','printing','ready','collected','cancelled']){
    const current={...job,status};
    for(const te of [false,true]){
      for(const ask of [false,true]){
        const text=updateText(current,te,ask);
        assert.ok(text.startsWith('PayNPrint · '+current.ref+'\n'));
        assert.equal(/[\u0c00-\u0c7f]/u.test(text),te);
        assert.doesNotMatch(text,/never-include|private-file|987625|other-untrusted|operator-name|upi|1337|https?:|#track/i);
        const url=new URL(updateURL(current,te,ask));
        assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/');
        assert.deepEqual([...url.searchParams],[['text',text]]);
      }
    }
    assert.equal(closedOrder(current),['collected','cancelled'].includes(status));
  }
  assert.match(updateText({...job,status:'ready'},true),/సిద్ధంగా/);
  assert.doesNotMatch(updateText({...job,status:'printing'},false),/ready for pickup/);
  assert.equal(updateText({...job,status:'ready'},false,true),updateText(job,false,true));
  for(const fields of [{ref:'987625'},{status:'constructor'},{ref:job.ref+'?text=unsafe'},{status:'pending'},{ref:[job.ref]}])
    assert.throws(()=>updateURL({...job,...fields},true),/details/);
});
test('visible-only watcher avoids overlaps, handles visibility and backs off during outages',async()=>{
  let enabled=true,calls=0,next=0,resume;
  const doc=new EventTarget();doc.hidden=false;
  const queue=new Map();
  const clock={setTimeout(fn,ms){queue.set(++next,{fn,ms});return next;},clearTimeout(id){queue.delete(id);}};
  const step=expected=>{
    assert.equal(queue.size,1);
    const [id,{fn,ms}]=[...queue][0];queue.delete(id);
    assert.equal(ms,expected);return fn();
  };
  const watcher=visibleWatch({doc,clock,enabled:()=>enabled,run:async()=>{
    calls++;
    if(calls===1)await new Promise(r=>{resume=r;});
    if(calls===2)throw Error();
    return calls!==3;
  }});
  watcher.schedule();watcher.schedule();
  const running=step(30000);
  watcher.schedule();assert.equal(queue.size,0);resume();await running;
  await step(30000);await step(60000);await step(120000);
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(queue.size,0);
  doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));
  await step(0);enabled=false;await step(30000);assert.equal(calls,5);
  assert.equal(queue.size,0);watcher.dispose();enabled=true;
  doc.dispatchEvent(new Event('visibilitychange'));assert.equal(queue.size,0);
});
