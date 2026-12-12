const enc=new TextEncoder();
const hex = bytes => Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
export const randomSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)));
export async function derive(username,password,salt) {
  const input=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({
    name:'PBKDF2',salt:enc.encode('toneleaf.v1/'+username+'/'+salt),hash:'SHA-512',iterations:600000
  },input,512));
  const key=await crypto.subtle.importKey('raw',bits.slice(32),'AES-GCM',false,['encrypt','decrypt']);
  const proof=hex(bits.slice(0,32));
  bits.fill(0);
  return {username,key,proof};
}
export async function seal(data,account){
  const json=JSON.stringify(data);
  const bytes=await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(account.username)},account.key,bytes));
  const binary=new Uint8Array(ciphertext.length+12);
  binary.set(iv);binary.set(ciphertext,12);
  let s='';
  for(let i=0;i<binary.length;i+=8192)s+=String.fromCharCode(...binary.subarray(i,i+8192));
  return btoa(s);
}
export async function unseal(payload,account){
  const all=Uint8Array.from(atob(payload),s=>s.charCodeAt(0));
  const encrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv:all.slice(0,12),additionalData:enc.encode(account.username)},account.key,all.slice(12));
  const stream=new Blob([encrypted]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader=stream.getReader(),decoder=new TextDecoder();
  let text='',size=0;
  for(;;) {
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>16000000){await reader.cancel();throw new Error('Saved analysis is too large.');}
    text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
}
