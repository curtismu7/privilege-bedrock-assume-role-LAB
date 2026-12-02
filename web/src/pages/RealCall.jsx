import { useState } from "react";
import { Card } from "../components/Bits.jsx";
import useDraft from "../hooks/useDraft";
import Result from "./Result.jsx";

// Real is the configured provider route only. Its browser never supplies the route, AWS fields, model or Privilege key.
export default function RealCall({ lab }) {
  const [prompt, setPrompt] = useDraft(lab, "prompt", lab.info.defaultPrompt);
  const [error, setError] = useState(null);
  const run = async () => {
    setError(null);
    const r = await lab.runCall({ prompt });
    if (!r.ok) setError(r.message);
  };
  return (
    <div className="cols cols--result">
      <Card kicker="Real · configured Privilege route" title="Call through the assumed-role key" testId="real-call-panel">
        <p>The server sends this prompt to its existing Privilege Bedrock Runtime route. The Privilege key owns the assumed-role connection; this app does not receive an AWS credential, role ARN or external ID.</p>
        <label>Prompt (up to {lab.info.limits.maxPromptChars} characters)
          <textarea rows={6} value={prompt} onChange={(e) => setPrompt(e.target.value)} data-testid="prompt" maxLength={lab.info.limits.maxPromptChars + 1000} />
        </label>
        <button type="button" className="primary" disabled={lab.busy || !prompt.trim()} onClick={run} data-testid="call">{lab.busy ? "Calling…" : "Call now"}</button>
        {error && <p className="field-error" role="alert" data-testid="call-error">{error}</p>}
        <p className="muted">Example IAM policies, failure scenarios, stored-credential shapes, provider faults and the lab clock are Mock-only. Nothing is simulated when this call fails, and Mock is not tried as a fallback.</p>
        <button type="button" onClick={() => lab.switchMode("mock")} data-testid="real-open-mock">Explore those in Mock</button>
        <p className="muted">The unconfigured Real gate still answers 409. Configuration lives in this lab's ignored <code>.env</code>; see <code>.env.example</code> and <code>docs/REAL-SETUP.md</code>.</p>
      </Card>
      <div className="stack"><Result last={lab.last} obs={lab.obs} source="real" page="assumed-role" /></div>
    </div>
  );
}
