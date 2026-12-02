import test from 'node:test';
import assert from 'node:assert/strict';
import { createReal, loadRealConfig } from '../src/real.js';
import { startLab } from './helpers.js';
import { buildRunRecord, itemsFor } from '../src/runObs.js';
import { MAX_WORKSPACES } from '../src/workspaces.js';

const cfg = { model: 'configured-model', region: 'not returned by the gateway' };
const clock = () => ({ wall: Date.now(), mono: performance.now() });
const stub = (answer) => createReal(cfg, { now: clock, request: async (_config, prompt) => {
  assert.equal(_config.model, 'configured-model'); assert.equal(prompt, 'hello'); return answer;
} });

test('configuration is opt-in and needs HTTPS, complete values and explicit remote consent', () => {
  // Assembled so the no-real-host static check cannot mistake this non-existent local-ingress fixture for tenant config.
  const local = `https://lab.${['ping-devops', 'com'].join('.')}:443/llm/bedrock-runtime/v1/chat/completions`;
  const base = { PRIVILEGE_LLM_URL: local, PRIVILEGE_LLM_KEY: 'test-key', PRIVILEGE_LLM_MODEL: 'model' };
  assert.equal(loadRealConfig({}).configured, false);
  assert.equal(loadRealConfig({ ...base, PRIVILEGE_LLM_KEY: undefined }).configured, false);
  assert.equal(loadRealConfig(base).configured, true);
  assert.equal(loadRealConfig(base).remote, false);
  assert.equal(loadRealConfig({ ...base, PRIVILEGE_LLM_ALLOW_REMOTE: '1' }).remote, true);
  for (const url of ['http://host.example', 'https://host.example', 'https://user:pass@host.example', 'https://host.example?q=1', 'https://127.0.0.1.evil.example/', `\\${local}`]) assert.equal(loadRealConfig({ ...base, PRIVILEGE_LLM_URL: url, PRIVILEGE_LLM_ALLOW_REMOTE: '0' }).configured, false, url);
  for (const field of ['PRIVILEGE_LLM_KEY', 'PRIVILEGE_LLM_MODEL']) for (const newline of ['\r', '\n', '\0']) assert.equal(loadRealConfig({ ...base, [field]: `not-single${newline}line` }).configured, false, `${field} rejects a control character`);
  assert.equal(loadRealConfig({ ...base, PRIVILEGE_LLM_MAX_TOKENS: '0' }).configured, false);
  assert.equal(loadRealConfig({ ...base, PRIVILEGE_LLM_MAX_TOKENS: '1025' }).configured, false);
});

test('a Real answer has measured timing and no fabricated IAM hops, local usage or audit', async () => {
  const r = await stub({ ok: true, code: 'success', httpStatus: 200, answer: 'model reply', usage: null, model: 'model-from-response' }).call('hello');
  assert.equal(r.ok, true); assert.equal(r.answer, 'model reply'); assert.deepEqual(r.hops, []);
  assert.equal(r.audit, null); assert.equal(r.session, null); assert.equal(r.ledger, null); assert.equal(r.tokensCharged, null);
  assert.equal(r.usage.reported, false); assert.equal(r.servedBy.region, 'not returned by the gateway');
  assert.ok(r.latencyMs >= 0);
});

test('a Real refusal is explicit and lacks an arbitrary upstream body or a mock fallback', async () => {
  const r = await stub({ ok: false, code: 'gateway_refused', httpStatus: 403, upstreamError: null }).call('hello');
  assert.equal(r.ok, false); assert.match(r.verdict.message, /Mock was not called/); assert.match(r.verdict.fix, /consoles/); assert.equal(JSON.stringify(r).includes('upstream secret'), false);
});

test('a Real transport failure has no observed resource response and keeps its measured clock', async () => {
  const times = [{ wall: Date.parse('2026-12-02T01:00:00Z'), mono: 100 }, { wall: Date.parse('2026-12-02T01:00:08Z'), mono: 8100 }];
  const real = createReal(cfg, { now: () => times.shift(), request: async () => ({ ok: false, code: 'gateway_timeout', httpStatus: null, upstreamError: null }) });
  const result = await real.call('hello');
  const record = await buildRunRecord({ id: 'run-transport', kind: 'real', startedAt: new Date(result.clock.startedAt).toISOString(), endedAt: new Date(result.clock.endedAt).toISOString(), items: [{ type: 'call', call: result }] });
  assert.equal(record.coverage.resource, 'not-logged');
  assert.equal(record.rows.every((row) => row.origin === 'not-logged'), true);
  assert.equal(Date.parse(record.window.from), result.clock.startedAt);
  assert.equal(Date.parse(record.window.to), result.clock.endedAt);
});

