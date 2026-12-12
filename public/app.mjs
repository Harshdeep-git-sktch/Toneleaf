import {accountUI} from './account.mjs';
import {chatUI} from './chat.mjs';
import {predict, readUpload, analyzeBatch, makeCSV, sentiments, titleCase, limits} from './engine.mjs';
import {icon} from './icons.mjs';
import {reportHTML} from './report.mjs';

const $ = id => document.getElementById(id);
const fmt = n => n.toLocaleString('en-US');
const pct = value => {
  if (value > 0 && value < .0005) return '&lt;0.1%';
  if (value < 1 && value >= .9995) return '&gt;99.9%';
  return (value*100).toFixed(1).replace(/\.0$/, '') + '%';
};
const escapeHTML = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const badge = label => `<span class="badge ${label}">${icon(label)}${titleCase(label)}</span>`;
const track = value => `<span class="track"><span style="width:${value*100}%"></span></span>`;
const activate = (a, b, first) => {
  $(a).setAttribute('aria-pressed', String(first));
  $(b).setAttribute('aria-pressed', String(!first));
};
document.querySelectorAll('i[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon); });

const datasets = {
  sample: {name:'Sample data', rows:[], skipped:[]},
  mixed: {name:'Hindi + Hinglish', rows:[], skipped:[]},
  saved: {name:'Saved report', rows:[], skipped:[]},
  mine: {name:'My messages', rows:[], skipped:[]},
  csv: {name:'Uploaded CSV', rows:[], skipped:[]},
};
let model, upload, visible = [];
const state = {key:'sample', chart:'donut', page:0, pageSize:8, sort:0, open:null};
const current = () => datasets[state.key];

const assistant=chatUI(current);
const account=accountUI({
  current:()=>({...current(),canSave:['mine','csv'].includes(state.key)&&current().rows.length>0}),
  openSaved(data,id){
    if(!model)throw Error('Wait for the model to load.');
    if(!Array.isArray(data.rows)||data.rows.length>5000||typeof data.name!=='string')throw Error('Unsupported saved report.');
    const restored=data.rows.map(([record,text,lang])=>{
      if(!Number.isSafeInteger(record)||typeof text!=='string'||!['English','Hindi','Hinglish'].includes(lang))throw Error('Invalid saved record.');
      return {...predict(text,model,lang),record};
    }).filter(r=>!r.error);
    if(!restored.length)throw Error('No readable messages in this report.');
    datasets.saved={name:data.name,rows:restored,skipped:[],id};
    selectDataset('saved');
    history.pushState(null,'','#analyzer'); route();
    $('results').scrollIntoView({block:'start'});
  },
  clearSaved(id){
    if(datasets.saved.id!==id)return;
    datasets.saved.rows=[]; selectDataset(state.key==='saved'?'sample':state.key);
  }
});
function route() {
  const report = location.hash === '#report';
  $('analyzer').hidden = report;
  $('report').hidden = !report;
  $(report ? 'reportLink' : 'analyzerLink').setAttribute('aria-current', 'page');
  $(report ? 'analyzerLink' : 'reportLink').removeAttribute('aria-current');
  $('pageTitle').textContent = report ? 'Model report' : 'Feedback analyzer';
  $('subtitle').textContent = report ? 'How the classifier learned from feedback and where it makes mistakes.'
    : 'Analyze English, Hindi and Hinglish feedback in a message or CSV.';
  document.title = 'Toneleaf · ' + $('pageTitle').textContent;
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
for (const link of document.querySelectorAll('nav a, .brand, #readReport')) link.onclick = event => {
  event.preventDefault();
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
  if ($('aboutModal').open) $('aboutModal').close();
  route();
};
window.addEventListener('popstate', route);
route();
$('about').onclick = () => $('aboutModal').showModal();
$('close').onclick = () => $('aboutModal').close();
$('retry').onclick = () => location.reload();

function clearStatus() {
  $('feedbackStatus').hidden = true;
  $('feedbackStatus').className = '';
}
function status(html, error = false) {
  $('feedbackStatus').className = error ? 'error' : '';
  $('feedbackStatus').innerHTML = html;
  $('feedbackStatus').hidden = false;
}
function switchMode(single) {
  activate('singleTab','csvTab',single);
  $('singleForm').hidden = !single;
  $('csvForm').hidden = single;
  clearStatus();
}
$('singleTab').onclick = () => switchMode(true);
$('csvTab').onclick = () => switchMode(false);
function countText() {
  $('counter').textContent = fmt($('message').value.length) + ' / ' + fmt(limits.chars);
  clearStatus();
}
$('message').oninput = countText;
const examples = [
  'The new design is beautiful and so easy to use. I love it!',
  'The delivery was late and customer service was terrible.',
  'Can I change the address on my order?',
  'Thank you for fixing my issue so quickly!',
  'I am not happy with the quality of this product.'
];
const byLanguage = {
  English: examples,
  Hinglish:['Service bahut acchi hai!', 'Product kharab hai, paise barbaad.', 'Mera order kab aayega?'],
  Hindi:['मुझे यह फोन बहुत पसंद आया।','सेवा बहुत खराब है।','मेरा ऑर्डर कब आएगा?'],
  Auto:[examples[0],'सेवा बहुत खराब है।','Mera order kab aayega?', ...examples.slice(1)]
};
let example = 0;
$('lang').onchange=()=>{example=0;clearStatus();};
$('csvLang').onchange=clearStatus;
$('example').onclick = () => {
  const list=byLanguage[$('lang').value];
  $('message').value = list[example++ % list.length];
  countText();
  $('message').focus();
};
$('message').onkeydown = e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && model) {
    e.preventDefault(); $('singleForm').requestSubmit();
  }
};
$('singleForm').onsubmit = event => {
  event.preventDefault();
  if (!model) return;
  const r = predict($('message').value, model, $('lang').value);
  if (r.error) {
    status(r.error === 'Empty message' ? 'Enter a feedback message first.' : 'Try more words in English, Hindi or Hinglish, or select the language manually.', true);
    $('message').focus();
    return;
  }
  if(datasets.mine.rows.length>=5000){status('Save or export these 5,000 messages and clear the list before continuing.',true);return;}
  r.record = datasets.mine.rows.length + 1;
  datasets.mine.rows.unshift(r);
  selectDataset('mine');
  status(`<div class="statusline">${badge(r.label)}<strong>${pct(r.confidence)} · ${r.lang}</strong><button id="why">View details</button></div>`);
  $('why').onclick = () => {
    selectDataset('mine');
    state.open = r.record;
    renderTable();
    $('results').scrollIntoView({block:'start'});
    $('body').querySelector('button').focus({preventScroll:true});
  };
};

