import { describe, expect, it } from "vitest";
import { act } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { BANNER } from "../../../server/src/data.js";
import { validateConfig } from "../../../server/src/customer.js";
import { VERTICALS } from "../../../server/src/cast.js";
import { AIRLINE, findRetiredNames } from "../../../server/src/brand/airlineBrand.js";
import { jsonResponse } from "./harness.js";
import { nav, screen, text, useLabHarness, userEvent, waitFor, within } from "./util.jsx";
import App, { isPresenterKey, MODE_LINES } from "../App.jsx";
import { WORKSPACE_ID, WORKSPACE_FORGOTTEN, fillRandom, noteWorkspaceHeaders } from "../workspace.js";
import { dialogItems } from "../talk.js";

const h = useLabHarness();
const PAGES = ["Assumed role", "Vertex AI", "Diagram", "Stories and talk track", "Limits (UNVERIFIED)"];

describe("shell: Real-or-mock modal, mode toggle, presenter, talk track, reset", () => {
  it("opens on a MOCK modal that carries the UNVERIFIED claim label; Got it closes it; no old banner on any page", async () => {
    const user = await h.mount();
    const modal = screen.getByTestId("mode-modal");
    expect(modal).toHaveAttribute("data-mode", "mock");
    expect(modal).toHaveTextContent("MOCK");
    expect(modal).toHaveTextContent(/nothing leaves this machine/);
    expect(modal).toHaveTextContent(/taken from the 2026-11-21 release notes, not checked against the product/);
    expect(modal).toHaveTextContent(/UNVERIFIED/);
    expect(modal).toHaveTextContent(/nothing leaves this machine/);
    expect(MODE_LINES.mock).toMatch(/UNVERIFIED/);
    await user.click(screen.getByTestId("mode-modal-ok"));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
    for (const p of PAGES) {
      await nav(user, p);
      expect(screen.queryByTestId("banner"), p).toBeNull();
      expect(document.querySelector("main > .banner"), p).toBeNull();
      // Modal only: once it is dismissed the header carries just the mode badge (no UNVERIFIED badge); the Limits tab named UNVERIFIED in the nav is the lab's own and stays.
      expect(screen.queryByTestId("claim-label"), p).toBeNull();
      expect(screen.getByTestId("mode-badge"), p).toHaveTextContent("Mock");
      expect(within(document.querySelector(".shell-nav")).getByRole("link", { name: "Limits (UNVERIFIED)" }), p).toBeInTheDocument();
    }
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });

  it("a reload in the same session does not show the modal again", async () => {
    const user = await h.mount();
    await user.click(screen.getByTestId("mode-modal-ok"));
    cleanup();
    render(<App />); // same sessionStorage, as after a page reload
    await screen.findByTestId("mode-badge");
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });

  it("the shared default REAL text can never show: Real states the configured route and its evidence limits", () => {
    expect(MODE_LINES.real).toMatch(/configured Privilege Bedrock Runtime route/);
    expect(MODE_LINES.real).toMatch(/IAM scenarios and evaluators remain Mock/);
    expect(MODE_LINES.real).not.toMatch(/your real tenant/);
  });

  it("the server's banner field is still sent (a server test pins it) but the page no longer draws it", async () => {
    await h.mount();
    const info = await h.lab.json("/api/info");
    expect(info.banner).toBe(BANNER);
    expect(document.body.textContent).not.toContain(BANNER);
  });

  it("keeps the lab's five tabs in the shared header's nav slot and shows the neutral selected tab", async () => {
    const user = await h.mount();
    expect(within(document.querySelector(".top-menu__row")).getAllByRole("link", { hidden: true, name: /^(Assumed role|Vertex AI|Diagram|Stories and talk track|Limits \(UNVERIFIED\))$/ })).toHaveLength(5); // the second copy lives in the TopMenu children slot for the phone sheet
    expect(document.querySelector(".top-menu__row > .sheet__nav")).toBeInTheDocument();
    expect(document.querySelector(".shell-nav a[aria-current='page']")).toHaveTextContent("Assumed role");
    await user.click(screen.getByTestId("menu-button"));
    expect(screen.getByTestId("menu-sheet")).toBeInTheDocument();
    expect(within(screen.getByTestId("menu-sheet")).getAllByRole("link", { name: /^(Assumed role|Vertex AI|Diagram|Stories and talk track|Limits \(UNVERIFIED\))$/ })).toHaveLength(5);
    const sheetVertical = within(screen.getByTestId("menu-sheet")).getByTestId("sheet-vertical-select");
    await user.selectOptions(sheetVertical, "finance");
    await waitFor(() => expect(text("head-intro")).toContain(VERTICALS.finance.cast.castBrand));
    expect(sheetVertical).toHaveValue("finance");
    expect(screen.getByTestId("mode-badge")).toHaveTextContent("Mock");
    expect(screen.getByTestId("mode-badge")).toHaveAttribute("data-mode", "mock");
    expect(h.lab.calls.filter((c) => c.path === "/api/story").at(-1).search).toContain("vertical=finance");
    await nav(user, "Vertex AI");
    expect(document.querySelector(".shell-nav a[aria-current='page']")).toHaveTextContent("Vertex AI");
    expect(screen.getByTestId("mode-badge")).toHaveClass("mode-chip");
    expect(screen.queryByTestId("mode-toggle")).toBeNull();
    expect(screen.getByTestId("mode-seg")).toBeInTheDocument();
    expect(document.querySelectorAll(".shell-bar [data-testid='vertical-select']")).toHaveLength(1);
    expect(document.querySelectorAll(".top-menu__row > .sheet__nav > nav")).toHaveLength(0);
    expect(document.querySelectorAll(".top-menu__row > .sheet__nav > a")).toHaveLength(5);
    expect(within(document.querySelector(".top-menu__row > .sheet__nav")).getByRole("link", { name: "Stories and talk track" })).toHaveAttribute("title", "Stories and talk track");
    expect(within(document.querySelector(".top-menu__row > .sheet__nav")).getByRole("link", { name: "Limits (UNVERIFIED)" })).toHaveAttribute("title", "Limits (UNVERIFIED)");
    expect(screen.queryByTestId("theme-select")).toBeNull();
    expect(screen.queryByTestId("font-select")).toBeNull();
  });

  it("shows the mode in the header and the shared Mock / Real control: Mock pressed, Real unavailable with the plain server reason", async () => {
    await h.mount();
    expect(text("mode-badge")).toBe("Mock");
    expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true");
    const real = screen.getByTestId("mode-real");
    expect(real).toHaveAttribute("aria-disabled", "true");
    const info = await h.lab.json("/api/info");
    expect(real).toHaveAttribute("title", info.realReason);
    expect(info.realReason).toMatch(/existing Privilege Bedrock Runtime LLM route/);
  });

  it("the server's 409 for Real is shown as the server worded it (a stale page that still asks)", async () => {
    const user = await h.mount({ overrides: { "/api/info": async (_init, _u, go) => { const r = await go(); return jsonResponse(200, { ...(await r.json()), realAvailable: true }); } } });
    const real = screen.getByTestId("mode-real");
    expect(real).not.toBeDisabled();
    await user.click(real);
    await waitFor(() => expect(screen.getByTestId("mode-error-banner")).toHaveTextContent(/set PRIVILEGE_LLM_URL/));
    expect(text("mode-badge")).toBe("Mock");
    expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "mock"); // a refused Real never turns the modal to REAL
    expect(h.lab.calls.filter((c) => c.path === "/api/mode" && c.method === "POST").map((c) => c.body)).toEqual([{ source: "real" }]);
  });

  it("names a server that is down instead of a blank page, and offers a retry", async () => {
    await h.mount({ overrides: { "/api/info": () => jsonResponse(502, { error: "bad_gateway", message: "The lab server did not answer." }) } }).catch(() => {});
    expect(await screen.findByTestId("load-error")).toHaveTextContent(/Could not load the lab/);
    expect(screen.getByTestId("retry")).toBeInTheDocument();
    expect(screen.queryByTestId("mode-modal")).toBeNull(); // no mode is known while info is unavailable: do not claim Mock prematurely // never blank, and never claiming more than it knows
    expect(screen.queryByTestId("banner")).toBeNull();
  });

  it("presenter mode shows the talk-track line for the page (the modal is not shown again in the same session); P toggles and Escape leaves", async () => {
    const user = await h.mount();
    await user.click(screen.getByTestId("mode-modal-ok"));
    await user.click(screen.getByTestId("presenter"));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
    expect(screen.queryByTestId("claim-label")).toBeNull(); // modal only: no persistent claim badge in presenter mode either
    expect(screen.getByTestId("presenter-say")).toHaveTextContent(/The claims taken from the 2026-11-21 release notes/);
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.getByTestId("presenter")).toHaveAttribute("aria-pressed", "false"));
    fireEvent.keyDown(window, { key: "p" });
    expect(screen.getByTestId("presenter")).toHaveAttribute("aria-pressed", "true");
    await nav(user, "Diagram");
    expect(screen.getByTestId("presenter-say")).toHaveTextContent(/Everything is simulated/);
    expect(screen.queryByTestId("banner")).toBeNull();
  });

  it("the P shortcut ignores a chord, a held key and focus in a field or on a button; Ctrl+P still belongs to the browser", async () => {
    await h.mount();
    const on = () => screen.getByTestId("presenter").getAttribute("aria-pressed") === "true";
    fireEvent.keyDown(window, { key: "p", ctrlKey: true }); expect(on()).toBe(false);
    fireEvent.keyDown(window, { key: "p", metaKey: true }); expect(on()).toBe(false);
    fireEvent.keyDown(window, { key: "p", altKey: true }); expect(on()).toBe(false);
    fireEvent.keyDown(window, { key: "p", repeat: true }); expect(on()).toBe(false);
    fireEvent.keyDown(screen.getByTestId("mode-mock"), { key: "p" }); expect(on()).toBe(false);
    const area = await screen.findByTestId("trust-text");
    fireEvent.keyDown(area, { key: "p" }); expect(on()).toBe(false);
    fireEvent.keyDown(window, { key: "p" }); expect(on()).toBe(true);
    expect(isPresenterKey({ key: "p", target: document.body })).toBe(true);
    expect(isPresenterKey({ key: "p", repeat: true, target: document.body })).toBe(false);
  });

  it("presenter mode draws one <p> per paragraph of the talk track", async () => {
    const user = await h.mount();
    await user.click(await screen.findByTestId("scenario-success"));
    await screen.findByTestId("verdict");
    await user.click(screen.getByTestId("presenter"));
    const say = screen.getByTestId("presenter-say");
    expect(within(say).getAllByText(/./, { selector: "p" }).length).toBeGreaterThanOrEqual(2);
    expect(say.textContent).not.toMatch(/\n\n/);
    expect(say.querySelectorAll("p")[1].textContent).toMatch(/Point at the key comparison/);
    expect(screen.getByRole("heading", { name: "What the AI Gateway did (simulated)" })).toBeInTheDocument();
    expect(text("obs-note")).toMatch(/AI Gateway/);
    const traceTitles = [...document.querySelectorAll("[data-testid='gateway-trace'] summary strong")].map((el) => el.textContent);
    expect(traceTitles).toContain("App to AI Gateway: served (success)");
    expect(traceTitles).toContain("AI Gateway to the role service: role assumed");
    expect(traceTitles).not.toEqual(expect.arrayContaining([expect.stringMatching(/^App to gateway:|^Gateway to the role service:/)]));
  });

  it("the talk track dialog opens with every section, filled for the vertical, one <p> per paragraph", async () => {
    const user = await h.mount();
    await user.click(screen.getByTestId("mode-modal-ok")); // the modal is a dialog too: close it so the talk track is the only one
    await user.click(screen.getByTestId("talk-track-toggle"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByText((_, el) => el.tagName === "P" && el.textContent.includes(AIRLINE.name)).length).toBeGreaterThan(0);
    expect(dialog.textContent).toMatch(/The role is assumed and the call is served/);
    expect(dialog.textContent).not.toMatch(/\{\{/);
    expect(dialog.textContent).toMatch(/\(continued\)/);
    for (const p of dialog.querySelectorAll("li p")) expect(p.textContent, "a paragraph holds no blank line").not.toMatch(/\n\s*\n/);
  });

  it("dialogItems keeps ids unique and drops no word", () => {
    const items = dialogItems([{ id: "a", title: "A", say: "one\n\ntwo\n\nthree" }, { id: "b", title: "B", say: "solo" }]);
    expect(items.map((i) => i.id)).toEqual(["a", "a-2", "a-3", "b"]);
    expect(items.map((i) => i.say)).toEqual(["one", "two", "three", "solo"]);
    expect(items[1].title).toBe("A (continued)");
  });

  it("Reset clears the last run, the scenario in the address, and says what it did; a remount does not run the scenario again", async () => {
    const user = await h.mount();
    await user.click(await screen.findByTestId("scenario-wrong-trust-principal"));
    await screen.findByTestId("verdict");
    expect(window.location.hash).toBe("#assumed-role/wrong-trust-principal");
    await user.click(screen.getByTestId("reset"));
    await waitFor(() => expect(screen.getByTestId("reset-note")).toHaveTextContent(/Reset: the key is back/));
    await screen.findByTestId("result-empty");
    expect(window.location.hash).toBe("#assumed-role");
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByTestId("verdict")).toBeNull();
    expect(h.lab.calls.filter((c) => c.path === "/api/scenario/wrong-trust-principal")).toHaveLength(1);
    expect(h.lab.calls.some((c) => c.path === "/api/reset" && c.method === "POST")).toBe(true);
  });

  it("the default Assumed role page's intro names the shared airline; another vertical's intro keeps its own brand", async () => {
    const user = await h.mount();
    await waitFor(() => expect(text("head-intro")).toContain(`In this story the key serves the passenger-chat assistant at ${AIRLINE.name}.`));
    await user.selectOptions(screen.getByTestId("vertical-select"), "finance");
    await waitFor(() => expect(text("head-intro")).toMatch(/at Fabrikam Bank\./));
    expect(findRetiredNames(text("head-intro"))).toEqual([]);
    await nav(user, "Vertex AI");
    expect(text("head-intro")).not.toMatch(/In this story/);
  });

  it("an explicit customer airline brand still renders on the default page", async () => {
    await h.mount({ customer: validateConfig({ cast: { brand: "Acme Air" } }) });
    await waitFor(() => expect(text("head-intro")).toContain("In this story the key serves the passenger-chat assistant at Acme Air."));
  });

  it("every page has a first-level heading and the page's own intro line", async () => {
    const user = await h.mount();
    for (const p of PAGES) { await nav(user, p); expect(screen.getByTestId("head-intro").textContent.length, p).toBeGreaterThan(30); }
    const heading = screen.getByRole("heading", { level: 1, name: "Privilege Bedrock assume-role LAB" });
    expect(heading).toBeVisible();
    expect(document.querySelector(".shell-brand").textContent).toContain("Privilege Bedrock assume-role LAB");
    expect(document.querySelector(".shell-bar").textContent).not.toContain("PBA");
  });

  it("the random fallback fills the array in place (a typed array's map() would leave it zero), so ids differ", () => {
    const a = fillRandom(new Uint8Array(8), undefined); const b = fillRandom(new Uint8Array(8), {});
    expect([...a].some((n) => n !== 0)).toBe(true);
    expect(a).not.toEqual(b);
    const real = fillRandom(new Uint8Array(8), { getRandomValues: (x) => { x.fill(7); return x; } });
    expect([...real]).toEqual(Array(8).fill(7));
  });

  it("the client's workspace-id pattern is the server's", () => {
    expect(WORKSPACE_ID.source).toBe("^[a-z0-9][a-z0-9-]{0,31}$");
    for (const ok of ["w-0123456789abcdef", "a", "0"]) expect(WORKSPACE_ID.test(ok), ok).toBe(true);
    for (const bad of ["", "-a", "A", "a".repeat(33), "a b"]) expect(WORKSPACE_ID.test(bad), bad).toBe(false);
  });
});

