import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../server/index.mjs';
import {memoryStore} from '../server/store.mjs';

test('createHandler serves api and leaves static routes to the caller',async()=>{
  const h=createHandler({store:memoryStore()});
  const r=await h({method:'GET',path:'/api/state',query:new URLSearchParams(),headers:{},body:''});
  assert.equal(r.status,200);assert.equal(r.json.cap,12);
  assert.equal(await h({method:'GET',path:'/index.html',query:new URLSearchParams(),headers:{},body:''}),null);
  assert.equal((await h({method:'POST',path:'/api/creatures',query:new URLSearchParams(),headers:{},body:'{}'})).status,401);
});