// Preview the chosen column before scoring. No feedback is sent to a server.
let fileVersion = 0;
function resetUpload() {
  fileVersion++;
  $('file').value = '';
  upload = null;
  $('csvOptions').hidden = true;
  $('dropzone').hidden = false;
  $('analyzeFile').disabled = true;
  clearStatus();
}
function previewColumn() {
  clearStatus();
  const first = Number(upload.heading);
  const n = upload.records.length - first;
  $('rowCount').textContent = fmt(n) + (n === 1 ? ' row' : ' rows');
  $('previewText').textContent = 'Preview · ' + (upload.records[first]?.[upload.column] || '(empty)');
  $('analyzeFile').disabled = !model;
}
function showUpload() {
  $('dropzone').hidden = true;
  $('csvOptions').hidden = false;
  $('filename').textContent = upload.name;
  $('heading').checked = upload.heading;
  $('column').replaceChildren(...upload.records[0].map((value,i) => {
    const title = (upload.heading && value) ? value.slice(0,80) : 'Column ' + (i+1);
    return new Option(title, String(i));
  }));
  $('column').value = String(upload.column);
  previewColumn();
}
async function chooseFile(file) {
  resetUpload();
  const version = fileVersion;
  try {
    const csv = await readUpload(file);
    if (version !== fileVersion) return;
    upload = csv;
    showUpload();
  } catch (err) {
    if (version === fileVersion) status(escapeHTML(err.message), true);
  }
}
$('dropzone').onclick = () => $('file').click();
$('file').onchange = () => { if ($('file').files.length) chooseFile($('file').files[0]); };
for (const event of ['dragover','dragleave','drop']) {
  $('dropzone').addEventListener(event, e => {
    e.preventDefault();
    $('dropzone').classList.toggle('drag', event === 'dragover');
    if (event === 'drop') {
      if (e.dataTransfer.files.length !== 1) status('Drop one CSV at a time.', true);
      else chooseFile(e.dataTransfer.files[0]);
    }
  });
}
$('removeFile').onclick = resetUpload;
$('heading').onchange = () => { upload.heading = $('heading').checked; showUpload(); };
$('column').onchange = () => { upload.column = Number($('column').value); previewColumn(); };
$('csvForm').onsubmit = async e => {
  e.preventDefault();
  if (!model || !upload) return;
  const version = fileVersion;
  $('analyzeFile').disabled = true;
  status('Analyzing feedback…');
  await new Promise(resolve => setTimeout(resolve, 25));
  if (version !== fileVersion) return;
  try {
    const batch = analyzeBatch(upload, model, $('csvLang').value);
    datasets.csv = {...batch, name:upload.name};
    selectDataset('csv');
    const skipped = batch.skipped.length;
    status(`<div class="statusline">${icon('check')}<strong>${fmt(batch.rows.length)} analyzed${skipped ? ', '+fmt(skipped)+' skipped' : ''}</strong><button id="toResults">View results</button></div>`);
    $('toResults').onclick = () => $('results').scrollIntoView({block:'start'});
  } catch (err) {
    status(escapeHTML(err.message), true);
  } finally {
    $('analyzeFile').disabled = false;
  }
};