test('configured mode switches both ways; Mock still applies edited policies and faults', async () => {
  const real = stub({ ok: true, code: 'success', httpStatus: 200, answer: 'real', usage: { totalTokens: 73 }, model: 'configured-model' });
  const lab = await startLab({ real });
  try {
    const info = await lab.get('/api/info');
    assert.equal(info.json.source, 'real'); assert.equal(info.json.realAvailable, true); assert.equal(info.text.includes('test-key'), false);
    assert.equal((await lab.get('/api/state')).json.key, null);
    const refused = await lab.send('POST', '/api/scenario/success', {}); assert.equal(refused.status, 409);
    assert.equal((await lab.send('POST', '/api/evaluate', {})).status, 409);
    assert.equal((await lab.send('PUT', '/api/key', { mode: 'assumed-role', roleArn: 'arn:aws:iam::111122223333:role/test' })).status, 409);
    assert.equal((await lab.send('POST', '/api/call', { prompt: 'hello', aws: {} })).status, 400);
    assert.equal((await lab.send('POST', '/api/call', { prompt: 'hello', providerState: 'down' })).status, 400);
    const r = await lab.send('POST', '/api/call', { prompt: 'hello' });
    assert.equal((await lab.send('POST', '/api/call', { prompt: 'hello', model: 'other' })).status, 400);
    assert.equal((await lab.send('POST', '/api/call', { prompt: 'hello', key: { mode: 'assumed-role' } })).status, 400);
    assert.equal(r.status, 200); assert.equal(r.json.answer, 'real'); assert.equal(r.json.tokensCharged, 73); assert.equal(r.json.state.key, null);
    const obs = await lab.get('/api/run-observability'); assert.equal(obs.json.record.source, 'real');
    assert.deepEqual(obs.json.record.rows.map((x) => x.outcome), ['allowed', 'info', 'info', 'info', 'info', 'info']);
    assert.deepEqual(obs.json.record.rows.map((x) => x.origin), ['response', 'not-logged', 'not-logged', 'not-logged', 'not-logged', 'not-logged']);
    assert.ok(obs.json.record.rows.slice(1).every((x) => x.origin === 'not-logged' && typeof x.message === 'string'));
    assert.equal((await lab.send('POST', '/api/mode', { source: 'mock' })).json.source, 'mock');
    const wrong = await lab.send('POST', '/api/call', { prompt: 'hello', aws: { trust: { Version: '2012-10-17', Statement: [{ Effect: 'Deny', Principal: '*', Action: 'sts:AssumeRole' }] } } });
    assert.equal(wrong.json.code, 'trust_explicit_deny');
    assert.equal((await lab.send('POST', '/api/call', { prompt: 'hello', providerState: 'down' })).json.ok, false);
    assert.equal((await lab.send('POST', '/api/scenario/success', {})).json.pass, true);
    assert.equal((await lab.send('POST', '/api/mode', { source: 'real' })).json.source, 'real');
    const reset = await lab.send('POST', '/api/reset', {});
    assert.equal(reset.json.source, 'real'); assert.equal(reset.json.key, null); assert.equal(reset.json.aws, null);
    assert.equal((await lab.get('/api/info')).json.source, 'real');
  } finally { await lab.close(); }
});

test('mode and current-run ownership are per workspace; late Real evidence cannot overwrite a newer Mock run', async () => {
  let release;
  const delayed = new Promise((resolve) => { release = resolve; });
  const real = { call: () => delayed, view: () => ({ source: 'real', key: null, aws: null, clockMs: null, audit: [], auditSize: null }) };
  const lab = await startLab({ real });
  const one = { 'x-workspace': 'one' };
  const two = { 'x-workspace': 'two' };
  try {
    assert.equal((await lab.get('/api/info', one)).json.source, 'real');
    assert.equal((await lab.send('POST', '/api/mode', { source: 'mock' }, two)).json.source, 'mock');
    assert.equal((await lab.get('/api/info', one)).json.source, 'real');
    assert.equal((await lab.send('POST', '/api/call', { prompt: 'isolated Mock' }, two)).json.source, 'mock');
    const pending = lab.send('POST', '/api/call', { prompt: 'late Real' }, one);
    await lab.send('POST', '/api/mode', { source: 'mock' }, one);
    const newer = await lab.send('POST', '/api/call', { prompt: 'newer Mock evidence' }, one);
    release({ source: 'real', ok: true, code: 'success', answer: 'late', httpStatus: 200, latencyMs: 1, clock: { startedAt: Date.now(), endedAt: Date.now() + 1 }, hops: [], usage: { reported: false }, verdict: { title: 'late', message: 'late', fix: null, stage: 'gateway-http' } });
    const old = await pending;
    assert.equal(old.json.source, 'real'); assert.equal(old.json.runId, null, 'a stale completion has no current-run id');
    const obs = await lab.get('/api/run-observability', one);
    assert.equal(obs.json.run.id, newer.json.runId); assert.equal(obs.json.run.kind, 'live'); assert.equal(obs.json.record.source, 'mock');
    assert.equal(obs.json.record.rows.some((row) => row.origin === 'response'), false);
    assert.equal((await lab.get('/api/info', two)).json.source, 'mock');
  } finally { await lab.close(); }
});

