/* Headless simulation + rules. Pure functions over a JSON-serialisable state; no DOM, no clock.
   Used by the server (authoritative) and imported by the browser for the breakdown maths. */

export function rng(seed){let a=seed>>>0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

export const HUES=[8,28,48,95,160,190,225,270,310,340];
export const TRAITS={
  size:{label:'Size',max:5,cost:1,group:'body',help:'Bigger creatures eat smaller ones but cost more energy.'},
  eyes:{label:'Eyes',max:3,cost:1,group:'senses',help:'Sees prey and threats in open water. Useless in murk.'},
  vibration:{label:'Vibration sense',max:3,cost:1,group:'senses',help:'Feels movement through the water, even behind it.'},
  electro:{label:'Electro-sense',max:3,cost:2,group:'senses',help:'Detects living creatures hiding in sand or camouflaged.'},
  smell:{label:'Smell',max:3,cost:1,group:'senses',help:'Follows the trail of injured or dead creatures.'},
  spines:{label:'Spines',max:3,cost:1,group:'defense',help:'Hurts whatever bites it.'},
  shell:{label:'Shell',max:3,cost:2,group:'defense',help:'Armour plates. Heavy, so it slows movement.'},
  slime:{label:'Slime',max:3,cost:1,group:'defense',help:'Slippery. Predators sometimes lose their grip.'},
  camo:{label:'Camouflage',max:3,cost:1,group:'defense',help:'Harder to spot, especially for eyes-only hunters.'},
  teeth:{label:'Teeth',max:3,cost:1,group:'weapons',help:'Big bite damage at close range.'},
  claws:{label:'Claws',max:3,cost:1,group:'weapons',help:'Grabs prey so it cannot flee.'},
  sting:{label:'Stinger',max:3,cost:2,group:'weapons',help:'Venom weakens prey over time.'},
  shock:{label:'Electric organ',max:3,cost:2,group:'weapons',help:'Stuns everything nearby, friend or foe.'},
  speed:{label:'Speed',max:5,cost:1,group:'movement',help:'Faster chase and escape, more energy burned.'}
};
export const BUDGET=18, STYLES=['swim','float','crawl'], SHAPES=['round','long','flat'];
export const CAP=12, MAXAGE=540, STARVE=180, QMAX=3, MAX_NAME=16, MAX_DEAD=300;
export const BASE={size:2,eyes:0,vibration:0,electro:0,smell:0,spines:0,shell:0,slime:0,camo:0,teeth:0,claws:0,sting:0,shock:0,speed:2,style:'swim',shape:'round',hue:190};
const MIN={size:1,speed:1};
export class DesignError extends Error{}
export const cost=c=>Object.keys(TRAITS).reduce((a,k)=>a+(c[k]||0)*TRAITS[k].cost,0);
/* 60s minus 5s per empty slot, fixed when the previous drop fires; floor 5s */
export const dropEvery=live=>Math.max(5,60-5*(CAP-live));

/* ---------- derived mechanics (shown in the breakdown, drive the sim) ---------- */
export const power=c=>c.size*1.2+c.teeth*1.5+c.claws*1+c.sting*1.2+c.shock*1;
export const armour=c=>c.size*.8+c.shell*1.6+c.spines*1.1+c.slime*.8+c.camo*.4;
export const range=c=>60+c.eyes*45+c.vibration*35+c.electro*30+c.smell*25;
export const carni=c=>c.teeth+c.claws+c.sting+c.shock>0;
export const canEat=(a,b)=>carni(a)&&a.size>=b.size-2&&power(a)>armour(b)*.8;
/* chance an attack by a on b succeeds; bigger usually wins, not always */
export const winP=(a,b)=>Math.min(.95,Math.max(.05,power(a)/(power(a)+armour(b)+1)+(a.size-b.size)*.07-b.slime*.12+.1));
export const topSpeed=c=>Math.max(10,(14+c.speed*13)*(c.style==='float'?.55:1)*(1-c.shell*.06));

/* ---------- names and designs ---------- */
const SYL=['Blu','Gri','Pom','Wob','Zin','Flo','Snor','Quib','Mer','Dax','Nib','Lum','Tor','Bap','Skiv'],END=['bo','pus','ling','fin','kle','mop','ax','ette','zle','nub'];
export const rname=r=>SYL[Math.floor(r()*SYL.length)]+END[Math.floor(r()*END.length)];
export const cleanName=s=>String(s??'').normalize('NFC').replace(/[\p{C}<>&"'`]/gu,'').replace(/\s+/g,' ').trim().slice(0,MAX_NAME);

export function randomDesign(R){
  const seed=Math.floor(R()*1e6),r=rng(seed);
  const c=Object.assign({},BASE,{seed,kind:'random',owner:'seed #'+seed,name:rname(r),hue:HUES[Math.floor(r()*HUES.length)],shape:SHAPES[Math.floor(r()*3)],style:STYLES[Math.floor(r()*3)],size:1+Math.floor(r()*4),speed:1+Math.floor(r()*4)});
  let pts=cost(c);const keys=Object.keys(TRAITS).filter(k=>!['size','speed'].includes(k));
  for(let i=0;i<30&&pts<BUDGET-1;i++){const k=keys[Math.floor(r()*keys.length)];if(c[k]<TRAITS[k].max&&pts+TRAITS[k].cost<=BUDGET){c[k]++;pts+=TRAITS[k].cost}}
  return c;
}

/* untrusted input -> a clean creature, or throws Error(message) */
export function validateDesign(d,R){
  if(!d||typeof d!=='object')throw new DesignError('bad design');
  const c={};
  for(const k of Object.keys(TRAITS)){
    const v=d[k]??BASE[k]??0;
    if(!Number.isInteger(v)||v<(MIN[k]||0)||v>TRAITS[k].max)throw new DesignError(`bad ${k}`);
    c[k]=v;
  }
  if(!STYLES.includes(d.style))throw new DesignError('bad style');
  if(!SHAPES.includes(d.shape))throw new DesignError('bad shape');
  if(!HUES.includes(d.hue))throw new DesignError('bad hue');
  c.style=d.style;c.shape=d.shape;c.hue=d.hue;
  if(cost(c)>BUDGET)throw new DesignError('over budget');
  c.name=cleanName(d.name)||rname(R);
  return c;
}

/* ---------- state ---------- */
export function newState(seed=1){
  return {seed,t:0,drop:dropEvery(0),nextId:1,qseq:0,live:[],dead:[],queue:[],log:[]};
}
function addLog(s,text){s.log.unshift({t:Math.round(s.t),text});s.log.length=Math.min(s.log.length,20)}
export const queuedBy=(s,owner)=>s.queue.filter(c=>c.owner===owner).length;

/* queue order: a user's nth queued creature goes ahead of any other user's creature beyond nth; ties by arrival */
function sortQueue(s){
  const cnt={};
  s.queue.sort((a,b)=>a.qseq-b.qseq);
  for(const c of s.queue){cnt[c.owner]=(cnt[c.owner]||0)+1;c.nth=cnt[c.owner]}
  s.queue.sort((a,b)=>a.nth-b.nth||a.qseq-b.qseq);
}
export function enqueue(s,design,owner,ownerName){
  if(queuedBy(s,owner)>=QMAX)throw new DesignError('queue limit reached');
  const R=rng(s.seed^s.nextId);
  const c=Object.assign(validateDesign(design,R),{id:s.nextId++,seed:Math.floor(R()*1e6),kind:'user',owner,ownerName,qseq:++s.qseq});
  s.queue.push(c);sortQueue(s);
  return c;
}

function spawn(s,c,R){
  Object.assign(c,{x:80+R()*840,y:c.style==='crawl'?500:120+R()*320,ux:0,uy:0,vx:R()<.5?-1:1,life:0,kills:0,energy:100,alive:true,tx:null,ty:null,cool:0,think:R()*2,mode:'rest',targetId:null,born:s.t});
  s.live.push(c);
  addLog(s,`${c.name} dropped in${c.kind==='random'?' (random)':' by '+c.ownerName}.`);
}
function die(s,c,cause){
  c.alive=false;c.cause=cause;s.live=s.live.filter(x=>x!==c);
  s.dead.push(c);
  if(s.dead.length>MAX_DEAD){s.dead.sort((a,b)=>b.life-a.life);s.dead.length=MAX_DEAD} // shortcut: keep the longest-lived; ~620B each keeps the game doc under the DynamoDB 400KB item limit, move to one item per creature to lift it
}

function scan(c,live){
  let prey=null,threat=null,bp=1e9,bt=1e9;
  for(const o of live){if(o===c)continue;const d=Math.hypot(o.x-c.x,o.y-c.y);
    const vis=range(c)*(1-o.camo*.15*(c.electro?.3:1));
    if(d<vis){if(carni(c)&&canEat(c,o)&&d<bp){prey=o;bp=d}
              if(carni(o)&&canEat(o,c)&&d<bt&&d<range(c)*.9){threat=o;bt=d}}}
  return {prey,threat};
}
/* creatures commit to a decision for a while (think timer) instead of re-deciding every step */
function decide(c,prey,threat,R){
  const slow=c.style!=='swim';
  c.targetId=null;
  if(threat&&R()<.85){c.mode='flee';c.tx=c.x-(threat.x-c.x);c.ty=c.y-(threat.y-c.y);c.think=1.2+R()*1.2}
  else if(prey&&c.energy<85){c.mode='hunt';c.targetId=prey.id;c.think=1.5+R()*1.5}
  else if(R()<.4){c.mode='rest';c.think=(slow?2.5:1.2)+R()*3}
  else{c.mode='wander';c.tx=60+R()*880;c.ty=c.style==='crawl'?500:90+R()*380;c.think=3+R()*4}
  if(c.style==='crawl')c.ty=500;
}

export function step(s,dt,R){
  s.t+=dt;s.drop-=dt;
  if(s.drop<=0){s.drop=dropEvery(s.live.length+(s.live.length<CAP?1:0));
    if(s.live.length<CAP){
      const c=s.queue.shift()||Object.assign(randomDesign(R),{id:s.nextId++,ownerName:null});
      sortQueue(s);spawn(s,c,R);
    }else addLog(s,'Tank full. The next creature waits for a free spot.')}
  const byId=new Map(s.live.map(c=>[c.id,c]));
  for(const c of [...s.live]){
    if(!c.alive)continue;
    c.life+=dt;c.cool-=dt;c.think-=dt;
    const drain=100/STARVE;
    c.energy-=dt*drain;
    if(!carni(c))c.energy+=dt*drain*(.55-c.size*.07);  // grazers: plankton covers about half; small ones do better
    if(c.life>MAXAGE){addLog(s,`${c.name} died of old age.`);die(s,c,'old age');continue}
    const {prey,threat}=scan(c,s.live);
    const target=c.targetId!=null?byId.get(c.targetId):null;
    if(c.mode!=='flee'&&threat&&c.think>.5&&Math.hypot(threat.x-c.x,threat.y-c.y)<130)c.think=.5; // notices danger after a beat
    if(c.think<=0||(c.mode==='hunt'&&(!target||!target.alive)))decide(c,prey,threat,R);
    const tgt=c.mode==='hunt'&&c.targetId!=null?byId.get(c.targetId):null;
    // desired velocity, smoothed so turns are gradual
    let dx=0,dy=0,sp=0;
    if(tgt){dx=tgt.x-c.x;dy=tgt.y-c.y;sp=topSpeed(c)*1.25}
    else if(c.mode==='flee'){dx=c.tx-c.x;dy=c.ty-c.y;sp=topSpeed(c)*1.3}
    else if(c.mode==='wander'){dx=c.tx-c.x;dy=c.ty-c.y;sp=topSpeed(c)*.55;if(Math.hypot(dx,dy)<25){c.mode='rest';c.think=1+R()*2}}
    if(c.style==='crawl')dy=500-c.y;
    const d=Math.hypot(dx,dy)||1,k=Math.min(1,dt*1.6);
    c.ux+=(dx/d*sp-c.ux)*k;c.uy+=(dy/d*sp-c.uy)*k;
    c.x=Math.min(960,Math.max(40,c.x+c.ux*dt));c.y=Math.min(510,Math.max(60,c.y+c.uy*dt));
    if(Math.abs(c.ux)>10&&c.think>0)c.vx=Math.sign(c.ux);
    // fight
    if(tgt&&tgt.alive&&c.cool<=0&&Math.hypot(tgt.x-c.x,tgt.y-c.y)<24+(c.size+tgt.size)*7){
      c.cool=2.5;
      if(R()<winP(c,tgt)){
        c.kills++;c.energy=Math.min(100,c.energy+100*Math.min(1,tgt.size/c.size)); // prey your size or bigger fills you completely
        addLog(s,`${c.name} ate ${tgt.name}.`);die(s,tgt,'eaten by '+c.name);c.think=0;
        if(tgt.spines&&R()<.4*tgt.spines/3){c.energy-=25;addLog(s,`${c.name} was pricked by ${tgt.name}'s spines.`)}}
    }
    if(c.energy<=0&&c.alive){addLog(s,`${c.name} starved.`);die(s,c,'starved')}
  }
}

export const MAX_CATCHUP=900, DT=0.1;
/* advance by `seconds` of tank time; the RNG stream is carried in s.seed so runs are reproducible */
export function advance(s,seconds){
  const R=rng(s.seed);
  let n=Math.floor(Math.min(seconds,MAX_CATCHUP)/DT);
  while(n-->0)step(s,DT,R);
  s.seed=Math.floor(R()*4294967296);
}

/* what clients may see: traits + live movement, none of the AI scratch fields */
const PUB=[...Object.keys(BASE),'id','seed','name','kind','owner','ownerName','x','y','ux','uy','vx','life','kills','energy','alive','cause','mode','nth'];
export const pub=c=>{const o={};for(const k of PUB)if(c[k]!==undefined)o[k]=c[k];return o};
