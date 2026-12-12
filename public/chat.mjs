import {scoreFeatures, sentiments, titleCase} from './engine.mjs';
const topics = [
  ['delivery and packaging',/deliver|shipping|package|arriv|late|de[r]i|डिलीवरी|देर|सामान|पैकेज/iu,'Check promised delivery dates and inspect packaging before dispatch.'],
  ['refunds and payments',/refun|billed|payment|charge|पैसे|वापस|paise|wapas/iu,'Review pending transactions and send customers a clear refund timeline.'],
  ['support',/staff|help|support|service|जवाब|मदद|सेवा|seva/iu,'Review response times and give unresolved requests a clear owner.'],
  ['technical issues',/app\b|crash|sign in|login|bug|error|slow|काम नहीं|ऐप|धीम/iu,'Reproduce the issue on the affected device and verify the fix with users.'],
  ['quality',/quality|product|defect|broken|damaged|गुणवत्ता|उत्पाद|खराब|kharab/iu,'Group the complaints by product and check the most common defects.']
];
export function classify(question,model){
  const words=question.normalize('NFC').toLowerCase().replace(/\b(positive|negative|neutral)s\b/g,'$1').match(/[a-z]+|[\u0900-\u0963\u0970-\u097f]+/g)||[];
  if(!words.some(w=>Object.hasOwn(model.terms,w)&&!['tell','me','which','how','many','what','the','are','ka','kya','hai','about','i','that','do','can','feedback','of','is','we','this'].includes(w)))return 'help';
  const score=scoreFeatures(words,model,question,'English');
  return score.confidence>=.23 ? score.label : 'help';
}
const sample = r => '“'+r.text.slice(0,120)+(r.text.length>120?'…':'')+'”';
const pct = n => (n*100).toFixed(1)+'%';
export function answer(question,rows,model,metrics) {
  const intent=classify(question,model);
  const total=rows.length;
  if(intent==='help')return 'I can summarize the selected feedback, find complaints and praise, explain a prediction, or suggest improvements. Try “What went wrong?” or “Show low confidence results”.';
  if(intent==='model')return 'Toneleaf uses TF-IDF and Logistic Regression. Held-out accuracy was '+metrics+'. These are dataset scores. They won’t tell you whether a specific prediction is correct.';
  if(!total)return 'There are no messages here yet. Analyze a message or load a CSV first.';
  const chosen=label=>rows.filter(r=>r.label===label);
  if(intent==='language')return ['English','Hindi','Hinglish'].map(lang=>lang+' · '+rows.filter(r=>r.lang===lang).length).join('\n')+'\nThese are the language settings used to score the messages.';
  if(intent==='summary')return 'Across '+total+' messages, the model predicted\n'+sentiments.map(s=>titleCase(s)+' · '+chosen(s).length+' ('+pct(chosen(s).length/total)+')').join('\n');
  if(intent==='explain'){
    const r=rows[0];
    return 'For '+sample(r)+', the model chose '+r.label+' ('+pct(r.confidence)+'). '+(r.cues.length?'These features favored that label over '+r.runner+' — '+r.cues.join(', ')+'.':'The model combined several weak clues.')+' Open the row for all three scores.';
  }
  if(intent==='uncertain'){
    const ranked=[...rows].sort((a,b)=>a.confidence-b.confidence);
    return ranked.filter(r=>r.confidence<.6).length+' of '+total+' scores are below 60%. The lowest scores are\n'+ranked.slice(0,3).map(r=>pct(r.confidence)+' · '+r.label+' '+sample(r)).join('\n')+'\nReview these manually. Confidence can be misleading.';
  }
  const label=intent==='improve'?'negative':intent;
  const subset=chosen(label);
  if(!subset.length)return 'None of the '+total+' messages were classified as '+label+'. Try another sentiment or check the low-confidence results.';
  const themes=topics.map(([name,regex,advice])=>({name,advice,count:subset.filter(r=>regex.test(r.text)).length}))
    .filter(t=>t.count>0).sort((a,b)=>b.count-a.count);
  if(intent==='improve'){
    if(!themes.length)return 'Review the '+subset.length+' negative messages by hand to group them by issue. Start with '+sample(subset[0]);
    return 'Based on '+subset.length+' negative prediction'+(subset.length===1?'':'s')+', start here.\n'+themes.slice(0,2).map(t=>titleCase(t.name)+' ('+t.count+') · '+t.advice).join('\n')+'\nTopics use keyword matches and can overlap.';
  }
  return subset.length+' of '+total+' messages ('+pct(subset.length/total)+') were labeled '+label+'.'+
    (themes.length?'\nTopic matches · '+themes.slice(0,3).map(t=>t.name+' ('+t.count+')').join(', ')+'.':'')+
    '\n'+subset.slice(0,2).map(sample).join('\n');
}

export function chatUI(current){
  const $=id=>document.getElementById(id);
  let model, metrics;
  const post=(text,mine=false)=>{
    const p=document.createElement('p');
    p.textContent=text;
    p.className=mine?'mine':'bot';
    $('dialogue').append(p);
    $('dialogue').scrollTop=$('dialogue').scrollHeight;
  };
  function reset(){
    $('chatSource').textContent=current().name+' · '+current().rows.length+' messages';
    $('question').value='';
    $('dialogue').replaceChildren();
    post('Ask me about this full dataset. I can highlight recurring topics, show examples or explain the first prediction. Table filters do not change my answers.');
  }
  function close(){
    $('assistant').hidden=true;
    $('ask').hidden=false;
    $('ask').setAttribute('aria-expanded','false');
  }
  $('ask').onclick=()=>{
    $('assistant').hidden=false;
    $('ask').hidden=true;
    $('ask').setAttribute('aria-expanded','true');
    $('question').focus();
  };
  $('chatClose').onclick=close;
  $('assistant').onkeydown=e=>{if(e.key==='Escape')close();};
  $('chatForm').onsubmit=e=>{
    e.preventDefault();
    const q=$('question').value.trim();
    if(!q)return;
    post(q,true); $('question').value='';
    post(model?answer(q,current().rows,model,metrics):'The models are loading. Try again in a moment.');
  };
  $('prompts').querySelectorAll('button').forEach(b=>b.onclick=()=>{
    $('question').value=b.textContent;$('chatForm').requestSubmit();
  });
  return {reset, init:(m,acc)=>{model=m;metrics=acc;reset();}};
}
