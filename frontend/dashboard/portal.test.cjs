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
    return { ok: true, json: async () => api[path] };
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
