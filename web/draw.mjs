/* SVG drawing for creatures and avatars. Pure string builders, no DOM access. */
import {rng} from '/shared/sim.mjs';
export const hsl=(h,s,l)=>`hsl(${h} ${s}% ${l}%)`;
export const hashS=s=>{let h=2166136261;for(const ch of String(s)){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0};
/* ---------- creature drawing (SVG, facing right, local coords ~ -70..70 x -50..50) ---------- */
export function creatureSVG(c,{id='g'+Math.random().toString(36).slice(2,7),bare=false}={}){
  const [rx,ry]={round:[30,26],long:[42,17],flat:[38,12]}[c.shape];
  const b1=hsl(c.hue,75,58), b2=hsl(c.hue,80,72), dk=hsl(c.hue,60,30), acc=hsl((c.hue+150)%360,80,58);
  let s='';
  // back layer: tail / bladder / legs
  if(c.style==='swim') s+=`<path d="M${-rx+4} 0 L${-rx-20} ${-14-ry*.3} Q${-rx-10} 0 ${-rx-20} ${14+ry*.3}Z" fill="${acc}" stroke="${dk}" stroke-width="2.5" stroke-linejoin="round"/>`;
  if(c.style==='float'){
    s+=`<ellipse cx="0" cy="${-ry-4}" rx="${rx*.5}" ry="8" fill="${b2}" stroke="${dk}" stroke-width="2.5"/>`;
    for(let i=0;i<5;i++){const x=-rx*.6+i*rx*.3;s+=`<path d="M${x} ${ry-4} q-6 10 0 18 t0 14" fill="none" stroke="${acc}" stroke-width="3.5" stroke-linecap="round"/>`}
  }
  if(c.style==='crawl') for(let i=0;i<3;i++){const x=-rx*.5+i*rx*.5;s+=`<path d="M${x} ${ry-4} l-5 ${12} M${x} ${ry-4} l6 12" stroke="${dk}" stroke-width="4" stroke-linecap="round" fill="none"/>`}
  // spines
  if(c.spines){const n=2+c.spines*2,l=5+c.spines*4;for(let i=0;i<n;i++){const t=(i+.5)/n,x=-rx*.8+t*rx*1.5,y=-ry*Math.sqrt(1-((x/rx)**2));s+=`<path d="M${x-4} ${y+2} L${x} ${y-l} L${x+4} ${y+2}Z" fill="${acc}" stroke="${dk}" stroke-width="2" stroke-linejoin="round"/>`}}
  // claws behind body edge (front, lower)
  if(c.claws){const k=c.claws;for(let i=0;i<Math.min(2,k);i++){const y=ry*.3+i*9;s+=`<path d="M${rx-6} ${y} l16 ${-4} l-3 5 l6 3 l-10 2z" fill="${hsl(c.hue,60,45)}" stroke="${dk}" stroke-width="2" stroke-linejoin="round"/>`}}
  // body
  s+=`<defs><radialGradient id="${id}b" cx=".4" cy=".3" r=".9"><stop offset="0" stop-color="${b2}"/><stop offset="1" stop-color="${b1}"/></radialGradient></defs>`;
  s+=`<ellipse rx="${rx}" ry="${ry}" fill="url(#${id}b)" stroke="${dk}" stroke-width="3"/>`;
  s+=`<ellipse cx="2" cy="${ry*.35}" rx="${rx*.7}" ry="${ry*.45}" fill="#fff" opacity=".28"/>`;
  // camo pattern
  if(c.camo){const r=rng(c.seed||7);for(let i=0;i<c.camo*3;i++){const a=r()*6.28,d=r()*.6;s+=`<circle cx="${Math.cos(a)*rx*d}" cy="${Math.sin(a)*ry*d}" r="${3+r()*4}" fill="${hsl((c.hue+40)%360,60,38)}" opacity=".55"/>`}}
  // shell plates
  if(c.shell){const n=1+c.shell;for(let i=0;i<n;i++){const x=-rx*.75+i*(rx*1.1/n);s+=`<path d="M${x} ${-ry*.9} Q${x+rx*.5/n*2} 0 ${x} ${ry*.9}" fill="none" stroke="${dk}" stroke-width="${2+c.shell}" opacity=".75" stroke-linecap="round"/>`}
    s+=`<path d="M${-rx*.8} ${-ry*.6} Q0 ${-ry*1.15} ${rx*.7} ${-ry*.6}" fill="none" stroke="${dk}" stroke-width="${3+c.shell*1.5}" stroke-linecap="round" opacity=".5"/>`}
  // slime
  if(c.slime){s+=`<ellipse cx="${-rx*.25}" cy="${-ry*.45}" rx="${rx*.35}" ry="${ry*.18}" fill="#fff" opacity=".6" transform="rotate(-15)"/>`;
    for(let i=0;i<c.slime;i++)s+=`<path d="M${-rx*.4+i*rx*.4} ${ry-1} q-3 8 0 10 q3 -2 0 -10" fill="#9ff3ea" stroke="#37b8ae" stroke-width="1.5"/>`}
  // vibration: lateral line + antennae
  if(c.vibration){s+=`<path d="M${-rx*.7} ${ry*.05} Q0 ${ry*.2} ${rx*.4} ${ry*.05}" stroke="${dk}" stroke-width="2.5" stroke-dasharray="4 4" fill="none" stroke-linecap="round"/>`;
    for(let i=0;i<c.vibration;i++)s+=`<path d="M${rx*.3-i*5} ${-ry*.8} q${8+i*3} ${-14-i*3} ${16+i*4} ${-16-i*3}" stroke="${dk}" stroke-width="2.5" fill="none" stroke-linecap="round"/><circle cx="${rx*.3-i*5+16+i*4}" cy="${-ry*.8-16-i*3}" r="2.5" fill="${acc}" stroke="${dk}" stroke-width="1.5"/>`}
  // electro-sense: pits + ripples at snout
  if(c.electro){for(let i=0;i<c.electro+1;i++)s+=`<circle cx="${rx*.7+i*-4}" cy="${ry*.3+ (i%2)*6-3}" r="2.2" fill="#ff4fd8" stroke="${dk}" stroke-width="1"/>`;
    for(let i=1;i<=c.electro;i++)s+=`<path d="M${rx+4+i*5} ${-6-i*3} q${5} ${6+i*3} 0 ${12+i*6}" stroke="#ff4fd8" stroke-width="2" fill="none" opacity="${1-i*.22}" stroke-linecap="round"/>`}
  // smell: nostril + curls
  if(c.smell){s+=`<ellipse cx="${rx*.82}" cy="${-ry*.15}" rx="3" ry="2" fill="${dk}"/>`;
    for(let i=0;i<c.smell;i++)s+=`<path d="M${rx*.82+4} ${-ry*.15-4-i*5} c6 -4 -2 -8 5 -12" stroke="#6bd48a" stroke-width="2.5" fill="none" stroke-linecap="round"/>`}
  // eyes
  const er=c.eyes?4+c.eyes*1.6:0;
  if(c.eyes) for(let i=0;i<c.eyes;i++){const ex=rx*.55-i*er*1.3,ey=-ry*.35-(i%2)*3;s+=`<circle cx="${ex}" cy="${ey}" r="${er}" fill="#fff" stroke="${dk}" stroke-width="2"/><circle cx="${ex+1.5}" cy="${ey}" r="${er*.5}" fill="#111"/>`}
  else s+=`<path d="M${rx*.45} ${-ry*.4} l8 3 M${rx*.45} ${-ry*.2} l8 -3" stroke="${dk}" stroke-width="2.5" stroke-linecap="round"/>`; // blind
  // mouth + teeth
  s+=`<path d="M${rx-10} ${ry*.35} q6 5 12 -1" stroke="${dk}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  if(c.teeth)for(let i=0;i<c.teeth+1;i++)s+=`<path d="M${rx-9+i*4} ${ry*.35+1} l2 ${5+c.teeth} l2 -${4+c.teeth}z" fill="#fff" stroke="${dk}" stroke-width="1.2" stroke-linejoin="round"/>`;
  // stinger
  if(c.sting){s+=`<path d="M${-rx+2} ${-ry*.2} q-18 -8 -${14+c.sting*4} -${18+c.sting*4}" stroke="${dk}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
    const ex=-rx+2-(14+c.sting*4),ey=-ry*.2-(18+c.sting*4);s+=`<path d="M${ex-3} ${ey+2} L${ex} ${ey-9} L${ex+4} ${ey+3}Z" fill="#c8f55a" stroke="${dk}" stroke-width="1.8" stroke-linejoin="round"/>`}
  // shock arcs
  if(c.shock)for(let i=0;i<c.shock;i++){const a=i*40-30,r=ry+14+i*6;s+=`<path d="M${-14+i*10} ${-r} l5 7 l-6 2 l6 8" stroke="#ffe24a" stroke-width="3" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`}
  return s;
}
export function creatureIcon(c,vb='-72 -52 144 104'){return `<svg viewBox="${vb}" aria-hidden="true">${creatureSVG(c)}</svg>`}
/* ---------- avatars: simple shape-face (stand-in for DiceBear) ---------- */
export function avatar(seed){
  const r=rng(hashS(seed)),h=Math.floor(r()*360),sh=Math.floor(r()*3),eye=Math.floor(r()*3),mouth=Math.floor(r()*3);
  const shape=sh===0?`<circle cx="50" cy="52" r="32"/>`:sh===1?`<rect x="20" y="22" width="60" height="60" rx="12"/>`:`<path d="M50 18 L84 80 L16 80Z" stroke-linejoin="round" stroke="${hsl(h+40,80,66)}" stroke-width="10"/>`;
  const ey=sh===2?60:46;
  const eyes=eye===0?`<circle cx="38" cy="${ey}" r="4.5"/><circle cx="62" cy="${ey}" r="4.5"/>`:eye===1?`<rect x="33" y="${ey-2}" width="10" height="4" rx="2"/><rect x="57" y="${ey-2}" width="10" height="4" rx="2"/>`:`<circle cx="38" cy="${ey}" r="6" fill="#fff"/><circle cx="62" cy="${ey}" r="6" fill="#fff"/><circle cx="39" cy="${ey}" r="3"/><circle cx="63" cy="${ey}" r="3"/>`;
  const my=sh===2?72:64;
  const mo=mouth===0?`<path d="M40 ${my} q10 9 20 0" fill="none"/>`:mouth===1?`<ellipse cx="50" cy="${my+3}" rx="6" ry="4"/>`:`<path d="M42 ${my+3} h16" fill="none"/>`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="${hsl(h+180,70,85)}"/><g fill="${hsl(h+40,80,66)}">${shape}</g><g fill="#1b2a41" stroke="#1b2a41" stroke-width="3.5" stroke-linecap="round">${eyes}${mo}</g></svg>`;
}
