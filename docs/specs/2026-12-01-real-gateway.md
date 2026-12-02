# Real Privilege gateway spec

**Status:** draft  **Owner:** Curtis Muir (decides)  **Tier:** 2

## Goal
Let a presenter call an already-configured Privilege Bedrock Runtime LLM endpoint from Real mode. The app holds only its gateway key; the Privilege key owns the assumed-role connection. Keep the existing Mock evaluator, failure stories, tests and offline guarantee intact.

## Acceptance criteria
1. Without `PRIVILEGE_LLM_URL`, `PRIVILEGE_LLM_KEY` and `PRIVILEGE_LLM_MODEL`, the server starts in Mock, Real is disabled with setup instructions, and `POST /api/mode {source:"real"}` remains 409. A `*.ping-devops.com` route defaults to the existing local ingress `127.0.0.1:443`; `PRIVILEGE_LLM_ALLOW_REMOTE=1` is a separate explicit opt-in to leave the machine.
2. With all required settings, the server starts a new workspace in Real and each workspace can switch both ways; unconfigured fresh workspaces start Mock. A mode switch reloads page data and does not affect another workspace. A configured but failing gateway stays selected and reports that run's refusal; it never silently invokes Mock. Real is unavailable if a remote endpoint is configured without its opt-in.
3. Real Call now sends exactly the configured model, one user message, and `max_tokens` to the configured HTTPS origin. No AWS credential, external ID, role ARN, policy, browser-supplied URL, or gateway key is accepted from the browser or returned in an API response or log.
4. A successful Real response reports its answer, upstream HTTP status, and measured duration. Report usage only when the response supplies token usage; otherwise say it was not returned. Do not portray a six-hop Mock trace or IAM evaluation as Real evidence.
5. Real mode hides mock-only IAM editing, key-shape comparison, scenarios, provider-state and lab-clock controls, with an explicit route back to Mock. Real supports the existing assumed-role connection only; a stored-credential substitution and all mock-only fields receive a bounded 400/409 before leaving the app.
6. The default transport resolves the gateway hostname and writes the TLS SNI/Host from the original URL; only its resolved loopback socket leaves the app socket boundary. With `PRIVILEGE_LLM_ALLOW_REMOTE=1`, normal HTTPS to the one configured hostname is permitted. Switching to Mock makes no outbound connection, including a mock Call now after a successful Real call. The existing six-route netguard self-test and all Mock scenarios still pass.
7. `npm test`, production build, content-pack, doctor, canonical pins/UI checks and attribution checks pass. Browser checks cover an unavailable Real gate, both mode switches, and success/refusal through a fake local HTTPS gateway. No external call is made by tests.

## Unhappy paths
- Missing/partial/invalid configuration (HTTP URL, credentials in URL, query, redirect origin, overlong values): Real unavailable, Mock still works, no secret is echoed.
- Gateway authentication/authorization/policy refusal, rate limit, model/role misconfiguration, timeout, TLS/DNS failure, malformed success response, and absent token usage: a named Real run failure, no Mock fallback, no response-body or credential echo.
- Repeated calls are independent; the app invents no cached IAM session, retry, provider identity or fallback evidence.
- Redirects are refused. Upstream status/code may be shown, but arbitrary HTML and raw upstream bodies are not rendered or logged.

## Out of scope
Creating IAM roles, model access, Privilege applications, keys or grants; direct AWS calls or AWS SDK credentials; claiming the gateway's internal hop order, session semantics, AI Guard execution, metering or audit without returned evidence; live credentials in source or captured artifacts; Real Vertex; streaming; deployment or merge. The missing shared AWS setup runbook must not be reconstructed as verified product configuration.
