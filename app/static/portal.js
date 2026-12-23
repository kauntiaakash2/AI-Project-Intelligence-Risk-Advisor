// Dedicated workflow pages share one project context and one navigation shell.
const pageName = document.body.dataset.page;
const projectId = "northstar";
const analysisAgents = ["scope", "risks", "blockers"];

function node(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined && value !== null) element.textContent = String(value);
  return element;
}

function projectPath(path) {
  return `/projects/${encodeURIComponent(projectId)}${path}`;
}

async function request(path, options = {}) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.detail || `Request failed (HTTP ${response.status})`);
  return data;
}

function cacheKey(name) {
  return `advisor.${projectId}.${name}`;
}

function readCache(name, fallback) {
  try { return JSON.parse(sessionStorage.getItem(cacheKey(name))) ?? fallback; }
  catch { return fallback; }
}

function saveCache(name, value) {
  sessionStorage.setItem(cacheKey(name), JSON.stringify(value));
}

function verified(items) {
  return (items || []).filter((item) => item.verified === true);
}

function riskLevel(value) {
  const level = String(value || "medium").trim().toLowerCase();
  return level === "high" || level === "low" ? level : "medium";
}

function riskLabel(level) {
  return level === "medium" ? "Moderate" : level[0].toUpperCase() + level.slice(1);
}

// Matching point counts let CSS interpolate each silhouette on hover and focus.
function agentArt(agent) {
  if (pageName !== "agents") return "";
  const { lobes, phase, resting, expanded, symbol } = {
    scope: { lobes: 7, phase: 0, resting: [76, 29], expanded: [87, 14], symbol: "M-14 0l9 9 19-19" },
    risks: { lobes: 5, phase: 0.6 - Math.PI / 2, resting: [77, 26], expanded: [81, 14], symbol: "M0-15V2 M0 14v1" },
    blockers: { lobes: 4, phase: 0.55, resting: [76, 28], expanded: [83, 15], symbol: "M-14 0H14 M2-12L14 0 2 12" },
  }[agent];

  function outline(radius, amplitude) {
    const points = Array.from({ length: 64 }, (_, i) => {
      const angle = i * Math.PI / 32 - Math.PI / 2;
      const r = radius + amplitude * Math.cos(lobes * angle + phase);
      const x = 150 + 1.19 * r * Math.cos(angle);
      const y = 121 + 0.93 * r * Math.sin(angle);
      return `${x.toFixed(2)} ${y.toFixed(2)}`;
    });
    return `M${points.join(" L")} Z`;
  }

  return `<div class="agent-visual" aria-hidden="true">
    <svg viewBox="0 0 300 242" fill="var(--shape)">
      <path class="agent-shape" d="${outline(...resting)}"
        style="--expanded: path('${outline(...expanded)}')"/>
      <circle cx="97" cy="162" r="10" fill="var(--detail)"/>
      <g transform="translate(184 96)" stroke="var(--detail)" fill="none">
        <g class="agent-symbol">
          <circle r="33" fill="var(--shape)" stroke-width="10"/>
          <path d="${symbol}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
        </g>
      </g>
    </svg>
  </div>`;
}

// Shared button UI for Direct Download and the portal's asynchronous actions.
function actionButton(id, label, icon) {
  const paths = {
    download: "M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
    run: "M6 4v16l14-8z",
    generate: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-10L14 3v6h6M12 12v6m-3-3h6",
    health: "M2 12h5l3-9 4 18 3-9h5",
    refresh: "M20 10a8 8 0 1 0-1 7M20 4v6h-6",
  };
  const attributes = icon === "download" ? `data-draft="${id}"` : `id="${id}"`;
  return `<button type="button" class="btn direct-action" ${attributes} ${id === "updateInsights" ? "disabled" : ""}>
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[icon]}"/></svg>
    ${label}</button>`;
}

function htmlForPage() {
  const page = {
    dashboard: `
      <section class="portal-intro"><span class="section-index">01 / DASHBOARD</span>
        <h1>Project overview</h1><p id="dashboardSummary"></p>
        ${actionButton("updateInsights", "Update insights", "refresh")}
        <p id="dashboardStatus" role="status"></p>
      </section>
      <div id="dashboardResults"></div>`,
    workspace: `
      <section class="portal-intro"><span class="section-index">02 / WORKSPACE</span><h1>North Star</h1><p>Add meeting notes, progress updates and project files. Each upload becomes searchable automatically.</p></section>
      <section class="portal-section"><div class="section-heading"><div><span class="section-index">THE KNOWLEDGE BASE</span><h2>Bring your documents together.</h2></div><p>PDF, DOCX, CSV, TXT and Markdown · up to 20 MB each.</p></div><div class="workspace-grid"><div class="panel upload-panel"><div class="panel-header"><div><h3>Upload project files</h3><p>Every file is indexed in North Star.</p></div></div><div id="fileUpload"></div><ul id="uploadStatusList" class="upload-log" aria-live="polite"></ul></div><div class="panel documents-panel"><div class="panel-header"><div><h3>Indexed knowledge</h3><p>Ready for analysis, health and conversation.</p></div><button id="refreshDocsBtn" type="button" class="text-button">Refresh ↗</button></div><div class="doc-count-line"><span id="docCountBadge">0</span><span>documents in this project</span></div><div id="documentsContainer" aria-live="polite"></div></div></div></section>
      <section id="model-settings" class="portal-section panel settings-section"><div class="panel-header"><div><h2>Model settings</h2><p>Choose the provider and model used by the agents.</p></div><span id="settingsKeyStatus" class="status-pill status-idle">Checking...</span></div><form id="settingsForm" class="llm-form"><div class="llm-form-grid"><div class="llm-field"><label for="settingsProvider">Provider</label><select id="settingsProvider"><option value="groq">Groq</option><option value="gemini">Gemini</option></select></div><div class="llm-field"><label for="settingsModel">Model</label><input id="settingsModel" type="text" list="settingsModelOptions" required><datalist id="settingsModelOptions"></datalist></div><div class="llm-field llm-field-wide"><label for="settingsApiKey">API key</label><div class="llm-key-input-row"><input id="settingsApiKey" type="password" autocomplete="off" placeholder="Leave blank to keep the existing key"><button id="toggleKeyVisibilityBtn" type="button" class="btn btn-outline btn-sm">Show</button></div></div></div><p id="settingsStorage" class="llm-storage-hint"></p><div class="llm-form-actions"><button type="submit" class="btn btn-dark btn-sm">Save model settings</button><span id="settingsStatus" class="status-inline" aria-live="polite"></span></div></form></section>
      <div class="portal-next"><span>FILES READY?</span><a class="btn btn-dark" href="agents.html">Meet the analysis agents ↗</a></div>`,
    agents: `
      <section class="portal-intro"><span class="section-index">03 / ANALYSIS AGENTS</span><h1>Review your project</h1><p>Run the agents together or focus on one question. Their findings carry document evidence.</p>${actionButton("runAllAgentsBtn", "Run all three agents", "run")}</section>
      <div id="agentsStatusBanner" class="status-banner" role="status" aria-live="polite" hidden></div>
      <section class="portal-agent-grid">
        <article class="agent-card agent-card-scope">
          <div class="agent-card-top"><span class="agent-number">01 / SCOPE</span><span id="agentStatusScope" class="status-pill status-idle">Idle</span></div>
          ${agentArt("scope")}
          <h3>Scope &amp; deliverables</h3>
          <p>Goals, milestones, owners and what done looks like.</p>
          <div class="agent-readout"><strong id="scopeMiniCount">—</strong><span>verified milestones</span></div>
          <button type="button" class="agent-run-btn" data-agent="scope">Run scope agent <span aria-hidden="true">↗</span></button>
        </article>
        <article class="agent-card agent-card-risks">
          <div class="agent-card-top"><span class="agent-number">02 / RISK</span><span id="agentStatusRisks" class="status-pill status-idle">Idle</span></div>
          ${agentArt("risks")}
          <h3>Risk &amp; forecast</h3>
          <p>Delivery threats and their stated severity.</p>
          <div class="agent-readout"><strong id="riskMiniCount">—</strong><span>verified risks</span></div>
          <button type="button" class="agent-run-btn" data-agent="risks">Run risk agent <span aria-hidden="true">↗</span></button>
        </article>
        <article class="agent-card agent-card-blockers">
          <div class="agent-card-top"><span class="agent-number">03 / BLOCKERS</span><span id="agentStatusBlockers" class="status-pill status-idle">Idle</span></div>
          ${agentArt("blockers")}
          <h3>Blockers &amp; actions</h3>
          <p>Unresolved decisions, stalled work and the next owner action.</p>
          <div class="agent-readout"><strong id="blockerMiniCount">—</strong><span>verified blockers</span></div>
          <button type="button" class="agent-run-btn" data-agent="blockers">Run blocker agent <span aria-hidden="true">↗</span></button>
        </article>
      </section>
      <section class="portal-section"><div class="section-heading"><div><span class="section-index">THE SIGNAL</span><h2>Verified findings</h2></div><p>These charts update from the verified findings in this project.</p></div><div id="agentVisualization" class="portal-visualization"></div></section>
      <section class="portal-section"><div class="section-heading"><div><span class="section-index">THE FINDINGS</span><h2>Evidence by agent</h2></div><p>Open an agent’s findings to review every returned item and its evidence.</p></div><div id="agentFindings" class="portal-results"></div></section>
      <div class="portal-next"><span>READY TO GO DEEPER?</span><a class="btn btn-dark" href="documentation.html">Generate project documents ↗</a></div>`,
    documentation: `
      <section class="portal-intro"><span class="section-index">04 / DOCUMENT GENERATION</span><h1>Generate project drafts</h1><p>Create user stories, a risk register and action items grounded in uploaded files.</p>${actionButton("generateDocsBtn", "Generate documents", "generate")}</section>
      <section class="portal-section"><div class="section-heading"><div><span class="section-index">REVIEW</span><h2>Document drafts</h2></div><p>Each item shows its source and whether the evidence quote was verified.</p></div><div id="generatedDocsStatus" class="status-inline" aria-live="polite"></div><div id="downloadDrafts" class="draft-downloads" hidden>
        ${actionButton("user_stories", "Download user stories", "download")}
        ${actionButton("risk_register", "Download risk register", "download")}
        ${actionButton("action_items", "Download action items", "download")}</div><div id="generatedDocsResults" class="portal-results"></div></section>`,
    health: `
      <section class="portal-intro"><span class="section-index">05 / PROJECT HEALTH</span><h1>Project health</h1><p>Compare Scope Clarity, Timeline Health and Blocker Health with the planning target, then inspect the evidence behind every number.</p></section>
      <section class="portal-section"><div class="health-controls">${actionButton("scoreHealthBtn", "Calculate project health", "health")}</div><div id="scoreHealthStatus" class="status-inline" aria-live="polite"></div><div id="scoreHealthResults" class="health-results"></div></section>`,
  };
  return page[pageName] || "";
}

