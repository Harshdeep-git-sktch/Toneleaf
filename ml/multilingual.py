"""Fit the second language model. English uses the original separate model in train.py."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import unicodedata
import urllib.request

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import confusion_matrix
from sklearn.model_selection import train_test_split
from train import OUT, ROOT, candidates, scores, SEED

BASE = "https://raw.githubusercontent.com/Udrasht/Hindi-Sentiment-Analysis-Corpus-from-Amazon-Reviews/c49ac49a51e6b5f8de867ecc9c03a6c3a9b008ab/data/"
URLS = {
    "hindi-train.xlsx": BASE+"train.xlsx",
    "hindi-test.xlsx": BASE+"test.xlsx",
    "hinglish.csv": "https://huggingface.co/datasets/shae2977/hinglish-youtube-sentiments-dataset/resolve/84abda5e30d082a66c251fc46513cb89ce866cbb/yt_hinglish_comments_dataset.csv",
}
# Align common roman spellings and review words with their Hindi equivalents.
# These aliases are input features. No mapping contains a class or probability.
GROUPS = {
 'अच्छा': 'अच्छे अच्छी acha achha achi accha acchi achhe acche achche achchi achchha achcha achaa achhaaa badhiya badiya bdhiya बढ़िया good nice',
 'बहुत': 'bahut bohot bhot boht bhut baut very', 'खराब': 'kharab khraab ghatiya bad poor awful horrible terrible घटिया खराबी bakwas bakwaas बकवास bekar बेकार वाहियात',
 'बेहतरीन': 'behtareen best shandar shaandaar शानदार lajawab zabardast amazing great superb excellent fantastic awesome मस्त mast bhtachha लाजवाब',
 'खुश': 'khush khus happy', 'पसंद': 'pasand psnd पसंद पसंदीदा loved love liked pyar pyaar प्यार',
 'निराश': 'nirash niraash disappointed निराशाजनक disappointing', 'धन्यवाद': 'dhanyawad dhanyavad thanks thankyou shukriya शुक्रिया',
 'दुखी': 'dukhi sad', 'पैसे': 'पैसा paise paisa money', 'बर्बाद': 'waste barbad barbaad बर्बादी',
 'नहीं': 'nahi nahin nhi ni nai nh nahiin nahii ना नही not', 'है': 'हैं ha hai h hain hey hainn',
 'ये': 'यह yeh ye', 'वह': 'vo woh', 'हुआ': 'hua huya हुआ हुई हुईं hui', 'था': 'tha thi थे थी',
 'मुझे': 'mujhe mujhey muje', 'मेरा': 'mera meri mere मेरे मेरी', 'इस': 'isey iss इसे ise',
 'सेवा': 'service seva sewa सर्विस', 'ग्राहक': 'customer grahak', 'उत्पाद': 'product प्रोडक्ट samaan saman सामान',
 'कीमत': 'price keemat kimat', 'गुणवत्ता': 'quality क्वालिटी', 'खाना': 'khana khaana food', 'मदद': 'madad helpful help मददगार',
 'समय': 'samay time waqt', 'जल्दी': 'jaldi quick fast तेज', 'देर': 'late deri der देरी', 'धीमा': 'slow dheema धीमी',
 'मिला': 'mila मिली mili mile मिले received', 'आया': 'aaya aya aayi आई आया', 'ऑर्डर': 'order आर्डर',
 'डिलीवरी': 'delivery डिलिवरी', 'कब': 'kab kb when', 'कहाँ': 'kahan kaha कहां where kidhar',
 'कैसे': 'kaise kese how', 'क्या': 'kya kyaa ky what', 'क्यों': 'kyu kyun kyon क्यों why',
 'काम': 'kaam kam work works working', 'कर': 'kar kr', 'करता': 'karta krta kerti karti करती',
 'बिल्कुल': 'bilkul बिल्कुल बिलकुल', 'ठीक': 'thik theek ok okay average ठीकठाक साधारण', 'बस': 'bas',
 'रहा': 'rha raha rahi रही', 'भी': 'bhi bi', 'पर': 'par pr', 'और': 'aur orr', 'कोई': 'koi', 'से': 'se',
 'लगता': 'lagta लगती', 'लगा': 'laga lagi लगी', 'सबसे': 'sabse', 'वाह': 'waah wah wow', 'खरीदना': 'kharidna buy',
 'फोन': 'phone फ़ोन', 'ऐप': 'app एप', 'बंद': 'band बंद', 'समस्या': 'problem issue dikkat dikkt दिक्कत', 'फिर': 'phir fir',
 'वापस': 'wapas vaapas return refund', 'आज': 'aaj today', 'कल': 'kal tomorrow', 'आप': 'aap ap',
}
ALIASES = {unicodedata.normalize("NFC",w):k for k, words in GROUPS.items() for w in words.split()}
ROMAN = """acha accha achha achchi achi acchi achche achhe achcha achaa acche badiya badhiya bdhiya bahut bohot bhot boht bhut bht baut kharab kharaab khrab khraab bekar ghatiya bakwas bakwaas shandar shaandaar lajawab zabardast mast khush pasand psnd mujhe muje mera mere meri mera pyar pyaar nirash niraash dhanyavad dhanyawad shukriya paise paisa barbaad barbad nahi nahin nhi nai nh nahii hai hain yeh kya kyaa kaise kese kab kahan kyun kyon kyu hua huya hui tha thi seva sewa grahak samaan keemat kimat khana madad jaldi dheema milega mila mili aaya aayi lagega lagta laga lagi bilkul thik theek kaam karta karti raha rahi rha bhi aur koi sabse waah wah kharidna dikkat wapas aaj kal aap iski iska mujko bahot ekdum""".split()
for word in ['kharaab','khrab']: ALIASES[word]='खराब'
for word in ['bahot','bht']: ALIASES[word]='बहुत'


def normalize(text):
    text = unicodedata.normalize("NFC", str(text).lower())
    text = re.sub(r"https?://\S+|www\.\S+|@[a-z0-9_]+", " ", text)
    tokens = re.findall(r"[a-z]+|[\u0900-\u0963\u0970-\u097f]+|\?+", text)
    words = [ALIASES.get(t, 'questionmark' if t.startswith('?') else t) for t in tokens]
    # Hindi negation typically follows the adjective. Also cover "nahi pasand".
    for i, w in enumerate(words):
        if w != 'नहीं': continue
        for j in [i-1,i+1]:
            if 0 <= j < len(words) and words[j] in ['अच्छा','खराब','पसंद','खुश','बेहतरीन','ठीक','निराश']:
                words[j] = 'neg_'+words[j]
                break
    if any(w in {'कब','कहाँ','कैसे','क्या','क्यों'} for w in words) and 'questionmark' not in words:
        words.append('questionmark')
    return ' '.join(words)


def load(folder):
    folder.mkdir(parents=True, exist_ok=True)
    hashes = {}
    for name,url in URLS.items():
        path = folder/name
        if not path.exists():
            urllib.request.urlretrieve(url,path)
        hashes[name]=hashlib.sha256(path.read_bytes()).hexdigest()
    parts = []
    for split in ['train','test']:
        d = pd.read_excel(folder/('hindi-'+split+'.xlsx'))
        parts.append(pd.DataFrame({'text':d.title_hindi+' '+d.content_hindi,'label':d.labels.str.lower(),
                                   'lang':'Hindi','split':split}))
    d=pd.read_csv(folder/'hinglish.csv')
    parts.append(pd.DataFrame({'text':d.comment,'label':d.sentiment.str.lower(),'lang':'Hinglish','split':'mixed'}))
    df=pd.concat(parts, ignore_index=True).dropna()
    df['clean']=df.text.map(normalize)
    df=df[df.clean.str.replace("questionmark","",regex=False).str.strip().str.len()>0]
    df=df[df.groupby('clean').label.transform('nunique')==1].drop_duplicates('clean')
    return df,hashes


def vectorizer():
    return TfidfVectorizer(lowercase=False,token_pattern=r'[^ ]+',ngram_range=(1,2),
                           sublinear_tf=True,min_df=2,norm='l2')


def train(folder):
    df,hashes=load(folder)
    h=df[df.lang=='Hinglish']
    dev_h,test_h=train_test_split(h,test_size=.2,random_state=SEED,stratify=h.label)
    dev=pd.concat([df[df.split=='train'],dev_h])
    test=pd.concat([df[df.split=='test'],test_h])
    train_df,val=train_test_split(dev,test_size=.2,random_state=SEED,stratify=dev.lang+dev.label)
    assert set(dev.clean).isdisjoint(test.clean)
    vec=vectorizer()
    x=vec.fit_transform(train_df.clean)
    comparison={}
    for name, candidate in candidates().items():
        candidate.fit(x,train_df.label)
        comparison[name]=scores(val.label,candidate.predict(vec.transform(val.clean)))
    winner=max(comparison,key=lambda k:comparison[k]['macroF1'])
    vec=vectorizer()
    clf=candidates()[winner].fit(vec.fit_transform(dev.clean),dev.label)
    metrics={}
    for lang,subset in test.groupby('lang'):
        matrix=vec.transform(subset.clean)
        predictions=clf.predict(matrix)
        metrics[lang]={**scores(subset.label,predictions),'total':len(subset),
                       'correct':int((predictions==subset.label).sum()),
                       'zero':int((matrix.getnnz(axis=1)==0).sum()),
                       'matrix':confusion_matrix(subset.label,predictions,labels=['positive','neutral','negative']).tolist()}
    if hasattr(clf,'coef_'):
        weights,bias=clf.coef_,clf.intercept_
    else:
        weights,bias=clf.feature_log_prob_,clf.class_log_prior_
    payload={'name':winner,'labels':clf.classes_.tolist(),'bias':bias.tolist(),
             'aliases':ALIASES,'roman':ROMAN,'terms':dict(zip(vec.get_feature_names_out(),
                 np.column_stack([vec.idf_,weights.T]).round(8).tolist()))}
    report={'sourceHashes':hashes,'clean':len(df),'training':len(train_df),'validation':len(val),
            'models':comparison,'winner':winner,'test':metrics}
    (OUT/'indic.json').write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    (OUT/'indic-report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    samples=pd.read_csv(OUT/'multilingual.csv')
    checks=[]
    for text in samples.feedback:
        terms=normalize(text)
        checks.append(dict(text=text,clean=terms,probabilities=clf.predict_proba(vec.transform([terms]))[0].tolist()))
    (ROOT/'tests'/'indic-reference.json').write_text(json.dumps(checks,indent=2,ensure_ascii=False),encoding='utf-8')
    print(json.dumps(report,indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--data-dir',type=Path,default=ROOT/'raw')
    train(p.parse_args().data_dir)
