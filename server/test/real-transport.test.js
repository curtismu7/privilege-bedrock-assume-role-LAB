import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import { generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { connect as netConnect } from 'node:net';
import { connect as tlsConnect } from 'node:tls';
import { execFileSync } from 'node:child_process';
import { fetch as rawFetch } from 'undici';
import { loadRealConfig, call } from '../src/real.js';
import { installNetguard } from '../src/netguard.js';

const VALUE = 'test-only-not-a-credential';
const base = (port) => ({ PRIVILEGE_LLM_URL: `https://127.0.0.1:${port}/llm/bedrock-runtime/openai/v1/chat/completions`, PRIVILEGE_LLM_KEY: VALUE, PRIVILEGE_LLM_MODEL: 'test-model' });

async function fakeGateway(handler) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let text = '';
    req.on('data', (chunk) => { text += chunk; });
    req.on('end', () => { requests.push({ url: req.url, authorization: req.headers.authorization, body: JSON.parse(text) }); handler(req, res); });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { requests, port: server.address().port, close: () => new Promise((resolve) => server.close(resolve)) };
}
// Most cases use plain loopback HTTP to focus on response policy; the separate TLS fixture exercises production HTTPS.
const config = (gw, timeoutMs = 3000) => ({ ...loadRealConfig(base(gw.port), { test: true }), timeoutMs, plainTest: true });

// Local-only CA: generated after OpenSSL has created its parent directory, with no unrelated write/exec hooks.
function localCertificate() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bedrock-assume-role-tls-'));
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  fs.writeFileSync(path.join(dir, 'ca.key'), privateKey, { mode: 0o600 });
  const caCnf = '[req]\ndistinguished_name=dn\nx509_extensions=v3\n[dn]\n[v3]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\nsubjectKeyIdentifier=hash\n';
  const serverCnf = '[req]\ndistinguished_name=dn\nreq_extensions=v3\n[dn]\n[v3]\nsubjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\n';
  fs.writeFileSync(path.join(dir, 'ca.cnf'), caCnf);
  fs.writeFileSync(path.join(dir, 'server.cnf'), serverCnf);
  return { dir, file: (name) => path.join(dir, name) };
}
function openssl(dir, ...args) { execFileSync('openssl', args, { cwd: dir.dir, stdio: ['ignore', 'ignore', 'pipe'] }); }


test('loopback transport sends only the configured model/key and bounded prompt, parses reported usage, and closes its connection', async (t) => {
  const gw = await fakeGateway((_req, res) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ model: 'reported-model', choices: [{ message: { content: 'Observed answer' } }], usage: { total_tokens: 73 } })));
  t.after(() => gw.close());
  const r = await call(config(gw), 'Say hello');
  assert.deepEqual(r, { ok: true, code: 'success', httpStatus: 200, answer: 'Observed answer', usage: { totalTokens: 73 }, model: 'reported-model' });
  assert.equal(gw.requests.length, 1);
  assert.equal(gw.requests[0].authorization, `Bearer ${VALUE}`);
  assert.deepEqual(gw.requests[0].body, { model: 'test-model', messages: [{ role: 'user', content: 'Say hello' }], max_tokens: 160 });
  assert.equal(JSON.stringify(r).includes(VALUE), false);
});

