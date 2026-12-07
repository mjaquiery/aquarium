/* Browser client. The server owns the simulation; this polls snapshots and animates between them. */
import {TRAITS,BASE,BUDGET,STYLES,SHAPES,HUES,cost,power,armour,range,topSpeed,carni,canEat,winP,randomDesign,rname,QMAX} from '/shared/sim.mjs';
import {creatureSVG,creatureIcon,avatar,hsl} from '/draw.mjs';

const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const el=h=>{const t=document.createElement('template');t.innerHTML=h.trim();return t.content.firstChild};
const sv=h=>el('<svg xmlns="http://www.w3.org/2000/svg">'+h+'</svg>').firstChild;
const fmt=s=>{s=Math.floor(s);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const STYLE_HELP={swim:'Tail fin. Best in open water.',float:'Gas bladder and frills. Drifts, slow but cheap.',crawl:'Legs. Walks along the sand, can hide in plants.'};
const ICON={eyes:'👁',vibration:'〰',electro:'⚡',smell:'~',spines:'▲',shell:'⬢',slime:'●',camo:'◐',teeth:'◣',claws:'✂',sting:'➶',shock:'⚡',speed:'»',size:'⬤'};
const POLL_MS=2000, LB_MS=8000;

const st={user:null,token:null,snap:null,dropAt:0,lb:{user:[],random:[]},lbKind:'user',note:'',offline:false};
try{st.token=localStorage.getItem('aq-token')}catch{}

/* ---------- api ---------- */
async function api(path,body){
  const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{...(body&&{'content-type':'application/json'}),...(st.token&&{authorization:'Bearer '+st.token})},body:body&&JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.error||'Something went wrong.');
  return j;
}
function setUser(u){ // u: {token?,sub,username} or null
  st.user=u;if(u?.token)st.token=u.token;if(!u)st.token=null;
  try{st.token?localStorage.setItem('aq-token',st.token):localStorage.removeItem('aq-token')}catch{}
  renderUser();renderQueue();pollLB();
}

