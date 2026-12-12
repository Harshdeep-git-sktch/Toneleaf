// The public analyzer has no login requirement. Only saved history uses a private account.
// Every operation verifies the account proof and obtains the owner ID from the database.
const encoder = new TextEncoder();
const digest = async value => {
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,'0')).join('');
};
const valid = (s,n) => typeof s === 'string' && s.length === n && /^[a-f0-9]+$/.test(s);
function reply(data, status=200) {
  return Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
async function rateLimit(db,key,limit,now) {
  const slot = Math.floor(now/900000);
  const bucket = await digest('toneleaf.'+slot+'.'+key);
  const r = await db.prepare('INSERT INTO attempts (bucket,expiry,hits) VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits')
    .bind(bucket,(slot+1)*900000).first();
  if (r.hits===1) await db.prepare('DELETE FROM attempts WHERE expiry < ?').bind(now).run();
  return r.hits > limit;
}
const error = (msg,status=400) => reply({error:msg},status);
const wait = () => error('Too many attempts. Please try again in 15 minutes.',429);
export async function vault(request,db) {
  if(!db) return error('History storage is unavailable.',503);
  if(request.method!=='POST' || request.headers.get('x-toneleaf')!=='history-v1' ||
    request.headers.get('content-type')?.split(';')[0]!=='application/json' ||
    request.headers.get('sec-fetch-site')==='cross-site') return error('Use the Toneleaf account form.',403);
  if(Number(request.headers.get('content-length'))>1850000) return error('Try saving a smaller batch.',413);
  try {
    const reader = request.body?.getReader();
    if(!reader) return error('Missing request.');
    const decoder = new TextDecoder();
    let raw='', size=0;
    for(;;) {
      const {value,done} = await reader.read();
      if(done) break;
      size += value.byteLength;
      if(size>1850000){await reader.cancel();return error('Try saving a smaller batch.',413);}
      raw += decoder.decode(value,{stream:true});
    }
    let body;
    try {body=JSON.parse(raw+decoder.decode());} catch {return error('Invalid request.');}
    const {action, username, proof, salt, id, payload, caption}=body||{};
    if(typeof username!=='string' || !/^[a-z0-9_]{3,24}$/.test(username)) return error('Use 3–24 letters, digits or underscores.');
    const client=request.headers.get('cf-connecting-ip') || 'local';
    const now=Date.now();
    if(action==='salt') {
      if(await rateLimit(db,'start:'+client,100,now)) return wait();
      const found=await db.prepare('SELECT salt FROM accounts WHERE username=?').bind(username).first();
      return reply({salt:found?.salt || (await digest('unused:'+username)).slice(0,32)});
    }
    if(!valid(proof,64)) return error('Sign in again.',401);
    const verifier = await digest('history-v1/'+username+'/'+proof);
    if(action==='register') {
      if(!valid(salt,32)) return error('Invalid account data.');
      if(await rateLimit(db,'new:'+client,8,now)) return wait();
      const uid=crypto.randomUUID();
      const result=await db.prepare('INSERT INTO accounts (id,username,salt,verifier,created) VALUES(?,?,?,?,?) ON CONFLICT(username) DO NOTHING')
        .bind(uid,username,salt,verifier,now).run();
      if(!result.meta.changes) return error('That username is in use. Choose another or log in.',409);
      return reply({items:[]},201);
    }
    const account=await db.prepare('SELECT id FROM accounts WHERE username=? AND verifier=?').bind(username,verifier).first();
    if(!account) {
      if(await rateLimit(db,'bad:'+client,20,now)) return wait();
      return error('Username or password is incorrect.',401);
    }
    const owner=account.id;
    if(action==='list') {
      const result=await db.prepare('SELECT id,created,caption FROM reports WHERE owner=? ORDER BY created DESC LIMIT 50').bind(owner).all();
      return reply({items:result.results});
    }
    if(action==='save') {
      if(typeof caption!=='string'||caption.length>1000||!/^[A-Za-z0-9+/=]+$/.test(caption))return error('Invalid report name.');
      if(typeof payload!=='string'||payload.length<48||payload.length>1800000||!/^[A-Za-z0-9+/=]+$/.test(payload))
        return error('Use a smaller batch to save this analysis.',413);
      if(await rateLimit(db,'save:'+owner,60,now)) return wait();
      const rid=crypto.randomUUID();
      const result=await db.prepare('INSERT INTO reports (id,owner,payload,created,caption) SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM reports WHERE owner=?)<50 AND (SELECT coalesce(sum(length(payload)),0) FROM reports WHERE owner=?)+?<=12000000')
        .bind(rid,owner,payload,now,caption,owner,owner,payload.length).run();
      if(!result.meta.changes) return error('History is full. Delete an older report to make room.',409);
      return reply({id:rid,created:now},201);
    }
    if(action==='close') {
      await db.prepare('DELETE FROM accounts WHERE id=?').bind(owner).run();
      return reply({ok:true});
    }
    if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)) return error('Invalid record.');
    if(action==='read') {
      const row=await db.prepare('SELECT payload,created FROM reports WHERE owner=? AND id=?').bind(owner,id).first();
      return row?reply(row):error('Saved analysis not found.',404);
    }
    if(action==='delete') {
      const result=await db.prepare('DELETE FROM reports WHERE owner=? AND id=?').bind(owner,id).run();
      return result.meta.changes ? reply({ok:true}):error('Saved analysis not found.',404);
    }
    return error('Unknown action.');
  } catch {return error('Could not access saved reports. Please try again.',503);}
}
