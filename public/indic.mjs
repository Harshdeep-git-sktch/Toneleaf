// Exact companion to ml/multilingual.py. No class labels are assigned by the aliases.
export function indicClean(text,model){
  const tokens=text.normalize('NFC').toLowerCase()
    .replace(/https?:\/\/\S+|www\.\S+|@[a-z0-9_]+/g,' ')
    .match(/[a-z]+|[\u0900-\u0963\u0970-\u097f]+|\?+/g)||[];
  const words=tokens.map(t=>Object.hasOwn(model.aliases,t)?model.aliases[t]:t.startsWith('?')?'questionmark':t);
  words.forEach((word,i)=>{
    if(word!=='नहीं')return;
    for(const j of [i-1,i+1]){
      if(['अच्छा','खराब','पसंद','खुश','बेहतरीन','ठीक','निराश'].includes(words[j])){
        words[j]='neg_'+words[j]; break;
      }
    }
  });
  if(words.some(w=>['कब','कहाँ','कैसे','क्या','क्यों'].includes(w))&&!words.includes('questionmark'))words.push('questionmark');
  return words.join(' ');
}
export function language(text,model,mode='Auto'){
  if(mode!=='Auto')return mode;
  if(/[\u0900-\u097f]/.test(text))return 'Hindi';
  const words=text.toLowerCase().match(/[a-z]+/g)||[];
  if(words.some(w=>model.roman.includes(w))||words.filter(w=>['h','ye','ka','ki','se','ko','ke','kya','ni','hai','rha','hu','pe','bhi','ho','kar','mujko','kr','kb','kha','rhi'].includes(w)).length>=2)return 'Hinglish';
  return 'English';
}
