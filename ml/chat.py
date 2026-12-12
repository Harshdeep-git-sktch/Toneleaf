"""Small, supervised intent classifier for questions about a feedback dataset."""
import json
from pathlib import Path
import re
import unicodedata
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

# Original examples, separated by intent. Train locally without an external chat API.
intents = {
    "summary": ["summarize this feedback", "give overview", "show the overall sentiment", "summarise the comments", "how many messages are there", "tell me about my results", "what do customers think", "what is the distribution", "overall how are we doing", "breakdown by sentiment", "sab feedback ka summary batao", "result kya hai", "सारांश बताओ", "कुल कितने संदेश हैं"],
    "negative": ["what are the top complaints", "what went wrong", "negative comments", "tell me complaints", "show problems and issues", "what do people dislike", "how many negative reviews", "find unhappy users", "bad feedback", "worst feedback", "negative kitne hain", "sabse badi dikkat", "log kya shikayat karte hain", "शिकायत", "क्या खराब है", "नकारात्मक संदेश"],
    "positive": ["positive comments", "what did people like", "what do customers love", "praise", "happy users", "what worked well", "good reviews", "strengths", "show positive feedback", "how many positive", "kitne positive hain", "kya accha hai", "तारीफ", "क्या अच्छा लगा", "सकारात्मक संदेश"],
    "neutral": ["show neutral messages", "neutral feedback", "how many are neutral", "questions", "what do people ask", "factual comments", "neutral kitne", "सवाल दिखाओ", "तटस्थ संदेश"],
    "uncertain": ["low confidence", "which predictions are uncertain", "what should we review manually", "least confident results", "which labels are doubtful", "find mistakes", "weakest predictions", "confidence kam hai", "कम भरोसे वाले"],
    "improve": ["give suggestions", "suggest improvements", "how can we improve", "what actions should we take", "what should I fix first", "recommendations for customer service", "next steps", "what needs to change", "kya sudhar kare", "kaise improve karein", "सलाह दो", "क्या सुधार करें"],
    "explain": ["why this prediction", "explain the latest result", "why is this negative", "explain my last message", "what words influenced this prediction", "why is it positive", "explain score", "aisa kyun", "कारण बताओ", "ऐसा क्यों"],
    "model": ["how does the model work", "accuracy", "what model is this", "training data", "how does classification work", "what is tf idf", "model limitations", "how accurate is this", "model kaise kaam karta hai", "मॉडल की सटीकता"],
    "language": ["what languages are there", "hindi and english breakdown", "how many hinglish messages", "language counts", "which language is most common", "kitni bhasha", "कौन सी भाषा"],
    "help": ["hello", "hey", "hi", "help", "what can you do", "who are you", "namaste", "नमस्ते", "मदद"],
}

def tokenize(text):
    return ' '.join(re.findall(r'[a-z]+|[\u0900-\u0963\u0970-\u097f]+',unicodedata.normalize("NFC",text.lower())))

def build():
    pairs=[(tokenize(text),label) for label,examples in intents.items() for text in examples]
    texts,classes=zip(*pairs)
    vectorizer=TfidfVectorizer(lowercase=False,token_pattern=r"[^ ]+",ngram_range=(1,2),sublinear_tf=True)
    X=vectorizer.fit_transform(texts)
    model=LogisticRegression(class_weight='balanced',C=12).fit(X,classes)
    import numpy as np
    weights=np.column_stack([vectorizer.idf_,model.coef_.T]).round(8).tolist()
    result={'labels':model.classes_.tolist(),'bias':model.intercept_.tolist(),
            'terms':dict(zip(vectorizer.get_feature_names_out(),weights)),'examples':len(pairs)}
    (Path(__file__).resolve().parents[1]/'public'/'assistant.json').write_text(
        json.dumps(result,separators=(',',':'),ensure_ascii=False), encoding='utf-8')
    print('Trained on',len(pairs),'example questions across',len(intents),'topics')

if __name__=='__main__':build()
