/* Lambda Function URL entry (payload v2). CloudFront serves web/, so only /api/* arrives here. */
import {createHandler} from './index.mjs';
import {dynamoStore} from './store.mjs';
import {createCognitoAuth} from './cognito.mjs';

const {TABLE_NAME,USER_POOL_ID,USER_CLIENT_ID,AWS_REGION}=process.env;
let handle; // built once per container
const boot=async()=>{
  const store=await dynamoStore(TABLE_NAME);
  const auth=await createCognitoAuth(store,{region:AWS_REGION,poolId:USER_POOL_ID,clientId:USER_CLIENT_ID});
  return createHandler({store,auth});
};

export async function handler(event){
  handle??=boot().catch(e=>{handle=undefined;throw e});
  const out=await (await handle)({
    method:event.requestContext.http.method,
    path:event.rawPath,
    query:new URLSearchParams(event.rawQueryString||''),
    headers:event.headers||{},
    body:event.isBase64Encoded?Buffer.from(event.body,'base64').toString():event.body
  });
  return {statusCode:out?.status??404,headers:{'content-type':'application/json','cache-control':'no-store'},body:JSON.stringify(out?.json??{error:'Not found'})};
}
