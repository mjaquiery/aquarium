import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createCognitoAuth} from '../server/cognito.mjs';
import {memoryStore} from '../server/store.mjs';

const {publicKey,privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const jwks={keys:[{...publicKey.export({format:'jwk'}),kid:'k1'}]};
const poolId='eu-west-2_x',clientId='cid',iss=`https://cognito-idp.eu-west-2.amazonaws.com/${poolId}`;
const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt=(claims,key=privateKey)=>{
  const body=`${enc({alg:'RS256',kid:'k1'})}.${enc({iss,aud:clientId,token_use:'id',exp:Date.now()/1000+60,...claims})}`;
  return `${body}.${crypto.sign('RSA-SHA256',Buffer.from(body),key).toString('base64url')}`;
};

function setup(){
  const users=new Map(),calls=[];
  const cmd=name=>class{constructor(i){this.name=name;this.i=i}};
  const sdk={
    CognitoIdentityProviderClient:class{async send(c){
      calls.push(c.name);
      if(c.name==='AdminCreateUserCommand'){
        if(users.has(c.i.Username))throw Object.assign(new Error('x'),{name:'UsernameExistsException'});
        users.set(c.i.Username,null);
      }
      if(c.name==='AdminSetUserPasswordCommand')users.set(c.i.Username,c.i.Password);
      if(c.name==='InitiateAuthCommand'){
        const {USERNAME,PASSWORD}=c.i.AuthParameters;
        if(users.get(USERNAME)!==PASSWORD)throw Object.assign(new Error('x'),{name:'NotAuthorizedException'});
        return {AuthenticationResult:{IdToken:jwt({sub:'sub-'+USERNAME})}};
      }
    }},
    AdminCreateUserCommand:cmd('AdminCreateUserCommand'),AdminSetUserPasswordCommand:cmd('AdminSetUserPasswordCommand'),InitiateAuthCommand:cmd('InitiateAuthCommand')
  };
  return createCognitoAuth(memoryStore(),{region:'eu-west-2',poolId,clientId,fetchJson:async()=>jwks,sdk});
}

test('signup, signin, username via cognito',async()=>{
  const a=await setup();
  const s=await a.signUp('A@Example.org','hunter2hunter2');
  assert.equal(s.sub,'sub-a@example.org');assert.equal(s.username,null);
  assert.deepEqual(await a.whoami(s.token),{sub:s.sub,username:null});
  await a.setUsername(s.sub,'alice');
  assert.equal((await a.signIn('a@example.org','hunter2hunter2')).username,'alice');
  await assert.rejects(a.signUp('a@example.org','hunter2hunter2'),{status:409});
  await assert.rejects(a.signIn('a@example.org','wrongwrong'),{status:401});
});

test('whoami rejects forged, expired and wrong-audience tokens',async()=>{
  const a=await setup();
  const other=crypto.generateKeyPairSync('rsa',{modulusLength:2048}).privateKey;
  assert.equal(await a.whoami(jwt({sub:'s'},other)),null);
  assert.equal(await a.whoami(jwt({sub:'s',exp:1})),null);
  assert.equal(await a.whoami(jwt({sub:'s',aud:'other'})),null);
  assert.equal(await a.whoami('garbage'),null);
});
