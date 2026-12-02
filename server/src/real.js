// Only this module knows the gateway key. The app is a bounded caller of an already-configured Privilege LLM route, never an AWS client.
import { Agent, fetch as undiciFetch } from 'undici';
import { connect as nodeConnect, isIP } from 'node:net';
import { connect as tlsConnect } from 'node:tls';

export const REAL_HOWTO = 'Real needs an existing Privilege Bedrock Runtime LLM route and its key: set PRIVILEGE_LLM_URL, PRIVILEGE_LLM_KEY and PRIVILEGE_LLM_MODEL in this lab\'s own .env, then restart. A remote hostname also needs PRIVILEGE_LLM_ALLOW_REMOTE=1. Mock needs none of these.';
const TEXT = /^[^\x00-\x1f\x7f]+$/;
const setting = (v, max = 512) => typeof v === 'string' && v.length > 0 && v.length <= max && TEXT.test(v);

export function loadRealConfig(env = process.env, { test = false } = {}) {
  const present = ['PRIVILEGE_LLM_URL', 'PRIVILEGE_LLM_KEY', 'PRIVILEGE_LLM_MODEL'].filter((k) => env[k] !== undefined && env[k] !== '');
  if (present.length === 0) return { configured: false, reason: REAL_HOWTO };
  if (present.length !== 3) return { configured: false, reason: REAL_HOWTO };
  if (!setting(env.PRIVILEGE_LLM_KEY, 4096) || !setting(env.PRIVILEGE_LLM_MODEL, 256)) return { configured: false, reason: 'Real settings are invalid. Use non-empty single-line values; see .env.example.' };
  let url;
  try { url = new URL(env.PRIVILEGE_LLM_URL); } catch { return { configured: false, reason: 'PRIVILEGE_LLM_URL must be an absolute HTTPS URL. No query, fragment, or URL credential.' }; }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return { configured: false, reason: 'PRIVILEGE_LLM_URL must be HTTPS with no query, fragment, or URL credential.' };
  const remote = env.PRIVILEGE_LLM_ALLOW_REMOTE === '1';
  if (env.PRIVILEGE_LLM_ALLOW_REMOTE !== undefined && !['0', '1'].includes(env.PRIVILEGE_LLM_ALLOW_REMOTE)) return { configured: false, reason: 'PRIVILEGE_LLM_ALLOW_REMOTE must be 0 or 1.' };
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!local && !remote && !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ping-devops\.com$/i.test(url.hostname)) return { configured: false, reason: 'Only loopback or the existing Ping ingress can be used without PRIVILEGE_LLM_ALLOW_REMOTE=1.' };
  if (!local && !remote && url.port && url.port !== '443' && !test) return { configured: false, reason: 'The Ping ingress loopback connection requires port 443.' };
  let maxTokens = env.PRIVILEGE_LLM_MAX_TOKENS === undefined ? 160 : Number(env.PRIVILEGE_LLM_MAX_TOKENS);
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 1024) maxTokens = null;
  if (maxTokens === null) return { configured: false, reason: 'PRIVILEGE_LLM_MAX_TOKENS must be a whole number from 1 to 1024.' };
  return {
    configured: true, url: url.href, origin: url.origin, key: env.PRIVILEGE_LLM_KEY, model: env.PRIVILEGE_LLM_MODEL, maxTokens,
    remote, local, region: setting(env.PRIVILEGE_LLM_REGION, 32) ? env.PRIVILEGE_LLM_REGION : 'not returned by the gateway', timeoutMs: 15000,
  };
}