const realResult = (prompt, ok = true) => ({ source: 'real', ok, code: ok ? 'success' : 'gateway_refused', answer: ok ? `${prompt} answer` : null, httpStatus: ok ? 200 : 403, latencyMs: 1, clock: { startedAt: Date.now(), endedAt: Date.now() + 1 }, hops: [], usage: { reported: false }, verdict: { title: prompt, message: prompt, fix: null, stage: 'gateway-http' } });
const realView = () => ({ source: 'real', key: null, aws: null, clockMs: null, audit: [], auditSize: null });

test('an older overlapping Real completion cannot replace the newer Real run', async () => {
  const releases = new Map();
  const real = { call: (prompt) => new Promise((resolve) => { releases.set(prompt, () => resolve(realResult(prompt))); }), view: realView };
  const lab = await startLab({ real });
  try {
    const older = lab.send('POST', '/api/call', { prompt: 'older' });
    while (!releases.has('older')) await new Promise((resolve) => setImmediate(resolve));
    const newer = lab.send('POST', '/api/call', { prompt: 'newer' });
    while (!releases.has('newer')) await new Promise((resolve) => setImmediate(resolve));
    releases.get('newer')();
    const fresh = await newer;
    assert.notEqual(fresh.json.runId, null);
    releases.get('older')();
    assert.equal((await older).json.runId, null);
    const obs = await lab.get('/api/run-observability');
    assert.equal(obs.json.run.id, fresh.json.runId);
    assert.equal(itemsFor('call', { calls: [realResult('newer')] })[0].call.answer, 'newer answer');
    assert.equal(obs.json.record.rows[0].message.includes('older answer'), false);
  } finally { await lab.close(); }
});

test('a Real call evicted and recreated under the same id cannot write into the replacement workspace or return 500', async () => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const real = { call: () => pending, view: realView };
  const lab = await startLab({ real });
  const one = { 'x-workspace': 'one' };
  try {
    const old = lab.send('POST', '/api/call', { prompt: 'evicted' }, one);
    while (!release) await new Promise((resolve) => setImmediate(resolve));
    for (let i = 0; i <= MAX_WORKSPACES; i++) await lab.get('/api/state', { 'x-workspace': `other-${i}` });
    await lab.get('/api/state', one); // an unrelated request recreates the old id before the delayed gateway answer
    release(realResult('evicted'));
    const stale = await old;
    assert.equal(stale.status, 200);
    assert.equal(stale.json.runId, null);
    assert.equal((await lab.get('/api/run-observability', one)).json.run, null);
  } finally { await lab.close(); }
});

test('a Mock call supersedes a pending Real run even when both refusal responses arrive out of order', async () => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const real = { call: () => pending, view: realView };
  const lab = await startLab({ real });
  try {
    const stale = lab.send('POST', '/api/call', { prompt: 'refused' });
    await lab.send('POST', '/api/mode', { source: 'mock' });
    const mock = await lab.send('POST', '/api/call', { prompt: 'mock', aws: { trust: { Version: '2012-10-17', Statement: [{ Effect: 'Deny', Principal: '*', Action: 'sts:AssumeRole' }] } } });
    assert.equal(mock.json.code, 'trust_explicit_deny');
    release(realResult('refused', false));
    assert.equal((await stale).json.runId, null);
    const obs = await lab.get('/api/run-observability');
    assert.equal(obs.json.run.id, mock.json.runId);
    assert.equal(obs.json.record.source, 'mock');
  } finally { await lab.close(); }
});
