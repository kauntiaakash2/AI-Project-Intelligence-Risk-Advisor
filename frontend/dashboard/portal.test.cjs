const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom");

const asset = file => readFileSync(resolve(__dirname, "../../app/static", file), "utf8");
const hostile = '<img src=x onerror="alert(1)">';
const tick = () => new Promise(resolve => setImmediate(resolve));

async function page(t, name, fixtures = {}, cache = {}) {
  const errors = [], calls = [];
  const console = new VirtualConsole();
  console.on("jsdomError", error => errors.push(error.message));
  const { window } = new JSDOM(asset(name + ".html"), {
    url: "http://localhost/" + name + ".html", pretendToBeVisual: true,
    runScripts: "outside-only", virtualConsole: console,
  });
  const { document } = window;
  const find = selector => document.querySelector(selector);
  t.after(() => {
    const text = document.body.textContent;
    const injected = find('img[src="x"]');
    window.close();
    assert.deepEqual(errors, []);
    assert.equal(injected, null);
    assert.ok(!text.includes("undefined"));
  });
  window.matchMedia = () => ({ matches: true, addEventListener() {} });
  window.scrollTo = () => {};
  window.HTMLCanvasElement.prototype.getContext = () => null;
  window.mountDashboardBento = () => () => {};
  for (const [key, value] of Object.entries(cache)) {
    window.sessionStorage.setItem("advisor.northstar." + key, JSON.stringify(value));
  }
  const api = {
    "/health": { status: "ok" }, "/settings/llm": { provider: "groq" },
    "/dashboard": { document_count: 0, analysis: null }, "/documents": [],
    "/analysis-plan": { windows: 0, calls: 0 }, ...fixtures,
  };
  window.fetch = async (url, options = {}) => {
    const path = url.replace("/projects/northstar", "");
    calls.push((options.method || "GET") + " " + path);
    if (!(path in api)) errors.push("Unexpected request " + path);
    return { ok: !api[path]?.detail, json: async () => api[path],
      headers: { get: key => key === "X-Model-Calls" ? fixtures.modelCalls : null } };
  };
  window.eval(asset("portal.js"));
  window.eval(asset("assistant-widget.js"));
  await tick();
  assert.ok(calls.every(call => call.startsWith("GET ")));
  assert.match(find(".assistant-widget-form button").textContent, /model/);
  return { find, calls, window, api };
}

for (const [name, selector] of Object.entries({
  agents: "#runAllAgentsBtn", health: "#scoreHealthBtn",
  dashboard: "#updateInsights", documentation: "#generateDocsBtn",
})) {
  test(name + " loads without model requests", async t => {
    const { find } = await page(t, name);
    assert.match(find(selector).textContent, /model/i);
    assert.equal(find("#runWindowsBtn"), null);
  });
}

for (const legacy of [false, true]) {
  test("saved findings, legacy=" + legacy, async t => {
    const goal = { description: hostile, verified: true };
    const scope = { goals: [goal] };
    if (!legacy) {
      Object.assign(goal, { conflict: true, related: "Check stock", field_unverified: ["owner"] });
      scope.coverage = { documents: ["file.txt"], chunks_shown: 2, chunks_total: 4 };
    }
    const { find, window, calls, api } = await page(t, "agents", {
      "/dashboard": { analysis: { scope } }, "/analysis-plan": { windows: 2, calls: 6 },
    });
    const text = find("#agentFindings").textContent;
    assert.ok(text.includes(hostile));
    if (!legacy) {
      for (const part of ["Conflicting accounts", "Related issue: Check stock",
        "owner · not found in the quoted text", "Documents included: file.txt; chunks shown 2 of 4"]) {
        assert.ok(text.includes(part), part);
      }
    }
    window.confirm = message => { assert.match(message, /This will make 6 model calls/); return false; };
    find("#runWindowsBtn").click();
    assert.ok(!calls.some(call => call.startsWith("POST")));
    window.confirm = () => true;
    api["/analyze?agent=all&confirmed_calls=6"] = { scope };
    find("#runWindowsBtn").click();
    await tick();
    assert.equal(calls.at(-1), "POST /analyze?agent=all&confirmed_calls=6");
  });
}

