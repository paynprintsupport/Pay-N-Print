import test from 'node:test';import assert from 'node:assert/strict';import {makeQuote,SAMPLES} from '../public/atm-demo/core.mjs';
test('sample ATM quote counts sheets and illustrative rates',()=>{const q=makeQuote([{...SAMPLES[0],copies:2,mode:'bw'},{...SAMPLES[2],copies:1,mode:'colour'}]);assert.equal(q.sheets,7);assert.equal(q.total,22);});
test('sample ATM quote enforces 50 pages, print mode and copies',()=>{for(const f of [{pages:51,copies:1,mode:'bw'},{pages:2,copies:0,mode:'bw'},{pages:2,copies:1,mode:'unknown'}])assert.throws(()=>makeQuote([f]));assert.throws(()=>makeQuote([]));});