function renderShell() {
  document.getElementById("portalRoot").innerHTML = `
    <div class="sky" aria-hidden="true"></div>
    <div class="portal-header"><header class="topbar container"><a class="brand" href="index.html" aria-label="Project Intelligence home"><span class="brand-symbol" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="brand-title">project intelligence<span class="brand-dot">.</span></span></a>
      <button type="button" class="portal-menu" aria-label="Toggle navigation" aria-expanded="false" aria-controls="project-nav" hidden>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>
      </button>
      <nav class="primary-nav" id="project-nav" aria-label="Main navigation"><a href="dashboard.html" data-nav="dashboard">Dashboard</a><a href="workspace.html" data-nav="workspace">Workspace</a><a href="agents.html" data-nav="agents">Agents</a><a href="documentation.html" data-nav="documentation">Generate</a><a href="health.html" data-nav="health">Health</a></nav></header></div>
    <div class="utility-strip"><div class="container utility-inner"><a class="portal-context" href="workspace.html"><span>PROJECT</span><strong id="currentProject"></strong><span aria-hidden="true">↗</span></a><div class="utility-status"><a id="modelStatus" class="health-pill" href="workspace.html#model-settings">Model: Checking...</a><button id="checkHealthBtn" type="button" class="health-pill"><span class="health-dot" aria-hidden="true"></span><span id="healthText">Checking API...</span></button></div></div></div>
    <main class="container portal-main">${htmlForPage()}</main>
    <footer class="container site-footer">
      <a href="/">Project Intelligence home</a>
      <a href="/policies.html">Data &amp; usage</a>
    </footer>`;
  // A slow or missing footer asset must never block the controls or API checks.
  import("./site.js").catch(error => console.warn("Could not load the full footer", error));
  const menu = document.querySelector(".portal-menu");
  const setOpen = (open) => menu.setAttribute("aria-expanded", String(open));
  const compact = matchMedia("(max-width: 900px)");
  const syncMenu = () => {
    menu.hidden = !compact.matches;
    setOpen(false);
  };
  syncMenu();
  compact.addEventListener("change", syncMenu);
  menu.addEventListener("click", () => setOpen(menu.getAttribute("aria-expanded") !== "true"));
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".portal-header")) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
      setOpen(false);
      menu.focus();
    }
  });
  document.getElementById("currentProject").textContent = "North Star";
  document.querySelector(`[data-nav="${pageName}"]`)?.setAttribute("aria-current", "page");
}

// Share only in-flight checks. A manual refresh always reads fresh server data.
let pendingHealth;
let pendingSettings;

