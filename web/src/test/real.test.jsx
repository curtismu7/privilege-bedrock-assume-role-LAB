import { describe, expect, it } from "vitest";
import { act } from "react";
import { screen, text, useLabHarness, userEvent, waitFor } from "./util.jsx";

const h = useLabHarness();
const real = {
  async call(prompt) {
    return {
      source: "real", ok: prompt !== "refuse", code: prompt === "refuse" ? "gateway_refused" : "success",
      httpStatus: prompt === "refuse" ? 403 : 200, answer: prompt === "refuse" ? null : "Observed answer from fake gateway",
      model: "test-model", usage: { totalTokens: 73, reported: true }, tokensCharged: 73,
      hops: [], ledger: null, audit: null, session: null, evaluation: null,
      clock: { startedAt: 1_766_070_000_000, endedAt: 1_766_070_000_025 }, latencyMs: 25,
      servedBy: { provider: "Privilege-configured Bedrock Runtime route", model: "test-model", region: "not returned by the gateway" },
      verdict: { title: prompt === "refuse" ? "Real gateway refused" : "Real gateway response received", message: "Only this HTTP response was observed; no product log was read.", fix: prompt === "refuse" ? "Verify the route in its own console." : null, stage: "gateway-http" },
    };
  },
  view() { return { source: "real", key: null, aws: null, clockMs: null, audit: [], auditSize: null }; },
};