test('production loopback HTTPS uses certificate verification and classifies truncated JSON as a bad response', async (t) => {
  const dir = localCertificate();
  t.after(() => fs.rmSync(dir.dir, { recursive: true, force: true }));
  openssl(dir, 'req', '-x509', '-new', '-key', 'ca.key', '-config', 'ca.cnf', '-subj', '/CN=Disposable local test CA', '-days', '1', '-out', 'ca.crt');
  openssl(dir, 'genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048', '-out', 'server.key');
  openssl(dir, 'req', '-new', '-key', 'server.key', '-config', 'server.cnf', '-subj', '/CN=localhost', '-out', 'server.csr');
  openssl(dir, 'x509', '-req', '-in', 'server.csr', '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '1', '-extensions', 'v3', '-extfile', 'server.cnf', '-out', 'server.crt');
  const originalCAs = process.env.NODE_EXTRA_CA_CERTS;
  let malformed = false;
  const server = https.createServer({ key: fs.readFileSync(dir.file('server.key')), cert: fs.readFileSync(dir.file('server.crt')) }, (_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(malformed ? '{' : JSON.stringify({ model: 'verified-model', choices: [{ message: { content: 'TLS verified answer' } }] }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeIdleConnections(); server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); });
  const c = { ...loadRealConfig(base(server.address().port), { test: true }), timeoutMs: 3000, tlsConnect: (opts) => tlsConnect({ ...opts, ca: fs.readFileSync(dir.file('ca.crt')) }) };
  const ok = await call(c, 'test');
  assert.equal(ok.code, 'success', `${JSON.stringify(ok)} (preexisting NODE_EXTRA_CA_CERTS=${originalCAs || 'none'})`);
  malformed = true;
  assert.equal((await call(c, 'test')).code, 'gateway_bad_response');
});

test('TLS connector omits IP-literal SNI and preserves named-gateway SNI', async () => {
  const seen = [];
  // No socket or TLS bypass: an already-closed Socket captures the production options and cleanly refuses the call.
  const tlsConnect = (options) => { seen.push(options); return netConnect({ host: '127.0.0.1', port: 65535 }); };
  for (const [hostname, servername] of [['127.0.0.1', undefined], ['localhost', 'localhost']]) {
    const r = await call({ ...loadRealConfig(base(65535), { test: true }), url: `https://${hostname}:65535/`, local: true, tlsConnect }, 'test');
    assert.equal(r.ok, false);
    assert.equal(seen.at(-1).host, '127.0.0.1');
    assert.equal(seen.at(-1).servername, servername);
  }
});

test('status failures and redirects return bounded named refusals, never arbitrary upstream bodies', async (t) => {
  const statuses = [401, 403, 429, 500, 400, 302];
  const expected = ['gateway_refused', 'gateway_refused', 'gateway_rate_limited', 'gateway_unavailable', 'gateway_request_refused', 'gateway_redirect_refused'];
  const gw = await fakeGateway((req, res) => res.writeHead(Number(req.url.slice(1)), { 'content-type': 'application/json' }).end(JSON.stringify({ error: VALUE, choices: [{ message: { content: 'should not leak' } }] })));
  t.after(() => gw.close());
  for (let i = 0; i < statuses.length; i++) {
    const r = await call({ ...config(gw), url: new URL(`/${statuses[i]}`, config(gw).url).href }, 'test');
    assert.equal(r.ok, false); assert.equal(r.code, expected[i]); assert.equal(r.upstreamError, null);
    assert.equal(JSON.stringify(r).includes(VALUE), false);
  }
});

test('timeout, malformed JSON, missing answer, and wrong content type are Real refusals with no mock answer', async (t) => {
  let behaviour = 'wait';
  const gw = await fakeGateway((_req, res) => {
    if (behaviour === 'wait') return;
    if (behaviour === 'malformed') return res.writeHead(200, { 'content-type': 'application/json' }).end('{');
    if (behaviour === 'missing') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ choices: [] }));
    res.writeHead(200, { 'content-type': 'text/html' }).end(JSON.stringify({ choices: [{ message: { content: 'not JSON' } }] }));
  });
  t.after(() => gw.close());
  const c = config(gw);
  const first = await call(config(gw, 100), 'test'); assert.equal(first.code, 'gateway_timeout');
  behaviour = 'malformed'; assert.equal((await call(c, 'test')).code, 'gateway_bad_response');
  behaviour = 'missing'; assert.equal((await call(c, 'test')).code, 'gateway_bad_response');
  behaviour = 'html'; assert.equal((await call(c, 'test')).code, 'gateway_bad_response');
});

test('the netguard is not weakened by an opt-in Real route; unrelated egress remains refused', async () => {
  const guard = installNetguard();
  try {
    const permit = guard.createRealPermission('only-this.example.invalid');
    permit(true);
    const result = await call({ ...loadRealConfig(base(9), { test: true }), allowRemote: permit }, 'test');
    assert.equal(result.ok, false);
    await assert.rejects(rawFetch('https://unrelated.example.invalid'), (e) => /network blocked/.test(e.cause?.message));
    permit(false);
    assert.ok(guard.attempts.some((line) => line.includes('unrelated.example.invalid')));
  } finally { guard.restore(); }
});