async function statusRequest(path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    return await request(path, { signal: controller.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

function getModelSettings() {
  if (!pendingSettings) {
    pendingSettings = statusRequest("/settings/llm").finally(() => { pendingSettings = null; });
  }
  return pendingSettings;
}

function loadShellStatus() {
  const health = document.getElementById("checkHealthBtn");
  const model = document.getElementById("modelStatus");
  if (!pendingHealth) {
    pendingHealth = statusRequest("/health")
      .then(data => data.status === "ok", () => false)
      .then(online => {
        health.classList.toggle("is-ok", online);
        health.classList.toggle("is-error", !online);
        document.getElementById("healthText").textContent = online ? "API Online" : "API Unreachable";
      })
      .finally(() => { pendingHealth = null; });
  }
  getModelSettings().then(
    settings => { model.textContent = `Model: ${settings.model || "not set"}`; },
    () => { model.textContent = "Model: Unavailable"; }
  );
}

function showStatus(target, message, error = false) {
  target.textContent = message;
  target.className = `status-inline${error ? " is-error" : ""}`;
}

function resultCard(title, details, item, severity = null) {
  const card = node("article", "item-card");
  const top = node("div", "item-card-top");
  top.appendChild(node("h3", "item-title", title));
  const badges = node("div", "badge-row");
  if (severity !== null) {
    const level = riskLevel(severity);
    badges.appendChild(node("span", `badge badge-${level}`, `${riskLabel(level)} risk`));
  }
  badges.appendChild(node("span", `badge ${item.verified ? "badge-verified" : "badge-unconfirmed"}`,
    item.verified ? "Verified" : "Unconfirmed"));
  top.appendChild(badges);
  card.appendChild(top);
  details.filter(Boolean).forEach((detail) => card.appendChild(node("p", "item-details", detail)));
  if (item.evidence || item.source) {
    const evidence = node("div", "evidence-box");
    evidence.appendChild(node("span", "", item.evidence ? `“${item.evidence}”` : "No quote returned"));
    evidence.appendChild(node("span", "evidence-source", `Source: ${item.source || "unknown"}`));
    card.appendChild(evidence);
  }
  return card;
}

const findingIcons = {
  verified: "m6 12.5 4 4 8-9",
  review: "M12 7v6 M12 16.5v.5",
  risk: "M12 5 3.5 19.5h17z M12 10.5v4 M12 17v.2",
  missing: "M8 12h8",
};

function findingIcon(kind, tone) {
  const icon = node("span", `finding-icon tone-${tone}`);
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = `<svg viewBox="0 0 24 24"><path d="${findingIcons[kind]}"/></svg>`;
  return icon;
}

// One finding: a short summary that opens to the full text and its quote.
function findingRow(title, details, item, severity = null) {
  const row = node("details", "finding-item");
  const summary = node("summary");
  const level = severity === null ? null : riskLevel(severity);
  const text = node("div", "finding-text");
  const facts = details.filter(Boolean);
  text.append(node("h3", "", title), node("p", "", facts.join(" · ") || `Source: ${item.source || "unknown"}`));
  const badges = node("div", "badge-row");
  if (level) badges.appendChild(node("span", `badge badge-${level}`, riskLabel(level)));
  if (!item.verified) badges.appendChild(node("span", "badge badge-unconfirmed", "Unconfirmed"));
  summary.append(findingIcon(level ? "risk" : item.verified ? "verified" : "review",
    level || (item.verified ? "verified" : "review")), text, badges);
  const body = node("div", "finding-body");
  facts.forEach(fact => body.appendChild(node("p", "item-details", fact)));
  const evidence = node("div", "evidence-box");
  evidence.append(node("span", "", item.evidence ? `“${item.evidence}”` : "No quote returned"),
    node("span", "evidence-source", `Source: ${item.source || "unknown"} · ${item.verified ? "Verified" : "Unconfirmed"}`));
  body.appendChild(evidence);
  row.append(summary, body);
  return row;
}

function missingRow(text) {
  const row = node("div", "finding-item finding-missing");
  const content = node("div", "finding-text");
  content.appendChild(node("p", "", text));
  row.append(findingIcon("missing", "missing"), content);
  return row;
}

// Opening a finding closes the previous one. Only the list scrolls, so the clicked row stays put
// unless its details would be cut off below.
function openOneFinding(list) {
  list.addEventListener("click", event => {
    const row = event.target.closest("summary")?.parentElement;
    if (!row || row.open) return;
    const top = row.getBoundingClientRect().top;
    list.querySelectorAll(".finding-item[open]").forEach(other => { other.open = false; });
    const settle = () => { list.scrollTop += row.getBoundingClientRect().top - top; };
    settle();
    requestAnimationFrame(() => {
      settle();
      const box = list.getBoundingClientRect(), item = row.getBoundingClientRect();
      list.scrollTop += Math.max(0, Math.min(item.bottom - box.bottom + 8, item.top - box.top - 8));
    });
  });
}

let findingBoxes = 0;
const openFindingTabs = {};

// Tabs with counts above one scrolling list, so long results do not stretch the page.
// Each tab is [label, items, item => row]. The chosen tab is kept when the results refresh.
function findingBox(name, tabs, title = "") {
  const id = `findingBox${++findingBoxes}`;
  const box = node("section", "panel finding-box");
  box.setAttribute("aria-label", title || name);
  const head = node("div", "finding-box-head");
  const note = node("p");
  if (title) head.appendChild(node("h2", "result-group-title", title));
  head.appendChild(note);
  const list = node("div", "finding-scroll");
  list.id = id;
  list.tabIndex = 0;
  openOneFinding(list);
  const buttons = tabs.map(([label, items], index) => {
    const button = node("button", "", label);
    button.type = "button";
    button.id = `${id}Tab${index}`;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", id);
    button.appendChild(node("span", "", items.length));
    return button;
  });
  const select = index => {
    const [label, items, makeRow] = tabs[index];
    openFindingTabs[name] = label;
    buttons.forEach((button, i) => {
      button.setAttribute("aria-selected", String(i === index));
      button.tabIndex = i === index ? 0 : -1;
    });
    const unconfirmed = items.filter(item => item.verified === false).length;
    note.textContent = `${items.length} item${items.length === 1 ? "" : "s"}`
      + (unconfirmed ? ` · ${unconfirmed} unconfirmed` : "") + (items.some(item => item.evidence) ? " · Open one to see its quote" : "");
    list.replaceChildren(...(items.length ? items.map(makeRow) : [node("p", "empty-state", "None reported.")]));
    list.scrollTop = 0;
    if (tabs.length > 1) list.setAttribute("aria-labelledby", buttons[index].id);
    const bar = buttons[index].parentElement;
    if (bar) bar.scrollLeft = buttons[index].offsetLeft - bar.offsetLeft - (bar.clientWidth - buttons[index].offsetWidth) / 2;
  };
  box.appendChild(head);
  if (tabs.length > 1) {
    const bar = node("div", "finding-tabs");
    bar.setAttribute("role", "tablist");
    bar.setAttribute("aria-label", `${name} categories`);
    bar.append(...buttons);
    buttons.forEach((button, index) => button.addEventListener("click", () => select(index)));
    bar.addEventListener("keydown", event => {
      const current = buttons.indexOf(document.activeElement);
      const next = { ArrowRight: current + 1, ArrowLeft: current - 1, Home: 0, End: buttons.length - 1 }[event.key];
      if (current < 0 || next === undefined) return;
      event.preventDefault();
      const index = (next + buttons.length) % buttons.length;
      select(index);
      buttons[index].focus();
    });
    list.setAttribute("role", "tabpanel");
    box.appendChild(bar);
  } else {
    list.setAttribute("role", "region");
    list.setAttribute("aria-label", `${title || name} list`);
  }
  box.appendChild(list);
  const saved = tabs.findIndex(([label]) => label === openFindingTabs[name]);
  select(saved < 0 ? Math.max(0, tabs.findIndex(([, items]) => items.length)) : saved);
  return box;
}

function missingTab(missing) {
  return missing?.length ? [["Not found", missing, missingRow]] : [];
}

function renderDocumentDetails(container, documents) {
  container.innerHTML = "";
  if (!documents) {
    container.appendChild(node("div", "empty-state", "No drafts yet. Open Document Generation to create them."));
    return;
  }
  const groups = [
    ["User stories", documents.user_stories || [], (item) => findingRow(item.story,
      (item.acceptance_criteria || []).map((criterion) => `Acceptance: ${criterion}`), item)],
    ["Risk register", documents.risk_register || [], (item) => findingRow(item.risk,
      [`Impact: ${item.impact || "Not stated"}`, `Mitigation: ${item.mitigation || "Not stated"}`,
        `Owner: ${item.owner || "Unassigned"}`], item)],
    ["Action list", documents.action_items || [], (item) => findingRow(item.task,
      [`Owner: ${item.owner || "Unassigned"}`, `Due: ${item.due_date || "Not stated"}`], item)],
  ];
  showCoverage([["Drafts", documents]]);
  container.appendChild(findingBox("Drafts", [...groups, ...missingTab(documents.not_found)]));
}

// Large projects can exceed the reading limit. Say so instead of implying a full review.
let coverageEvents;

/* A corner dot for partly read documents. Selecting it opens the details; it never opens by itself. */
function showCoverage(results) {
  document.querySelector(".coverage-toast")?.remove();
  coverageEvents?.abort();
  coverageEvents = new AbortController();
  const { signal } = coverageEvents;
  const partial = results.filter(([, result]) => result?.coverage?.partial);
  if (!partial.length) return;
  const toast = node("aside", "coverage-toast");
  toast.setAttribute("aria-label", "Reading coverage");
  const opener = node("button", "coverage-opener");
  opener.type = "button";
  opener.title = "Only part of the documents was read";
  opener.setAttribute("aria-label", "Only part of the documents was read. Show details");
  const card = node("div", "coverage-card");
  card.setAttribute("role", "status");
  const close = node("button", "coverage-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "Close message");
  card.append(close, node("strong", "", "Only part of the documents was read"),
    node("p", "", "Some findings may be missing."));
  partial.forEach(([label, { coverage }]) => {
    const line = node("div", "coverage-line");
    const track = node("i");
    track.style.setProperty("--read", `${100 * coverage.chunks_used / coverage.chunks_total}%`);
    line.append(node("span", "", label), node("span", "", `${coverage.chunks_used} of ${coverage.chunks_total} sections`), track);
    card.appendChild(line);
  });
  const rows = Math.max(...partial.map(([, { coverage }]) => coverage.task_rows_checked || 0));
  if (rows) card.appendChild(node("p", "", `All ${rows} task-list rows were read for status, owner and due date.`));
  card.appendChild(node("p", "", "To read more, raise AGENT_MAX_BATCHES in .env."));

  const setOpen = open => {
    card.hidden = !open;
    opener.hidden = open;
  };
  close.addEventListener("click", () => { setOpen(false); opener.focus(); });
  opener.addEventListener("click", () => { setOpen(true); close.focus(); });
  document.addEventListener("pointerdown", event => {
    if (!card.hidden && !toast.contains(event.target)) setOpen(false);
  }, { signal, capture: true });
  // Any key closes it, except those needed to move to its button and press it.
  document.addEventListener("keydown", event => {
    const inside = card.contains(document.activeElement);
    if (card.hidden || ["Tab", "Shift", "Control", "Alt", "Meta"].includes(event.key)
        || (inside && ["Enter", " "].includes(event.key))) return;
    setOpen(false);
    if (inside) opener.focus();
  }, { signal });
  toast.append(card, opener);
  document.body.appendChild(toast);
  setOpen(false);
}

function showAnalysisCoverage(analysis) {
  showCoverage([["Scope", analysis?.scope], ["Risks", analysis?.risks], ["Blockers", analysis?.blockers]]);
}

function draftItemCount(documents) {
  return ["user_stories", "risk_register", "action_items"]
    .reduce((total, name) => total + (documents[name] || []).length, 0);
}

function findingSections(analysis) {
  return [
    ["Scope & deliverables", analysis.scope, [
      ["Goals", "goals", (item) => [item.description, [], item]],
      ["Milestones", "milestones", (item) => [item.name,
        [item.due_date ? `Due: ${item.due_date}` : "Due: Not stated"], item]],
      ["Deliverables", "deliverables", (item) => [item.name, [item.description], item]],
      ["Out of scope", "out_of_scope", (item) => [item.description, [], item]],
      ["Responsibilities", "responsibilities", (item) => [item.person, [item.role_or_task], item]],
    ]],
    ["Risks & forecast", analysis.risks, [
      ["Risks", "risks", (item) => [item.description, [
        item.forecast && `Forecast: ${item.forecast}`,
        item.suggested_mitigation && `Mitigation: ${item.suggested_mitigation}`], item, item.severity]],
    ]],
    ["Blockers & actions", analysis.blockers, [
      ["Blockers", "blockers", (item) => [item.description,
        [item.affected_work && `Affected work: ${item.affected_work}`, `Owner: ${item.owner || "Unassigned"}`], item]],
      ["Pending decisions", "pending_decisions", (item) => [item.description,
        [item.needs_input_from && `Needs input from: ${item.needs_input_from}`], item]],
      ["Action items", "action_items", (item) => [item.task,
        [`Owner: ${item.owner || "Unassigned"}`, item.due_date && `Due: ${item.due_date}`], item]],
    ]],
  ];
}

function renderAgentFindings(container, analysis) {
  const openAgent = container.querySelector(".agent-findings-panel[open]")?.dataset.agent;
  container.replaceChildren();
  showAnalysisCoverage(analysis);
  const sections = findingSections(analysis);
  sections.forEach(([name, data, groups], index) => {
    const details = node("details", "agent-findings-panel");
    details.dataset.agent = analysisAgents[index];
    details.open = openAgent ? openAgent === details.dataset.agent : index === 0;
    let scrollAfterOpen = false;
    details.addEventListener("toggle", () => {
      if (!details.open || !details.isConnected) return;
      container.querySelectorAll(".agent-findings-panel[open]").forEach((other) => {
        if (other !== details) other.open = false;
      });
      if (scrollAfterOpen) {
        scrollAfterOpen = false;
        requestAnimationFrame(() => {
          const headerHeight = document.querySelector(".portal-header")?.getBoundingClientRect().height || 0;
          const top = window.scrollY + details.getBoundingClientRect().top - headerHeight - 16;
          window.scrollTo({ top, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        });
      }
    });
    const summary = node("summary", "", `${name} · ${data ? "Results available" : "Run agent to view"}`);
    summary.addEventListener("click", () => { scrollAfterOpen = !details.open; });
    details.appendChild(summary);
    if (data) {
      const tabs = groups.map(([title, field, describe]) =>
        [title, data[field] || [], item => findingRow(...describe(item))]);
      if (details.dataset.agent === "risks") {
        const [[, risks, makeRow]] = tabs;
        tabs[0][0] = "All risks";
        ["high", "medium", "low"].forEach(level =>
          tabs.push([riskLabel(level), risks.filter(item => riskLevel(item.severity) === level), makeRow]));
      }
      details.appendChild(findingBox(name, [...tabs, ...missingTab(data.not_found)]));
    }
    container.appendChild(details);
  });
}

function initWorkspace() {
  window.mountFileUpload(document.getElementById("fileUpload"), {
    accept: ".pdf,.docx,.csv,.txt,.md", onChange: uploadFiles,
  });
  document.getElementById("refreshDocsBtn").addEventListener("click", loadDocuments);
  initModelSettings();
  loadDocuments().then(() => {
    // The document list above the anchor can grow after the browser's initial jump.
    if (location.hash === "#model-settings") {
      document.getElementById("model-settings").scrollIntoView({ block: "start" });
    }
  });
}

function initSourceSearch() {
  const form = document.getElementById("sourceQueryForm");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = document.getElementById("sourceQueryInput").value.trim();
    const k = Math.min(20, Math.max(1, Number.parseInt(document.getElementById("sourceQueryK").value, 10) || 5));
    const status = document.getElementById("sourceQueryStatus");
    const results = document.getElementById("sourceQueryResults");
    results.replaceChildren();
    showStatus(status, "Searching the knowledge base...");
    try {
      const data = await request(projectPath("/query"), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, k }),
      });
      showStatus(status, data.results.length ? `${data.results.length} matching chunks.` : "No matching chunks found.");
      data.results.forEach((hit) => {
        const card = node("article", "chunk-card");
        card.appendChild(node("div", "chunk-header", `${hit.metadata?.filename || "unknown"} · chunk ${hit.metadata?.chunk_index ?? "?"} · score ${hit.score}`));
        card.appendChild(node("p", "chunk-text", hit.text));
        results.appendChild(card);
      });
    } catch (error) { showStatus(status, `Search failed: ${error.message}`, true); }
  });
}

function initModelSettings() {
  const provider = document.getElementById("settingsProvider");
  const model = document.getElementById("settingsModel");
  const key = document.getElementById("settingsApiKey");
  const status = document.getElementById("settingsStatus");
  const badge = document.getElementById("settingsKeyStatus");
  const options = document.getElementById("settingsModelOptions");
  const suggestions = {
    groq: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
    gemini: ["gemini-2.5-flash", "gemini-2.5-pro"],
  };
  let info = null;
  const showProvider = () => {
    const selected = provider.value;
    const providerInfo = info?.providers?.[selected];
    model.value = providerInfo?.model || suggestions[selected][0];
    options.replaceChildren();
    suggestions[selected].forEach((name) => {
      const option = node("option"); option.value = name; options.appendChild(option);
    });
    badge.className = `status-pill ${providerInfo?.api_key_configured ? "status-done" : "status-error"}`;
    badge.textContent = providerInfo?.api_key_configured ? "Key present, unverified" : "Key missing";
  };
  const load = async () => {
    try {
      info = await getModelSettings();
      provider.value = info.provider;
      showProvider();
      document.getElementById("settingsStorage").textContent =
        `Stored in ${info.storage_path}. Shell environment variables override .env values.`;
    } catch (error) {
      badge.textContent = "Key status unavailable";
      document.getElementById("checkHealthBtn").addEventListener("click", retry, { once: true });
      showStatus(status, `Could not load model settings: ${error.message}`, true);
    }
  };
  function retry() {
    // A status refresh must not overwrite edits in the settings form.
    if (info || model.value || key.value) return;
    showStatus(status, "");
    load();
  }
  provider.addEventListener("change", showProvider);
  document.getElementById("toggleKeyVisibilityBtn").addEventListener("click", (event) => {
    const visible = key.type === "password";
    key.type = visible ? "text" : "password";
    event.currentTarget.textContent = visible ? "Hide" : "Show";
  });
  document.getElementById("settingsForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('button[type="submit"]');
    button.disabled = true;
    showStatus(status, "Saving model settings...");
    const body = { provider: provider.value, model: model.value.trim() };
    if (key.value.trim()) body.api_key = key.value.trim();
    try {
      info = await request("/settings/llm", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      key.value = "";
      showProvider();
      showStatus(status, "Model settings saved. The key has not been validated with the provider.");
      loadShellStatus();
    } catch (error) { showStatus(status, `Save failed: ${error.message}`, true); }
    finally { button.disabled = false; }
  });
  load();
}

function documentGroup(title, description) {
  const section = node("section", "upload-group");
  const list = node("div", "documents-list");
  section.append(node("h4", "", title), node("p", "", description), list);
  document.getElementById("documentsContainer").appendChild(section);
  return list;
}

async function loadDocuments() {
  const container = document.getElementById("documentsContainer");
  container.replaceChildren(node("div", "empty-state", "Loading documents..."));
  try {
    const documents = await request(projectPath("/documents"));
    container.replaceChildren();
    document.getElementById("docCountBadge").textContent = documents.length;
    if (!documents.length) {
      container.appendChild(node("div", "empty-state", "No documents indexed for North Star yet."));
      return;
    }
    const initial = documentGroup("Initial documents", "Original files still in the knowledge base.");
    const updates = documentGroup("Incremental uploads", "Files added or updated after the initial upload.");
    documents.sort((a, b) => (b.uploaded_at || "").localeCompare(a.uploaded_at || ""));
    documents.forEach((documentInfo) => {
      const row = node("div", "doc-row");
      const info = node("div");
      info.appendChild(node("div", "doc-name", documentInfo.filename));
      info.appendChild(node("div", "doc-meta", `${documentInfo.chunks} chunks · ${documentInfo.source_type.toUpperCase()}`));
      const update = ["added", "updated"].includes(documentInfo.upload_kind);
      if (documentInfo.uploaded_at) {
        const when = node("time", "doc-meta", new Date(documentInfo.uploaded_at).toLocaleString());
        when.dateTime = documentInfo.uploaded_at;
        const stamp = node("div", "upload-stamp");
        const label = documentInfo.upload_kind === "updated" ? "Updated" : "Added";
        stamp.append(node("span", "upload-kind", label), when);
        info.appendChild(stamp);
      }
      row.appendChild(info);
      (update ? updates : initial).appendChild(row);
    });
    if (!initial.childElementCount) initial.appendChild(node("p", "doc-meta", "No original files remain."));
    if (!updates.childElementCount) updates.appendChild(node("p", "doc-meta", "No updates yet."));
  } catch (error) { container.replaceChildren(node("div", "empty-state", `Could not load documents: ${error.message}`)); }
}

function clearProjectResults() {
  ["analysis", "documentation", "health", "conversation"].forEach((name) =>
    sessionStorage.removeItem(cacheKey(name)));
}

async function uploadFiles(fileList) {
  const logs = document.getElementById("uploadStatusList");
  const batch = crypto.randomUUID();
  for (const file of Array.from(fileList || [])) {
    const entry = node("li", "upload-log-item", `Uploading ${file.name}...`);
    logs.prepend(entry);
    if (!/\.(pdf|docx|csv|txt|md)$/i.test(file.name) || !file.size || file.size > 20 * 1024 * 1024) {
      entry.classList.add("is-error");
      entry.textContent = `${file.name}: unsupported, empty or larger than 20 MB.`;
      continue;
    }
    const body = new FormData();
    body.append("file", file);
    try {
      const result = await request(projectPath(`/documents?batch=${batch}`), { method: "POST", body });
      entry.classList.add("is-ok");
      entry.textContent = `${result.filename} indexed · ${result.chunks_indexed} chunks${result.warnings?.length ? ` · ${result.warnings.join("; ")}` : ""}`;
      clearProjectResults();
    } catch (error) { entry.classList.add("is-error"); entry.textContent = `${file.name}: ${error.message}`; }
  }
  loadDocuments();
}

function metricCard(label, value, detail, maximum) {
  const card = node("div", "portal-metric");
  card.appendChild(node("span", "", label));
  card.appendChild(node("strong", "", value));
  card.appendChild(node("small", "", detail));
  if (Number.isFinite(value) && maximum > 0) {
    const gauge = node("div", "metric-gauge");
    gauge.setAttribute("aria-hidden", "true");
    gauge.style.setProperty("--progress", `${100 * value / maximum}%`);
    card.appendChild(gauge);
  }
  return card;
}

function chartRow(label, value, maximum, suffix = "") {
  const row = node("div", "portal-chart-row");
  const head = node("div", "portal-chart-head");
  head.appendChild(node("span", "", label));
  head.appendChild(node("strong", "", `${value}${suffix}`));
  const track = node("div", "portal-chart-track");
  const fill = node("span", "portal-chart-fill");
  fill.style.width = `${Math.min(100, 100 * value / Math.max(1, maximum))}%`;
  track.appendChild(fill);
  row.append(head, track);
  return row;
}

function chartPanel(title, note, className = "") {
  const panel = node("section", `panel portal-chart-panel ${className}`);
  panel.append(node("h3", "", title), node("p", "chart-note", note));
  return panel;
}

// Keep the readout over the existing heading so hovering never moves the plot.
function chartInspector(panel) {
  const header = node("div", "chart-header");
  const detail = node("div", "chart-detail");
  detail.setAttribute("role", "status");
  header.append(...panel.children, detail);
  panel.prepend(header);

  let active;
  function clear() {
    active?.classList.remove("is-selected");
    active = null;
    panel.classList.remove("is-inspecting");
    detail.replaceChildren();
  }
  return (element, title, description) => {
    element.tabIndex = 0;
    element.setAttribute("role", "img");
    element.setAttribute("aria-label", title + ". " + description);
    function show() {
      if (active === element) return;
      active?.classList.remove("is-selected");
      active = element;
      active.classList.add("is-selected");
      panel.classList.add("is-inspecting");
      detail.replaceChildren(node("strong", "", title), node("span", "", description));
    }
    element.addEventListener("pointerenter", show);
    element.addEventListener("focus", show);
    element.addEventListener("pointerleave", event => {
      if (active === element && event.pointerType !== "touch") clear();
    });
    element.addEventListener("blur", () => { if (active === element) clear(); });
    element.addEventListener("keydown", event => { if (event.key === "Escape") clear(); });
  };
}

function workChart(blockers) {
  const panel = chartPanel("Open work", "Verified blockers, decisions and action items", "work-panel");
  const plot = node("div", "work-plot");
  const inspect = chartInspector(panel);
  const groups = [blockers.blockers, blockers.pending_decisions, blockers.action_items].map(verified);
  const counts = groups.map(items => items.length);
  const max = Math.max(1, ...counts);
  ["Blockers", "Decisions", "Action items"].forEach((label, i) => {
    const column = node("div", "work-column");
    const bar = node("div", "work-bar");
    bar.style.height = `${100 * counts[i] / max}%`;
    bar.appendChild(node("strong", "", counts[i]));
    column.append(bar, node("span", "", label));
    const items = groups[i];
    const assigned = items.filter(item => item.owner).length;
    const detail = i === 2 ? assigned + " assigned · " + (items.length - assigned) + " unassigned"
      : items[0]?.description;
    inspect(column, label + " · " + items.length + " verified",
      items.length ? detail || label : "No verified items");
    plot.appendChild(column);
  });
  panel.appendChild(plot);
  return panel;
}

function findingsMap({ scope, risks, blockers }) {
  const count = (...groups) => groups.reduce((sum, items) => sum + verified(items).length, 0);
  const groups = [
    { label: "Scope", color: "#54e5ad", value: count(scope.goals, scope.milestones, scope.deliverables, scope.responsibilities) },
    { label: "Risks", color: "#ffab90", value: count(risks.risks) },
    { label: "Open work", color: "#b9aeff", value: count(blockers.blockers, blockers.pending_decisions, blockers.action_items) },
  ].sort((a, b) => b.value - a.value);
  const total = groups.reduce((sum, group) => sum + group.value, 0);
  const panel = chartPanel("Verified findings", `${total} across all three agents`, "findings-panel");
  if (!total) {
    panel.appendChild(node("p", "empty-state", "No verified findings yet."));
    return panel;
  }

  // Give the largest group a column and split the remaining area proportionally.
  const map = node("div", "findings-map");
  const inspect = chartInspector(panel);
  const levels = verified(risks.risks).map(item => riskLevel(item.severity));
  const breakdown = {
    Scope: ["Goals " + count(scope.goals), "Milestones " + count(scope.milestones),
      "Deliverables " + count(scope.deliverables), "Responsibilities " + count(scope.responsibilities)],
    Risks: ["high", "medium", "low"].map(level =>
      levels.filter(value => value === level).length + " " + riskLabel(level).toLowerCase()),
    "Open work": ["Blockers " + count(blockers.blockers), "Decisions " + count(blockers.pending_decisions),
      "Actions " + count(blockers.action_items)],
  };
  const rest = node("div", "findings-rest");
  rest.style.flex = total - groups[0].value;
  const legend = node("div", "findings-legend");
  groups.forEach(({ label, color, value }, index) => {
    const key = node("span", "", `${label} · ${value}`);
    key.style.setProperty("--key", color);
    legend.appendChild(key);
    if (!value) return;
    const tile = node("div", "findings-tile");
    tile.style.flex = value;
    tile.style.background = color;
    tile.style.setProperty("--tile-glow", color);
    inspect(tile, label + " · " + value + " of " + total + " verified", breakdown[label].join(" · "));
    tile.appendChild(node("strong", "", `${Math.round(100 * value / total)}%`));
    (index ? rest : map).appendChild(tile);
  });
  if (rest.childElementCount) map.appendChild(rest);
  panel.append(map, legend);
  return panel;
}

function renderAgentVisualization(container, analysis) {
  container.replaceChildren();
  if (!analysis.scope && !analysis.risks && !analysis.blockers) {
    container.appendChild(node("div", "empty-state", "Run an agent to see project findings here."));
    return;
  }
  const scope = analysis.scope || {};
  const risks = analysis.risks || {};
  const blockers = analysis.blockers || {};
  const stats = node("div", "portal-metric-grid");
  const metrics = [
    ["SCOPE", verified(scope.milestones).length, "verified milestones"],
    ["RISK", verified(risks.risks).length, "verified risks"],
    ["BLOCKERS", verified(blockers.blockers).length, "verified blockers"],
    ["ACTIONS", verified(blockers.action_items).length, "verified action items"],
  ];
  const maximum = Math.max(...metrics.map(([, value]) => value));
  metrics.forEach(([label, value, detail]) => stats.appendChild(metricCard(label, value, detail, maximum)));
  container.appendChild(stats);
  const charts = node("div", "portal-chart-grid");
  const scopePanel = chartPanel("Scope coverage", "Verified findings across four planning sections");
  const fields = ["goals", "milestones", "deliverables", "responsibilities"];
  const covered = fields.filter(name => verified(scope[name]).length);
  const meter = node("div", "scope-meter");
  meter.appendChild(node("strong", "", `${covered.length} / 4`));
  fields.forEach(name => meter.appendChild(node("i", covered.includes(name) ? "covered" : "")));
  scopePanel.appendChild(meter);
  fields.forEach(name => {
    const line = node("div", "scope-line");
    line.append(node("span", "", name[0].toUpperCase() + name.slice(1)),
      node("strong", "", covered.includes(name) ? "1" : "0"));
    scopePanel.appendChild(line);
  });
  charts.appendChild(scopePanel);
  const riskPanel = chartPanel("Risk severity", "Only risks with checked quotes are counted");
  const riskItems = verified(risks.risks);
  ["high", "medium", "low"].forEach((level) => {
    const row = chartRow(riskLabel(level),
      riskItems.filter((item) => riskLevel(item.severity) === level).length, riskItems.length);
    row.querySelector(".portal-chart-fill").classList.add(`risk-fill-${level}`);
    riskPanel.appendChild(row);
  });
  charts.appendChild(riskPanel);
  charts.appendChild(workChart(blockers));
  container.appendChild(charts);
}

function setAgentStatus(agent, state) {
  const id = `agentStatus${agent[0].toUpperCase() + agent.slice(1)}`;
  const status = document.getElementById(id);
  status.className = `status-pill status-${state}`;
  status.textContent = { idle: "Idle", running: "Running", done: "Complete" }[state];
}

function renderAgentPage() {
  const analysis = readCache("analysis", {});
  document.getElementById("scopeMiniCount").textContent = analysis.scope ? verified(analysis.scope.milestones).length : "—";
  document.getElementById("riskMiniCount").textContent = analysis.risks ? verified(analysis.risks.risks).length : "—";
  document.getElementById("blockerMiniCount").textContent = analysis.blockers ? verified(analysis.blockers.blockers).length : "—";
  analysisAgents.forEach(agent => setAgentStatus(agent, analysis[agent] ? "done" : "idle"));
  renderAgentVisualization(document.getElementById("agentVisualization"), analysis);
  renderAgentFindings(document.getElementById("agentFindings"), analysis);
}

async function runAgents(which, statusTarget) {
  const runAll = document.getElementById("runAllAgentsBtn");
  if (which === "all") runAll.setAttribute("aria-busy", "true");
  const buttons = document.querySelectorAll("#runAllAgentsBtn, .agent-run-btn");
  buttons.forEach((button) => { button.disabled = true; });
  let analysis = readCache("analysis", {});
  const wanted = which === "all" ? analysisAgents : [which];
  const failures = [];
  // A full run should never send an older scope to the risk agent.
  let scope = which === "all" ? null : analysis.scope;
  try {
    for (const [index, agent] of wanted.entries()) {
      const name = agent === "risks" ? "risk" : agent === "blockers" ? "blocker" : agent;
      showStatus(statusTarget, `Running ${name} agent (${index + 1} of ${wanted.length})...`);
      const options = { method: "POST" };
      if (agent === "risks" && scope) {
        options.headers = { "Content-Type": "application/json" };
        options.body = JSON.stringify({ scope });
      }
      try {
        setAgentStatus(agent, "running");
        const result = await request(projectPath(`/analyze?agent=${encodeURIComponent(agent)}`), options);
        if (agent === "scope") scope = result.scope;
        analysis = { ...analysis, ...result };
        saveCache("analysis", analysis);
        sessionStorage.removeItem(cacheKey("health"));
        if (pageName === "agents") renderAgentPage();
      } catch (error) {
        setAgentStatus(agent, readCache("analysis", {})[agent] ? "done" : "idle");
        failures.push(`${name} agent failed: ${error.message}`);
      }
    }
    if (failures.length) {
      const saved = wanted.length - failures.length;
      showStatus(statusTarget, `${saved} of ${wanted.length} results updated. ${failures.join(" · ")}`, true);
      return;
    }
    showStatus(statusTarget, "Analysis complete. Unconfirmed findings need review.");
  } finally {
    runAll.removeAttribute("aria-busy");
    buttons.forEach((button) => { button.disabled = false; });
  }
}

function initAgents() {
  const banner = document.getElementById("agentsStatusBanner");
  banner.hidden = false;
  banner.className = "status-inline";
  document.getElementById("runAllAgentsBtn").addEventListener("click", () => runAgents("all", banner));
  document.querySelectorAll(".agent-run-btn").forEach((button) =>
    button.addEventListener("click", () => runAgents(button.dataset.agent, banner)));
  renderAgentPage();
}

function initDocumentation() {
  const status = document.getElementById("generatedDocsStatus");
  const results = document.getElementById("generatedDocsResults");
  const cached = readCache("documentation", null);
  if (cached) {
    renderDocumentDetails(results, cached);
    document.getElementById("downloadDrafts").hidden = draftItemCount(cached) === 0;
  }
  else {
    const preview = node("div", "draft-preview");
    for (const [label, detail, icon] of [
      ["User stories", "Review user needs and acceptance criteria.", "M4 5h16v11H9l-5 4z M8 9h8 M8 12h5"],
      ["Risk register", "Check impact, mitigation plans and owners.", "M12 3 2 21h20z M12 10v4 M12 17v.5"],
      ["Action list", "Confirm next steps, owners and due dates.", "m3 6 2 2 3-4 M11 6h10 M3 13l2 2 3-4 M11 13h10 M11 20h10"],
    ]) {
      const card = node("article", "panel");
      card.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icon}"/></svg>`;
      card.append(node("h3", "", label), node("p", "", detail));
      preview.appendChild(card);
    }
    results.appendChild(preview);
  }
  document.querySelectorAll("[data-draft]").forEach((downloadButton) =>
    downloadButton.addEventListener("click", () => downloadDraft(downloadButton.dataset.draft)));
  const button = document.getElementById("generateDocsBtn");
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    showStatus(status, "Generating grounded drafts...");
    try {
      const data = await request(projectPath("/documentation"), { method: "POST" });
      saveCache("documentation", data);
      renderDocumentDetails(results, data);
      const count = draftItemCount(data);
      document.getElementById("downloadDrafts").hidden = count === 0;
      showStatus(status, count ? "Drafts ready. Review unconfirmed entries before use."
        : "No draft items were generated from the current documents.");
    } catch (error) { showStatus(status, `Generation failed: ${error.message}`, true); }
    finally {
      button.removeAttribute("aria-busy");
      button.disabled = false;
    }
  });
}

