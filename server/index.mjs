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

/* Transport-independent core: ({method,path,query,headers,body}) -> {status,json}. Used by the local http server and the Lambda. */
export function createHandler({store,speed=1,now=Date.now,auth=createAuth(store)}){
  const game=createGame(store,{speed,now});

  const parse=raw=>{
    if(!raw)return {};
    if(raw.length>10_000)throw new HttpError(413,'Body too large');
    try{return JSON.parse(raw)}catch{throw new HttpError(400,'Bad JSON')}
  };
  const me=async ctx=>{
    const m=/^Bearer ([\w.-]+)$/.exec(ctx.headers.authorization||'');
    return m?auth.whoami(m[1]):null;
  };
  const needUser=async ctx=>{const u=await me(ctx);if(!u)throw new HttpError(401,'Sign in first.');return u};
  const creds=ctx=>{const b=parse(ctx.body);return [b.email,b.password]};

  const api={
    'GET /api/state':()=>game.state(),
    'GET /api/leaderboard':async ctx=>{
      const kind=ctx.query.get('kind')==='random'?'random':'user';
      return game.leaderboard(kind,(await me(ctx))?.sub);
    },
    'GET /api/me':async ctx=>(await me(ctx))||null,
    'POST /api/signup':ctx=>auth.signUp(...creds(ctx)),
    'POST /api/signin':ctx=>auth.signIn(...creds(ctx)),
    'POST /api/username':async ctx=>{const u=await needUser(ctx);return auth.setUsername(u.sub,parse(ctx.body).username)},
    'POST /api/creatures':async ctx=>{
      const u=await needUser(ctx);
      if(!u.username)throw new HttpError(403,'Choose a username first.');
      return game.submit(u.sub,u.username,parse(ctx.body).design);
    }
  };

  /* returns null for non-API routes so the caller can serve static files */
  return async ctx=>{
    const h=api[`${ctx.method} ${ctx.path}`];
    if(!h)return ctx.path.startsWith('/api/')||ctx.method!=='GET'?{status:404,json:{error:'Not found'}}:null;
    try{return {status:200,json:await h(ctx)}}
    catch(e){
      const status=e instanceof HttpError||e instanceof AuthError?e.status:e instanceof DesignError?400:500;
      if(status===500)console.error(e);
      return {status,json:{error:status===500?'Server error':e.message}};
    }
  };
}

export function createApp({store,speed=1,now=Date.now}){
  const handle=createHandler({store,speed,now});

  const body=req=>new Promise((res,rej)=>{
    let n=0;const parts=[];
    req.on('data',c=>{n+=c.length;if(n>10_000){rej(new HttpError(413,'Body too large'));req.destroy()}else parts.push(c)});
    req.on('end',()=>res(Buffer.concat(parts).toString()));
  });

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
    let out;
    try{out=await handle({method:req.method,path:url.pathname,query:url.searchParams,headers:req.headers,body:await body(req)})}
    catch(e){out={status:e.status||500,json:{error:e.message}}}
    if(!out)return serveStatic(url,res);
    res.writeHead(out.status,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify(out.json));
  });
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const port=+process.env.PORT||8080;
  createApp({store:fileStore(process.env.DATA_DIR||path.join(root,'.data')),speed:+process.env.SIM_SPEED||1})
    .listen(port,'0.0.0.0',()=>console.log(`aquarium on http://localhost:${port}`));
}