function selectDataset(key) {
  state.key = key;
  state.sort = 0;
  clearStatus();
  $('dataset').replaceChildren(...Object.entries(datasets).filter(([,d]) => d.rows.length)
    .map(([value,d]) => new Option(d.name,value)));
  $('dataset').value = key;
  $('filter').value = 'all';
  $('search').value = '';
  const d = current();
  assistant.reset();
  $('dataNotice').hidden = key === 'sample';
  if (key==='mixed'){
    $('dataNotice').innerHTML='<span>12 demo messages · 6 Hindi and 6 Hinglish</span><a class="textlink" href="./multilingual.csv" download>Download multilingual CSV</a>';
  } else if(key==='saved'){
    $('dataNotice').innerHTML='<span>Saved report · Scored with current models</span><button id="otherReports">Open history</button>';
    $('otherReports').onclick=()=>account.show();
  } else if (key !== 'sample') {
    const skipped = d.skipped.length ? `<details><summary>${fmt(d.skipped.length)} skipped. Review CSV record numbers</summary><p>${
      d.skipped.map(x => 'Record '+x.record+' · '+escapeHTML(x.error)).join('<br>')}</p></details>` : '';
    $('dataNotice').innerHTML = `<span>${fmt(d.rows.length)} analyzed · In this tab</span><button id="saveCurrent">${icon('save')}Save analysis</button><button id="clear">Clear ${key==='mine'?'messages':'file'}</button>${skipped}`;
    $('saveCurrent').onclick=()=>account.show(true);
    $('clear').onclick = () => {
      if (!confirm('Remove '+(key==='mine'?'all your individual results':'this CSV and its results')+' from this tab?')) return;
      d.rows = []; d.skipped = [];
      if (key==='csv') resetUpload();
      else { $('message').value = ''; countText(); }
      selectDataset('sample');
    };
  }
  filterRows();
}
$('dataset').onchange = () => selectDataset($('dataset').value);

