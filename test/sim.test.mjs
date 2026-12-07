import test from 'node:test';
import assert from 'node:assert/strict';
import {newState,advance,enqueue,validateDesign,dropEvery,cleanName,cost,BUDGET,CAP,QMAX,MAXAGE,rng,DesignError,pub} from '../shared/sim.mjs';

const design=(o={})=>({size:3,speed:2,shell:1,teeth:1,eyes:1,style:'swim',shape:'round',hue:190,name:'Bob',...o});

test('drop interval: 60s minus 5s per empty slot, floor 5s',()=>{
  assert.equal(dropEvery(0),5);assert.equal(dropEvery(7),35);assert.equal(dropEvery(CAP),60);
});

test('same seed, same history',()=>{
  const a=newState(7),b=newState(7);
  advance(a,300);advance(b,300);
  assert.deepEqual(a,b);
});

test('tank fills with random creatures and never exceeds capacity',()=>{
  const s=newState(3);
  for(let i=0;i<20;i++){advance(s,30);assert.ok(s.live.length<=CAP)}
  assert.ok(s.live.length>0);assert.ok(s.dead.length>0);
});

test('nobody outlives MAXAGE',()=>{
  const s=newState(11);advance(s,900);
  for(const c of [...s.live,...s.dead])assert.ok(c.life<=MAXAGE+1,`${c.name} lived ${c.life}`);
});

test('catch-up is capped so a long idle read is bounded',()=>{
  const s=newState(1);advance(s,10*3600);
  assert.ok(s.t<=901);
});

test('queued creature drops in before a random one',()=>{
  const s=newState(5);
  const c=enqueue(s,design(),'sub-a','alice');
  advance(s,6);
  assert.equal(s.live[0].id,c.id);assert.equal(s.live[0].kind,'user');assert.equal(s.queue.length,0);
});

test('queue order: nth creature of each user goes ahead of others’ later ones',()=>{
  const s=newState(5);
  const a1=enqueue(s,design({name:'a1'}),'A','a'),a2=enqueue(s,design({name:'a2'}),'A','a'),b1=enqueue(s,design({name:'b1'}),'B','b');
  assert.deepEqual(s.queue.map(c=>c.name),['a1','b1','a2']);
  assert.ok(a1&&a2&&b1);
});

test('per-user queue limit',()=>{
  const s=newState(5);
  for(let i=0;i<QMAX;i++)enqueue(s,design(),'A','a');
  assert.throws(()=>enqueue(s,design(),'A','a'),DesignError);
  enqueue(s,design(),'B','b');
});

test('design validation rejects bad input',()=>{
  const R=rng(1);
  for(const bad of [null,'x',design({size:0}),design({size:6}),design({eyes:1.5}),design({eyes:'3'}),design({style:'fly'}),design({shape:'cube'}),design({hue:12}),
                    design({size:5,speed:5,shell:3,teeth:3,sting:3,shock:3})])
    assert.throws(()=>validateDesign(bad,R),DesignError,JSON.stringify(bad));
});

test('design validation ignores smuggled fields and clamps nothing',()=>{
  const c=validateDesign({...design(),owner:'sub-evil',kind:'random',x:5,life:999,id:42},rng(1));
  for(const k of ['owner','kind','x','life','id'])assert.equal(c[k],undefined);
  assert.ok(cost(c)<=BUDGET);
});

test('names are sanitised and bounded',()=>{
  assert.equal(cleanName('<img src=x onerror=alert(1)>'),'img src=x onerro');
  assert.ok(!/[<>&"'`]/.test(cleanName(`<>&"'\``)));
  assert.equal(cleanName('  a\u0000b\n  c  '),'ab c');
  assert.equal(cleanName('x'.repeat(100)).length,16);
  assert.ok(validateDesign(design({name:''}),rng(2)).name.length>0);
});

test('public view hides AI scratch fields',()=>{
  const s=newState(2);advance(s,20);
  for(const c of s.live){const p=pub(c);assert.equal(p.think,undefined);assert.equal(p.targetId,undefined);assert.equal(p.tx,undefined);assert.ok('x' in p)}
});

test('state survives a JSON round trip mid-run',()=>{
  const a=newState(9);advance(a,120);
  const b=JSON.parse(JSON.stringify(a));
  advance(a,60);advance(b,60);
  assert.deepEqual(a,b);
});