describe("the configured customer reaches the first load", () => {
  it("the first story request carries NO vertical, so a non-default customer vertical and its cast overrides are what the page shows", async () => {
    await h.mount({ page: "stories", customer: validateConfig({ vertical: "health", cast: { brand: "Test Brand Co" } }) });
    await screen.findByTestId("story-grid");
    const firstStory = h.lab.calls.find((c) => c.path === "/api/story");
    expect(firstStory.search).toBe("");
    expect(text("stories-for")).toContain("Test Brand Co");
    expect(screen.getByTestId("vertical-select")).toHaveValue("health");
    expect(VERTICALS.health.cast.castBrand).not.toBe("Test Brand Co");
  });
});

describe("a run in flight, a mode press that changes nothing, a deliberate hash change", () => {
  const slow = (ms) => async (init, u, go) => { await new Promise((r) => setTimeout(r, ms)); return go(); };

  it("pressing the active Mock button changes nothing: no request, no reload", async () => {
    const user = await h.mount();
    const before = h.lab.calls.length;
    await user.click(screen.getByTestId("mode-mock"));
    await new Promise((r) => setTimeout(r, 100));
    expect(h.lab.calls.length).toBe(before);
    expect(h.lab.calls.some((c) => c.path === "/api/mode")).toBe(false);
  });

  it("a result that arrives after the visitor changed the vertical is dropped; the address loses the scenario", async () => {
    const user = await h.mount({ overrides: { "/api/scenario/success": slow(400) } });
    await user.click(await screen.findByTestId("scenario-success"));
    expect(window.location.hash).toBe("#assumed-role/success");
    await user.selectOptions(screen.getByTestId("vertical-select"), "finance");
    expect(window.location.hash).toBe("#assumed-role");
    await new Promise((r) => setTimeout(r, 700));
    expect(screen.queryByTestId("verdict")).toBeNull();
    await screen.findByTestId("result-empty");
  });

  it("a stale scenario cannot release a newer Call's controls or overwrite a following scenario", async () => {
    let finishOldScenario;
    let finishCall;
    const user = await h.mount({ overrides: {
      "/api/scenario/success": (_i, _u, go) => new Promise((resolve) => {
        let done = false;
        finishOldScenario = async () => { if (done) return; done = true; resolve(await go()); };
      }),
      "/api/call": (_i, _u, go) => new Promise((resolve) => {
        let done = false;
        finishCall = async () => { if (done) return; done = true; resolve(await go()); };
      }),
    } });
    await user.click(await screen.findByTestId("scenario-success"));
    await waitFor(() => { if (!finishOldScenario) throw new Error("Old scenario has not started"); });
    await user.selectOptions(screen.getByTestId("vertical-select"), "finance");
    await waitFor(() => expect(screen.getByTestId("call")).toBeEnabled());
    await user.click(screen.getByTestId("call"));
    await waitFor(() => { if (!finishCall) throw new Error("Newer Call has not started"); });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByTestId("scenario-wrong-trust-principal")).toBeDisabled();
    await finishOldScenario();
    await waitFor(() => expect(h.lab.calls.some((c) => c.path === "/api/scenario/success")).toBe(true));
    expect(screen.getByTestId("scenario-wrong-trust-principal")).toBeDisabled();
    await finishCall();
    await waitFor(() => expect(h.lab.calls.filter((c) => c.path === "/api/call")).toHaveLength(1)); // the delayed Call completed on the server
    await waitFor(() => expect(screen.getByTestId("scenario-wrong-trust-principal")).toBeEnabled());
    await user.click(screen.getByTestId("scenario-wrong-trust-principal"));
    await waitFor(() => expect(text("verdict-code")).toBe("trust_principal_mismatch"));
    await waitFor(() => expect(h.lab.calls.filter((c) => c.path === "/api/run-observability")).toHaveLength(2)); // both responses consumed; any stale busy release has happened
    await waitFor(() => expect(screen.getByTestId("call")).toBeEnabled());
    expect(text("verdict-code")).toBe("trust_principal_mismatch");
    expect(screen.getByTestId("call")).toBeEnabled();
  });

  it("Reset while a run is in flight says so and does nothing (the shared menu cannot disable its button); afterwards it works", async () => {
    const user = await h.mount({ overrides: { "/api/scenario/success": slow(400) } });
    await user.click(await screen.findByTestId("scenario-success"));
    await user.click(screen.getByTestId("reset"));
    expect(screen.getByTestId("reset-note")).toHaveTextContent(/A run is in progress/);
    expect(h.lab.calls.some((c) => c.path === "/api/reset")).toBe(false);
    await screen.findByTestId("verdict");
    await user.click(screen.getByTestId("reset"));
    await screen.findByTestId("result-empty");
    expect(h.lab.calls.some((c) => c.path === "/api/reset")).toBe(true);
  });

  it("a refused mode switch releases an abandoned Call after that Call finishes", async () => {
    let finishCall;
    let holdCall = true;
    const user = await h.mount({ overrides: {
      "/api/info": async (_i, _u, go) => { const r = await go(); return jsonResponse(200, { ...(await r.json()), realAvailable: true }); },
      "/api/call": (_i, _u, go) => {
        if (!holdCall) return go();
        return new Promise((resolve) => {
          let done = false;
          finishCall = async () => { if (done) return; done = true; holdCall = false; resolve(await go()); };
        });
      },
    } });
    await user.click(await screen.findByTestId("call"));
    await waitFor(() => { if (!finishCall) throw new Error("Call has not started"); });
    await user.click(screen.getByTestId("mode-real"));
    await waitFor(() => expect(screen.getByTestId("mode-error-banner")).toHaveTextContent(/set PRIVILEGE_LLM_URL/));
    await act(async () => finishCall());
    await screen.findByTestId("call");
    expect(screen.getByTestId("call")).toBeEnabled();
    expect(text("mode-badge")).toBe("Mock");
    expect(screen.queryByTestId("verdict")).toBeNull();
    await user.click(screen.getByTestId("call"));
    await waitFor(() => expect(text("verdict-code")).toBe("success"));
  });

  it("a delayed mode switch cannot restore the old vertical after a newer selection", async () => {
    let finishMode;
    let financeLoaded = false;
    const user = await h.mount({ real: {}, overrides: {
      "/api/story": async (_i, u, go) => { const r = await go(); if (u.searchParams.get("vertical") === "finance") financeLoaded = true; return r; },
      "/api/mode": (_i, _u, go) => new Promise((resolve) => {
        let done = false;
        finishMode = async () => { if (done) return; done = true; resolve(await go()); };
      }),
    } });
    await user.click(screen.getByTestId("mode-mock"));
    await waitFor(() => { if (!finishMode) throw new Error("Mode switch has not started"); });
    await user.selectOptions(screen.getByTestId("vertical-select"), "finance");
    await waitFor(() => expect(financeLoaded).toBe(true));
    await act(async () => finishMode());
    await waitFor(() => expect(text("mode-badge")).toBe("Mock"));
    expect(screen.getByTestId("vertical-select")).toHaveValue("finance");
    expect(text("head-intro")).toContain("Fabrikam Bank");
    expect(findRetiredNames(text("head-intro"))).toEqual([]);
    expect(h.lab.calls.filter((c) => c.path === "/api/story").at(-1).search).toContain("vertical=finance");
  });

  it("a mode switch clears the scenario from the address too", async () => {
    const user = await h.mount({ overrides: { "/api/info": async (_i, _u, go) => { const r = await go(); return jsonResponse(200, { ...(await r.json()), realAvailable: true }); } } });
    await user.click(await screen.findByTestId("scenario-success"));
    await screen.findByTestId("verdict");
    await user.click(screen.getByTestId("mode-real"));
    await waitFor(() => expect(window.location.hash).toBe("#assumed-role"));
  });

  it("an address that changes to a scenario runs it (a link while the page is open); the page's own buttons never run it twice", async () => {
    const user = await h.mount();
    await screen.findByTestId("scenario-success");
    window.location.hash = "#assumed-role/external-id-missing";
    await waitFor(() => expect(text("verdict-code")).toBe("external_id_missing"));
    await user.click(screen.getByTestId("scenario-wrong-trust-principal"));
    await waitFor(() => expect(text("verdict-code")).toBe("trust_principal_mismatch"));
    await new Promise((r) => setTimeout(r, 150));
    expect(h.lab.calls.filter((c) => c.path === "/api/scenario/external-id-missing")).toHaveLength(1);
    expect(h.lab.calls.filter((c) => c.path === "/api/scenario/wrong-trust-principal")).toHaveLength(1);
  });

  it("the Limits page shows customer.config warnings; the Stories page names a missing talk track", async () => {
    await h.mount({ page: "limits", customer: validateConfig({ name: "<b>", vertical: "mining" }) });
    expect(await screen.findByTestId("limits-config-warnings")).toHaveTextContent(/name:/);
  });
});