function downloadDraft(kind) {
  const drafts = readCache("documentation", null);
  if (!drafts) return;
  const titles = { user_stories: "User Stories", risk_register: "Risk Register", action_items: "Action Items" };
  const title = titles[kind];
  if (!title) return;
  const items = drafts[kind] || [];
  const lines = [`# ${title}`, "", `Project: ${projectId}`, "", "Draft generated from uploaded project documents. Review before use.", ""];
  items.forEach((item, index) => {
    const heading = item.story || item.risk || item.task || `Item ${index + 1}`;
    lines.push(`## ${index + 1}. ${heading}`, "");
    if (item.impact) lines.push(`Impact: ${item.impact}`);
    if (item.mitigation) lines.push(`Mitigation: ${item.mitigation}`);
    if (item.owner) lines.push(`Owner: ${item.owner}`);
    if (item.due_date) lines.push(`Due: ${item.due_date}`);
    (item.acceptance_criteria || []).forEach((criterion) => lines.push(`- Acceptance: ${criterion}`));
    lines.push(`Evidence status: ${item.verified ? "Verified" : "Unconfirmed"}`);
    if (item.source) lines.push(`Source: ${item.source}`);
    if (item.evidence) lines.push(`Evidence: “${item.evidence}”`);
    lines.push("");
  });
  if (!items.length) lines.push("No items were generated for this section.");
  const file = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
  directDownload(file, `${projectId}-${kind.replaceAll("_", "-")}.md`);
}