describe("Real gateway page (fake in-process adapter; no outbound call)", () => {
  it("renders configured Real evidence and a refusal, without fabricated Mock IAM/session/audit evidence", async () => {
    const user = await h.mount({ real });
    expect(await screen.findByTestId("mode-badge")).toHaveTextContent("Real");
    const modal = await screen.findByRole("dialog", { name: "REAL" });
    await user.click(screen.getByRole("button", { name: "Got it" }));
    await screen.findByTestId("real-call-panel");
    expect(screen.queryByTestId("call-path")).not.toBeInTheDocument();
    expect(screen.queryByTestId("audit")).not.toBeInTheDocument();
    await user.clear(screen.getByTestId("prompt"));
    await user.type(screen.getByTestId("prompt"), "hello");
    await user.click(screen.getByTestId("call"));
    expect(await screen.findByTestId("real-answer")).toHaveTextContent("Observed answer from fake gateway");
    expect(text("gateway-http")).toBe("200");
    expect(text("real-usage")).toMatch(/73 reported by the gateway/);
    expect(text("verdict-stage")).toBe("gateway-http");
    expect(screen.queryByTestId("hop-strip")).not.toBeInTheDocument();
    expect(screen.queryByTestId("meters")).not.toBeInTheDocument();
    expect(screen.queryByTestId("verdict-session")).not.toBeInTheDocument();
    expect(screen.queryByTestId("verdict-audit")).not.toBeInTheDocument();
    expect(await screen.findByTestId("ro-lane-resource")).toHaveAttribute("data-coverage", "response");
    expect(screen.getByTestId("ro-lane-authorize")).toHaveAttribute("data-coverage", "not-logged");

    await user.clear(screen.getByTestId("prompt"));
    await user.type(screen.getByTestId("prompt"), "refuse");
    await user.click(screen.getByTestId("call"));
    await waitFor(() => expect(text("verdict-code")).toBe("gateway_refused"));
    expect(text("gateway-http")).toBe("403");
    expect(text("verdict-message")).toMatch(/no product log was read/);
    expect(screen.queryByTestId("hop-strip")).not.toBeInTheDocument();
    expect(screen.queryByTestId("real-answer")).not.toBeInTheDocument();
  });

  it("drops a delayed Real result after switching to the genuine Mock call", async () => {
    let finish;
    const user = await h.mount({ real: { ...real, call: () => new Promise((resolve) => { finish = () => resolve(real.call("hello")); }) } });
    await screen.findByTestId("real-call-panel");
    await user.click(screen.getByRole("button", { name: "Got it" }));
    await user.click(screen.getByTestId("call"));
    await waitFor(() => { if (!finish) throw new Error("Real has not started"); });
    await user.click(screen.getByTestId("real-open-mock"));
    expect(await screen.findByTestId("call-panel")).toBeInTheDocument();
    finish();
    await waitFor(() => expect(text("mode-badge")).toBe("Mock"));
    expect(screen.queryByTestId("real-answer")).not.toBeInTheDocument();
    expect(screen.queryByTestId("verdict")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("call")).toBeEnabled());
    await user.click(screen.getByTestId("call"));
    await screen.findByTestId("verdict-code");
    expect(text("verdict-code")).toBe("success");
    expect(screen.getByTestId("hop-strip")).toBeInTheDocument();
  });

  it("drops a delayed Real result after a vertical change and leaves the next Call usable", async () => {
    let finish;
    const user = await h.mount({ real: { ...real, call: () => new Promise((resolve) => { finish = () => resolve(real.call("hello")); }) } });
    await screen.findByTestId("real-call-panel");
    await user.click(screen.getByRole("button", { name: "Got it" }));
    await user.click(screen.getByTestId("call"));
    await waitFor(() => { if (!finish) throw new Error("Real has not started"); });
    await user.selectOptions(screen.getByTestId("vertical-select"), "finance");
    await waitFor(() => expect(screen.getByTestId("call")).toBeEnabled());
    expect(screen.queryByTestId("verdict")).not.toBeInTheDocument();
    await act(async () => finish());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.getByTestId("call")).toBeEnabled();
    expect(screen.queryByTestId("real-answer")).not.toBeInTheDocument();
    await user.click(screen.getByTestId("real-open-mock"));
    await screen.findByTestId("call-panel");
    await waitFor(() => expect(screen.getByTestId("call")).toBeEnabled());
    await user.click(screen.getByTestId("call"));
    await screen.findByTestId("verdict-code");
    expect(text("verdict-code")).toBe("success");
  });

  it("drops a delayed Real refusal after an external mode switch and a newer Mock refusal", async () => {
    let finish;
    const user = await h.mount({ real: { ...real, call: () => new Promise((resolve) => { finish = () => resolve(real.call("refuse")); }) } });
    await screen.findByTestId("real-call-panel");
    await user.click(screen.getByRole("button", { name: "Got it" }));
    await user.click(screen.getByTestId("call"));
    await waitFor(() => { if (!finish) throw new Error("Real has not started"); });
    const headers = { origin: h.lab.base, "content-type": "application/json", "x-workspace": h.lab.ws() };
    const external = (path, body) => fetch(h.lab.base + path, { method: "POST", headers, body: JSON.stringify(body) });
    await external("/api/mode", { source: "mock" });
    const mock = await (await external("/api/call", { prompt: "newer Mock", aws: { trust: { Version: "2012-10-17", Statement: [{ Effect: "Deny", Principal: "*", Action: "sts:AssumeRole" }] } } })).json();
    expect(mock.code).toBe("trust_explicit_deny");
    await act(async () => finish());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(h.lab.calls.some((call) => call.path === "/api/run-observability")).toBe(false);
    expect(screen.queryByTestId("verdict")).not.toBeInTheDocument();
    expect(screen.queryByTestId("real-answer")).not.toBeInTheDocument();
    expect(screen.queryByTestId("call-error")).not.toBeInTheDocument();
  });

  it("does not render a stale Real refusal after another client starts a newer run", async () => {
    let finish;
    const realCall = real.call;
    const user = await h.mount({ real: { ...real, call: (prompt) => prompt === "late refusal" ? new Promise((resolve) => { finish = () => resolve(realCall("refuse")); }) : realCall(prompt) } });
    await screen.findByTestId("real-call-panel");
    await user.click(screen.getByRole("button", { name: "Got it" }));
    await user.clear(screen.getByTestId("prompt"));
    await user.type(screen.getByTestId("prompt"), "late refusal");
    await user.click(screen.getByTestId("call"));
    await waitFor(() => { if (!finish) throw new Error("Real has not started"); });
    await fetch(h.lab.base + "/api/call", { method: "POST", headers: { origin: h.lab.base, "content-type": "application/json", "x-workspace": h.lab.ws() }, body: JSON.stringify({ prompt: "newer external Real" }) });
    finish();
    await waitFor(() => expect(screen.queryByTestId("verdict")).not.toBeInTheDocument());
    expect(screen.queryByTestId("call-error")).not.toBeInTheDocument();
    expect(h.lab.calls.some((call) => call.path === "/api/run-observability")).toBe(false);
  });

  it("returns to the genuine Mock evaluator through the explicit button and top navigation", async () => {
    const user = await h.mount({ real });
    await screen.findByTestId("real-call-panel");
    await user.click(screen.getByRole("button", { name: "Got it" }));
    await user.click(screen.getByTestId("real-open-mock"));
    await waitFor(() => expect(text("mode-badge")).toBe("Mock"));
    expect(await screen.findByTestId("scenarios")).toBeInTheDocument();
    expect(screen.queryByTestId("real-call-panel")).not.toBeInTheDocument();

    await user.click(screen.getByTestId("mode-real"));
    await screen.findByTestId("real-call-panel");
    await user.click(screen.getAllByRole("link", { name: "Vertex AI (switch to Mock)" })[0]);
    await waitFor(() => expect(text("mode-badge")).toBe("Mock"));
    expect(screen.queryByTestId("real-call-panel")).not.toBeInTheDocument();
  });
});
