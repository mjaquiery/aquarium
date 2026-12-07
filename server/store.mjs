/* Versioned document store. The memory/file stores are for local dev; a DynamoDB store doing a
   conditional write on `version` implements the same two methods. */
import fs from 'node:fs';
import path from 'node:path';

const conflict=()=>Object.assign(new Error('version conflict'),{code:'CONFLICT'});

export function memoryStore(initial={},onPut=()=>{}){
  const docs=new Map(Object.entries(initial));
  return {
    async get(key){const d=docs.get(key);return d?{value:structuredClone(d.value),version:d.version}:null},
    async put(key,value,expected){
      if((docs.get(key)?.version??0)!==expected)throw conflict();
      const d={value:structuredClone(value),version:expected+1};
      docs.set(key,d);onPut(key,d);
    }
  };
}

export function fileStore(dir){
  fs.mkdirSync(dir,{recursive:true});
  const initial={};
  for(const f of fs.readdirSync(dir))if(f.endsWith('.json'))initial[f.slice(0,-5)]=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
  return memoryStore(initial,(key,d)=>{
    const tmp=path.join(dir,key+'.tmp');
    fs.writeFileSync(tmp,JSON.stringify(d));fs.renameSync(tmp,path.join(dir,key+'.json'));
  });
}

/* read-modify-write with retry on conflict; fn mutates the doc it is given and must be safe to re-run */
export async function update(store,key,init,fn){
  for(;;){
    const cur=await store.get(key);
    const value=cur?cur.value:init();
    const out=await fn(value);
    try{await store.put(key,value,cur?.version??0);return out}
    catch(e){if(e.code!=='CONFLICT')throw e}
  }
}
