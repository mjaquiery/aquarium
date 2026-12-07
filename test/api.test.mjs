import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server/index.mjs';
import {memoryStore} from '../server/store.mjs';

async function boot(opts={}){
  let clock=1_000_000;
  const app=createApp({store:memoryStore(),now:()=>clock,...opts});
  await new Promise(r=>app.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${app.address().port}`;
  const call=async(method,path,{body,token}={})=>{
    const r=await fetch(base+path,{method,headers:{...(body&&{'content-type':'application/json'}),...(token&&{authorization:'Bearer '+token})},body:body&&JSON.stringify(body)});
    const text=await r.text();let json;try{json=JSON.parse(text)}catch{}
    return {status:r.status,json,text,headers:r.headers};
  };
  return {base,call,tick:ms=>{clock+=ms},close:()=>app.close()};
}
const design=(o={})=>({size:3,speed:2,shell:1,teeth:1,eyes:1,style:'swim',shape:'round',hue:190,name:'Bob',...o});
async function player(call,email='a@example.org',name='alice'){
  const s=await call('POST','/api/signup',{body:{email,password:'hunter2hunter2'}});
  assert.equal(s.status,200);
  const u=await call('POST','/api/username',{token:s.json.token,body:{username:name}});
  assert.equal(u.status,200);
  return s.json.token;
}

test('anonymous viewers can read state and leaderboards',async()=>{
  const {call,close}=await boot();
  const s=await call('GET','/api/state');
  assert.equal(s.status,200);assert.equal(s.json.cap,12);assert.deepEqual(s.json.live,[]);
  assert.equal((await call('GET','/api/leaderboard?kind=user')).status,200);
  close();
});

test('lazy tick: sim advances by elapsed wall-clock time on read',async()=>{
  const {call,tick,close}=await boot();
  await call('GET','/api/state');
  tick(30_000);
  const s=await call('GET','/api/state');
  assert.ok(s.json.t>=29&&s.json.t<=31,`t=${s.json.t}`);
  assert.ok(s.json.live.length>0);
  close();
});

test('reads inside the min tick window reuse stored state',async()=>{
  const {call,tick,close}=await boot();
  await call('GET','/api/state');tick(500);
  const s=await call('GET','/api/state');
  assert.equal(s.json.t,0);
  close();
});

test('SIM_SPEED scales tank time',async()=>{
  const {call,tick,close}=await boot({speed:4});
  await call('GET','/api/state');tick(10_000);
  const s=await call('GET','/api/state');
  assert.ok(s.json.t>=39&&s.json.t<=41,`t=${s.json.t}`);
  close();
});

test('creating needs sign-in and a username',async()=>{
  const {call,close}=await boot();
  assert.equal((await call('POST','/api/creatures',{body:{design:design()}})).status,401);
  const s=await call('POST','/api/signup',{body:{email:'a@example.org',password:'hunter2hunter2'}});
  assert.equal(s.json.username,null);
  assert.equal((await call('POST','/api/creatures',{token:s.json.token,body:{design:design()}})).status,403);
  close();
});

test('signup/signin rules',async()=>{
  const {call,close}=await boot();
  assert.equal((await call('POST','/api/signup',{body:{email:'nope',password:'hunter2hunter2'}})).status,400);
  assert.equal((await call('POST','/api/signup',{body:{email:'a@example.org',password:'short'}})).status,400);
  assert.equal((await call('POST','/api/signup',{body:{email:'a@example.org',password:'hunter2hunter2'}})).status,200);
  assert.equal((await call('POST','/api/signup',{body:{email:'A@example.org',password:'hunter2hunter2'}})).status,409);
  assert.equal((await call('POST','/api/signin',{body:{email:'a@example.org',password:'wrongwrong'}})).status,401);
  assert.equal((await call('POST','/api/signin',{body:{email:'nobody@example.org',password:'wrongwrong'}})).status,401);
  const ok=await call('POST','/api/signin',{body:{email:'a@example.org',password:'hunter2hunter2'}});
  assert.equal(ok.status,200);
  assert.equal((await call('GET','/api/me',{token:ok.json.token})).json.sub,ok.json.sub);
  close();
});

test('usernames: format and case-insensitive uniqueness',async()=>{
  const {call,close}=await boot();
  const a=await player(call);
  const b=(await call('POST','/api/signup',{body:{email:'b@example.org',password:'hunter2hunter2'}})).json.token;
  assert.equal((await call('POST','/api/username',{token:b,body:{username:'ALICE'}})).status,409);
  assert.equal((await call('POST','/api/username',{token:b,body:{username:'a b'}})).status,400);
  assert.equal((await call('POST','/api/username',{token:a,body:{username:'other'}})).status,409);
  close();
});

test('submit: validated, queued, limited, and owner comes from the token',async()=>{
  const {call,close}=await boot();
  const t=await player(call);
  const r=await call('POST','/api/creatures',{token:t,body:{design:{...design(),owner:'sub-evil',kind:'random'}}});
  assert.equal(r.status,200);assert.equal(r.json.kind,'user');assert.equal(r.json.ownerName,'alice');assert.notEqual(r.json.owner,'sub-evil');
  assert.equal((await call('POST','/api/creatures',{token:t,body:{design:design({size:9})}})).status,400);
  assert.equal((await call('POST','/api/creatures',{token:t,body:{design:design()}})).status,200);
  assert.equal((await call('POST','/api/creatures',{token:t,body:{design:design()}})).status,200);
  assert.equal((await call('POST','/api/creatures',{token:t,body:{design:design()}})).status,400);
  const s=await call('GET','/api/state');
  assert.equal(s.json.queue.length,3);
  close();
});

test('markup in a creature name never reaches clients intact',async()=>{
  const {call,close}=await boot();
  const t=await player(call);
  const r=await call('POST','/api/creatures',{token:t,body:{design:design({name:'<script>alert(1)</script>'})}});
  assert.ok(!/[<>]/.test(r.json.name),r.json.name);
  close();
});

test('concurrent submits from two users both land',async()=>{
  const {call,close}=await boot();
  const a=await player(call),b=await player(call,'b@example.org','bobby');
  const rs=await Promise.all([1,2,3].flatMap(()=>[call('POST','/api/creatures',{token:a,body:{design:design()}}),call('POST','/api/creatures',{token:b,body:{design:design()}})]));
  assert.ok(rs.every(r=>r.status===200),JSON.stringify(rs.map(r=>r.status)));
  assert.equal((await call('GET','/api/state')).json.queue.length,6);
  close();
});

test('leaderboard includes the viewer’s own creatures',async()=>{
  const {call,tick,close}=await boot();
  const t=await player(call);
  await call('POST','/api/creatures',{token:t,body:{design:design()}});
  tick(20_000);
  const lb=await call('GET','/api/leaderboard?kind=user',{token:t});
  assert.ok(lb.json.some(r=>r.ownerName==='alice'&&r.rank>=1));
  close();
});

test('static files served; traversal and server files are not',async()=>{
  const {call,close}=await boot();
  assert.equal((await call('GET','/shared/sim.mjs')).status,200);
  for(const p of ['/shared/../server/auth.mjs','/shared/..%2f.data/users.json','/..%2fpackage.json','/%2e%2e/package.json','/server/auth.mjs','/%E0%A4%A'])
    assert.notEqual((await call('GET',p)).status,200,p);
  assert.equal((await call('GET','/nope')).status,404);
  close();
});

test('bad bodies get 4xx, not 500',async()=>{
  const {base,call,close}=await boot();
  assert.equal((await call('POST','/api/signup',{body:{}})).status,400);
  const bad=await fetch(base+'/api/signup',{method:'POST',body:'{nope'});
  assert.equal(bad.status,400);
  const big=await fetch(base+'/api/signup',{method:'POST',body:'x'.repeat(20_000)}).catch(()=>({status:413}));
  assert.equal(big.status,413);
  close();
});
