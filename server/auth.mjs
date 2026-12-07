/* Local stand-in for Cognito. Same shape the real thing gives us: an opaque bearer token that maps to a
   stable `sub`, and a username chosen after first login. Swap for JWT verification when deploying. */
import crypto from 'node:crypto';
import {update} from './store.mjs';

const init=()=>({accounts:{},names:{},sessions:{}}); // accounts: email -> {sub,salt,hash}; names: sub -> username
const hash=(pw,salt)=>crypto.scryptSync(pw,salt,32).toString('hex');
export class AuthError extends Error{constructor(msg,status=400){super(msg);this.status=status}}

export function createAuth(store){
  const doc=async()=>(await store.get('users'))?.value??init();
  const session=(d,sub)=>{const token=crypto.randomBytes(24).toString('hex');d.sessions[token]=sub;return {token,sub,username:d.names[sub]??null}};
  return {
    async signUp(email,password){
      email=String(email??'').trim().toLowerCase();password=String(password??'');
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw new AuthError('Enter a valid email address.');
      if(password.length<8)throw new AuthError('Password must be at least 8 characters.');
      return update(store,'users',init,d=>{
        if(d.accounts[email])throw new AuthError('An account with that email already exists.',409);
        const sub='sub-'+crypto.randomBytes(6).toString('hex'),salt=crypto.randomBytes(16).toString('hex');
        d.accounts[email]={sub,salt,hash:hash(password,salt)};
        return session(d,sub);
      });
    },
    async signIn(email,password){
      email=String(email??'').trim().toLowerCase();password=String(password??'');
      return update(store,'users',init,d=>{
        const a=d.accounts[email];
        if(!a||!crypto.timingSafeEqual(Buffer.from(hash(password,a.salt),'hex'),Buffer.from(a.hash,'hex')))throw new AuthError('Wrong email or password.',401);
        return session(d,a.sub);
      });
    },
    async whoami(token){
      const d=await doc(),sub=d.sessions[token];
      return sub?{sub,username:d.names[sub]??null}:null;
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