/* ---------- tank ---------- */
const tank=$('#tank');
tank.innerHTML=`<defs><linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2aa6d6"/><stop offset=".6" stop-color="#0f6a9a"/><stop offset="1" stop-color="#0a4268"/></linearGradient>
<linearGradient id="ray" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<rect width="1000" height="560" fill="url(#water)"/>
<g fill="url(#ray)"><path d="M120 0 h60 l-90 560 h-60z"/><path d="M420 0 h90 l-130 560 h-80z"/><path d="M780 0 h50 l-70 560 h-60z"/></g>
<g id="bubbles"></g>
<path d="M0 520 Q150 500 300 520 T600 515 T1000 520 V560 H0Z" fill="#e8cf8f"/><path d="M0 538 Q250 522 500 538 T1000 534 V560 H0Z" fill="#d4b774"/>
<g stroke="#2ea36a" stroke-width="8" stroke-linecap="round" fill="none"><path d="M60 530 q-18 -50 0 -90 q14 -30 -4 -60"/><path d="M90 532 q16 -40 2 -80"/><path d="M880 530 q18 -50 0 -100 q-12 -30 6 -60"/><path d="M915 532 q-14 -36 -2 -70"/></g>
<g fill="#7a5a7d"><circle cx="520" cy="528" r="14"/><circle cx="545" cy="534" r="10"/></g>
<g id="critters"></g><g id="fx"></g>`;
const bub=$('#bubbles');for(let i=0;i<14;i++){bub.append(sv(`<circle cx="${Math.random()*1000}" cy="${Math.random()*500}" r="${2+Math.random()*4}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.5"><animate attributeName="cy" from="540" to="-10" dur="${6+Math.random()*8}s" begin="-${Math.random()*10}s" repeatCount="indefinite"/></circle>`))}
const nodes=new Map(); // id -> {g,x,y,fx,fy,tx,ty,t0,dur,face,c}
const scaleOf=c=>.42+c.size*.15;
function addNode(c){
  const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.setAttribute('tabindex','0');g.setAttribute('role','button');g.setAttribute('aria-label',`${c.name}, open breakdown`);g.style.cursor='pointer';
  g.innerHTML=`<g class="flip">${creatureSVG(c)}</g>`;
  const t=document.createElementNS('http://www.w3.org/2000/svg','text');
  Object.entries({y:-(26*scaleOf(c)+38),'text-anchor':'middle','font-family':'Fredoka,sans-serif','font-size':15,'font-weight':600,fill:'#fff',stroke:'#05263d','stroke-width':3,'paint-order':'stroke'}).forEach(([k,v])=>t.setAttribute(k,v));
  t.textContent=c.name;g.append(t);
  g.onclick=()=>openModal(c.id);g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openModal(c.id)}};
  $('#critters').append(g);
  const n={g,x:c.x,y:c.y,fx:c.x,fy:c.y,tx:c.x,ty:c.y,t0:0,dur:1,face:c.vx,c};nodes.set(c.id,n);return n;
}
function popFx(n){
  const fx=sv(`<g transform="translate(${n.x} ${n.y})"><circle r="8" fill="none" stroke="#fff" stroke-width="3"><animate attributeName="r" from="8" to="${28+n.c.size*8}" dur=".6s" fill="freeze"/><animate attributeName="opacity" from="1" to="0" dur=".6s" fill="freeze"/></circle></g>`);
  $('#fx').append(fx);setTimeout(()=>fx.remove(),700);
}
/* aim each creature at where it will be one poll from now (snapshot position + velocity), so motion stays smooth */
let lastRecv=0;
function applySnapshot(s){
  const now=performance.now(),dur=lastRecv?Math.min(5000,Math.max(500,now-lastRecv)):POLL_MS;lastRecv=now;
  const seen=new Set();
  for(const c of s.live){
    seen.add(c.id);
    const n=nodes.get(c.id)||addNode(c);
    n.c=c;n.fx=n.x;n.fy=n.y;
    n.tx=Math.min(960,Math.max(40,c.x+c.ux*dur/1000*s.speed));
    n.ty=c.style==='crawl'?500:Math.min(510,Math.max(60,c.y+c.uy*dur/1000*s.speed));
    n.t0=now;n.dur=dur;
  }
  for(const [id,n] of nodes)if(!seen.has(id)){popFx(n);n.g.remove();nodes.delete(id)}
  st.dropAt=now+s.drop/s.speed*1000;
}
function paint(now){
  const t=now/1000;
  for(const n of nodes.values()){
    const c=n.c,f=Math.min(1,(now-n.t0)/n.dur),s=scaleOf(c);
    n.x=n.fx+(n.tx-n.fx)*f;n.y=n.fy+(n.ty-n.fy)*f;
    const bob=c.style==='float'?Math.sin(t*1.6+c.id)*8:Math.sin(t*3+c.id)*(c.style==='crawl'?1.5:3);
    n.g.setAttribute('transform',`translate(${n.x.toFixed(1)} ${(n.y+bob).toFixed(1)})`);
    n.g.firstChild.setAttribute('transform',`scale(${(n.face+=(c.vx-n.face)*.12)*s} ${s}) rotate(${Math.sin(t*4+c.id)*2.5})`);
    n.g.style.opacity=c.energy<20?.55:1;
  }
  $('#countdown').textContent=st.snap?Math.max(0,Math.ceil((st.dropAt-now)/1000)):'–';
  requestAnimationFrame(paint);
}

/* ---------- polling ---------- */
let polling=false;
async function pollState(){
  if(polling||document.hidden)return;polling=true;
  try{const s=await api('state');st.snap=s;st.offline=false;applySnapshot(s);renderHud();renderQueue()}
  catch{st.offline=true;renderHud()}
  finally{polling=false}
}
async function pollLB(){
  try{const [u,r]=await Promise.all([api('leaderboard?kind=user'),api('leaderboard?kind=random')]);st.lb={user:u,random:r};renderLB()}catch{}
}
function renderHud(){
  const s=st.snap;if(!s)return;
  $('#pop').textContent=s.live.length;$('#cap').textContent=s.cap;
  const lines=[...(st.offline?['Can’t reach the tank. Retrying…']:[]),...(st.note?[st.note]:[]),...s.log.map(l=>l.text)].slice(0,5);
  const h=lines.map(x=>`<li>${esc(x)}</li>`).join('');
  if($('#log').dataset.h!==h){$('#log').dataset.h=h;$('#log').innerHTML=h}
}