test("chat keeps legacy answers, facts and opposing source quotes", async t => {
  const { find, window, calls } = await page(t, "agents", {
    "/ask": { answer: hostile, grounded: true, answer_confidence: "low", conflict: true,
      facts: { overdue: 0, unowned: 2, statuses: { open: 3 } },
      citations: [{ source: "a.txt", evidence: "Monday" }, { source: "b.txt", evidence: "Friday" }] },
  }, { conversation: [{ question: "When?", answer: "Earlier answer" }] });
  find(".assistant-launcher").click();
  assert.ok(find(".chat-answer").textContent.includes("Earlier answer"));
  assert.ok(calls.every(call => call.startsWith("GET ")));
  find("#assistantWidgetInput").value = "Status?";
  find(".assistant-widget-form").requestSubmit();
  await tick();
  assert.equal(calls.at(-1), "POST /ask");
  find(".assistant-launcher").click();
  find(".assistant-launcher").click();
  for (const part of [hostile, "Answer confidence: low", "Overdue: 0", "Unowned: 2", "open: 3"]) {
    assert.ok(window.document.body.textContent.includes(part), part);
  }
  assert.equal(find(".assistant-conflict").children.length, 2);
  assert.match(find(".assistant-conflict").textContent, /Monday.*a.txt.*Friday.*b.txt/);
});

test("older drafts and new suggestion fields render and download", async t => {
  const { find, window } = await page(t, "documentation", {
    "/documentation": {
      user_stories: [{ story: hostile, acceptance_criteria: ["Check input"], drafted: true }],
      risk_register: [{ risk: "Delay", likelihood: 3, impact_rating: 4, score: 12, drafted: true,
        drafted_fields: ["mitigation"], mitigation: "Reschedule", early_warning: "No reply" }],
      action_items: [{ task: "Review" }],
    },
  }, { documentation: { risk_register: [{ risk: hostile, owner: null }] } });
  const results = find("#generatedDocsResults");
  assert.ok(results.textContent.includes(hostile));
  find("#generateDocsBtn").click();
  await tick();
  const checks = ["Suggestion", "Likelihood: 3", "Impact rating: 4", "Score: 12", "Owner: Unassigned",
    "Mitigation: Reschedule", "Early warning: No reply", "Acceptance: Check input", hostile];
  const downloads = [];
  window.Blob = Blob;
  window.URL.createObjectURL = blob => { downloads.push(blob.text()); return "blob:local"; };
  window.HTMLAnchorElement.prototype.click = () => {};
  window.document.querySelectorAll("[data-draft]").forEach(button => button.click());
  assert.equal(downloads.length, 3);
  const markdown = (await Promise.all(downloads)).join("\n");
  for (const part of checks) {
    assert.ok(results.textContent.includes(part), part);
    assert.ok(markdown.includes(part), part);
  }
  assert.ok(!markdown.includes("undefined"));
});

test("workspace reports outdated files and rebuilds only on request", async t => {
  const { find, calls } = await page(t, "workspace", {
    "/documents": [{ filename: hostile, chunks: 2, source_type: "txt" }],
    "/index-status": { out_of_date: true, outdated_files: [hostile] },
    "/reindex": { out_of_date: false, reindexed: 1 },
  });
  assert.ok(find(".doc-name").textContent.includes(hostile));
  assert.ok(find("#indexMessage").textContent.includes(hostile));
  const button = find("#reindexBtn");
  assert.ok(!button.hidden && !find("#indexNotice").hidden);
  button.click();
  assert.ok(button.disabled && !find("#indexNotice progress").hidden);
  await tick();
  assert.ok(button.hidden && find("#indexNotice progress").hidden);
  assert.match(find("#indexMessage").textContent, /Documents re-indexed: 1/);
  assert.deepEqual(calls.filter(c => c.startsWith("POST")), ["POST /reindex"]);
});

test("workspace leaves current indexes alone", async t => {
  const { find } = await page(t, "workspace", { "/index-status": { out_of_date: false } });
  assert.ok(find("#indexNotice").hidden);
});

test("missing originals leave a readable, retryable workspace warning", async t => {
  const { find } = await page(t, "workspace", {
    "/index-status": { out_of_date: true },
    "/reindex": { detail: "Missing original bytes for " + hostile },
  });
  find("#reindexBtn").click();
  await tick();
  assert.ok(!find("#reindexBtn").disabled && !find("#reindexBtn").hidden);
  assert.ok(find("#indexMessage").textContent.includes(hostile));
  assert.ok(find("#indexNotice progress").hidden);
});

