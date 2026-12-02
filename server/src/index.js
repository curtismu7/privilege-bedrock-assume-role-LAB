import { installNetguard } from './netguard.js';
import { startHttpServer, createApp } from './app.js';
import { allPassed, runChecks } from './doctor.js';
import { loadCustomerConfig } from './customer.js';
import { allowedExtraHosts, assertBindAllowed, bindHost, resolvePort } from './safety.js';
import { loadRealConfig } from './real.js';

const TAG = '[privilege-bedrock-assume-role-lab]';
const guard = installNetguard(); // Mock makes zero outbound calls; only Real's configured remote hostname can be briefly allowed.

// A bad LAB_ALLOWED_HOSTS is a start-up error with a message, not a 421 on every request.
try { allowedExtraHosts(process.env); } catch (e) { console.error(`${TAG} refusing to start: ${e.message}`); process.exit(1); }

const checks = runChecks();
if (!allPassed(checks)) {
  for (const c of checks.filter((x) => x.level === 'fail')) console.error(`${TAG} refusing to start: ${c.id}: ${c.detail}`);
  process.exit(1);
}
const host = assertBindAllowed(bindHost(), process.env);
// customer.config.json (rule 12): a bad field falls back to its default; say so at start-up (the Limits page shows the same warnings).
const customer = loadCustomerConfig({ env: process.env });
for (const w of customer.warnings) console.warn(`${TAG} customer.config: ${w}`);
const realConfig = loadRealConfig(process.env);
const { url } = await startHttpServer({ port: resolvePort(), host, app: createApp({ customer, realConfig, netguard: guard }) });
console.log(`${TAG} lab at ${url} (${realConfig.configured ? 'Real or Mock' : 'Mock only'}; bound to ${host}; Mock makes no outbound calls)`);
console.log(`${TAG} health: ${url}api/health`);
