/* Cognito-backed auth, same interface as auth.mjs. Cognito owns credentials; the usernames live in the store
   (`users` doc). Tokens are Cognito ID tokens, verified locally against the pool's JWKS. */
import crypto from 'node:crypto';
import {update} from './store.mjs';
import {AuthError} from './auth.mjs';

const init=()=>({names:{}});
const b64=s=>Buffer.from(s,'base64url');

export async function createCognitoAuth(store,{region,poolId,clientId,fetchJson=u=>fetch(u).then(r=>r.json()),sdk}){
  const {CognitoIdentityProviderClient,AdminCreateUserCommand,AdminSetUserPasswordCommand,InitiateAuthCommand}=
    sdk??await import('@aws-sdk/client-cognito-identity-provider'); // sdk: injectable for tests; the real one is bundled in the Lambda runtime
  const idp=new CognitoIdentityProviderClient({region});
  const iss=`https://cognito-idp.${region}.amazonaws.com/${poolId}`;
  let keys; // kid -> KeyObject, loaded once per container
  const key=async kid=>{
    keys??=Object.fromEntries((await fetchJson(iss+'/.well-known/jwks.json')).keys.map(k=>[k.kid,crypto.createPublicKey({key:k,format:'jwk'})]));
    return keys[kid];
  };
  const names=async()=>(await store.get('users'))?.value.names??{};
  const profile=async sub=>({sub,username:(await names())[sub]??null});

  async function verify(token){
    const [h,p,sig]=token.split('.');
    if(!sig)return null;
    try{
      const head=JSON.parse(b64(h)),claims=JSON.parse(b64(p)),k=await key(head.kid);
      if(head.alg!=='RS256'||!k||!crypto.verify('RSA-SHA256',Buffer.from(`${h}.${p}`),k,b64(sig)))return null;
      if(claims.iss!==iss||claims.aud!==clientId||claims.token_use!=='id'||claims.exp*1000<Date.now())return null;
      return claims;
    }catch{return null}
  }
  const signIn=async(email,password)=>{
    try{
      const r=await idp.send(new InitiateAuthCommand({AuthFlow:'USER_PASSWORD_AUTH',ClientId:clientId,AuthParameters:{USERNAME:email,PASSWORD:password}}));
      const token=r.AuthenticationResult.IdToken,{sub}=await verify(token);
      return {token,...await profile(sub)};
    }catch(e){
      if(e.name==='NotAuthorizedException'||e.name==='UserNotFoundException')throw new AuthError('Wrong email or password.',401);
      throw e;
    }
  };

  return {
    async signUp(email,password){
      email=String(email??'').trim().toLowerCase();password=String(password??'');
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw new AuthError('Enter a valid email address.');
      if(password.length<8)throw new AuthError('Password must be at least 8 characters.');
      try{
        // shortcut: email is not verified (no confirmation code); add a verify step if emails ever matter
        await idp.send(new AdminCreateUserCommand({UserPoolId:poolId,Username:email,MessageAction:'SUPPRESS',UserAttributes:[{Name:'email',Value:email},{Name:'email_verified',Value:'true'}]}));
        await idp.send(new AdminSetUserPasswordCommand({UserPoolId:poolId,Username:email,Password:password,Permanent:true}));
      }catch(e){
        if(e.name==='UsernameExistsException')throw new AuthError('An account with that email already exists.',409);
        if(e.name==='InvalidPasswordException')throw new AuthError(e.message);
        throw e;
      }
      return signIn(email,password);
    },
    signIn:(email,password)=>signIn(String(email??'').trim().toLowerCase(),String(password??'')),
    async whoami(token){
      const c=await verify(token);
      return c&&profile(c.sub);
    },
    async setUsername(sub,name){
      name=String(name??'').trim();
      if(!/^\w{3,16}$/.test(name))throw new AuthError('Use 3-16 letters, numbers or underscores.');
      return update(store,'users',init,d=>{
        if(d.names[sub])throw new AuthError('Username already set.',409);
        if(Object.values(d.names).some(n=>n.toLowerCase()===name.toLowerCase()))throw new AuthError('That username is taken. Try another.',409);
        d.names[sub]=name;return {sub,username:name};
      });
    }
  };
}