/* ---------- queue + leaderboard ---------- */
const mineOf=c=>st.user&&c.kind==='user'&&c.owner===st.user.sub;
const queuedBy=()=>st.snap&&st.user?st.snap.queue.filter(c=>c.owner===st.user.sub).length:0;
function renderQueue(){
  renderCta();
  const q=(st.snap?.queue||[]).map(c=>`<span class="qitem${mineOf(c)?' mine':''}" title="${esc(c.ownerName)}’s creature #${c.nth} in their queue">${creatureIcon(c)}${esc(c.name)}${mineOf(c)?' <span class="you">you</span>':''}</span>`);
  if(!q.length)q.push(`<span class="qitem rand">no user creatures waiting → random creature will drop</span>`);
  const h=q.join('');if($('#queue').dataset.h!==h){$('#queue').dataset.h=h;$('#queue').innerHTML=h}
}
function renderLB(){
  const rows=st.lb[st.lbKind];
  const row=c=>`<li><button class="${mineOf(c)?'mine':''}" data-id="${c.id}" aria-label="${esc(c.name)}, rank ${c.rank}, ${fmt(c.life)}"><span class="rank">${c.rank}</span><span class="thumb">${creatureIcon(c)}</span><span><div class="nm">${esc(c.name)}${mineOf(c)?' <span class="you">you</span>':''}</div><div class="by">${c.kind==='user'?avatar(c.owner)+esc(c.ownerName):'🎲 '+esc(c.owner)}</div></span><span class="time">${fmt(c.life)}<small class="${c.alive?'alive':'dead'}">${c.alive?'● alive':'† '+esc(c.cause||'')}</small></span></button></li>`;
  const h=rows.map((c,i)=>(i&&c.rank>rows[i-1].rank+1?`<li class="gap" aria-hidden="true">⋮</li>`:'')+row(c)).join('');
  if($('#lb').dataset.h!==h){$('#lb').dataset.h=h;$('#lb').innerHTML=h;$('#lb').querySelectorAll('button').forEach(b=>b.onclick=()=>openModal(+b.dataset.id))}
}