// Direct_Download.js (PPqVYQDXsk8viVPhn9Pm), adapted for locally generated files.
function directDownload(file, filename) {
  const link = node("a");
  const url = URL.createObjectURL(file);
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  try {
    link.click();
  } finally {
    setTimeout(() => {
      link.remove();
      URL.revokeObjectURL(url);
    }, 100);
  }
}

function renderConversation() {
  const container = document.getElementById("assistantResults");
  container.replaceChildren();
  const turns = readCache("conversation", []);
  if (!turns.length) {
    const empty = node("div", "conversation-empty");
    empty.appendChild(node("span", "conversation-spark", "✳"));
    empty.appendChild(node("strong", "", "Where should we look first?"));
    empty.appendChild(node("p", "", "Ask about scope, delivery risks or the next decision. We’ll show the source alongside the answer."));
    container.appendChild(empty);
  }
  turns.forEach((turn) => {
    const article = node("article", "chat-turn");
    article.appendChild(node("div", "chat-question", turn.question));
    const answer = node("div", "chat-answer");
    answer.appendChild(node("p", "", turn.answer));
    (turn.citations || []).forEach((citation) => {
      const quote = node("div", "evidence-box");
      quote.appendChild(node("span", "", `“${citation.evidence}”`));
      quote.appendChild(node("span", "evidence-source", `Source: ${citation.source}`));
      answer.appendChild(quote);
    });
    article.appendChild(answer); container.appendChild(article);
  });
  container.scrollTop = container.scrollHeight;
}

function initConversation() {
  renderConversation();
  const input = document.getElementById("assistantQuestion");
  const status = document.getElementById("assistantStatus");
  const button = document.getElementById("assistantAskBtn");
  document.querySelectorAll(".suggestion-chip").forEach((chip) => chip.addEventListener("click", () => {
    input.value = chip.dataset.question; input.focus();
  }));
  document.getElementById("assistantForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question) return;
    button.disabled = true;
    showStatus(status, "Searching documents and checking the answer...");
    try {
      const turns = readCache("conversation", []);
      const history = turns.flatMap((turn) => [
        { role: "user", content: turn.question }, { role: "assistant", content: turn.answer },
      ]).slice(-6);
      const result = await request(projectPath("/ask"), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history }),
      });
      turns.push({ question, answer: result.answer, citations: result.citations || [] });
      saveCache("conversation", turns);
      renderConversation();
      input.value = "";
      showStatus(status, result.grounded ? "Answer grounded in cited documents." : "No verified answer found.");
    } catch (error) { showStatus(status, `Question failed: ${error.message}`, true); }
    finally { button.disabled = false; }
  });
}

/* The three scored dimensions, with related supporting measures beside them. */
const radarOrder = ["scope_clarity", "planned_dates", "timeline_risk", "due_work_closed",
  "finished_on_time", "blockers", "task_ownership", "evidence_quality"];

function radarAxes(data) {
  const axes = new Map((data.measures || []).map(item => [item.key, item]));
  Object.entries(data.dimensions).forEach(([key, dim]) =>
    axes.set(key, { ...dim, key, label: dimensionLabels[key], scored: true }));
  return radarOrder.filter(key => axes.has(key)).map(key => axes.get(key));
}

