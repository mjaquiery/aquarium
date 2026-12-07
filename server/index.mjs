import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {fileStore} from './store.mjs';
import {createAuth,AuthError} from './auth.mjs';
import {createGame} from './game.mjs';
import {DesignError} from '../shared/sim.mjs';

const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
const MIME={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.svg':'image/svg+xml'};

class HttpError extends Error{constructor(status,msg){super(msg);this.status=status}}

export function createApp({store,speed=1,now=Date.now}){
  const auth=createAuth(store),game=createGame(store,{speed,now});

  const body=req=>new Promise((res,rej)=>{
    let n=0;const parts=[];
    req.on('data',c=>{n+=c.length;if(n>10_000){rej(new HttpError(413,'Body too large'));req.destroy()}else parts.push(c)});
    req.on('end',()=>{try{res(parts.length?JSON.parse(Buffer.concat(parts)):{})}catch{rej(new HttpError(400,'Bad JSON'))}});
  });
  const me=async req=>{
    const m=/^Bearer (\w+)$/.exec(req.headers.authorization||'');
    return m?auth.whoami(m[1]):null;
  };
  const needUser=async req=>{const u=await me(req);if(!u)throw new HttpError(401,'Sign in first.');return u};

  const api={
    'GET /api/state':()=>game.state(),
    'GET /api/leaderboard':async(req,url)=>{
      const kind=url.searchParams.get('kind')==='random'?'random':'user';
      return game.leaderboard(kind,(await me(req))?.sub);
    },
    'GET /api/me':async req=>(await me(req))||null,
    'POST /api/signup':async req=>auth.signUp(...Object.values(pick(await body(req)))),
    'POST /api/signin':async req=>auth.signIn(...Object.values(pick(await body(req)))),
    'POST /api/username':async req=>{const u=await needUser(req);return auth.setUsername(u.sub,(await body(req)).username)},
    'POST /api/creatures':async req=>{
      const u=await needUser(req);
      if(!u.username)throw new HttpError(403,'Choose a username first.');
      return game.submit(u.sub,u.username,(await body(req)).design);
    }
  };
  const pick=b=>({email:b.email,password:b.password});

  function serveStatic(url,res){
    // /shared/* from shared/, everything else from web/; resolved path must stay inside its base dir
    let rel;try{rel=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname)}catch{res.writeHead(400).end('Bad path');return}
    const shared=rel.startsWith('/shared/');
    const base=path.join(root,shared?'shared':'web');
    const file=path.join(base,shared?rel.slice(8):rel);
    if(!file.startsWith(base+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end('Not found');return}
    res.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream','x-content-type-options':'nosniff'});
    fs.createReadStream(file).pipe(res);
  }

  return http.createServer(async(req,res)=>{
    const url=new URL(req.url,'http://x');
    const h=api[`${req.method} ${url.pathname}`];
    if(!h){
      if(req.method==='GET'&&!url.pathname.startsWith('/api/'))return serveStatic(url,res);
      res.writeHead(404,{'content-type':'application/json'}).end('{"error":"Not found"}');return;
    }
    try{
      const out=await h(req,url);
      res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify(out));
    }catch(e){
      const status=e instanceof HttpError||e instanceof AuthError?e.status:e instanceof DesignError?400:500;
      if(status===500)console.error(e);
      res.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify({error:status===500?'Server error':e.message}));
    }
  });
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const port=+process.env.PORT||8080;
  createApp({store:fileStore(process.env.DATA_DIR||path.join(root,'.data')),speed:+process.env.SIM_SPEED||1})
    .listen(port,'0.0.0.0',()=>console.log(`aquarium on http://localhost:${port}`));
}