function chartFilter(label) {
  $('filter').value = $('filter').value === label ? 'all' : label;
  filterRows();
}
function renderChart() {
  const rows = current().rows;
  const total = rows.length;
  if (!total) return;
  const counts = sentiments.map(s => rows.filter(r => r.label === s).length);
  const filter = $('filter').value;
  const isDonut = state.chart === 'donut';
  const legend = sentiments.map((s,i) => `
    <button class="${s}" data-label="${s}" aria-pressed="${filter===s}" title="Filter ${s} messages">
      <span class="label">${icon(s)}${titleCase(s)}</span><strong>${fmt(counts[i])}</strong>
      <span class="share">${pct(counts[i]/total)}</span>${isDonut ? '' : track(counts[i]/total)}
    </button>`).join('');
  let offset = 0;
  const gap = counts.filter(Boolean).length > 1 ? 0.72 : 0;
  const segments = sentiments.map((s,i) => {
    if (!counts[i]) return '';
    const length = counts[i]/total * 100;
    const inset = Math.min(gap, length*.2);
    const arc = `<circle data-label="${s}" class="${s}" cx="105" cy="105" r="89" pathLength="100"
      stroke="var(--color)" fill="none" stroke-width="27" stroke-dasharray="${length-inset} ${100-length+inset}"
      stroke-dashoffset="${-offset-inset/2}" opacity="${filter==='all'||filter===s ? 1 : .32}">
      <title>${titleCase(s)} · ${counts[i]} (${pct(length/100)})</title></circle>`;
    offset += length;
    return arc;
  }).join('');
  $('visual').innerHTML = isDonut ? `<div class="chartinner">
      <div class="ring"><svg viewBox="0 0 210 210" aria-hidden="true">${segments}</svg>
      <div class="ringtext"><strong>${fmt(total)}</strong><span>${total===1?'Message':'Messages'}</span></div></div>
      <div class="legend">${legend}</div>
    </div>` : `<div class="hbars">${legend}</div>`;
  $('visual').querySelectorAll('[data-label]').forEach(el => {
    el.onclick = () => chartFilter(el.dataset.label);
  });
}
for (const type of ['donut','bar']) $(type).onclick = () => {
  state.chart = type; activate('donut','bar',type==='donut'); renderChart();
};

function rowDetails(row) {
  const cues = row.cues.map(c => '<span>'+escapeHTML(c)+'</span>').join('');
  return `<tr class="details"><td colspan="4"><div class="detailgrid">
    <div><small>${row.lang} · Record ${row.record}</small><p>${escapeHTML(row.text)}</p>
    ${cues ? `<small>Words favoring ${row.label} over ${row.runner}</small><div class="cues">${cues}</div>` : '<small>No single word strongly favored the result.</small>'}</div>
    <div class="breakdown">${sentiments.map(s => `<div class="${s}">${titleCase(s)} ${track(row.probabilities[s])}<b>${pct(row.probabilities[s])}</b></div>`).join('')}
    <small>These are model estimates. High confidence can still be wrong.</small></div>
  </div></td></tr>`;
}

