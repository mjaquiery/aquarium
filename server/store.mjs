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

/* DynamoDB-backed store: one item per key, value as JSON, conditional write on `version`. SDK v3 is bundled in the Lambda runtime. */
export async function dynamoStore(table){
  const {DynamoDBClient,GetItemCommand,PutItemCommand}=await import('@aws-sdk/client-dynamodb');
  const db=new DynamoDBClient({});
  return {
    async get(key){
      const {Item}=await db.send(new GetItemCommand({TableName:table,Key:{pk:{S:key}},ConsistentRead:true}));
      return Item?{value:JSON.parse(Item.value.S),version:+Item.version.N}:null;
    },
    async put(key,value,expected){
      try{
        await db.send(new PutItemCommand({
          TableName:table,Item:{pk:{S:key},version:{N:String(expected+1)},value:{S:JSON.stringify(value)}},
          ConditionExpression:expected?'#v = :e':'attribute_not_exists(pk)',
          ExpressionAttributeNames:expected?{'#v':'version'}:undefined,
          ExpressionAttributeValues:expected?{':e':{N:String(expected)}}:undefined
        }));
      }catch(e){throw e.name==='ConditionalCheckFailedException'?conflict():e}
    }
  };
}
