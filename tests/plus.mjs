import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {derive,seal,unseal,randomSalt} from '../public/crypto.mjs';
import {vault} from '../lib/vault.mjs';
import {database} from '../lib/local.mjs';
import {answer,classify} from '../public/chat.mjs';
import {readUpload,analyzeBatch,predict} from '../public/engine.mjs';
import {indicClean} from '../public/indic.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const json=path=>JSON.parse(read(path));
const indic=json('../public/indic.json');
const models={en:json('../public/model.json'),indic};
const bot=json('../public/assistant.json');
test('Hindi and Hinglish browser probabilities match Python',()=>{
  const messages=json('./indic-reference.json');
  for(const [i,x] of messages.entries()){
    const result=predict(x.text,models);
    assert.equal(result.lang,i<6?'Hindi':'Hinglish');
    assert.equal(indicClean(x.text,indic),x.clean);
    indic.labels.forEach((s,j)=>assert.ok(Math.abs(x.probabilities[j]-result.probabilities[s])<1e-6));
  }
});
test('CSV can switch languages per row and report low-information rows',async()=>{
  const file=new File([read('../public/multilingual.csv')+'Great service!\n123\n'],'mixed.csv');
  const {rows,skipped}=analyzeBatch(await readUpload(file),models);
  assert.equal(rows.length,13);assert.equal(skipped.length,1);
  assert.deepEqual(rows.map(r=>r.label),[...Array(4).fill(['positive','negative','neutral']).flat(),'positive']);
  assert.equal(rows.at(-1).lang,'English');
  assert.equal(predict('the app is good',models,'Hinglish').lang,'Hinglish');
  assert.equal(predict('यह अच्छा नहीं है',models).label,'negative');
});
test('ML intent recognition and answers grounded in the current dataset',()=>{
  const rows=['Great service','Delivery kharab hai','मेरा ऑर्डर कब आएगा?'].map(t=>predict(t,models));
  assert.match(answer('summarize feedback',rows,bot),/Positive · 1/);
  assert.match(answer('top complaints',rows,bot),/Delivery kharab hai/);
  assert.match(answer('suggest improvements',rows,bot),/delivery dates/);
  assert.equal(classify('negative kitne hain',bot),'negative');
  assert.equal(classify('कम भरोसे वाले',bot),'uncertain');
  assert.equal(classify('weather forecast',bot),'help');
});
test('Register, save encrypted data, restart, log in, isolate owners, delete reports and account',async()=>{
  const folder=mkdtempSync(join(tmpdir(),'toneleaf-test-'));
  const file=join(folder,'db.sqlite');
  let db=database(file);
  const call=async(action,auth={},args={})=>{
    const request=new Request('https://app.invalid/api/vault',{method:'POST',
      headers:{'content-type':'application/json','x-toneleaf':'history-v1'},
      body:JSON.stringify({action,username:auth.username,proof:auth.proof,...args})});
    const response=await vault(request,db);
    return {code:response.status,...await response.json()};
  };
  try{
    const random=()=>crypto.randomUUID();
    const pass=random(),aSalt=randomSalt(),bSalt=randomSalt();
    const a=await derive('account_a',pass,aSalt);
    const b=await derive('account_b',random(),bSalt);
    assert.equal((await call('register',a,{salt:aSalt})).code,201);
    assert.equal((await call('register',a,{salt:aSalt})).code,409);
    assert.equal((await call('register',b,{salt:bSalt})).code,201);
    const data={name:'Example',rows:[[1,'बहुत अच्छी सेवा','Hindi','positive',.9]]};
    const payload=await seal(data,a);
    const caption=await seal(data.name,a);
    const saved=await call('save',a,{payload,caption});
    assert.equal(saved.code,201);
    db.close();
    assert.equal(readFileSync(file).includes(Buffer.from(data.rows[0][1])),false);
    db=database(file);
    const {salt}=await call('salt',{username:a.username});
    const restored=await derive(a.username,pass,salt);
    assert.equal((await call('list',restored)).items.length,1);
    assert.equal((await call('list',b)).items.length,0);
    const record=await call('read',restored,{id:saved.id});
    assert.deepEqual(await unseal(record.payload,restored),data);
    await assert.rejects(unseal(record.payload,b));
    assert.equal((await call('list',{username:a.username,proof:b.proof})).code,401);
    for(const action of ['read','delete'])assert.equal((await call(action,b,{id:saved.id})).code,404);
    assert.equal((await call('delete',restored,{id:saved.id})).code,200);
    assert.equal((await call('list',restored)).items.length,0);
    await call('save',a,{payload,caption});
    assert.equal((await call('close',a)).code,200);
    assert.equal((await call('list',a)).code,401);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM reports').bind().first().n,0);
    assert.equal((await call('list',b)).code,200);
  }finally{
    db.close();rmSync(folder,{recursive:true,force:true});
  }
});