/* ---------- breakdown modal ---------- */
const known=()=>[...(st.snap?.live||[]),...st.lb.user,...st.lb.random];
const findC=id=>(st.snap?.live.find(c=>c.id===id))||known().find(c=>c.id===id);
function closeModal(){$('#modalRoot').innerHTML=''}
function openModal(id){
  const c=findC(id);if(!c)return;
  const sect=(g,t)=>{const ks=Object.keys(TRAITS).filter(k=>TRAITS[k].group===g);return `<div class="sect"><h3>${t}</h3>${ks.map(k=>`<div class="trait"><span style="font-size:15px;text-align:center">${ICON[k]}</span><span><b>${TRAITS[k].label}</b><small>${c[k]?TRAITS[k].help:'None'}</small></span><span class="pips" aria-label="${c[k]} of ${TRAITS[k].max}">${Array.from({length:TRAITS[k].max},(_,i)=>`<i class="${i<c[k]?'on':''}"></i>`).join('')}</span></div>`).join('')}</div>`};
  const pool=known();
  const ranked=pred=>{const seen=new Set();return pool.filter(o=>o.id!==c.id&&(pred?canEat(c,o):canEat(o,c))&&!seen.has(o.name)&&seen.add(o.name)).map(o=>[o,pred?winP(c,o):winP(o,c)]).filter(x=>x[1]>=.25).sort((x,y)=>y[1]-x[1]).slice(0,6)};
  const prey=ranked(true),hunters=ranked(false);
  const chips=a=>a.length?a.map(([o,p])=>`<div class="chip">${creatureIcon(o)}<span>${esc(o.name)} · ${Math.round(p*100)}%</span></div>`).join(''):'<small style="color:var(--muted)">Nothing in the tank right now</small>';
  const full=Math.max(0,Math.round(c.energy));
  const status=c.alive?`<b class="alive">● alive ${fmt(c.life)}</b> · <span title="Hits 0% = starved">${full}% full</span><div class="bar" style="margin-top:4px"><i style="width:${full}%"></i></div>`:`<b>† ${esc(c.cause||'died')} after ${fmt(c.life)}</b>`;
  $('#modalRoot').innerHTML=`<div class="scrim" id="scrim"><div class="modal" role="dialog" aria-modal="true" aria-label="${esc(c.name)} breakdown"><button class="x" aria-label="Close" id="mx">✕</button>
  <h2>${esc(c.name)} <small style="font-weight:500;color:var(--muted);font-size:15px">${c.kind==='random'?'randomly generated':'user-designed'}</small></h2>
  <div class="dgrid"><div><div class="dpic"><svg viewBox="-72 -52 144 104">${creatureSVG(c)}</svg></div>
    <div class="owner">${c.kind==='user'?avatar(c.owner)+'<span>'+esc(c.ownerName)+'</span>':'<span>🎲 '+esc(c.owner)+'</span>'}</div>
    <div style="margin-top:8px">${status} · ${c.kills} eaten</div>
    <div class="sect" style="margin-top:12px"><h3>Body &amp; movement</h3><div class="trait"><span>${ICON.size}</span><span><b>${TRAITS.size.label} ${c.size}</b> · ${c.shape}<small>${TRAITS.size.help}</small></span><span></span></div><div class="trait"><span>${ICON.speed}</span><span><b>${c.style==='swim'?'Swims':c.style==='float'?'Floats':'Crawls'} · speed ${c.speed}</b><small>${STYLE_HELP[c.style]}</small></span><span></span></div></div>
    <div class="sect"><h3>Design points</h3>${cost(c)} of ${BUDGET} spent</div></div>
   <div>${sect('senses','Senses')}${sect('defense','Defences')}${sect('weapons','Weapons')}
    <div class="sect"><h3>Likely prey</h3><div class="chips">${carni(c)?chips(prey):'<small style="color:var(--muted)">Grazer. Lives off plankton.</small>'}</div></div>
    <div class="sect"><h3>Likely predators</h3><div class="chips">${chips(hunters)}</div><small style="color:var(--muted)">% is the chance an attack succeeds. Size, weapons, armour and slime all count.</small></div>
    <div class="sect"><h3>Derived</h3><small style="color:var(--muted)">Attack ${power(c).toFixed(1)} · Armour ${armour(c).toFixed(1)} · Perception ${range(c)} · Top speed ${Math.round(topSpeed(c))}</small></div></div></div></div></div>`;
  $('#mx').onclick=closeModal;$('#scrim').onclick=e=>{if(e.target.id==='scrim')closeModal()};$('#mx').focus();
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#uf'))closeModal()}); // the username prompt can't be dismissed

/* ---------- designer ---------- */
let draft=Object.assign({},BASE,{name:'',hue:190,seed:31,shell:1,teeth:1,eyes:1,size:3});
let sendMsg='';
function renderDesigner(){
  const groups=[['body','Body'],['senses','Senses'],['defense','Defences'],['weapons','Weapons'],['movement','Movement']];
  const pts=cost(draft),q=queuedBy(),full=q>=QMAX;
  $('#prevSvg').innerHTML=creatureSVG(draft,{id:'pv'});
  $('#budTxt').textContent=`${pts} / ${BUDGET} points`;$('#budBar').className='bar'+(pts>BUDGET?' over':'');$('#budBar i').style.width=Math.min(100,pts/BUDGET*100)+'%';
  const row=k=>{const t=TRAITS[k];return `<div class="row"><label for="v_${k}">${t.label} <small style="font-weight:400;color:var(--muted)">(${t.cost} pt each)</small></label><div class="step"><button data-k="${k}" data-d="-1" aria-label="Less ${t.label}">−</button><output id="v_${k}">${draft[k]} / ${t.max}</output><button data-k="${k}" data-d="1" aria-label="More ${t.label}">+</button></div><small>${t.help}</small></div>`};
  const seg=(k,opts)=>`<div class="row"><label>${k==='style'?'Movement style':'Body shape'}</label><div class="seg">${opts.map(o=>`<button data-seg="${k}" data-v="${o}" aria-pressed="${draft[k]===o}">${o}</button>`).join('')}</div><small>${k==='style'?STYLE_HELP[draft.style]:'Long is fast and thin. Flat hugs the sand. Round is sturdy.'}</small></div>`;
  const body=`<div class="row"><label>Colour</label><div class="swatches">${HUES.map(h=>`<button data-hue="${h}" aria-label="hue ${h}" aria-pressed="${draft.hue===h}" style="background:${hsl(h,75,58)}"></button>`).join('')}</div></div>${seg('shape',SHAPES)}${row('size')}`;
  const sections={body,senses:['eyes','vibration','electro','smell'].map(row).join(''),defense:['spines','shell','slime','camo'].map(row).join(''),weapons:['teeth','claws','sting','shock'].map(row).join(''),movement:seg('style',STYLES)+row('speed')};
  const nameBox=`<fieldset><legend>Name</legend><div style="display:flex;gap:8px;margin:0"><input type="text" id="nm" maxlength="16" value="${esc(draft.name)}" placeholder="Leave blank for a random name"><button class="btn" id="rnm" style="white-space:nowrap">🎲 Random name</button></div></fieldset>`;
  const msg=sendMsg||(full?`You already have ${QMAX} creatures queued. Come back once one drops in.`:pts>BUDGET?'Over budget. Remove a trait.':`You have ${q} of ${QMAX} queued. Queue has ${st.snap?.queue.length??0} waiting.`);
  const f=$('#designForm');
  f.innerHTML=groups.map(([g,t])=>`<fieldset><legend>${t}</legend>${sections[g]}</fieldset>`).join('')+nameBox+
   `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn primary" id="submitC" ${pts>BUDGET||full?'disabled':''}>Add to queue</button><button class="btn" id="randC">Roll a random one</button><span id="sentMsg" style="color:var(--muted)" aria-live="polite">${esc(msg)}</span></div>`;
  f.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{const k=b.dataset.k,v=draft[k]+ +b.dataset.d;if(v>=(k==='size'||k==='speed'?1:0)&&v<=TRAITS[k].max){draft[k]=v;sendMsg='';renderDesigner()}});
  f.querySelectorAll('[data-seg]').forEach(b=>b.onclick=()=>{draft[b.dataset.seg]=b.dataset.v;renderDesigner()});
  f.querySelectorAll('[data-hue]').forEach(b=>b.onclick=()=>{draft.hue=+b.dataset.hue;renderDesigner()});
  $('#nm').oninput=e=>{draft.name=e.target.value};
  $('#rnm').onclick=()=>{draft.name=rname(Math.random);renderDesigner();$('#rnm').focus()};
  $('#randC').onclick=()=>{const r=randomDesign(Math.random);draft=Object.assign({},BASE,r);sendMsg='';renderDesigner()};
  $('#submitC').onclick=submitCreature;
}
async function submitCreature(){
  if(!st.user)return;
  const design={name:draft.name,style:draft.style,shape:draft.shape,hue:draft.hue};
  for(const k of Object.keys(TRAITS))design[k]=draft[k];
  $('#submitC').disabled=true;
  try{
    const c=await api('creatures',{design});
    draft.name='';sendMsg='';st.note=`${c.name} is queued (your ${c.nth}${['st','nd','rd'][c.nth-1]||'th'}).`;
    await pollState();show('tank');setTimeout(()=>{st.note='';renderHud()},8000);
  }catch(e){sendMsg=e.message;renderDesigner()}
}