function filterRows() {
  const filter = $('filter').value;
  const search = $('search').value.trim().toLowerCase();
  visible = current().rows.filter(row => (filter==='all' || row.label === filter) && row.text.toLowerCase().includes(search));
  if (state.sort) visible.sort((a,b) => state.sort * (b.confidence - a.confidence));
  state.page = 0; state.open = null;
  renderChart();
  renderTable();
}
function renderTable() {
  const start = state.page*state.pageSize;
  const end = Math.min(start+state.pageSize,visible.length);
  $('body').innerHTML = visible.slice(start, end).map(row => {
    const expanded = row.record === state.open;
    return `<tr class="resultrow${expanded ? ' open' : ''}" data-record="${row.record}">
      <td class="textcell"><span>${escapeHTML(row.text)}</span></td>
      <td>${badge(row.label)}</td>
      <td><span class="confidence ${row.label}">${track(row.confidence)}${pct(row.confidence)}</span></td>
      <td><button class="iconbtn" aria-label="Prediction details for record ${row.record}" aria-expanded="${expanded}">${icon('down')}</button></td>
      </tr>${expanded ? rowDetails(row) : ''}`;
  }).join('');
  if (!visible.length) {
    $('body').innerHTML = '<tr class="emptyrow"><td colspan="4" class="empty">No matching feedback. <button id="resetFilters">Clear filters</button></td></tr>';
    $('resetFilters').onclick = () => { $('filter').value='all'; $('search').value=''; filterRows(); };
  }
  $('sort').classList.toggle('active', Boolean(state.sort));
  $('sort').parentNode.setAttribute('aria-sort', state.sort === 1 ? 'descending' : state.sort === -1 ? 'ascending' : 'none');
  $('sort').innerHTML = 'Confidence ' + icon(state.sort ? 'down' : 'sort');
  if (state.sort === -1) $('sort').firstElementChild.style.transform = 'rotate(180deg)';
  $('range').textContent = visible.length ? `Showing ${fmt(start+1)}–${fmt(end)} of ${fmt(visible.length)}` : '0 messages';
  $('pageNumber').textContent = `${state.page+1} / ${Math.max(1,Math.ceil(visible.length/state.pageSize))}`;
  $('prev').disabled = start===0;
  $('next').disabled = end===visible.length;
  $('export').disabled = visible.length===0;
  $('export').title = 'Export all ' + visible.length + ' matching messages';
}
$('body').onclick = e => {
  const row = e.target.closest('[data-record]');
  if (!row || window.getSelection()?.toString()) return;
  const number = Number(row.dataset.record);
  state.open = state.open === number ? null : number;
  renderTable();
  if (e.detail===0) $('body').querySelector(`[data-record="${number}"] button`).focus({preventScroll:true});
};
$('filter').onchange = filterRows;
$('search').oninput = filterRows;
$('sort').onclick = () => {
  state.sort = state.sort===0 ? 1 : state.sort===1 ? -1 : 0;
  filterRows();
};
function pageBy(n) {
  state.page += n; state.open = null;
  renderTable();
  $('results').scrollIntoView({block:'start'});
}
$('prev').onclick = () => pageBy(-1);
$('next').onclick = () => pageBy(1);
$('export').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([makeCSV(visible)], {type:'text/csv;charset=utf-8'}));
  link.download = 'toneleaf-'+state.key+'-results.csv';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};

async function load(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error('Could not load ' + path);
  return response;
}

async function init() {
  const [weights, report, indic, indicReport, bot, mixed, sample] = await Promise.all([
    load('./model.json').then(r=>r.json()), load('./report.json').then(r=>r.json()),
    load('./indic.json').then(r=>r.json()), load('./indic-report.json').then(r=>r.json()),
    load('./assistant.json').then(r=>r.json()), load('./multilingual.csv').then(r=>r.blob()),
    load('./sample-feedback.csv').then(r=>r.blob())
  ]);
  const csv = await readUpload(new File([sample],'sample-feedback.csv'));
  datasets.sample = {...datasets.sample, ...analyzeBatch(csv, weights)};
  model = {en:weights,indic};
  const demo = await readUpload(new File([mixed],'multilingual.csv'));
  datasets.mixed={...datasets.mixed,...analyzeBatch(demo,model)};
  assistant.init(bot,[pct(report.evaluation.accuracy)+' for English',...Object.entries(indicReport.test).map(([l,t])=>pct(t.accuracy)+' for '+l)].join(', '));
  $('report').innerHTML = reportHTML(report,indicReport);
  selectDataset('sample');
  $('analyze').disabled = false;
  $('analyzeFile').disabled = !upload;
}
init().catch(error => {
  console.error(error);
  $('failure').hidden = false;
  $('visual').innerHTML = '';
  $('report').innerHTML = '';
});
