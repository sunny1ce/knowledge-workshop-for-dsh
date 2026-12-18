import {scrypt as derive,randomBytes,randomUUID,createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {problem,cleanText,transaction} from './database.js';
const scrypt=promisify(derive),publicUser=u=>({id:u.id,login:u.login,name:u.display_name,role:u.role});
const hash=value=>createHash('sha256').update(String(value)).digest('hex');
const password=value=>{if(typeof value!=='string'||value.length<10||value.length>128)throw problem(400,'密码应为10–128个字符。');return value;};
export function createAuth(db,{now=Date.now,sessionMs=7*24*3600000,deriveKey=scrypt}={}){
 const csrf=token=>createHmac('sha256',token).update('campus-csrf-v1').digest('hex');
 const newSession=user=>{const token=randomBytes(32).toString('hex'),at=now();db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(at);db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(hash(token),user.id,at+sessionMs,at);return{user:publicUser(user),token,csrfToken:csrf(token),expiresAt:at+sessionMs};};
 return{
  hash,csrf,
  async register(input){
   if(!input||!['teacher','student'].includes(input.role))throw problem(400,'请选择教师或学生身份。');
   if(typeof input.login!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,47}$/.test(input.login))throw problem(400,'账号使用3–48位字母、数字、点、横线或下划线。');
   const name=cleanText(input.name,'姓名',60),pass=password(input.password),salt=randomBytes(16).toString('hex'),key=await deriveKey(pass,salt,64);
   const user={id:randomUUID(),login:input.login.toLowerCase(),display_name:name,role:input.role};
   try{db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?)').run(user.id,user.login,name,user.role,salt,key.toString('hex'),now());}
   catch(error){if(db.prepare('SELECT id FROM users WHERE login=?').get(user.login))throw problem(409,'该账号已注册，请登录或更换账号。');throw error;}
   return newSession(user);
  },
  async login(input){
   if(typeof input?.login!=='string'||input.login.length>48||typeof input.password!=='string'||input.password.length>128)throw problem(401,'账号或密码不正确。');
   const user=db.prepare('SELECT * FROM users WHERE login=?').get(input.login.toLowerCase()),salt=user?.password_salt||'campus-invalid-account-salt';
   const key=await deriveKey(input.password,salt,64),expected=Buffer.from(user?.password_hash||'0'.repeat(128),'hex');
   if(!timingSafeEqual(key,expected)||!user)throw problem(401,'账号或密码不正确。');
   const current=db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
   if(!current||current.password_hash!==user.password_hash||current.password_salt!==user.password_salt)throw problem(401,'账号或密码已更新，请重新登录。');
   return newSession(current);
  },
  session(token){
   if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return null;
   const record=db.prepare('SELECT u.*,s.token_hash,s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?').get(hash(token),now());
   return record?{user:publicUser(record),sessionHash:record.token_hash,expiresAt:record.expires_at,csrfToken:csrf(token)}:null;
  },
  logout(token){db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash(token));},
  async profile(user,input){
   const record=db.prepare('SELECT * FROM users WHERE id=?').get(user.id);if(!record)throw problem(401,'请重新登录。');const name=cleanText(input.name??record.display_name,'姓名',60);
   if(input.newPassword!==undefined){
    const pass=password(input.newPassword);if(typeof input.currentPassword!=='string'||input.currentPassword.length>128)throw problem(400,'请填写当前密码。');const existing=await deriveKey(input.currentPassword,record.password_salt,64);if(!timingSafeEqual(existing,Buffer.from(record.password_hash,'hex')))throw problem(400,'当前密码不正确。');
    const salt=randomBytes(16).toString('hex'),key=await deriveKey(pass,salt,64);transaction(db,()=>{const changed=db.prepare('UPDATE users SET display_name=?,password_salt=?,password_hash=? WHERE id=? AND password_hash=? AND password_salt=?').run(name,salt,key.toString('hex'),user.id,record.password_hash,record.password_salt);if(!changed.changes)throw problem(409,'密码已由另一项操作更新，请使用当前密码重新操作。');db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);});return{loggedOut:true};
   }
   db.prepare('UPDATE users SET display_name=? WHERE id=?').run(name,user.id);return{user:publicUser({...record,display_name:name}),loggedOut:false};
  }
 };
}
