import {indicClean,language} from './indic.mjs';
// The feature names and weights come directly from ml/train.py.
export const sentiments = ['positive', 'neutral', 'negative'];
export const titleCase = s => s[0].toUpperCase() + s.slice(1);
export const limits = {chars: 2000, rows: 5000, bytes: 2 * 1024 * 1024, columns: 100};

export function clean(text) {
  return text.toLowerCase().replace(/[’‘]/g, "'")
    .replace(/https?:\/\/\S+|www\.\S+|@[a-z0-9_]+|&(?:amp|lt|gt|quot|apos)\x3b/g, ' ')
    .replace(/won't/g, 'will not').replace(/can't/g, 'can not').replace(/n't/g, ' not')
    .replace(/\b(?:cannot|cant|dont|didnt|isnt|wouldnt|couldnt|doesnt|wasnt)\b/g, 'not')
    .replace(/\?+/g, ' questionmark ').replace(/[^a-z]+/g, ' ')
    .replace(/\b(not|never) (?:(?:very|really|so|that|at all) )?([a-z]+)/g, '$1 neg_$2')
    .trim();
}

export function predict(raw, models, mode='Auto') {
  const text = raw.trim();
  if (!text) return {error: 'Empty message'};
  if (text.length > limits.chars) return {error: 'Over 2,000 characters'};
  const lang = models.indic ? language(text,models.indic,mode) : 'English';
  const model = models.indic ? (lang === 'English' ? models.en : models.indic) : models;
  const words = (lang === 'English' ? clean(text) : indicClean(text,model)).split(' ');
  if (!words.some(w => w && w !== 'questionmark' && Object.hasOwn(model.terms, w))) {
    return {error: 'No recognized words'};
  }
  return scoreFeatures(words,model,text,lang);
}

export function scoreFeatures(words,model,text,lang) {
  const frequency = new Map();
  const add = term => {
    if (Object.hasOwn(model.terms, term)) frequency.set(term, (frequency.get(term) || 0) + 1);
  };
  words.forEach((word, i) => {
    add(word);
    if (i) add(words[i - 1] + ' ' + word);
  });

  if (!frequency.size) return {error:'No matching terms'};
  // Recreate scikit-learn's log-scaled, L2-normalized TF-IDF vector.
  let squares = 0;
  const features = [];
  for (const [term, count] of frequency) {
    const [idf, ...weights] = model.terms[term];
    const tfidf = (1 + Math.log(count)) * idf;
    squares += tfidf ** 2;
    features.push({term, tfidf, weights});
  }
  const norm = Math.sqrt(squares);
  const scores = model.bias.slice();
  for (const {tfidf, weights} of features) {
    weights.forEach((weight, i) => { scores[i] += weight * tfidf / norm; });
  }
  // Stable softmax turns the three scores into class probabilities.
  const max = Math.max(...scores);
  const winner = scores.indexOf(max);
  const alternatives = scores.map((s,i) => i === winner ? -Infinity : s);
  const runner = alternatives.indexOf(Math.max(...alternatives));
  const exp = scores.map(s => Math.exp(s - max));
  const total = exp.reduce((a, b) => a + b, 0);
  const probabilities = Object.fromEntries(model.labels.map((label, i) => [label, exp[i] / total]));
  const label = model.labels[winner];
  // Terms with the largest contribution to the gap between the top two scores.
  const cues = features.map(({term, weights, tfidf}) => ({
    term: term.replace(/questionmark/g, '?').replace(/neg_/g, lang==='English'?'not ':'नहीं ').replace(/(not|never) not /g, '$1 '),
    gap: (weights[winner] - weights[runner]) * tfidf / norm
  })).filter(item => item.gap > 0.01).sort((a, b) => b.gap - a.gap);
  return {text, lang, label, confidence: probabilities[label], probabilities,
    cues: [...new Set(cues.map(c => c.term))].slice(0, 4), runner: model.labels[runner]};
}

// Detect a delimiter from the first nonempty record, ignoring quoted punctuation.
function guessSeparator(input) {
  const counts = new Map([[',', 0], [';', 0], ['\t', 0]]);
  let quoted = false;
  for (const c of input.trimStart()) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === '\n') break;
    else if (!quoted && counts.has(c)) counts.set(c, counts.get(c) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

export function parseCSV(source) {
  if (!source.trim()) throw Error('This file is empty. Choose a CSV with feedback.');
  if (source.includes('\0')) throw Error('Save the spreadsheet as a UTF-8 CSV first.');
  const input = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const delimiter = guessSeparator(input);
  const records = [];
  let row = [], field = '', quoted = false, closed = false;
  const finishField = () => {
    row.push(field.trim());
    if (row.length > limits.columns) throw Error('Use a CSV with at most 100 columns.');
    field = ''; closed = false;
  };
  for (let i = 0; i <= input.length; i++) {
    const c = i === input.length ? '\n' : input[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (input[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === delimiter || c === '\n') {
      finishField();
      if (c === '\n') {
        if (row.length > 1 || row[0]) records.push(row);
        row = [];
        if (records.length > limits.rows + 1) throw Error('Split your file into batches of up to 5,000 messages.');
      }
    } else if (closed) {
      if (!/\s/.test(c)) throw Error('Unexpected text after a closing quote. Check the CSV format.');
    } else if (c === '"' && !field.trim()) {
      quoted = true; field = '';
    } else field += c;
  }
  if (quoted) throw Error('A quoted field is missing its closing quote. Check the CSV and try again.');
  if (!records.length) throw Error('No feedback rows found.');
  const aliases = ['feedback','feedback text','comment','comments','review','review text','message','text','content','response','tweet','customer feedback'];
  const normalized = records[0].map(h => h.toLowerCase().replace(/[_-]+/g, ' '));
  const preferred = aliases.find(name => normalized.includes(name));
  const heading = records.length > 1 || !!preferred;
  return {records, heading, column: preferred ? normalized.indexOf(preferred) : 0};
}

export async function readUpload(file) {
  if (!file || !/\.(csv|tsv)$/i.test(file.name)) throw Error('Choose a CSV or TSV file.');
  if (file.size > limits.bytes) throw Error('This file is larger than 2 MB. Split it into smaller CSV files.');
  let text;
  try {
    text = new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer());
  } catch {
    throw Error('Could not read the file. Save it as UTF-8 CSV and try again.');
  }
  return {...parseCSV(text), name: file.name};
}

export function analyzeBatch(csv, model, mode='Auto') {
  const start = Number(csv.heading);
  const rows = [], skipped = [];
  if (csv.records.length <= start) throw Error('No rows below the header. Check the header option or choose another file.');
  if (csv.records.length - start > limits.rows) throw Error('Use up to 5,000 messages per file.');
  const width = csv.records[0].length;
  for (let i = start; i < csv.records.length; i++) {
    const fields = csv.records[i];
    const result = fields.length === width ? predict(fields[csv.column] || '', model, mode) : {error:'Wrong column count'};
    if (result.error) skipped.push({record:i+1, error:result.error});
    else rows.push({...result, record:i+1});
  }
  if (!rows.length) throw Error('No messages could be scored. Select a column with English, Hindi or Hinglish text up to 2,000 characters per row.');
  return {rows, skipped};
}

function escapeCell(value) {
  let s = String(value);
  // Treat untrusted spreadsheet formulas as literal text.
  if (/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

export function makeCSV(rows) {
  const table = [['record', 'feedback', 'sentiment', 'confidence', 'language', ...sentiments.map(s => s + '_probability')]];
  for (const r of rows) table.push([r.record, r.text, r.label, r.confidence.toFixed(6), r.lang,
    ...sentiments.map(s => r.probabilities[s].toFixed(6))]);
  return '\uFEFF' + table.map(row => row.map(escapeCell).join(',')).join('\r\n') + '\r\n';
}