/* ---------- auth + nav ---------- */
function renderCta(){
  const q=queuedBy();
  $('#ctaLabel').innerHTML=!st.user?'Sign up to design a creature<small>A free account is needed to create. Watching the tank and the leaderboards stays open to everyone.</small>'
    :q>=QMAX?`Design a creature<small>You have ${QMAX} of ${QMAX} creatures queued. You can build another once one drops.</small>`
    :`Design a creature<small>Build it, queue it, watch it try to survive (${q} of ${QMAX} queued)</small>`;
}
function renderUser(){
  renderCta();
  $('#userbox').innerHTML=st.user?`<div style="width:40px;height:40px;border-radius:50%;overflow:hidden;border:2px solid var(--line)">${avatar(st.user.sub)}</div><div class="who">${esc(st.user.username)}<small>avatar from your account ID</small></div><button class="btn" id="so">Sign out</button>`:`<button class="btn" id="si">Sign in</button><button class="btn primary" id="su">Create account</button>`;
  if(st.user)$('#so').onclick=()=>{setUser(null);show('tank')};else{$('#si').onclick=()=>authModal();$('#su').onclick=()=>authModal(true)}
}
function authModal(signup,then){
  $('#modalRoot').innerHTML=`<div class="scrim" id="scrim"><form class="modal" style="max-width:400px" id="af"><button type="button" class="x" id="mx" aria-label="Close">✕</button><h2>${then?'Create an account to design a creature':signup?'Create your account':'Sign in'}</h2><p style="color:var(--muted);margin:4px 0 12px">${signup?'You pick a username next.':'New here? Use Create account.'}</p>
  <p><label for="em">Email</label><input type="email" id="em" autocomplete="email" required></p><p><label for="pw">Password</label><input type="password" id="pw" autocomplete="${signup?'new-password':'current-password'}" minlength="8" required></p>
  <p id="aerr" role="alert" style="color:var(--bad);min-height:1.4em;margin:0 0 8px"></p>
  <button class="btn primary" style="width:100%">${signup?'Sign up':'Sign in'}</button></form></div>`;
  $('#mx').onclick=closeModal;$('#scrim').onclick=e=>{if(e.target.id==='scrim')closeModal()};
  $('#af').onsubmit=async e=>{e.preventDefault();
    try{const u=await api(signup?'signup':'signin',{email:$('#em').value,password:$('#pw').value});
      st.token=u.token;u.username?(closeModal(),setUser(u),then?.()):usernameModal(u,then)}
    catch(err){$('#aerr').textContent=err.message}};
  $('#em').focus();
}
/* shown after login whenever the account has no username yet; cannot be dismissed */
function usernameModal(u,then){
  st.token=u.token??st.token;
  $('#modalRoot').innerHTML=`<div class="scrim"><form class="modal" style="max-width:420px" id="uf"><h2>Choose a username</h2>
  <p style="color:var(--muted);margin:4px 0 12px">This is shown on the leaderboard next to your creatures.</p>
  <div style="display:flex;gap:14px;align-items:center;margin-bottom:12px"><div style="width:64px;height:64px;border-radius:50%;overflow:hidden;flex:none;border:2px solid var(--line)">${avatar(u.sub)}</div><small style="color:var(--muted)">Your avatar comes from your account ID, so it stays the same if you change your username.</small></div>
  <p><label for="un">Username</label><input type="text" id="un" maxlength="16" autocomplete="off" placeholder="3-16 letters, numbers or _"></p>
  <p id="uerr" role="alert" style="color:var(--bad);min-height:1.4em;margin:0 0 8px"></p>
  <button class="btn primary" style="width:100%">Save and continue</button></form></div>`;
  $('#un').focus();
  $('#uf').onsubmit=async e=>{e.preventDefault();
    try{const r=await api('username',{username:$('#un').value});closeModal();setUser({token:st.token,sub:r.sub,username:r.username});then?.()}
    catch(err){$('#uerr').textContent=err.message}};
}
function show(v){$('#view-tank').hidden=v!=='tank';$('#view-design').hidden=v!=='design';scrollTo(0,0);if(v==='design'){sendMsg='';renderDesigner()}}
$('#goDesign').onclick=()=>st.user?show('design'):authModal(true,()=>show('design'));$('#backTank').onclick=()=>show('tank');
const pickKind=k=>{st.lbKind=k;$('#lbt-user').setAttribute('aria-selected',k==='user');$('#lbt-random').setAttribute('aria-selected',k==='random');$('#lb').dataset.h='';renderLB()};
$('#lbt-user').onclick=()=>pickKind('user');$('#lbt-random').onclick=()=>pickKind('random');
$('#logoFish').innerHTML=creatureSVG(Object.assign({},BASE,{hue:330,eyes:1,teeth:1,size:2,seed:3}),{id:'lg'});
$('#ctaFish').innerHTML=creatureSVG(Object.assign({},BASE,{hue:48,eyes:2,teeth:2,spines:2,size:2,seed:5}),{id:'c1'});$('#ctaFish2').innerHTML=creatureSVG(Object.assign({},BASE,{hue:190,eyes:1,shock:2,style:'float',shape:'round',size:2,seed:9}),{id:'c2'});
$('#logoFish').setAttribute('viewBox','-62 -40 124 80');

/* ---------- boot ---------- */
(async()=>{
  renderUser();
  if(st.token){
    try{const u=await api('me');if(u)u.username?setUser({...u,token:st.token}):usernameModal({...u,token:st.token});else setUser(null)}catch{setUser(null)}
  }
  await pollState();pollLB();
  setInterval(pollState,POLL_MS);setInterval(pollLB,LB_MS);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){pollState();pollLB()}});
  requestAnimationFrame(paint);
})();
