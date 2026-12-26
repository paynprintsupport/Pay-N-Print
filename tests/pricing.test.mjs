import test from 'node:test';
import assert from 'node:assert/strict';
import {lineQuote as q} from '../src/pricing.mjs';
test('duplex rounds each copy separately',()=>{const t=q(5,2,'A4','double');assert.equal(t.amount,2000);assert.equal(t.sheets,6);assert.equal(t.impressions,10)});
test('paper rates',()=>{assert.equal(q(1,3,'Legal','single').amount,900);assert.equal(q(9,7,'Letter','double').amount,12600)});
test('input bounds',()=>{for(const a of [[0,1],[1,501],[3.1,1],[1001,1],[501,40]])assert.throws(()=>q(...a,'A4','single'));assert.throws(()=>q(1,1,'A3','single'));assert.throws(()=>q(1,1,'A4','triplex'));assert.equal(q(1000,20,'A4','double').sheets,10000)});