test("health ignores an obsolete perfect score when delivery evidence is missing", async t => {
  const { find, calls } = await page(t, "health", {
    "/dashboard": { health: { score: null, method: "Insufficient delivery evidence.",
      warnings: ["Unverified risks excluded."] }, analysis: {} },
  }, { health: { score: 100, industry_score: 100 } });
  const text = find("#scoreHealthResults").textContent;
  assert.match(text, /Insufficient delivery evidence/);
  assert.doesNotMatch(text, /Evidence gaps|Unverified risks excluded/);
  assert.ok(!text.includes("100"));
  assert.ok(calls.includes("GET /dashboard"));
});

test("dashboard shows verified register risks without the evidence gaps panel", async t => {
  const risk = { verified: true, origin: "register", description: hostile, severity: "high" };
  const { find } = await page(t, "dashboard", {
    "/dashboard": { document_count: 2, timestamp: "2026-01-01", model: "scripted",
      analysis: { scope: {}, risks: { risks: [risk, { verified: false }] }, blockers: {} },
      health: { score: null, warnings: ["One unverified risk excluded."] } },
  });
  assert.match(find("#dashboardResults").textContent, /Top risks \(1\)/);
  assert.doesNotMatch(find("#dashboardResults").textContent, /Evidence gaps|One unverified risk excluded/);
  assert.ok(find("#dashboardResults").textContent.includes(hostile));
});

test("health details open at zero and explain missing evidence on older reports", async t => {
  const { window } = await page(t, "health");
  const analysis = { risks: { risks: [
    { verified: true, description: hostile, source: "status.md", evidence: "Supplier risk" },
    { verified: false, description: "Rejected quote" },
  ] } };
  for (const [key, drivers, label] of [
    ["timeline_risk", undefined, "High risks"], ["blockers", [], "Blockers"],
    ["blockers", [{ description: "Waiting on approval", evidence: "Blocked" }], "Blockers"],
  ]) {
    const details = window.healthDisclosure(key, { score: 0, drivers }, analysis, [[label, 4, 25]]);
    window.document.body.append(details);
    details.querySelector("summary").click();
    assert.ok(details.open);
    assert.match(details.querySelector("p").textContent, /4 × 25.*= 0\/100/);
    if (key === "timeline_risk") {
      assert.ok(details.textContent.includes(hostile));
      assert.ok(!details.textContent.includes("Rejected quote"));
      assert.equal(details.querySelector("blockquote").textContent, "Supplier risk");
    } else if (drivers.length) assert.match(details.textContent, /Waiting on approval/);
    else assert.match(details.textContent, /No verified supporting details/);
  }
});

for (const [name, button, status, endpoint, data, count] of [
  ["agents", "#runAllAgentsBtn", "#agentsStatusBanner", "/analyze?agent=all&partial=true",
    { scope: {}, risks: {}, blockers: {} }, "3"],
  ["documentation", "#generateDocsBtn", "#generatedDocsStatus", "/documentation",
    { user_stories: [{ story: "New draft" }] }, "1"],
  ["health", "#scoreHealthBtn", "#scoreHealthStatus", "/health-score?industry=auto&refresh=true",
    { analysis: {}, score: null, method: "Insufficient evidence" }, "3"],
]) {
  test(name + " submits every explicit run and displays measured calls", async t => {
    const { find, calls } = await page(t, name, { [endpoint]: data, modelCalls: count },
      { analysis: { scope: {} }, documentation: { action_items: [] } });
    for (let i = 0; i < 2; i++) {
      find(button).click();
      await tick();
      assert.ok(find(status).textContent.includes(count + " model call"), find(status).textContent);
    }
    assert.deepEqual(calls.filter(c => c.startsWith("POST")), Array(2).fill("POST " + endpoint));
  });
}

test("no indexed sources cannot look like successful generation", async t => {
  const { find } = await page(t, "documentation", { "/documentation": {}, modelCalls: "0" });
  find("#generateDocsBtn").click();
  await tick();
  assert.match(find("#generatedDocsStatus").textContent, /No model calls/);
});
