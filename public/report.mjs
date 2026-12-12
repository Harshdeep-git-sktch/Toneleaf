const pct = value => (value * 100).toFixed(1) + '%';
const fmt = number => number.toLocaleString('en-US');

export function reportHTML(r,ind) {
  const e = r.evaluation;
  const labels = ['Positive', 'Neutral', 'Negative'];
  return `<div class="reportgrid">
    <div class="panel reportcard metricrow">
      <div><span>English classifier</span><h2>${r.winner}</h2></div>
      <div><span>Test accuracy</span><strong style="color:var(--main)">${pct(e.accuracy)}</strong></div>
      <div><span>Test macro F1</span><strong>${pct(e.macroF1)}</strong></div>
      <div><span>Test messages</span><strong>${fmt(r.test)}</strong></div>
    </div>
    <article class="panel reportcard">
      <h2>Three languages, two classifiers</h2>
      <p>Auto-detect checks for Devanagari and common Roman Hindi words. You can override it for a message or an entire file. Mixed CSVs are checked row by row.</p>
      <table aria-label="Accuracy by language"><thead><tr><th>Language</th><th>Correct</th><th>Accuracy</th><th>Macro F1</th></tr></thead>
      <tbody>${Object.entries({English:{...e,total:r.test},...ind.test}).map(([name,x])=>`<tr><td>${name}</td><td>${fmt(x.correct)} / ${fmt(x.total)}</td><td>${pct(x.accuracy)}</td><td>${pct(x.macroF1)}</td></tr>`).join('')}</tbody></table>
      <p>Each test used the known language. Auto-detection can make additional mistakes, especially for short messages. Hinglish was hardest. Unusual spellings and slang can change the prediction.</p>
      <p>Try the <a href="./multilingual.csv" download>Hindi and Hinglish CSV</a>. Its 12 demo messages are separate from the evaluation.</p>
    </article>
    <article class="panel reportcard">
      <h2>Hindi and Hinglish training</h2>
      <p>We combined <a href="https://github.com/Udrasht/Hindi-Sentiment-Analysis-Corpus-from-Amazon-Reviews" target="_blank" rel="noopener noreferrer">Hindi Amazon reviews</a> and <a href="https://huggingface.co/datasets/shae2977/hinglish-youtube-sentiments-dataset" target="_blank" rel="noopener noreferrer">Hinglish YouTube comments</a>. Common spellings such as “accha” and “अच्छा” share a feature. The classifier learns the sentiment.</p>
      <p>After cleaning, ${fmt(ind.clean)} examples remained. We trained on ${fmt(ind.training)} and compared on ${fmt(ind.validation)}. The rest were held out.</p>
      <table aria-label="Hindi and Hinglish validation"><thead><tr><th>Model</th><th>Accuracy</th><th>Macro F1</th></tr></thead>
        <tbody>${Object.entries(ind.models).map(([name,m])=>`<tr class="${ind.winner===name?'best':''}"><td>${name}</td><td>${pct(m.accuracy)}</td><td>${pct(m.macroF1)}</td></tr>`).join('')}</tbody>
      </table>
      <p>Logistic Regression scored higher on macro F1. We gave each sentiment equal importance even though Naive Bayes got more total answers right. A shared second model handles both languages.</p>
    </article>
    <article class="panel reportcard">
      <h2>How the English model works</h2>
      <ol>
        <li><strong>Clean the text.</strong> Python and Pandas remove links, account tags, empty messages, duplicates and conflicting labels. The words become lowercase. A phrase like “not good” stays separate from “good”.</li>
        <li><strong>Turn words into numbers.</strong> TF-IDF gives more weight to distinctive words and pairs of words. A common word like “the” usually gets less weight than “terrible”.</li>
        <li><strong>Learn from examples.</strong> The classifier learns which of the ${fmt(r.vocabulary)} words and pairs help it tell the three classes apart. Training gives extra weight to the less frequent classes.</li>
        <li><strong>Score new feedback.</strong> The browser multiplies each feature by its learned weights, adds the class starting scores and converts the totals to three percentages. The largest one wins.</li>
      </ol>
      <p>Open any result to see its three scores and some words that favored the winning class over the next choice.</p>
    </article>
    <article class="panel reportcard">
      <h2>Why this English model won</h2>
      <p>We kept the class proportions similar across three groups. Both models learned from ${fmt(r.train)} training messages and used the same TF-IDF features. We compared them on ${fmt(r.validation)} separate validation messages.</p>
      <table aria-label="Validation results">
        <thead><tr><th>Model</th><th>Accuracy</th><th>Macro F1</th></tr></thead>
        <tbody>${Object.entries(r.models).map(([name,m]) => `<tr class="${name === r.winner ? 'best' : ''}"><td>${name}</td><td>${pct(m.accuracy)}</td><td>${pct(m.macroF1)}</td></tr>`).join('')}</tbody>
      </table>
      <p><strong>Macro F1</strong> averages the F1 scores of the three sentiments equally. F1 rewards a model for both finding the right messages and avoiding false matches. This matters because complaints outnumber other messages.</p>
      <p>${r.winner} had the higher validation macro F1. We trained it again on the combined ${fmt(r.train+r.validation)} examples, then evaluated it on the untouched test set.</p>
    </article>
    <article class="panel reportcard">
      <h2>English test results</h2>
      <p>It correctly classified <strong>${fmt(e.correct)} of ${fmt(r.test)}</strong> test messages. Always guessing “negative” would get ${pct(r.baseline)} right on the same test set.</p>
      <table aria-label="Test results by sentiment">
        <thead><tr><th>Sentiment</th><th>Precision</th><th>Recall</th><th>F1</th></tr></thead>
        <tbody>${e.labels.map((label,i) => { const x=e.report[label]; return `<tr><td>${labels[i]}</td><td>${pct(x.precision)}</td><td>${pct(x.recall)}</td><td>${pct(x['f1-score'])}</td></tr>`; }).join('')}</tbody>
      </table>
      <p><strong>Precision</strong> asks how many predictions of a class were right. <strong>Recall</strong> asks how many real examples of that class the model found.</p>
      <h3>Confusion matrix</h3>
      <p>Rows show the real labels. Columns show the predictions. Green cells are correct.</p>
      <table aria-label="Test confusion matrix, rows actual and columns predicted">
        <thead><tr><th>Actual label</th>${labels.map(label => '<th>'+label+'</th>').join('')}</tr></thead>
        <tbody>${e.matrix.map((row,i) => `<tr><td>${labels[i]}</td>${row.map((n,j) => `<td class="${i===j?'best':''}">${fmt(n)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
      <p>Neutral was the hardest class. The model recognized ${e.matrix[1][1]} of ${e.report.neutral.support} neutral messages and mistook ${e.matrix[1][2]} for complaints.</p>
    </article>
    <article class="panel reportcard">
      <h2>English data and limitations</h2>
      <p>After cleaning ${fmt(r.raw)} public examples, ${fmt(r.clean)} remained. The class counts were ${fmt(r.classCounts.negative)} negative, ${fmt(r.classCounts.positive)} positive and ${fmt(r.classCounts.neutral)} neutral.</p>
      <p><a href="https://www.kaggle.com/datasets/crowdflower/twitter-airline-sentiment" target="_blank" rel="noopener noreferrer">Twitter US Airline Sentiment</a> from CrowdFlower / Figure Eight provides ${fmt(r.sourceCounts.Airline)} airline posts and all neutral labels. <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 4.0</a></p>
      <p><a href="https://doi.org/10.24432/C57604" target="_blank" rel="noopener noreferrer">UCI Sentiment Labelled Sentences</a> by D. Kotzias (2015) adds ${fmt(r.clean-r.sourceCounts.Airline)} positive and negative sentences from Amazon, IMDb and Yelp. <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a></p>
      <ul>
        <li>Most training examples concern airlines. Accuracy may drop for college surveys, other topics or recent slang.</li>
        <li>Sarcasm, mixed opinions and short phrases can be misleading. Neutral is a learned label. A low score alone does not make a message neutral.</li>
        <li>Confidence is a model estimate and can be too high. Review important decisions yourself.</li>
        <li>Test scores include all messages, including ${e.noFeatures} with no learned features. The app skips input without recognized words.</li>
      </ul>
      <p>The 24 sample messages were written for this demo and played no role in training or evaluation.</p>
    </article>
  </div>`;
}
