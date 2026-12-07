/* The tank. State lives in the store; the sim only advances when somebody reads or writes ("lazy ticks"),
   catching up for the wall-clock time since the last tick. */
import {update} from './store.mjs';
import {advance,newState,enqueue,pub,CAP,QMAX} from '../shared/sim.mjs';

const MIN_TICK_MS=1000; // reads closer together than this reuse the stored state instead of writing
const init=()=>({state:newState(Date.now()%2**31),ts:0});

export function createGame(store,{speed=1,now=Date.now}={}){
  /* catch the stored tank up to now, then let fn act on it; persists only when something changed */
  async function tick(fn,force=false){
    let cur=await store.get('game');
    const t=now();
    if(!force&&cur&&cur.value.ts&&t-cur.value.ts<MIN_TICK_MS)return fn(cur.value.state,cur.value.state.t);
    return update(store,'game',init,doc=>{
      if(doc.ts)advance(doc.state,(t-doc.ts)/1000*speed);
      doc.ts=t;
      return fn(doc.state);
    });
  }
  const snap=(s)=>({
    ts:now(),speed,t:s.t,cap:CAP,qmax:QMAX,drop:Math.max(0,s.drop),
    live:s.live.map(pub),queue:s.queue.map(pub),log:s.log.slice(0,5)
  });
  return {
    state:()=>tick(snap),
    async submit(sub,username,design){
      return tick(s=>pub(enqueue(s,design,sub,username)),true);
    },
    /* top 5 per kind, plus everything alive and everything the viewer owns, with true ranks */
    leaderboard:(kind,sub)=>tick(s=>{
      const ranked=[...s.dead,...s.live].filter(c=>c.kind===kind).sort((a,b)=>b.life-a.life||a.id-b.id);
      return ranked.map((c,i)=>({rank:i+1,c})).filter(({c,rank})=>rank<=5||c.alive||(sub&&c.owner===sub))
        .map(({c,rank})=>({rank,...pub(c)}));
    })
  };
}