// Look adapted from the SevenUI comparison radar by Oğuzhan Yılmaz.
// Copyright (c) 2026 SevenUI, MIT: https://sevenui.dev/terms
function healthRadar(axes) {
  const view = { width: 400, height: 330 }, centre = { x: 200, y: 165 }, radius = 115;
  const wrapper = node("div", "radar-interactive");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${view.width} ${view.height}`);
  svg.setAttribute("class", "radar-svg");
  svg.setAttribute("role", "group");
  svg.setAttribute("aria-label", "Scores out of 100. " + axes.map(axis =>
    `${axis.label}: project ${axis.score}, target ${axis.target}`).join("; "));
  const point = (index, value) => {
    const angle = (-90 + index * 360 / axes.length) * Math.PI / 180;
    return { x: centre.x + Math.cos(angle) * radius * value / 100, y: centre.y + Math.sin(angle) * radius * value / 100 };
  };
  const shape = values => values.map((value, index) => {
    const { x, y } = point(index, value);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const add = (tag, attrs, parent = svg) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
    parent.appendChild(element);
    return element;
  };
  [20, 40, 60, 80, 100].forEach(level => add("polygon", { class: "radar-grid", points: shape(axes.map(() => level)) }));
  axes.forEach((_, index) => {
    const { x, y } = point(index, 100);
    add("line", { class: "radar-grid", x1: centre.x, y1: centre.y, x2: x, y2: y });
  });
  add("polygon", { class: "radar-target", points: shape(axes.map(axis => axis.target)) });
  add("polygon", { class: "radar-actual", points: shape(axes.map(axis => axis.score)) });

  const tooltip = node("div", "radar-tooltip");
  tooltip.setAttribute("role", "tooltip");
  tooltip.hidden = true;
  const parts = axes.map(() => []);
  let selected = null;
  const hide = () => {
    if (selected !== null) parts[selected].forEach(part => part.classList.remove("is-selected"));
    selected = null;
    tooltip.hidden = true;
  };
  // Position is in the SVG's own units, so it works for the pointer and for keyboard focus.
  const show = (index, at) => {
    if (selected !== index) {
      hide();
      selected = index;
      parts[index].forEach(part => part.classList.add("is-selected"));
      const { label, score, target, detail, scored } = axes[index];
      const line = (kind, name, value) => {
        const row = node("div", `radar-tooltip-row is-${kind}`);
        row.append(node("span", "", name), node("strong", "", value));
        return row;
      };
      tooltip.replaceChildren(node("strong", "", label), line("actual", "Project score", score),
        line("target", "Planning target", target));
      if (detail) tooltip.appendChild(node("small", "", detail));
      tooltip.appendChild(node("small", "", scored ? "One third of the overall score" : "Context only, not scored"));
      tooltip.hidden = false;
    }
    const x = svg.clientWidth * at.x / view.width, y = svg.clientHeight * at.y / view.height;
    const right = x + 14 + tooltip.offsetWidth <= svg.clientWidth;
    tooltip.style.left = `${Math.max(0, right ? x + 14 : x - 14 - tooltip.offsetWidth)}px`;
    tooltip.style.top = `${Math.max(0, Math.min(y + 14, svg.clientHeight - tooltip.offsetHeight))}px`;
  };

  axes.forEach(({ label: name, score, target, scored }, index) => {
    const at = point(index, score);
    parts[index].push(add("circle", { class: "radar-point", cx: at.x, cy: at.y, r: 3 }));
    const { x, y } = point(index, 112);
    const side = Math.abs(x - centre.x) < 2 ? "middle" : x > centre.x ? "start" : "end";
    const label = add("text", { class: `radar-label${scored ? " is-scored" : ""}`, "text-anchor": side,
      tabindex: 0, role: "img", "aria-label": `${name}: project ${score} of 100, target ${target}` });
    const top = side !== "middle" ? y - 3 : y < centre.y ? y - 11 : y + 9;
    const words = name.split(" "), last = words.pop();
    [words.join(" "), last].forEach((text, row) => {
      add("tspan", { x, y: top + row * 14 }, label).textContent = text;
    });
    label.addEventListener("focus", () => show(index, at));
    label.addEventListener("blur", hide);
    parts[index].push(label);
  });

  // The nearest axis answers, so a point at zero is as easy to read as any other.
  const inspect = event => {
    const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const turn = Math.atan2(at.y - centre.y, at.x - centre.x) / (2 * Math.PI) + .25;
    if (Math.hypot(at.x - centre.x, at.y - centre.y) > radius * 1.5) return hide();
    show((Math.round(turn * axes.length) + axes.length) % axes.length, at);
  };
  svg.addEventListener("pointermove", inspect);
  svg.addEventListener("pointerdown", inspect);
  svg.addEventListener("pointerleave", hide);
  svg.addEventListener("keydown", event => { if (event.key === "Escape") hide(); });
  wrapper.append(svg, tooltip);
  return wrapper;
}

const taskProblems = { blocked: "Blocked", overdue: "Overdue", due_soon: "Due in 14 days", no_owner: "No owner" };

// Look adapted from the SevenUI heatmap table by Oğuzhan Yılmaz.
// Copyright (c) 2026 SevenUI, MIT: https://sevenui.dev/terms
function workHeatmap(tasks) {
  const views = [["workstream", "Workstream"], ["owner", "Owner"]].filter(([key]) => tasks.some(task => task[key]));
  if (!views.length) return null;
  const panel = chartPanel("Where the open work is",
    `${tasks.length} open task${tasks.length === 1 ? "" : "s"} counted from your task list. Select a number to see its tasks.`, "heatmap-panel");
  const switcher = node("div", "heatmap-switch");
  switcher.setAttribute("role", "group");
  switcher.setAttribute("aria-label", "Group tasks by");
  const scroller = node("div", "heatmap-scroll");
  const detail = node("div", "heatmap-detail");
  detail.setAttribute("aria-live", "polite");
  // Fixed bands, so the same colour means the same count after every update.
  const bands = [[1, "1"], [2, "2–3"], [4, "4–6"], [7, "7+"]];
  const heat = count => bands.filter(([from]) => count >= from).length;

  const draw = ([key, heading]) => {
    [...switcher.children].forEach(button => button.setAttribute("aria-pressed", button.textContent === heading));
    detail.replaceChildren();
    const groups = new Map();
    tasks.forEach(task => {
      const name = task[key] || "Not stated";
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(task);
    });
    let rows = [...groups].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
    if (rows.length > 15) rows = [...rows.slice(0, 14), [`${rows.length - 14} others`, rows.slice(14).flatMap(row => row[1])]];
    const columns = [["open", "Open"], ...Object.entries(taskProblems).filter(([problem]) =>
      !(problem === "no_owner" && (key === "owner" || !tasks.some(task => task.owner))))];

    const table = node("table", "heatmap");
    const head = table.createTHead().insertRow();
    [heading, ...columns.map(column => column[1])].forEach(text => {
      const cell = node("th", "", text);
      cell.scope = "col";
      head.appendChild(cell);
    });
    const fill = (row, name, list, total) => {
      const title = node("th", "", name);
      title.scope = "row";
      row.appendChild(title);
      columns.forEach(([problem, label]) => {
        const matches = problem === "open" ? list : list.filter(task => task.problems.includes(problem));
        const count = matches.length;
        const cell = node(count ? "button" : "span", `heat${total ? " is-total" : ` heat-${heat(count)}`}`, count);
        if (count) {
          cell.type = "button";
          cell.setAttribute("aria-pressed", "false");
          cell.setAttribute("aria-label", `${name}, ${label}: ${count}`);
          cell.addEventListener("click", () => {
            const close = cell.getAttribute("aria-pressed") === "true";
            table.querySelectorAll("button").forEach(other => other.setAttribute("aria-pressed", "false"));
            if (close) return detail.replaceChildren();
            cell.setAttribute("aria-pressed", "true");
            const items = node("ul", "heatmap-tasks");
            matches.forEach(task => {
              const item = node("li");
              item.append(node("strong", "", [task.id, task.name].filter(Boolean).join(" · ")),
                node("small", "", [task.owner, task.due && `due ${task.due}`,
                  ...task.problems.filter(p => p !== "no_owner").map(p => taskProblems[p])].filter(Boolean).join(" · ")));
              items.appendChild(item);
            });
            detail.replaceChildren(node("h4", "", `${name} · ${label} (${count})`), items);
          });
        }
        row.insertCell().appendChild(cell);
      });
    };
    const body = table.createTBody();
    rows.forEach(([name, list]) => fill(body.insertRow(), name, list, false));
    fill(table.createTFoot().insertRow(), "Total", tasks, true);
    scroller.replaceChildren(table);
  };

  views.forEach(view => {
    const button = node("button", "", view[1]);
    button.type = "button";
    button.addEventListener("click", () => draw(view));
    switcher.appendChild(button);
  });
  const legend = node("div", "heatmap-legend");
  legend.append(node("span", "", "Tasks"), ...bands.map(([, text], index) => {
    const item = node("span", "", text);
    item.prepend(node("i", `heat-${index + 1}`));
    return item;
  }));
  if (views.length > 1) panel.appendChild(switcher);
  panel.append(scroller, legend, detail);
  draw(views[0]);
  return panel;
}

const dimensionLabels = { scope_clarity: "Scope clarity", timeline_risk: "Timeline health", blockers: "Blocker health" };

function gapText(gap) {
  if (!gap) return "On target";
  const amount = Math.abs(gap);
  return `${amount} point${amount === 1 ? "" : "s"} ${gap < 0 ? "below" : "above"} target`;
}

function healthSummary(data) {
  const summary = node("section", "health-summary");
  const gap = data.score - data.target;
  const score = node("div", "health-score");
  const value = node("strong", "", data.score);
  value.appendChild(node("small", "", " / 100"));
  score.append(node("h3", "", "Overall health"), value,
    node("span", gap < 0 ? "score-shortfall" : "score-met", gapText(gap)));

  const profile = node("div", "health-profile");
  const meter = node("div", "health-meter");
  meter.setAttribute("aria-hidden", "true");
  meter.style.setProperty("--score", `${data.score}%`);
  meter.style.setProperty("--target", `${data.target}%`);
  profile.append(node("h3", "", "Planning target"), meter,
    node("span", "", `${data.target}/100 for every dimension`));

  const focus = node("div", "health-focus");
  const dimensions = Object.entries(data.dimensions);
  const lowest = Math.min(...dimensions.map(([, dim]) => dim.gap));
  const priorities = dimensions.filter(([, dim]) => dim.gap === lowest).map(([key]) => dimensionLabels[key]);
  focus.append(node("h3", "", lowest < 0 ? "Largest target gap" : "Target check"),
    node("strong", "", lowest < 0 ? priorities.join(" · ") : "All targets met"),
    node("span", "", lowest < 0 ? gapText(lowest) : "All three dimensions meet their targets"));
  if (data.confidence) {
    const reasons = dimensions.filter(([, dim]) => dim.reason)
      .map(([key, dim]) => `${dimensionLabels[key]}: ${dim.reason}`);
    focus.appendChild(node("small", "", [`Confidence: ${data.confidence}`, ...reasons].join(" · ")));
  }
  summary.append(score, profile, focus);
  return summary;
}

/* The arithmetic behind one dimension, using the same rates as the server. */
function scoreSteps(key, dim) {
  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  if (key === "scope_clarity") {
    const found = dim.verified_fields;
    return [`${found.length} of 4 sections verified × 25 = ${dim.score}`,
      `Found: ${found.join(", ")}`];
  }
  const { tasks, notes } = dim;
  const kinds = key === "timeline_risk" ? [["high", "high risk", 15], ["medium", "moderate risk", 8], ["low", "low risk", 3]]
    : [["blocker", "blocker", 15], ["decision", "pending decision", 5]];
  const found = kinds.filter(([kind]) => notes.counted[kind])
    .map(([kind, word, rate]) => `${plural(notes.counted[kind], word)} (−${rate}% each)`);
  const steps = [];
  if (tasks) {
    const state = key === "timeline_risk" ? "not overdue" : "not blocked";
    steps.push(tasks.open ? `Task list: ${tasks.clear} of ${tasks.open} open tasks ${state} = ${tasks.points} of ${tasks.max}`
      : `Task list: no open tasks = ${tasks.points} of ${tasks.max}`);
  }
  steps.push(`Notes: ${found.length ? found.join(", ") : "nothing extra found"} = ${notes.points} of ${notes.max}`);
  if (notes.already_counted) steps.push(`${plural(notes.already_counted, "finding")} already counted in the task list`);
  if (tasks) steps.push(`${tasks.points} + ${notes.points} = ${Number((tasks.points + notes.points).toFixed(1))}, rounded to ${dim.score}`);
  return steps;
}

function scoreComposition(dimensions) {
  const panel = chartPanel("Score breakdown",
    "Each dimension adds up to a third of the overall score. Hover over a row or a colour to see the calculation.",
    "score-composition");
  const short = value => Number(value.toFixed(1));
  const series = Object.entries(dimensions).map(([key, dim]) => {
    const points = dim.score * dim.weight;
    return { key, points, label: dimensionLabels[key], title: `${dimensionLabels[key]} · ${dim.score}/100`,
      steps: [...scoreSteps(key, dim), `${dim.score} ÷ 3 = ${short(points)} points`] };
  });
  const earned = series.reduce((sum, item) => sum + item.points, 0);
  series.push({ key: "remaining", points: Math.max(0, 100 - earned), label: "Points not earned",
    title: `${short(Math.max(0, 100 - earned))} points not earned`,
    steps: Object.entries(dimensions).map(([key, dim]) =>
      `${dimensionLabels[key]} lost ${short((100 - dim.score) * dim.weight)} of ${short(100 * dim.weight)}`) });
  const plot = node("div", "score-plot");
  const donut = node("div", "score-donut");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("aria-hidden", "true");
  donut.append(svg, node("strong", "", short(earned)));
  const legend = node("div", "score-key");
  const detail = node("div", "score-detail");
  detail.setAttribute("aria-live", "polite");
  const clear = () => {
    panel.querySelectorAll(".is-selected").forEach(el => el.classList.remove("is-selected"));
    detail.replaceChildren(node("strong", "", `Overall health · ${Math.round(earned)}/100`),
      node("span", "", `${series.slice(0, 3).map(item => short(item.points)).join(" + ")} = ${short(earned)}`));
  };
  let start = 0;
  series.forEach(({ key, points, label, title, steps }) => {
    const row = node("div", "score-key-row");
    row.tabIndex = 0;
    row.append(node("i", `dimension-${key}`), node("span", "", label), node("strong", "", `${short(points)} pts`));
    legend.appendChild(row);
    const parts = [row];
    if (points > 0) {
      const arc = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      Object.entries({ cx: 50, cy: 50, r: 42, pathLength: 100, class: `score-arc dimension-${key}`,
        "stroke-dasharray": `${points} 100`, "stroke-dashoffset": -start }).forEach(([name, value]) => arc.setAttribute(name, value));
      svg.appendChild(arc);
      parts.push(arc);
      start += points;
    }
    const show = () => {
      clear();
      parts.forEach(part => part.classList.add("is-selected"));
      detail.replaceChildren(node("strong", "", title), ...steps.map(step => node("span", "", step)));
    };
    parts.forEach(part => {
      part.addEventListener("pointerenter", show);
      part.addEventListener("pointerdown", show);
      part.addEventListener("pointerleave", event => { if (event.pointerType !== "touch") clear(); });
    });
    row.addEventListener("focus", show);
    row.addEventListener("blur", clear);
  });
  clear();
  plot.append(donut, legend);
  panel.append(plot, detail);
  return panel;
}

function planningChart(analysis) {
  const panel = chartPanel("Delivery planning", "Coverage among verified milestones, actions and blockers.");
  const milestones = verified(analysis.scope?.milestones);
  const actions = verified(analysis.blockers?.action_items);
  const blockers = verified(analysis.blockers?.blockers);
  const rows = [
    ["Milestones with dates", milestones, "due_date"],
    ["Actions with owners", actions, "owner"],
    ["Actions with dates", actions, "due_date"],
    ["Blockers with owners", blockers, "owner"],
  ];
  rows.forEach(([label, items, field]) => {
    const count = items.filter(item => {
      const value = item[field]?.trim();
      return value && !/^(unassigned|unknown|not stated|tbd|n\/a)$/i.test(value);
    }).length;
    if (items.length) panel.appendChild(chartRow(label, count, items.length, ` of ${items.length}`));
    else {
      const line = node("div", "scope-line");
      line.append(node("span", "", label), node("small", "", "No verified items"));
      panel.appendChild(line);
    }
  });
  return panel;
}

/* A scrolling list keeps the other rows in reach when a long group is open. */
function findingList(label) {
  const list = node("div", "finding-list");
  list.tabIndex = 0;
  list.setAttribute("role", "region");
  list.setAttribute("aria-label", `${label} findings`);
  return list;
}

function openOneAtATime(panel, selector) {
  const groups = [...panel.querySelectorAll(selector)].filter(group => group.tagName === "DETAILS");
  groups.forEach(group => {
    const summary = group.querySelector("summary");
    // Closing a list above would pull this row away from the pointer, so hold its position.
    summary.addEventListener("click", () => {
      if (group.open) return;
      const top = summary.getBoundingClientRect().top;
      const hold = () => scrollBy({ top: summary.getBoundingClientRect().top - top, behavior: "instant" });
      groups.forEach(other => { if (other !== group) other.open = false; });
      hold();
      requestAnimationFrame(hold);
    });
  });
  groups.forEach(group => group.addEventListener("toggle", () => {
    if (group.open) groups.forEach(other => { if (other !== group) other.open = false; });
  }));
}

function sourceChart(documents, groups) {
  const names = new Map();
  documents.forEach(({ filename }) => names.set(filename, (names.get(filename) || 0) + 1));
  const counts = new Map();
  let unmatched = 0;
  for (const { label, items, render } of groups) {
    for (const item of verified(items)) {
      const { source } = item;
      if (!names.has(source)) {
        unmatched++;
        continue;
      }
      if (!counts.has(source)) counts.set(source, { total: 0, categories: new Map() });
      const record = counts.get(source);
      record.total++;
      if (!record.categories.has(label)) record.categories.set(label, []);
      record.categories.get(label).push(render(item));
    }
  }
  const cited = counts.size;
  const panel = chartPanel("Evidence by document",
    `${cited} of ${names.size} filenames cited. Open a file to read the verified findings that quote it.`, "source-chart");
  const total = name => counts.get(name)?.total || 0;
  const rows = [...names.keys()].sort((a, b) => total(b) - total(a));
  const max = total(rows[0]);
  const more = node("details");
  if (rows.length > 5) more.appendChild(node("summary", "", `Show ${rows.length - 5} more sources`));
  rows.forEach((name, index) => {
    const label = names.get(name) > 1 ? `${name} (${names.get(name)} files)` : name;
    const parent = index < 5 ? panel : more;
    const bar = chartRow(label, total(name), max);
    const record = counts.get(name);
    if (!record) {
      parent.appendChild(bar);
      return;
    }
    const file = node("details", "source-file");
    const header = node("summary");
    header.appendChild(bar);
    file.appendChild(header);
    const list = findingList(label);
    record.categories.forEach((cards, category) => {
      const line = node("div", "scope-line");
      line.append(node("span", "", category), node("strong", "", cards.length));
      list.append(line, ...cards);
    });
    file.appendChild(list);
    parent.appendChild(file);
  });
  if (rows.length > 5) panel.appendChild(more);
  openOneAtATime(panel, ".source-file");
  if (unmatched) panel.appendChild(node("p", "chart-note", `Findings without a matching source · ${unmatched}`));
  return panel;
}

function documentBreakdown(data, container) {
  const { documents, analysis } = data;
  if (!documents?.length || !analysis) return;
  const groups = findingSections(analysis).flatMap(([, section, fields]) =>
    fields.map(([label, field, describe]) =>
      ({ label, render: item => resultCard(...describe(item)), items: section?.[field] || [] })));
  const all = groups.flatMap(group => group.items);
  const checked = verified(all);
  const stats = node("div", "portal-metric-grid health-stats");
  stats.append(metricCard("Documents", documents.length, "indexed at calculation"),
    metricCard("Verified findings", checked.length, `of ${all.length} findings`, all.length),
    metricCard("Needs review", all.length - checked.length, "unconfirmed findings", all.length),
    metricCard("Action items", verified(analysis.blockers?.action_items).length, "verified actions"));
  container.appendChild(stats);

  const charts = node("div", "health-detail-grid");
  if (data.score !== null) charts.appendChild(scoreComposition(data.dimensions));
  charts.appendChild(planningChart(analysis));
  const sources = sourceChart(documents, groups);
  const breakdown = chartPanel("Project document breakdown",
    "Open a category to inspect findings and source quotes. Unconfirmed items do not affect the score.", "finding-chart");
  const legend = node("div", "finding-legend");
  legend.append(node("span", "", "Verified"), node("span", "", "Needs review"));
  breakdown.appendChild(legend);
  const largest = Math.max(1, ...groups.map(group => group.items.length));
  groups.forEach(({ label, items, render }) => {
    const count = verified(items).length;
    const row = node(items.length ? "details" : "div", "finding-row");
    const header = node(items.length ? "summary" : "div", "finding-head");
    const track = node("div", "finding-track");
    track.setAttribute("aria-hidden", "true");
    [count, items.length - count].forEach(value => {
      const bar = node("span");
      bar.style.width = `${100 * value / largest}%`;
      track.appendChild(bar);
    });
    header.append(node("span", "", label), track, node("strong", "", `${count} / ${items.length}`));
    header.setAttribute("aria-label", `${label}, ${count} verified of ${items.length}`);
    row.appendChild(header);
    if (items.length) {
      const list = findingList(label);
      items.forEach(item => list.appendChild(render(item)));
      row.appendChild(list);
    }
    breakdown.appendChild(row);
  });
  const missing = analysisAgents.flatMap(agent => analysis[agent]?.not_found || []);
  if (missing.length) {
    const details = node("details", "finding-row");
    details.appendChild(node("summary", "", `Not found in documents (${missing.length})`));
    const list = node("ul");
    missing.forEach(text => list.appendChild(node("li", "", text)));
    details.appendChild(list);
    breakdown.appendChild(details);
  }
  openOneAtATime(breakdown, ".finding-row");
  container.appendChild(charts);
  if (data.score === null) {
    charts.appendChild(sources);
    container.appendChild(breakdown);
    return;
  }
  const evidence = node("div", "health-detail-grid document-grid");
  evidence.append(breakdown, sources);
  return evidence;
}

let unmountHealthBento;

function renderHealthPage(data, container = document.getElementById("scoreHealthResults")) {
  const report = document.createDocumentFragment();
  buildHealthReport(data, report);
  showHealthPanels(container, report);
}

function showHealthPanels(container, report) {
  unmountHealthBento?.();
  container.replaceChildren();
  if (!window.mountHealthBento) {
    container.append(report);
    return;
  }

  const panels = [];
  const stats = report.querySelector(".health-stats");
  for (const section of report.children) {
    if (section.matches(".health-stats, .health-detail-grid")) {
      const colSpan = section === stats ? 1 : 2;
      for (const panel of section.children) panels.push({ panel, colSpan });
    } else if (section.matches(".health-summary") && stats) {
      panels.push({ panel: section, colSpan: 2, rowSpan: 2 });
    } else {
      panels.push({ panel: section, colSpan: 4 });
    }
  }
  unmountHealthBento = window.mountHealthBento(container, panels);
}

function buildHealthReport(data, container) {
  showAnalysisCoverage(data.analysis);
  const heatmap = data.open_tasks?.length ? workHeatmap(data.open_tasks) : null;
  if (data.score === null) {
    if (heatmap) container.appendChild(heatmap);
    container.appendChild(node("div", "empty-state", data.method));
    if (data.dimensions) {
      const panel = chartPanel("Health dimensions", "An overall score needs evidence for all three.");
      Object.entries(data.dimensions).forEach(([key, dim]) => {
        const line = node("div", "scope-line");
        line.append(node("span", "", dimensionLabels[key]),
          node("strong", "", dim.score === null ? "Not enough evidence" : `${dim.score}/100`));
        panel.appendChild(line);
      });
      container.appendChild(panel);
    }
    documentBreakdown(data, container);
    return;
  }
  container.appendChild(healthSummary(data));
  const documents = documentBreakdown(data, container);
  const comparison = node("div", "health-detail-grid");
  const radar = node("div", "panel portal-chart-panel radar-panel");
  radar.appendChild(node("h3", "", "Project health radar"));
  const axes = radarAxes(data);
  const above = axes.filter(axis => axis.score > axis.target).length;
  const below = axes.filter(axis => axis.score < axis.target).length;
  radar.appendChild(node("p", "chart-note", `Above target in ${above} of ${axes.length} areas and below it in ${below}. `
    + (axes.length > 3 ? "Bold labels make up the overall score. The others add context." : "")));
  radar.appendChild(healthRadar(axes));
  const legend = node("div", "radar-legend");
  legend.append(node("span", "radar-legend-actual", "Project score"),
    node("span", "radar-legend-target", "Planning target"));
  radar.appendChild(legend);
  const dimensionPanel = chartPanel("Health dimensions", "Each one counts for a third of the overall score. Markers show the target.", "dimension-panel");
  Object.entries(data.dimensions).forEach(([key, dim]) => {
    const row = node("div", `dimension-row dimension-${key}`);
    const head = node("div", "dimension-head");
    head.append(node("span", "", dimensionLabels[key]), node("small", "", `${dim.score}/100 · ${Math.round(dim.weight * 100)}% weight`));
    const track = node("div", "dimension-track");
    const fill = node("span", "dimension-fill"); fill.style.width = `${dim.score}%`;
    const target = node("span", "dimension-target"); target.style.left = `${dim.target}%`;
    const earned = Number((dim.score * dim.weight).toFixed(1));
    const possible = Number((100 * dim.weight).toFixed(1));
    const benchmark = node("span", "dimension-benchmark");
    benchmark.style.width = `${dim.target}%`;
    track.append(benchmark, fill, target); row.append(head, track,
      node("div", "dimension-foot", `Target ${dim.target} · ${gapText(dim.gap)}`),
      node("small", "weighted-points", `${earned} of ${possible} points`));
    dimensionPanel.appendChild(row);
  });
  if (data.measures?.length) {
    const measures = node("div", "supporting-measures");
    measures.appendChild(node("h4", "", "Supporting measures"));
    data.measures.forEach(({ label, detail, score }) => {
      const line = node("div", "scope-line");
      const text = node("span", "", label);
      text.appendChild(node("small", "", detail));
      line.append(text, node("strong", "", `${score}%`));
      measures.appendChild(line);
    });
    dimensionPanel.appendChild(measures);
  }
  comparison.append(radar, dimensionPanel);
  container.appendChild(comparison);
  if (heatmap) container.appendChild(heatmap);
  if (documents) container.appendChild(documents);

  const detailsGrid = node("div", "health-detail-grid");
  const covered = new Set(data.dimensions.scope_clarity.verified_fields);
  const coverage = chartPanel("Scope evidence", `${covered.size} of 4 sections verified · 25 points per section`, "scope-coverage-panel");
  const meter = node("div", "scope-meter");
  meter.setAttribute("aria-hidden", "true");
  const fields = ["goals", "milestones", "deliverables", "responsibilities"];
  fields.forEach(field => meter.appendChild(node("i", covered.has(field) ? "covered" : "")));
  coverage.appendChild(meter);
  fields.forEach(field => {
    const line = node("div", "scope-line");
    line.append(node("span", "", field[0].toUpperCase() + field.slice(1)),
      node("strong", covered.has(field) ? "verified-field" : "", covered.has(field) ? "Verified · +25" : "No verified finding"));
    coverage.appendChild(line);
  });

  const parts = chartPanel("Timeline and blocker points",
    "Points earned from your task list, and from the notes and other findings.", "score-parts-panel");
  [["Timeline", data.dimensions.timeline_risk], ["Blockers", data.dimensions.blockers]].forEach(([name, dim]) =>
    [["task list", dim.tasks], ["notes", dim.notes]].filter(([, part]) => part).forEach(([source, part]) =>
      parts.appendChild(chartRow(`${name} · ${source}`, part.points, part.max, ` of ${part.max}`))));
  detailsGrid.append(coverage, parts);
  container.appendChild(detailsGrid);

  const evidence = node("div", "panel health-evidence");
  evidence.appendChild(node("h3", "", "How this score was calculated"));
  Object.entries(data.dimensions).forEach(([key, dim]) => {
    const details = node("details");
    details.appendChild(node("summary", "", `${dimensionLabels[key]} · ${dim.score}/100`));
    const list = node("ul");
    (dim.drivers || []).forEach((driver) => {
      const item = node("li", "", `${driver.description} · ${driver.source || "source not stated"}`);
      if (driver.evidence) item.appendChild(node("blockquote", "", driver.evidence));
      list.appendChild(item);
    });
    if (list.childNodes.length) details.appendChild(list);
    evidence.appendChild(details);
  });
  evidence.appendChild(node("p", "comparison-disclaimer", data.comparison_note));
  const method = node("div", "score-method");
  method.appendChild(node("h4", "", "Scoring rules"));
  const rules = node("ol");
  (data.method.match(/[^.]+(?:\.|$)/g) || []).forEach((sentence) => {
    const rule = sentence.trim();
    if (rule) rules.appendChild(node("li", "", rule));
  });
  method.appendChild(rules);
  evidence.appendChild(method);
  container.appendChild(evidence);
}

function initHealth() {
  const saved = readCache("health", null);
  // Reports saved before the combined score do not have its parts.
  const cached = saved?.open_tasks && (saved.score === null || saved.dimensions.blockers.notes) ? saved : null;
  const status = document.getElementById("scoreHealthStatus");
  if (cached) {
    renderHealthPage(cached);
    if (!cached.analysis) showStatus(status, "Recalculate health to include the document breakdown.");
  } else {
    const preview = node("section", "health-summary health-preview");
    const intro = node("div");
    intro.append(node("h3", "", "Overall health"), node("strong", "", "Awaiting calculation"));
    const meter = node("div", "health-meter");
    meter.setAttribute("aria-hidden", "true");
    const explanation = node("div");
    explanation.append(node("h3", "", "How to get a score"),
      node("span", "", "Upload project documents, then calculate health. At least one scope section needs verified evidence."));
    preview.append(intro, meter, explanation);
    const results = document.getElementById("scoreHealthResults");
    // Keep the preview visible while the inventory loads. A calculation can finish first.
    results.appendChild(preview);
    function showPreview(inventory) {
      if (!preview.isConnected) return;
      const report = document.createDocumentFragment();
      report.append(preview);
      if (inventory) report.append(inventory);
      showHealthPanels(results, report);
    }
    request(projectPath("/documents")).then(documents => {
      if (!documents.length) return showPreview();
      const chunks = documents.reduce((sum, doc) => sum + doc.chunks, 0);
      const inventory = chartPanel("Indexed documents",
        `${documents.length} files · ${chunks} searchable passages. Calculate health to see the findings for each file.`, "source-chart");
      const max = Math.max(...documents.map(doc => doc.chunks));
      documents.forEach(doc => inventory.appendChild(chartRow(doc.filename, doc.chunks, max, " passages")));
      showPreview(inventory);
    }, () => showPreview(node("p", "chart-note", "Document inventory is unavailable.")));
  }
  const button = document.getElementById("scoreHealthBtn");
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    showStatus(status, "Calculating from project documents...");
    try {
      const data = await request(projectPath("/health-score"), { method: "POST" });
      renderHealthPage(data);
      try {
        saveCache("health", data);
        showStatus(status, "");
      } catch {
        sessionStorage.removeItem(cacheKey("health"));
        showStatus(status, "Results are visible but could not be saved in this browser.");
      }
    } catch (error) { showStatus(status, `Scoring failed: ${error.message}`, true); }
    finally {
      button.removeAttribute("aria-busy");
      button.disabled = false;
    }
  });
}

let unmountDashboardBento;

function renderDashboard(data) {
  const content = document.getElementById("dashboardResults");
  const summary = document.getElementById("dashboardSummary");
  const count = data.document_count;
  summary.textContent = `${count} indexed document${count === 1 ? "" : "s"}`;
  document.getElementById("updateInsights").disabled = !count;
  unmountDashboardBento?.();
  content.replaceChildren();
  const board = node("section", "dashboard-board");
  board.setAttribute("aria-label", data.analysis ? "Project health and findings" : "Getting started");
  if (!data.analysis) {
    content.appendChild(board);
    unmountDashboardBento = window.mountDashboardBento(board, { count });
    return;
  }
  summary.textContent += ` · Last analysis ${new Date(data.timestamp).toLocaleString()} · ${data.model}`;
  if (data.stale) {
    const notice = node("div", "panel dashboard-warning", "Outdated analysis. Documents have changed since this run.");
    for (const [kind, files] of Object.entries(data.changes || {})) {
      if (files.length) notice.appendChild(node("p", "", `${kind}: ${files.join(", ")}`));
    }
    content.appendChild(notice);
  }
  showAnalysisCoverage(data.analysis);
  const { risks, blockers } = data.analysis;
  const { score, dimensions } = data.health;
  const missingScore = key => !dimensions ? "Awaiting scope evidence"
    : dimensions[key].score === null && `No score: ${dimensions[key].reason}`;
  const scores = [
    { label: "Overall health", value: score, detail: score == null ? "Not enough evidence" : `Equal-weight average · ${data.health.confidence} confidence` },
    { label: "Scope clarity", value: dimensions?.scope_clarity.score,
      detail: dimensions ? `${dimensions.scope_clarity.verified_fields.length} of 4 sections verified` : "Awaiting scope evidence" },
    { label: "Timeline health", value: dimensions?.timeline_risk.score,
      detail: missingScore("timeline_risk") || `Schedule risks · ${dimensions.timeline_risk.verified_risks}` },
    { label: "Blocker health", value: dimensions?.blockers.score,
      detail: missingScore("blockers") || `Blockers · ${verified(blockers.blockers).length} / Decisions · ${verified(blockers.pending_decisions).length}` },
  ];
  const grid = node("div", "dashboard-grid");
  const order = ["high", "medium", "low"];
  const ranked = verified(risks.risks).sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  grid.append(
    findingBox("Top risks", [["Top risks", ranked.slice(0, 5), i => findingRow(i.description, [i.forecast], i, i.severity)]], "Top risks"),
    findingBox("Actions", [["Actions", verified(blockers.action_items), i => findingRow(i.task, [i.owner, i.due_date, i.status], i)]], "Actions")
  );
  const charts = [findingsMap(data.analysis), workChart(blockers)];
  content.append(board, grid);
  unmountDashboardBento = window.mountDashboardBento(board, { scores, charts });
}

function initDashboard() {
  const button = document.getElementById("updateInsights");
  const status = document.getElementById("dashboardStatus");
  async function load(refresh) {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    showStatus(status, refresh ? "Updating insights… This can take several minutes on a free Groq plan. It continues if you leave this page." : "Loading saved analysis…");
    try {
      const data = refresh
        ? await request(projectPath("/insights/refresh"), { method: "POST" })
        : await request(projectPath("/dashboard"));
      renderDashboard(data);
      showStatus(status, refresh ? "Insights updated." : "");
    } catch (error) {
      showStatus(status, error.message, true);
      button.disabled = false;
    } finally {
      button.removeAttribute("aria-busy");
    }
  }
  button.addEventListener("click", () => load(true));
  load(false);
}

renderShell();
loadShellStatus();
document.getElementById("checkHealthBtn").addEventListener("click", loadShellStatus);
if (pageName === "workspace") initWorkspace();
if (pageName === "agents") initAgents();
if (pageName === "documentation") initDocumentation();
if (pageName === "health") initHealth();
if (pageName === "dashboard") initDashboard();
