# Optional Real gateway setup

**Status: the adapter is implemented; the live Privilege/Bedrock wire contract is UNVERIFIED. No live call has been made.** Mock is the unchanged, offline demonstration. Real is optional and never creates a Privilege application, key, grant, IAM role, policy, model access or AWS credential.

## Before configuring

Obtain an existing Privilege **AWS Bedrock (Runtime)** LLM route, its gateway key and an accepted model identifier from the owner. Use that system's own documented setup and console to establish the assumed-role connection; this lab cannot verify or repair it. Do not copy a key into source, a browser form, chat, a test or an artifact.

The intended request is OpenAI-compatible chat completions:

```json
{
  "model": "<model configured on the server>",
  "messages": [{ "role": "user", "content": "<prompt>" }],
  "max_tokens": 160
}
```

The endpoint path must be included in `PRIVILEGE_LLM_URL`. The exact path and whether this body is accepted by the owner's gateway remain **UNVERIFIED** until a deliberately authorized live test succeeds. The adapter reads only `choices[0].message.content`, the returned `model`, and `usage.total_tokens` when present. It does not infer an IAM session, role decision, AI Guard outcome, budget, or audit entry from a successful response.

## Local process

Create `.env` beside this repo's `docker-compose.yml` (it is ignored). Keep the key only in the server environment:

```sh
PRIVILEGE_LLM_URL=https://gateway.example/llm/bedrock-runtime/openai/v1/chat/completions
PRIVILEGE_LLM_KEY=replace-through-your-secret-process
PRIVILEGE_LLM_MODEL=replace-with-an-accepted-model
# Optional: PRIVILEGE_LLM_MAX_TOKENS=160   (whole number, 1..1024)
# Optional: PRIVILEGE_LLM_REGION=...       (label only; not proof of the AWS region)
```

- HTTPS is required. No URL query, fragment, username or password is accepted.
- A loopback URL can target its own HTTPS port. This is useful only for an explicitly local proxy or fake gateway.
- A non-loopback `*.ping-devops.com` URL connects through the existing local ingress at `127.0.0.1:443`, retaining the configured Host/SNI. **That ingress must already exist; this lab neither installs nor verifies it.**
- Any other remote route requires `PRIVILEGE_LLM_ALLOW_REMOTE=1`. This deliberately permits normal DNS and HTTPS to the exact configured hostname for the duration of a call. Other outbound routes remain blocked.
- Partial or invalid settings disable Real with a reason. Valid settings start the app in Real; use the menu to switch to Mock. A gateway failure stays a Real refusal and never silently retries through Mock.

Restart the server after editing `.env`. Save any newly supplied live key in the owner's normal secret store; no generated secret is needed by this lab.

## Docker limitation

The default Docker network's `127.0.0.1` is the container, not this Mac. Therefore the `*.ping-devops.com` local-ingress option is **not provisioned by the supplied Docker Compose file**. An independently configured loopback HTTPS endpoint can be reached through an explicit container network configuration, but no such setup is included or verified here. The offline Mock Docker standalone remains unchanged; Real is not claimed to be a working Docker feature yet.

## Browser boundary

The browser can submit only a prompt to Real Call now. URL, model, role ARN, external ID, credentials, key replacement, policy, provider state and clock fields are refused. Real has no evaluators, scenarios or simulated six-hop trace. Switch to Mock for those controls.

The UI reports only the gateway HTTP status, measured application call time, model answer and returned token usage. A refusal shows a bounded category/status; redirect responses and arbitrary upstream bodies are not displayed or logged. Timeouts, unavailable upstreams and malformed success responses do not invoke Mock.

## Evidence limits

A successful HTTP response proves only that the configured endpoint returned that response to this app. It does not independently prove which IAM role, trust policy, external ID, AWS region, guard, metering pipeline or product log was used. Verify those in their own consoles/logs if authorized; never present the simulator's six hops or failure scenarios as Real evidence.