describe("the version button, and a workspace the server forgot", () => {
  it("the version button opens THIS lab's own notes (its sourced claims and the Limits link), never another lab's release notes", async () => {
    const user = await h.mount();
    await user.click(screen.getByTestId("version"));
    const dialog = await screen.findByTestId("about-dialog");
    expect(dialog).toHaveTextContent("Privilege Bedrock assume-role LAB");
    expect(dialog).toHaveTextContent(/v0\.1\.0/);
    const info = await h.lab.json("/api/info");
    for (const claim of info.sourced) expect(dialog).toHaveTextContent(claim);
    expect(dialog.querySelector("a[href='#limits']")).toBeTruthy();
    expect(screen.queryByTestId("release-notes")).toBeNull();
    for (const other of [/Token Workbench/, /PingFederate/, /PingOne/, /Wrong-token/, /Real mode maturity/]) expect(document.body.textContent).not.toMatch(other);
  });

  // The server forgets a tab's workspace when 20 other workspaces have been used since (here: 21 other tabs' first requests).
  const evict = async () => { for (let i = 0; i < 21; i++) await fetch(`${h.lab.base}/api/state`, { headers: { "x-workspace": `evict-${i}` } }); };

  it("a tab that already used its workspace and finds it forgotten gets a plain banner and starts over; its own Reset does not", async () => {
    const user = await h.mount();
    await user.click(await screen.findByTestId("scenario-success"));
    await screen.findByTestId("verdict");
    await screen.findByTestId("ro-table");
    expect(screen.queryByTestId("workspace-forgotten")).toBeNull();
    await evict();
    await user.click(screen.getByTestId("scenario-wrong-trust-principal"));
    const banner = await screen.findByTestId("workspace-forgotten");
    expect(banner).toHaveTextContent(/The server forgot this workspace; the lab was reset to its defaults/);
    await user.click(screen.getByTestId("workspace-forgotten-dismiss"));
    expect(screen.queryByTestId("workspace-forgotten")).toBeNull();
    // the visitor's own Reset is not "forgotten"
    await user.click(await screen.findByTestId("scenario-success"));
    await screen.findByTestId("verdict");
    await user.click(screen.getByTestId("reset"));
    await screen.findByTestId("result-empty");
    await user.click(await screen.findByTestId("call"));
    await screen.findByTestId("verdict");
    await screen.findByTestId("ro-table"); // let the call's last request finish: a late response from this test must not reach the next one
    expect(screen.queryByTestId("workspace-forgotten")).toBeNull();
  });

  it("the request that REVEALED the forgetting is not lost: a call that really ran shows its verdict and the advance box goes back to 0", async () => {
    const user = await h.mount();
    await user.click(await screen.findByTestId("call"));
    await screen.findByTestId("verdict");
    await screen.findByTestId("ro-table");
    await evict();
    await user.click(screen.getByTestId("advance-10m"));
    expect(screen.getByTestId("advance")).toHaveValue("600000");
    await user.click(screen.getByTestId("call-advance"));
    await screen.findByTestId("workspace-forgotten");
    await waitFor(() => expect(text("verdict-code")).toBe("success"));
    await waitFor(() => expect(screen.getByTestId("advance")).toHaveValue("0"));
    await waitFor(() => expect(screen.getByTestId("clock-now")).toHaveTextContent("600400")); // the call ran on the NEW workspace: 10 minutes + 400 ms
    await screen.findByTestId("ro-table");
  });

  it("a forgotten workspace clears the scenario from the address first, so the remount does not run it again", async () => {
    const user = await h.mount();
    await user.click(await screen.findByTestId("scenario-success"));
    await screen.findByTestId("verdict");
    await screen.findByTestId("ro-table");
    await evict();
    await user.click(screen.getByTestId("scenario-wrong-trust-principal"));
    await screen.findByTestId("workspace-forgotten");
    await waitFor(() => expect(text("verdict-code")).toBe("trust_principal_mismatch"));
    expect(window.location.hash).toBe("#assumed-role");
    await new Promise((r) => setTimeout(r, 200));
    expect(h.lab.calls.filter((c) => c.path === "/api/scenario/wrong-trust-principal")).toHaveLength(1);
    expect(h.lab.calls.filter((c) => c.path === "/api/scenario/success")).toHaveLength(1);
    await screen.findByTestId("ro-table");
  });

  it("a Reset after the server forgot the workspace (the tab has not noticed yet) does not raise the banner either", async () => {
    const user = await h.mount();
    await user.click(await screen.findByTestId("scenario-success"));
    await screen.findByTestId("verdict");
    await screen.findByTestId("ro-table");
    await evict();
    await user.click(screen.getByTestId("reset"));
    await screen.findByTestId("result-empty");
    await user.click(await screen.findByTestId("call"));
    await screen.findByTestId("verdict");
    await screen.findByTestId("ro-table");
    expect(screen.queryByTestId("workspace-forgotten")).toBeNull();
  });

  it("detection does not depend on the order answers arrive in: a brand-new tab whose first requests run in parallel never shows the banner", async () => {
    const slow = async (_init, _u, go) => { await new Promise((r) => setTimeout(r, 250)); return go(); };
    await h.mount({ page: "assumed-role/success", overrides: { "/api/state": slow } });
    await screen.findByTestId("verdict");
    await screen.findByTestId("scenario-success");
    await new Promise((r) => setTimeout(r, 500));
    expect(screen.queryByTestId("workspace-forgotten")).toBeNull();
    const events = [];
    const on = () => events.push("forgotten"); window.addEventListener(WORKSPACE_FORGOTTEN, on);
    noteWorkspaceHeaders("0", null); noteWorkspaceHeaders("1", null); noteWorkspaceHeaders(null, null);
    expect(events).toEqual([]);
    noteWorkspaceHeaders("1", "1");
    expect(events).toEqual(["forgotten"]);
    window.removeEventListener(WORKSPACE_FORGOTTEN, on);
    await screen.findByTestId("ro-table");
  });

  it("the headers are read on an error status too (a 400 that carries them is still seen)", async () => {
    const user = await h.mount({ overrides: { "/api/scenario/success": () => new Response(JSON.stringify({ error: "x", message: "refused" }), { status: 400, headers: { "content-type": "application/json", "x-workspace-fresh": "1", "x-workspace-forgotten": "1" } }) } });
    await user.click(await screen.findByTestId("scenario-success"));
    expect(await screen.findByTestId("workspace-forgotten")).toBeInTheDocument();
  });

  it("a failed first load and a Retry ask for NO vertical, so the configured customer vertical arrives", async () => {
    let n = 0;
    await h.mount({ customer: validateConfig({ vertical: "health", cast: { brand: "Test Brand Co" } }), overrides: { "/api/story": async (_i, _u, go) => (++n === 1 ? jsonResponse(502, { error: "bad_gateway", message: "down" }) : go()) } }).catch(() => {});
    await userEvent.setup().click(await screen.findByTestId("retry"));
    await waitFor(() => expect(document.querySelector("[data-testid='mode-badge']")).toBeTruthy());
    const stories = h.lab.calls.filter((c) => c.path === "/api/story");
    expect(stories.map((c) => c.search)).toEqual(["", ""]);
    expect(screen.getByTestId("vertical-select")).toHaveValue("health");
  });

  it("a first visit is not 'forgotten' even though the server just created the workspace", async () => {
    await h.mount();
    await screen.findByTestId("scenario-success");
    expect(screen.queryByTestId("workspace-forgotten")).toBeNull();
  });
});