const errorType = (status) => status === 401 || status === 403 ? 'gateway_refused' : status === 429 ? 'gateway_rate_limited' : status >= 500 ? 'gateway_unavailable' : 'gateway_request_refused';
// Never return the body of a refusal: it may be HTML, an echoed request or provider internals.
export async function call(config, prompt) {
  let res;
  let agent;
  const allowRemote = config.allowRemote?.() ?? (() => {});
  allowRemote(true);
  try {
    const url = new URL(config.url);
    const port = Number(url.port || 443);
    agent = new Agent({ allowH2: false, connections: 1, connect: config.remote ? (opts, cb) => {
      // Keep the configured hostname on the guarded socket even after resolution; an unrelated port or resolved alias is not permitted.
      let settled = false;
      const socket = tlsConnect({ ...opts, host: url.hostname, port, servername: url.hostname, ...(config.lookup ? { lookup: config.lookup } : {}) }, () => { settled = true; cb(null, socket); });
      socket.on('error', (e) => { if (!settled) cb(e); });
      return socket;
    } : (opts, cb) => {
      const connect = config.plainTest ? nodeConnect : (config.tlsConnect || tlsConnect);
      let settled = false;
      // TLS SNI is a DNS host name, never an IP literal. Named Ping ingress keeps the original URL host for SNI and HTTP Host.
      const done = (e) => { if (settled) return; settled = true; cb(e || null, e ? undefined : socket); };
      const socket = connect({ host: '127.0.0.1', port: config.local ? port : 443, ...(isIP(url.hostname) ? {} : { servername: url.hostname }), ...(config.insecureTest ? { rejectUnauthorized: false } : {}) });
      // tls.connect and net.connect have different events; ready is the documented socket-ready signal for both.
      socket.once('ready', () => done());
      socket.once('error', done);
      return socket;
    }, ...config.agent });
    res = await undiciFetch(config.url, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(config.timeoutMs), maxResponseSize: 1024 * 1024,
      dispatcher: agent,
      headers: { authorization: `Bearer ${config.key}`, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ model: config.model, messages: [{ role: 'user', content: prompt }], max_tokens: config.maxTokens }),
    });
    if (res.status >= 300 && res.status < 400) { await res.body?.cancel(); return { ok: false, code: 'gateway_redirect_refused', httpStatus: res.status, upstreamError: null }; }
    if (!res.ok) { await res.body?.cancel(); return { ok: false, code: errorType(res.status), httpStatus: res.status, upstreamError: null }; }
    const body = await res.json();
    const answer = body.choices?.[0]?.message?.content;
    if (typeof answer !== 'string' || !res.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return { ok: false, code: 'gateway_bad_response', httpStatus: res.status, upstreamError: null };
    const usage = body.usage && Number.isInteger(body.usage.total_tokens) && body.usage.total_tokens >= 0 ? { totalTokens: body.usage.total_tokens } : null;
    return { ok: true, code: 'success', httpStatus: res.status, answer, usage, model: typeof body.model === 'string' ? body.model.slice(0, 256) : config.model };
  } catch (e) {
    return { ok: false, code: e instanceof SyntaxError ? 'gateway_bad_response' : e?.name === 'TimeoutError' || e?.cause?.name === 'TimeoutError' ? 'gateway_timeout' : 'gateway_unreachable', httpStatus: null, upstreamError: null };
  } finally {
    allowRemote(false);
    await agent?.close();
  }
}

export function createReal(config, { request = call, allowRemote, now = () => ({ wall: Date.now(), mono: performance.now() }) } = {}) {
  return {
    async call(prompt) {
      const start = now();
      const r = await request(config.remote ? { ...config, allowRemote } : config, prompt);
      const end = now();
      const clock = { startedAt: start.wall, endedAt: end.wall };
      const latencyMs = Math.max(0, end.mono - start.mono);
      const message = r.ok ? 'The configured Privilege gateway returned a model response. Its internal IAM, guard, metering and audit calls are not exposed by this route and are not claimed here.' : 'The configured Privilege gateway did not serve this call. Mock was not called as a fallback; check the route, key, model, assumed-role connection and upstream availability.';
      return {
        ...Object.fromEntries(Object.entries(r).filter(([key]) => key !== 'model')), source: 'real', promptChars: prompt.length, hops: [], ledger: null, usage: r.usage ? { totalTokens: r.usage.totalTokens, reported: true } : { totalTokens: null, reported: false }, audit: null, session: null, evaluation: null, clock, latencyMs,
        servedBy: r.ok ? { provider: 'Privilege-configured Bedrock Runtime route', model: r.model, region: config.region } : null,
        verdict: { title: r.ok ? 'Real gateway response received' : `Real gateway: ${r.code.replaceAll('_', ' ')}`, message, fix: r.ok ? null : 'Verify the existing Privilege route and upstream in their own consoles. This lab does not create or repair them.', stage: 'gateway-http' },
        tokensCharged: r.usage?.totalTokens ?? null,
      };
    },
    view() { return { source: 'real', key: null, aws: null, clockMs: null, audit: [], auditSize: null }; },
  };
}
