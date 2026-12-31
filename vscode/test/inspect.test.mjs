import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspect, InputError } from '../inspect.mjs';

const example=name=>readFileSync(new URL('../../cases/'+name+'.json',import.meta.url),'utf8');
const ids=out=>out.findings.map(f=>f.id);

test('OpenAI tool loop points to the first call and related calls',()=>{
  const text=example('openai-tool-loop');
  const loop=inspect(text).findings.find(f=>f.id==='tool_loop');
  assert.equal(loop.positions.length,3);
  assert.equal(text.slice(0,loop.positions[0]).split('\n').length,5);
  assert.ok(!JSON.stringify(loop).includes('search_docs'));
  assert.equal(inspect(example('openai-clean')).total,0);
});
test('handles JSONL and separate Failure Lab exports without joining tasks',()=>{
  const messages=JSON.parse(example('openai-tool-loop'));
  const jsonl=messages.map(m=>JSON.stringify(m)).join('\r\n');
  assert.ok(ids(inspect(jsonl)).includes('tool_loop'));
  const encoded=JSON.stringify({messages:JSON.stringify(messages)});
  const report=inspect(encoded+'\n'+encoded);
  assert.equal(report.runs,2);
  assert.equal(report.findings.filter(f=>f.id==='tool_loop').length,2);
  assert.ok(report.findings.at(-1).positions[0]>encoded.length);
  assert.equal(inspect(JSON.stringify({results:[{trace:{messages}},{trace:{messages}}]})).runs,2);
});
test('Anthropic and unproven completion cases trigger relevant diagnostics',()=>{
  assert.ok(ids(inspect(example('anthropic-retry-storm'))).includes('retry_storm'));
  assert.ok(ids(inspect(example('openai-unproven-completion'))).includes('unproven_completion'));
});
test('rejects malformed, unsupported and oversized data without reflecting inputs',()=>{
  for(const raw of ['','{}','{"messages":"oops"}','{"results":[]}','x'.repeat(2097153)]) assert.throws(()=>inspect(raw),InputError);
  assert.throws(()=>inspect('{"role":"user"}\nprivate-example'),err=>err.offset===16&&!err.message.includes('private-example'));
});
test('plain text token counts do not become alerts',()=>{
  const parsed=inspect('{"role":"user","content":"hello"}');
  assert.equal(parsed.steps,1);
  assert.equal(parsed.total,0);
});
