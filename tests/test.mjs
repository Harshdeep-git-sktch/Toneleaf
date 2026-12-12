import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clean, predict, readUpload, analyzeBatch, makeCSV, parseCSV, limits} from '../public/engine.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const model = JSON.parse(read('../public/model.json'));
const report = JSON.parse(read('../public/report.json'));
const reference = JSON.parse(read('./reference.json'));
const csv = (text, name='feedback.csv') => new File([text], name, {type:'text/csv'});

test('Python and JavaScript agree on the 30 reference messages', () => {
  let delta = 0;
  assert.equal(reference.length, 30);
  for (const row of reference) {
    assert.equal(clean(row.text), row.clean);
    const result = predict(row.text, model);
    assert.equal(result.label, model.labels[row.probabilities.indexOf(Math.max(...row.probabilities))]);
    model.labels.forEach((name, i) => {
      delta = Math.max(delta, Math.abs(result.probabilities[name] - row.probabilities[i]));
    });
  }
  console.log('Largest probability difference:', delta);
  assert.ok(delta < 1e-6);
});
test('Measured result, confusion matrix and model name match', () => {
  const best = Object.keys(report.models).sort((a,b) => report.models[b].macroF1 - report.models[a].macroF1)[0];
  assert.equal(model.name, best);
  assert.equal(report.train+report.test+report.validation, report.clean);
  const matrix = report.evaluation.matrix;
  assert.equal(matrix.flat().reduce((a,b)=>a+b), report.test);
  assert.equal(matrix.reduce((n,r,i)=>n+r[i],0)/report.test, report.evaluation.accuracy);
});
test('Praise, a factual question and a negated opinion', () => {
  assert.equal(predict('Excellent service and delicious food',model).label,'positive');
  assert.equal(predict('When does the store open?',model).label,'neutral');
  assert.equal(predict('Not good',model).label,'negative');
  assert.ok(predict('1234 !',model).error);
  assert.ok(predict('    ',model).error);
  assert.ok(predict('zzzzzxqxyx???',model).error);
  assert.ok(predict('hi '.repeat(700),model).error);
});
test('The download sample goes through the actual file reader', async () => {
  const result = analyzeBatch(await readUpload(csv(read('../public/sample-feedback.csv'))),model);
  assert.equal(result.skipped.length,0);
  assert.equal(result.rows.length,24);
  assert.deepEqual(['positive','neutral','negative'].map(s=>result.rows.filter(r=>r.label===s).length),[14,6,4]);
});
test('BOM, CRLF, column detection, commas, quotes, newlines, blanks and malformed rows',async () => {
  const data = await readUpload(csv('\uFEFFid,Review Text\r\n1,"Great, ""very"" helpful!"\r\n2,"Slow\r\nservice"\r\n3,\r\n4,broken,record\r\n5,1234'));
  assert.equal(data.column,1);
  assert.equal(data.records[1][1],'Great, "very" helpful!');
  assert.equal(data.records[2][1],'Slow\nservice');
  const {rows,skipped} = analyzeBatch(data,model);
  assert.equal(rows.length,2);
  assert.deepEqual(skipped.map(r=>r.record),[4,5,6]);
});
test('Headerless files, selectable columns, semicolons and tabs',async () => {
  for (const sep of [';', '\t']) {
    const data = await readUpload(csv('42'+sep+'Excellent!\n43'+sep+'Terrible!', 'records.tsv'));
    assert.equal(analyzeBatch({...data,heading:false,column:1},model).rows.length,2);
  }
});
test('Invalid inputs receive explanatory errors', async () => {
  await assert.rejects(readUpload(csv('')), /empty/);
  await assert.rejects(readUpload(csv('a','raw.xls')), /CSV/);
  await assert.rejects(readUpload(csv('z'.repeat(limits.bytes+1))), /larger/);
  await assert.rejects(readUpload(new File([new Uint8Array([255,254,241])],'bad.csv')), /UTF-8/);
  assert.throws(()=>parseCSV('feedback\n"Bad'), /quote/);
  assert.throws(()=>analyzeBatch(parseCSV('feedback\n'),model), /header/);
  assert.throws(()=>analyzeBatch(parseCSV('feedback\n123\n456'),model), /No messages/);
  assert.throws(()=>parseCSV('a,'.repeat(101)), /100 columns/);
  assert.throws(()=>parseCSV('feedback\n'+'fine\n'.repeat(5001)), /5,000/);
});
test('Batch limit of 5,000 messages works', async () => {
  const file = csv('feedback\n'+'Excellent service\n'.repeat(limits.rows));
  const batch = analyzeBatch(await readUpload(file),model);
  assert.equal(batch.rows.length,limits.rows);
  assert.equal(batch.rows[4999].label,'positive');
});
test('CSV round trip and spreadsheet formula protection', () => {
  const original = ['Good "food",\nnice place', '=1+2 good', '+bad', '@someone great'];
  const rows = original.map((s,i)=>({...predict(s,model),record:i+1}));
  const {records} = parseCSV(makeCSV(rows));
  assert.equal(records.length,5);
  assert.equal(records[1][1],original[0]);
  for (const row of records.slice(2)) assert.ok(row[1].startsWith("'"));
  assert.ok(Math.abs(records[1].slice(5).map(Number).reduce((a,b)=>a+b)-1)<2e-6);
});
