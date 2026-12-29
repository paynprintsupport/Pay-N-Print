import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectCredential} from '../credential.mjs';
test('service account checks are private and accept only the configured project/account',()=>{
  const account='test-preview@example.iam.gserviceaccount.com';
  const value={type:'service_account',project_id:'test-project',client_email:account,private_key:'-----BEGIN PRIVATE KEY-----\nTEST-ONLY\n-----END PRIVATE KEY-----'};
  const check=raw=>inspectCredential(raw,'test-project',account);
  assert.deepEqual(check(''),{state:'missing'});
  assert.deepEqual(check('{'),{state:'invalid_json'});
  assert.deepEqual(check('[1]'),{state:'not_object'});
  assert.deepEqual(check('{}'),{state:'missing_project_id'});
  assert.deepEqual(check(JSON.stringify({...value,project_id:'another'})),{state:'wrong_project'});
  assert.deepEqual(check(JSON.stringify({...value,private_key:undefined})),{state:'incomplete_service_account'});
  assert.deepEqual(check(JSON.stringify({...value,client_email:'someone'})),{state:'unexpected_account'});
  assert.equal(check(JSON.stringify(value)).state,'configured');
  assert.equal(check(JSON.stringify(JSON.stringify(value))).state,'configured');
});
