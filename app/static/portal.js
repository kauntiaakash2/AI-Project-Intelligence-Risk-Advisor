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

async function request(path, options = {}, run = null) {
  const response = await fetch(path, options);
  if (run) run.calls = response.headers?.get("X-Model-Calls");
  const data = await response.json();
  if (!response.ok) throw new Error(data.detail || `Request failed (HTTP ${response.status})`);
  return data;
}

function runSummary(run) {
  if (run.calls == null) return "";
  if (run.calls === "0") return "No model calls. Check that project documents are indexed. ";
  return run.calls + (run.calls === "1" ? " model call. " : " model calls. ");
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
    ${label}${icon === "download" ? "" : icon === "health" ? " · Uses 3 model calls" : " · Uses model"}</button>`;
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
      <section class="portal-section"><div class="section-heading"><div><span class="section-index">THE KNOWLEDGE BASE</span><h2>Bring your documents together.</h2></div><p>PDF, DOCX, CSV, TXT and Markdown · up to 20 MB each.</p></div><div class="workspace-grid"><div class="panel upload-panel"><div class="panel-header"><div><h3>Upload project files</h3><p>Every file is indexed in North Star.</p></div></div><div id="dropZone" class="dropzone" tabindex="0" role="button" aria-label="Upload project documents"><input id="fileInput" type="file" accept=".pdf,.docx,.csv,.txt,.md" multiple hidden><div class="dropzone-symbol" aria-hidden="true">＋</div><strong>Drop project files here</strong><span>or choose them from your device</span><button id="browseFilesBtn" type="button" class="btn btn-dark btn-sm">Choose files</button></div><ul id="uploadStatusList" class="upload-log" aria-live="polite"></ul></div><div class="panel documents-panel"><div class="panel-header"><div><h3>Indexed knowledge</h3><p>Ready for analysis, health and conversation.</p></div><button id="refreshDocsBtn" type="button" class="text-button">Refresh ↗</button></div><div class="doc-count-line"><span id="docCountBadge">0</span><span>documents in this project</span></div><section id="indexNotice" hidden><p id="indexMessage" role="status"></p><progress hidden aria-label="Re-indexing documents"></progress><button type="button" class="btn btn-dark btn-sm" id="reindexBtn">Re-index documents</button></section><div id="documentsContainer" aria-live="polite"></div></div></div></section>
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
          <button type="button" class="agent-run-btn" data-agent="scope">Run scope agent · Uses model <span aria-hidden="true">↗</span></button>
        </article>
        <article class="agent-card agent-card-risks">
          <div class="agent-card-top"><span class="agent-number">02 / RISK</span><span id="agentStatusRisks" class="status-pill status-idle">Idle</span></div>
          ${agentArt("risks")}
          <h3>Risk &amp; forecast</h3>
          <p>Delivery threats and their stated severity.</p>
          <div class="agent-readout"><strong id="riskMiniCount">—</strong><span>verified risks</span></div>
          <button type="button" class="agent-run-btn" data-agent="risks">Run risk agent · Uses model <span aria-hidden="true">↗</span></button>
        </article>
        <article class="agent-card agent-card-blockers">
          <div class="agent-card-top"><span class="agent-number">03 / BLOCKERS</span><span id="agentStatusBlockers" class="status-pill status-idle">Idle</span></div>
          ${agentArt("blockers")}
          <h3>Blockers &amp; actions</h3>
          <p>Unresolved decisions, stalled work and the next owner action.</p>
          <div class="agent-readout"><strong id="blockerMiniCount">—</strong><span>verified blockers</span></div>
          <button type="button" class="agent-run-btn" data-agent="blockers">Run blocker agent · Uses model <span aria-hidden="true">↗</span></button>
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
      <section class="portal-intro"><span class="section-index">05 / PROJECT HEALTH</span><h1>Project health</h1><p>Compare Scope Clarity, Timeline Health and Blocker Health with a planning profile, then inspect the evidence behind every number.</p></section>
      <section class="portal-section"><div class="health-controls"><div><label for="industrySelect">Industry profile</label><select id="industrySelect"><option value="auto">Detect from project evidence</option><option value="general">General project</option><option value="software">Software product</option><option value="education">Education</option><option value="healthcare">Healthcare</option><option value="finance">Financial services</option><option value="commerce">Commerce</option></select></div>${actionButton("scoreHealthBtn", "Calculate project health", "health")}</div><div id="scoreHealthStatus" class="status-inline" aria-live="polite"></div><div id="scoreHealthResults" class="health-results"></div></section>`,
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
  if (item.origin === "register") badges.appendChild(node("span", "badge badge-verified", "Source register"));
  if (item.conflict) badges.appendChild(node("span", "badge badge-medium", "Conflicting accounts"));
  if (item.drafted) {
    badges.appendChild(node("span", "badge badge-medium", "Suggestion"));
    if (item.drafted_fields?.length) details.unshift("Suggested fields: " + item.drafted_fields.join(", ").replaceAll("_", " "));
  }
  for (const field of item.field_unverified || []) {
    details.push(field.replaceAll("_", " ") + " · not found in the quoted text");
  }
  if (item.related) details.push("Related issue: " + item.related);
  top.appendChild(badges);
  card.appendChild(top);
  details.filter(Boolean).forEach((detail) => card.appendChild(node("p", "item-details", detail)));
  if (item.evidence || item.source) {
    const evidence = node("div", "evidence-box");
    evidence.appendChild(node("span", "", item.evidence ? `“${item.evidence}”` : "No quote returned"));
    evidence.appendChild(node("span", "evidence-source", `Source: ${item.source || "unknown"}`));
    card.appendChild(evidence);
  }
  for (const support of item.support || []) {
    card.appendChild(node("p", "evidence-box", `“${support.evidence}” · ${support.source}`));
  }
  return card;
}

function resultGroup(title, items, makeCard) {
  const panel = node("section", "panel portal-result-group");
  panel.appendChild(node("h2", "result-group-title", `${title} (${items.length})`));
  if (!items.length) {
    panel.appendChild(node("p", "empty-state", "None reported."));
  } else {
    const list = node("div", "result-cards");
    items.forEach((item) => list.appendChild(makeCard(item)));
    panel.appendChild(list);
  }
  return panel;
}

function riskRatings(item) {
  return [["Likelihood", item.likelihood], ["Impact rating", item.impact_rating], ["Score", item.score]]
    .filter(([, value]) => value != null).map(([label, value]) => label + ": " + value).join(" · ");
}

function renderDocumentDetails(container, documents) {
  container.replaceChildren();
  if (!documents) {
    container.appendChild(node("div", "empty-state", "No drafts yet. Open Document Generation to create them."));
    return;
  }
  const groups = [
    ["User stories", documents.user_stories || [], (item) => resultCard(item.story,
      [`Priority: ${item.priority || "unprioritised"}`, ...(item.acceptance_criteria || []).map((criterion) => `Acceptance: ${criterion}`)], item)],
    ["Risk register", documents.risk_register || [], (item) => resultCard(item.risk,
      [`Impact: ${item.impact || "Not stated"}`, `Mitigation: ${item.mitigation || "Not stated"}`,
        riskRatings(item),
        item.early_warning && `Early warning: ${item.early_warning}`,
        `Owner: ${item.owner || "Unassigned"}`], item, item.severity || null)],
    ["Action list", documents.action_items || [], (item) => resultCard(item.task,
      [`Owner: ${item.owner || "Unassigned"}`, `Due: ${item.due_date || "Not stated"}`], item)],
  ];
  groups.forEach(([title, items, makeCard]) => container.appendChild(resultGroup(title, items, makeCard)));
  if (documents.not_found?.length) {
    const missing = node("div", "panel portal-result-group");
    missing.appendChild(node("h2", "result-group-title", "Not found in documents"));
    const list = node("ul", "not-found-list");
    documents.not_found.forEach((item) => list.appendChild(node("li", "", item)));
    missing.appendChild(list); container.appendChild(missing);
  }
}

function draftItemCount(documents) {
  return ["user_stories", "risk_register", "action_items"]
    .reduce((total, name) => total + (documents[name] || []).length, 0);
}

function findingSections(analysis) {
  return [
    ["Scope & deliverables", analysis.scope, [
      ["Goals", "goals", (item) => resultCard(item.description, [], item)],
      ["Milestones", "milestones", (item) => resultCard(item.name,
        [item.due_date ? `Due: ${item.due_date}` : "Due: Not stated"], item)],
      ["Deliverables", "deliverables", (item) => resultCard(item.name, [item.description], item)],
      ["Out of scope", "out_of_scope", (item) => resultCard(item.description, [], item)],
      ["Responsibilities", "responsibilities", (item) => resultCard(item.person || "Person not stated", [item.role_or_task], item)],
    ]],
    ["Risks & forecast", analysis.risks, [
      ["Risks", "risks", (item) => resultCard(item.description, [
        item.forecast && `Forecast: ${item.forecast}`,
        item.suggested_mitigation && `Mitigation: ${item.suggested_mitigation}`], item, item.severity)],
    ]],
    ["Blockers & actions", analysis.blockers, [
      ["Blockers", "blockers", (item) => resultCard(item.description,
        [item.affected_work && `Affected work: ${item.affected_work}`, `Owner: ${item.owner || "Unassigned"}`], item)],
      ["Pending decisions", "pending_decisions", (item) => resultCard(item.description,
        [item.needs_input_from && `Needs input from: ${item.needs_input_from}`], item)],
      ["Action items", "action_items", (item) => resultCard(item.task,
        [`Owner: ${item.owner || "Unassigned"}`, item.due_date && `Due: ${item.due_date}`], item)],
    ]],
  ];
}

function renderAgentFindings(container, analysis) {
  const openAgent = container.querySelector(".agent-findings-panel[open]")?.dataset.agent;
  container.replaceChildren();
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
      const coverage = data.coverage;
      if (coverage?.documents && coverage.chunks_total != null && coverage.chunks_shown != null) {
        details.appendChild(node("p", "agent-coverage",
          "Documents included: " + (coverage.documents.join(", ") || "none") +
          "; chunks shown " + coverage.chunks_shown + " of " + coverage.chunks_total));
      }
      groups.forEach(([title, field, makeCard]) =>
        details.appendChild(resultGroup(title, data[field] || [], makeCard)));
      if (data.not_found?.length) {
        const missing = node("div", "panel portal-result-group");
        missing.appendChild(node("h2", "result-group-title", "Not found in documents"));
        const list = node("ul", "not-found-list");
        data.not_found.forEach((item) => list.appendChild(node("li", "", item)));
        missing.appendChild(list); details.appendChild(missing);
      }
    }
    container.appendChild(details);
  });
}

function initWorkspace() {
  const fileInput = document.getElementById("fileInput");
  const dropZone = document.getElementById("dropZone");
  document.getElementById("browseFilesBtn").addEventListener("click", (event) => {
    event.stopPropagation(); fileInput.click();
  });
  dropZone.addEventListener("click", () => fileInput.click());
  dropZone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); fileInput.click(); }
  });
  dropZone.addEventListener("dragover", (event) => { event.preventDefault(); dropZone.classList.add("is-dragover"); });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("is-dragover"));
  dropZone.addEventListener("drop", (event) => {
    event.preventDefault(); dropZone.classList.remove("is-dragover"); uploadFiles(event.dataTransfer.files);
  });
  fileInput.addEventListener("change", () => uploadFiles(fileInput.files));
  document.getElementById("refreshDocsBtn").addEventListener("click", loadDocuments);
  document.getElementById("reindexBtn").addEventListener("click", reindexDocuments);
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
        `Stored in ${info.storage_path || "the local configuration"}. Shell environment variables override .env values.`;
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

async function showIndexStatus(result) {
  const notice = document.getElementById("indexNotice");
  const message = document.getElementById("indexMessage");
  const button = document.getElementById("reindexBtn");
  try {
    const status = result || await request(projectPath("/index-status"));
    notice.hidden = !status.out_of_date && !result;
    button.hidden = !status.out_of_date;
    message.textContent = status.out_of_date
      ? "Index settings changed. Rebuild embeddings for " + (status.outdated_files?.join(", ") || "your files") + ". No language model calls."
      : result ? "Documents re-indexed: " + result.reindexed + ". Saved findings are unchanged." : "";
  } catch (error) {
    notice.hidden = false;
    button.hidden = true;
    message.textContent = "Index status unavailable. Use Refresh to retry. " + error.message;
  }
}

async function reindexDocuments() {
  const button = document.getElementById("reindexBtn");
  const progress = document.querySelector("#indexNotice progress");
  const message = document.getElementById("indexMessage");
  button.disabled = true;
  progress.hidden = false;
  message.textContent = "Re-indexing documents…";
  try {
    const result = await request(projectPath("/reindex"), { method: "POST" });
    await loadDocuments();
    await showIndexStatus(result);
  } catch (error) {
    message.textContent = "Could not re-index. " + (error instanceof SyntaxError
      ? "Check the embedding settings and server logs, then retry." : error.message);
  } finally {
    progress.hidden = true;
    button.disabled = false;
  }
}

async function loadDocuments() {
  const status = document.getElementById("reindexBtn").disabled ? null : showIndexStatus();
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
  finally { await status; }
}

function clearProjectResults() {
  ["analysis", "localFindings", "documentation", "health", "conversation"].forEach((name) =>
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
  document.getElementById("fileInput").value = "";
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

function findingsMap({ scope = {}, risks = {}, blockers = {} }) {
  const count = (...groups) => groups.reduce((sum, items) => sum + verified(items).length, 0);
  const groups = [
    { label: "Scope", color: "#54e5ad", value: count(scope.goals, scope.milestones, scope.deliverables, scope.responsibilities, scope.out_of_scope) },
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
      "Deliverables " + count(scope.deliverables), "Responsibilities " + count(scope.responsibilities),
      "Out of scope " + count(scope.out_of_scope)],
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

let analysisStarted = false;
async function runAgents(which, statusTarget, confirmedCalls = null) {
  analysisStarted = true;
  const runAll = document.getElementById("runAllAgentsBtn");
  if (which === "all") runAll.setAttribute("aria-busy", "true");
  const buttons = document.querySelectorAll("#runAllAgentsBtn, #runWindowsBtn, .agent-run-btn");
  buttons.forEach((button) => { button.disabled = true; });
  let analysis = readCache("analysis", {});
  const wanted = which === "all" ? analysisAgents : [which];
  try {
    wanted.forEach(agent => setAgentStatus(agent, "running"));
    showStatus(statusTarget, "Running analysis...");
    const options = { method: "POST" };
    if (which === "risks" && analysis.scope) {
      options.headers = { "Content-Type": "application/json" };
      options.body = JSON.stringify({ scope: analysis.scope });
    }
    const params = new URLSearchParams({ agent: which });
    if (confirmedCalls !== null) params.set("confirmed_calls", confirmedCalls);
    else if (which === "all") params.set("partial", "true");
    const run = {};
    const { _failures = {}, ...results } = await request(projectPath(`/analyze?${params}`), options, run);
    if (run.calls === "0") throw new Error(runSummary(run));
    analysis = { ...analysis, ...results };
    saveCache("analysis", analysis);
    saveCache("localFindings", which !== "all" || Object.keys(_failures).length > 0);
    sessionStorage.removeItem(cacheKey("health"));
    const failed = Object.entries(_failures);
    if (failed.length) {
      const reasons = failed.map(([name, message]) => `${name} agent failed: ${message}`);
      showStatus(statusTarget, runSummary(run) + `${Object.keys(results).length} of ${wanted.length} results updated. ${reasons.join(" · ")}`, true);
    } else {
      showStatus(statusTarget, runSummary(run) + "Analysis complete. Unconfirmed findings need review.");
    }
  } catch (error) {
    showStatus(statusTarget, error.message, true);
  } finally {
    renderAgentPage();
    runAll.removeAttribute("aria-busy");
    buttons.forEach((button) => { button.disabled = false; });
    const windows = document.getElementById("runWindowsBtn");
    if (windows) windows.disabled = false;
  }
}

function initAgents() {
  const banner = document.getElementById("agentsStatusBanner");
  banner.hidden = false;
  banner.className = "status-inline";
  document.getElementById("runAllAgentsBtn").addEventListener("click", () => runAgents("all", banner));
  request(projectPath("/dashboard")).then(saved => {
    if (analysisStarted || readCache("localFindings", false) || !saved.analysis) return;
    saveCache("analysis", saved.analysis);
    renderAgentPage();
    if (saved.stale) showStatus(banner, "Documents changed since this analysis. Run the agents to update findings.");
  }).catch(error => {
    if (!analysisStarted) showStatus(banner, "Could not load saved findings. " + error.message, true);
  });
  request(projectPath("/analysis-plan")).then(plan => {
    if (plan.windows <= 1) return;
    const button = node("button", "btn btn-outline", `Analyze all windows · ${plan.calls} model calls`);
    button.id = "runWindowsBtn";
    const runAll = document.getElementById("runAllAgentsBtn");
    button.disabled = runAll.disabled;
    runAll.after(button);
    button.addEventListener("click", () => {
      if (window.confirm(`This will make ${plan.calls} model calls across ${plan.windows} windows. Continue? Retries may use extra quota.`)) {
        runAgents("all", banner, plan.calls);
      }
    });
  }).catch(error => showStatus(banner, error.message, true));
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
      const run = {};
      const data = await request(projectPath("/documentation"), { method: "POST" }, run);
      if (run.calls === "0") throw new Error(runSummary(run));
      saveCache("documentation", data);
      renderDocumentDetails(results, data);
      const count = draftItemCount(data);
      document.getElementById("downloadDrafts").hidden = count === 0;
      showStatus(status, runSummary(run) + (count ? "Drafts ready. Review unconfirmed entries before use."
        : "No draft items were generated from the current documents."));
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
    if (item.drafted) lines.push("Suggestion: " + (item.drafted_fields?.join(", ") || "Draft for review"));
    if (item.conflict) lines.push("Conflicting accounts");
    if (item.related) lines.push("Related issue: " + item.related);
    for (const field of item.field_unverified || []) lines.push(field + " · not found in the quoted text");
    if (kind === "risk_register") lines.push(riskRatings(item));
    if (item.severity) lines.push("Severity: " + item.severity);
    if (item.early_warning) lines.push("Early warning: " + item.early_warning);
    if (item.priority) lines.push("Priority: " + item.priority);
    if (item.impact) lines.push(`Impact: ${item.impact}`);
    if (item.mitigation) lines.push(`Mitigation: ${item.mitigation}`);
    if (kind !== "user_stories") lines.push("Owner: " + (item.owner || "Unassigned"));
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
    const answer = window.renderAssistantAnswer(turn);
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
      turns.push({ question, answer: result.answer, citations: result.citations || [],
        answer_confidence: result.answer_confidence, facts: result.facts, conflict: result.conflict });
      saveCache("conversation", turns);
      renderConversation();
      input.value = "";
      showStatus(status, result.grounded ? "Answer grounded in cited documents." : "No verified answer found.");
    } catch (error) { showStatus(status, `Question failed: ${error.message}`, true); }
    finally { button.disabled = false; }
  });
}

function healthRadar(dimensions) {
  const wrapper = node("div", "radar-interactive");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 360 320");
  svg.setAttribute("class", "radar-svg");
  svg.setAttribute("role", "group");
  const keys = ["scope_clarity", "timeline_risk", "blockers"];
  const labels = keys.map(key => dimensionLabels[key]);
  svg.setAttribute("aria-label", keys.map((key, index) =>
    `${labels[index]} ${dimensions[key].score} of 100; target ${dimensions[key].target}`).join("; "));
  const tooltip = node("div", "radar-tooltip");
  tooltip.setAttribute("aria-live", "polite");
  const point = (index, value) => {
    const angle = (-90 + index * 120) * Math.PI / 180;
    return `${(180 + Math.cos(angle) * 111 * value / 100).toFixed(1)},${(165 + Math.sin(angle) * 111 * value / 100).toFixed(1)}`;
  };
  const shape = (values) => values.map((value, index) => point(index, value)).join(" ");
  const add = (tag, attrs) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
    svg.appendChild(element); return element;
  };
  keys.forEach((_, i) => {
    const [x2, y2] = point(i, 100).split(",");
    add("line", { class: "radar-axis", x1: 180, y1: 165, x2, y2 });
  });
  [20, 40, 60, 80, 100].forEach(level => {
    add("polygon", { class: "radar-grid", points: shape([level, level, level]) });
    const [, y] = point(0, level).split(",");
    const x = 170 - (100 - level) * 1.11 / Math.sqrt(3);
    add("text", { class: "radar-scale", x, y, "text-anchor": "end" }).textContent = level;
  });
  add("polygon", { class: "radar-target", points: shape(keys.map((key) => dimensions[key].target)) });
  add("polygon", { class: "radar-actual", points: shape(keys.map((key) => dimensions[key].score)) });
  const series = ["score", "target"].map(type => ({
    type,
    points: keys.map((key, index) => {
      const [x, y] = point(index, dimensions[key][type]).split(",").map(Number);
      return { index, x, y, type };
    }),
  }));
  tooltip.hidden = true;
  tooltip.setAttribute("role", "tooltip");
  let selected;
  const hide = () => {
    selected = null;
    tooltip.hidden = true;
    svg.querySelectorAll(".is-selected").forEach(el => el.classList.remove("is-selected"));
  };
  const show = (id, anchor, title, lines, indices, type) => {
    const bounds = svg.getBoundingClientRect();
    if (selected !== id) {
      selected = id;
      svg.querySelectorAll("[data-dimension]").forEach(el => {
        const matches = indices.some(i => keys[i] === el.dataset.dimension);
        el.classList.toggle("is-selected", matches && (!el.dataset.type || type === el.dataset.type));
      });
      tooltip.replaceChildren(node("strong", "", title), ...lines.map(line => node("span", "", line)));
      tooltip.hidden = false;
    }
    const x = bounds.width * anchor.x / 360;
    const y = bounds.height * anchor.y / 320;
    const left = Math.max(0, Math.min(x - tooltip.offsetWidth / 2, bounds.width - tooltip.offsetWidth));
    tooltip.style.left = left + "px";
    tooltip.style.setProperty("--tip-x", (x - left) + "px");
    const top = y - tooltip.offsetHeight - 14;
    const header = document.querySelector(".portal-header");
    const below = bounds.top + top < (header?.getBoundingClientRect().bottom || 0);
    tooltip.classList.toggle("is-below", below);
    tooltip.style.top = (below ? y + 14 : top) + "px";
  };
  const showPoint = (p, type = p.type) => {
    const { score, target, weight } = dimensions[keys[p.index]];
    const gap = score - target;
    const difference = gap < 0 ? Math.abs(gap) + " points below target" :
      gap > 0 ? gap + " points above target" : "On target";
    const lines = type === "target"
      ? ["Planning target " + target + "/100", "Project score " + score + "/100"]
      : ["Project score " + score + "/100", "Target " + target + "/100"];
    if (type === "score" && Number.isFinite(weight)) {
      lines.push(Number((score * weight).toFixed(1)) + " weighted points");
    }
    show(type + p.index, p, labels[p.index], [...lines, difference], [p.index], type);
  };

  // Keep the interior interactive, even when a dimension has a zero score.
  keys.forEach((key, i) => {
    add("polygon", {
      class: "radar-region", "data-axis": i, "aria-hidden": "true",
      points: ["180,165", point((i + 1) % 3, -50), point(i, 100), point((i + 2) % 3, -50)].join(" "),
    });
  });
  const bindFocus = (element, p, type) => {
    const { score, target } = dimensions[keys[p.index]];
    element.setAttribute("tabindex", "0");
    element.setAttribute("role", "img");
    element.setAttribute("aria-label", labels[p.index] + (type === "target" ? " planning target" : "") +
      ": project " + score + " of 100, planning target " + target + " of 100");
    element.addEventListener("focus", () => showPoint(p, type));
    element.addEventListener("blur", hide);
  };
  for (const { type, points } of series) {
    for (const p of points) {
      const marker = add("circle", {
        class: type === "score" ? "radar-point" : "radar-target-point",
        "data-dimension": keys[p.index], "data-type": type, cx: p.x, cy: p.y, r: type === "score" ? 5 : 3,
      });
      bindFocus(marker, p, type);
    }
  }
  [[180, 31, "middle"], [346, 270, "end"], [14, 270, "start"]].forEach(([x, y, anchor], index) => {
    const label = add("text", { class: "radar-label", x, y, "text-anchor": anchor });
    label.dataset.dimension = keys[index];
    label.textContent = labels[index];
    bindFocus(label, series[0].points[index], "axis");
  });

  // Resolve nearby points and lines geometrically so SVG paint order cannot hide a target.
  const inspect = event => {
    const cursor = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const distance = p => Math.hypot(cursor.x - p.x, cursor.y - p.y);
    const closest = series.flatMap(s => s.points).reduce((a, b) => distance(a) <= distance(b) ? a : b);
    if (distance(closest) <= 12) return showPoint(closest);
    let edge;
    for (const { type, points } of series) {
      points.forEach((a, index) => {
        const b = points[(index + 1) % points.length];
        const dx = b.x - a.x, dy = b.y - a.y;
        const lengthSquared = dx * dx + dy * dy;
        if (!lengthSquared) return;
        const t = ((cursor.x - a.x) * dx + (cursor.y - a.y) * dy) / lengthSquared;
        if (t < 0 || t > 1) return;
        const anchor = { x: a.x + t * dx, y: a.y + t * dy };
        const gap = distance(anchor);
        if (gap <= 5 && (!edge || gap < edge.gap)) edge = { a, b, type, anchor, gap };
      });
    }
    if (edge) {
      const { a, b, type, anchor } = edge;
      const indices = [a.index, b.index];
      return show("edge-" + type + a.index, anchor, type === "score" ? "Project scores" : "Planning targets",
        indices.map(i => labels[i] + " · " + dimensions[keys[i]][type] + "/100"), indices, type);
    }
    const index = event.target.classList.contains("radar-label")
      ? keys.indexOf(event.target.dataset.dimension) : Number(event.target.dataset.axis);
    if (series[0].points[index]) showPoint(series[0].points[index], "axis");
    else hide();
  };
  svg.addEventListener("pointermove", inspect);
  svg.addEventListener("pointerdown", inspect);
  svg.addEventListener("pointerleave", hide);
  svg.addEventListener("keydown", event => { if (event.key === "Escape") hide(); });
  wrapper.append(svg, tooltip);
  return wrapper;
}

const dimensionLabels = { scope_clarity: "Scope clarity", timeline_risk: "Timeline health", blockers: "Blocker health" };

function gapText(gap) {
  if (!gap) return "On target";
  const amount = Math.abs(gap);
  return `${amount} point${amount === 1 ? "" : "s"} ${gap < 0 ? "below" : "above"} target`;
}

function healthSummary(data) {
  const summary = node("section", "health-summary");
  const gap = data.industry_score - data.industry_target;
  const score = node("div", "health-score");
  const value = node("strong", "", data.industry_score);
  value.appendChild(node("small", "", " / 100"));
  score.append(node("h3", "", "Weighted health"), value,
    node("span", gap < 0 ? "score-shortfall" : "score-met", gapText(gap)));

  const profile = node("div", "health-profile");
  const meter = node("div", "health-meter");
  meter.setAttribute("aria-hidden", "true");
  meter.style.setProperty("--score", `${data.industry_score}%`);
  meter.style.setProperty("--target", `${data.industry_target}%`);
  const origin = data.industry_detection === "manual" ? "Selected by you" : "Detected from verified findings";
  profile.append(node("h3", "", data.industry_label), node("small", "", origin), meter,
    node("span", "", `Planning target ${data.industry_target}/100`));

  const focus = node("div", "health-focus");
  const dimensions = Object.entries(data.dimensions);
  const lowest = Math.min(...dimensions.map(([, dim]) => dim.gap));
  const priorities = dimensions.filter(([, dim]) => dim.gap === lowest).map(([key]) => dimensionLabels[key]);
  focus.append(node("h3", "", lowest < 0 ? "Largest target gap" : "Target check"),
    node("strong", "", lowest < 0 ? priorities.join(" · ") : "All targets met"),
    node("span", "", lowest < 0 ? gapText(lowest) : "All three dimensions meet their targets"),
    node("small", "", `Equal-weight average · ${data.score}/100`));
  summary.append(score, profile, focus);
  return summary;
}

function scoreComposition(dimensions) {
  const panel = chartPanel("Weighted score breakdown",
    "Each dimension contributes its score multiplied by its profile weight.", "score-composition");
  const series = Object.entries(dimensions).map(([key, dim]) => ({
    key, points: dim.score * dim.weight,
  }));
  const earned = series.reduce((sum, item) => sum + item.points, 0);
  const plot = node("div", "score-plot");
  const donut = node("div", "score-donut");
  donut.setAttribute("aria-hidden", "true");
  const legend = node("div", "score-key");
  let start = 0;
  const stops = [];
  for (const { key, points } of [...series, { key: "remaining", points: Math.max(0, 100 - earned) }]) {
    const line = node("div", "score-key-row");
    line.append(node("i", `dimension-${key}`), node("span", "", dimensionLabels[key] || "Points not earned"),
      node("strong", "", `${Number(points.toFixed(1))} pts`));
    legend.appendChild(line);
    stops.push(`var(--${key}) ${start}% ${start + points}%`);
    start += points;
  }
  donut.style.background = `conic-gradient(${stops.join(", ")})`;
  donut.appendChild(node("strong", "", Number(earned.toFixed(1))));
  plot.append(donut, legend);
  panel.appendChild(plot);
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

function sourceChart(documents, groups) {
  const names = new Map();
  documents.forEach(({ filename }) => names.set(filename, (names.get(filename) || 0) + 1));
  const counts = new Map();
  let unmatched = 0;
  for (const { label, items } of groups) {
    for (const { source } of verified(items)) {
      if (!names.has(source)) {
        unmatched++;
        continue;
      }
      if (!counts.has(source)) counts.set(source, { total: 0, categories: new Map() });
      const record = counts.get(source);
      record.total++;
      record.categories.set(label, (record.categories.get(label) || 0) + 1);
    }
  }
  const cited = counts.size;
  const panel = chartPanel("Evidence by document",
    `${cited} of ${names.size} filenames cited. Open a cited file to see verified counts by category.`, "source-chart");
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
    record.categories.forEach((count, category) => {
      const line = node("div", "scope-line");
      line.append(node("span", "", category), node("strong", "", count));
      file.appendChild(line);
    });
    parent.appendChild(file);
  });
  if (rows.length > 5) panel.appendChild(more);
  if (unmatched) panel.appendChild(node("p", "chart-note", `Findings without a matching source · ${unmatched}`));
  return panel;
}

function documentBreakdown(data, container) {
  const { documents, analysis } = data;
  if (!documents?.length || !analysis) return;
  const groups = findingSections(analysis).flatMap(([, section, fields]) =>
    fields.map(([label, field, render]) => ({ label, render, items: section?.[field] || [] })));
  const all = groups.flatMap(group => group.items);
  const checked = verified(all);
  const stats = node("div", "portal-metric-grid health-stats");
  stats.append(metricCard("Documents", documents.length, "indexed at calculation"),
    metricCard("Verified findings", checked.length, `of ${all.length} findings`, all.length),
    metricCard("Needs review", all.length - checked.length, "unconfirmed findings", all.length),
    metricCard("Action items", verified(analysis.blockers?.action_items).length, "verified actions"));
  container.appendChild(stats);

  const charts = node("div", "health-detail-grid");
  if (data.dimensions) charts.appendChild(scoreComposition(data.dimensions));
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
    items.forEach(item => row.appendChild(render(item)));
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
  container.appendChild(charts);
  if (!data.dimensions) {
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
  showEvidenceWarnings(report, data);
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

function healthDisclosure(key, dim, analysis, rates) {
  const details = node("details");
  const summary = node("summary", "", dimensionLabels[key] + " · " + dim.score + "/100");
  details.appendChild(summary);
  const terms = rates.map(([label, count, rate]) => count + " × " + rate + " (" + label + ")");
  const calculation = key === "scope_clarity"
    ? dim.verified_fields.length + " verified sections × 25 points"
    : "100 − " + terms.join(" − ") + " (minimum 0)";
  details.appendChild(node("p", "health-calculation", calculation + " = " + dim.score + "/100"));

  let drivers = dim.drivers;
  if (!drivers?.length) {
    const fields = {
      scope_clarity: dim.verified_fields,
      timeline_risk: ["risks"],
      blockers: ["blockers", "pending_decisions"],
    };
    const agent = { scope_clarity: "scope", timeline_risk: "risks", blockers: "blockers" }[key];
    drivers = fields[key].flatMap(field => verified(analysis?.[agent]?.[field]));
  }
  if (drivers.length) {
    const list = node("ul");
    for (const driver of drivers) {
      const name = driver.description || driver.name || driver.role_or_task || "Finding";
      const level = driver.severity ? riskLabel(riskLevel(driver.severity)) + " risk · " : "";
      const item = node("li", "", level + name + " · " + (driver.source || "source not stated"));
      if (driver.evidence) item.appendChild(node("blockquote", "", driver.evidence));
      list.appendChild(item);
    }
    details.appendChild(list);
  } else {
    details.appendChild(node("p", "", "No verified supporting details are available for this dimension in the saved analysis."));
  }
  details.addEventListener("toggle", () => {
    if (details.open && summary.getBoundingClientRect().bottom > window.innerHeight - 120) {
      summary.scrollIntoView({ block: "start" });
    }
  });
  return details;
}

function buildHealthReport(data, container) {
  if (data.score === null) {
    container.appendChild(node("div", "empty-state", data.method));
    documentBreakdown(data, container);
    return;
  }
  container.appendChild(healthSummary(data));
  const documents = documentBreakdown(data, container);
  const comparison = node("div", "health-detail-grid");
  const radar = node("div", "panel portal-chart-panel radar-panel");
  radar.appendChild(node("h3", "", "Project health radar"));
  radar.appendChild(node("p", "chart-note", "Project score compared with profile targets"));
  radar.appendChild(healthRadar(data.dimensions));
  const legend = node("div", "radar-legend");
  legend.append(node("span", "radar-legend-actual", "Project score"),
    node("span", "radar-legend-target", "Planning target"));
  radar.appendChild(legend);
  const dimensionPanel = chartPanel("Health dimensions", "Markers show targets. Weighted points are rounded for display.", "dimension-panel");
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
      node("small", "weighted-points", `${earned} of ${possible} weighted points`));
    dimensionPanel.appendChild(row);
  });
  comparison.append(radar, dimensionPanel);
  container.appendChild(comparison);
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

  const counts = data.dimensions.timeline_risk.severity_counts;
  const total = counts.high + counts.medium + counts.low;
  const deductions = chartPanel("Delivery deductions",
    `${total} verified risk${total === 1 ? "" : "s"} · Each dimension starts at 100 and stops at zero.`, "deduction-panel");
  const { verified_blockers, verified_pending_decisions } = data.dimensions.blockers;
  const rows = [["High risks", counts.high, 30], ["Moderate risks", counts.medium, 15],
    ["Low risks", counts.low, 5], ["Blockers", verified_blockers, 25],
    ["Pending decisions", verified_pending_decisions, 10]];
  rows.forEach(([label, count, rate]) => {
    const line = node("div", "penalty-line");
    const points = count * rate;
    const track = node("div", "portal-chart-track");
    const fill = node("span", "portal-chart-fill");
    fill.style.width = `${Math.min(points, 100)}%`;
    track.appendChild(fill);
    line.append(node("span", "", label), node("small", "", `${count} × ${rate}`), track,
      node("strong", "", `${points} pts`));
    deductions.appendChild(line);
  });
  detailsGrid.append(coverage, deductions);
  container.appendChild(detailsGrid);

  const evidence = node("div", "panel health-evidence");
  evidence.appendChild(node("h3", "", "How this score was calculated"));
  Object.entries(data.dimensions).forEach(([key, dim]) => {
    const rates = key === "timeline_risk" ? rows.slice(0, 3) : rows.slice(3);
    evidence.appendChild(healthDisclosure(key, dim, data.analysis, rates));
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

function showEvidenceWarnings(container, health) {
  if (!health?.warnings?.length) return;
  const warning = node("div", "panel dashboard-warning");
  warning.appendChild(node("strong", "", "Evidence gaps"));
  for (const message of health.warnings) warning.appendChild(node("p", "", message));
  container.prepend(warning);
}

function initHealth() {
  const status = document.getElementById("scoreHealthStatus");
  const button = document.getElementById("scoreHealthBtn");
  // Always read the current server snapshot. An older tab may still cache a pre-repair score.
  {
    const preview = node("section", "health-summary health-preview");
    const intro = node("div");
    intro.append(node("h3", "", "Weighted health"), node("strong", "", "Awaiting calculation"));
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
    request(projectPath("/dashboard")).then(snapshot => {
      if (!preview.isConnected || button.disabled) return;
      if (snapshot.health && !snapshot.stale) {
        renderHealthPage({ ...snapshot.health, analysis: snapshot.analysis, documents: snapshot.documents });
        return;
      }
      if (snapshot.stale) showStatus(status, "Documents changed. Update insights to refresh the analysis.");
      const documents = snapshot.documents || [];
      if (!documents.length) return showPreview();
      const chunks = documents.reduce((sum, doc) => sum + doc.chunks, 0);
      const inventory = chartPanel("Indexed documents",
        `${documents.length} files · ${chunks} searchable passages. Calculate health to see the findings for each file.`, "source-chart");
      const max = Math.max(...documents.map(doc => doc.chunks));
      documents.forEach(doc => inventory.appendChild(chartRow(doc.filename, doc.chunks, max, " passages")));
      showPreview(inventory);
    }, () => showPreview(node("p", "chart-note", "Document inventory is unavailable.")));
  }
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    showStatus(status, "Running all three agents for a fresh health report…");
    try {
      const industry = encodeURIComponent(document.getElementById("industrySelect").value);
      const run = {};
      const data = await request(projectPath(`/health-score?industry=${industry}&refresh=true`), { method: "POST" }, run);
      renderHealthPage(data);
      try {
        if (data.analysis) {
          saveCache("analysis", data.analysis);
          saveCache("localFindings", false);
        }
        showStatus(status, runSummary(run) + "Health report updated.");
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
  showEvidenceWarnings(content, data.health);
  const { risks = {}, blockers = {} } = data.analysis;
  const { score, dimensions } = data.health;
  const scores = [
    { label: "Overall health", value: score, detail: score == null ? "Insufficient evidence" : "Equal-weight average" },
    { label: "Scope clarity", value: dimensions?.scope_clarity.score,
      detail: dimensions ? `${dimensions.scope_clarity.verified_fields.length} of 4 sections verified` : "Awaiting scope evidence" },
    { label: "Timeline health", value: dimensions?.timeline_risk.score,
      detail: `Verified risks · ${verified(risks.risks).length}` },
    { label: "Blocker health", value: dimensions?.blockers.score,
      detail: `Blockers · ${verified(blockers.blockers).length} / Decisions · ${verified(blockers.pending_decisions).length}` },
  ];
  const grid = node("div", "dashboard-grid");
  const order = ["high", "medium", "low"];
  const ranked = verified(risks.risks).sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  grid.append(
    resultGroup("Top risks", ranked.slice(0, 5), i => resultCard(i.description, [i.forecast], i, i.severity)),
    resultGroup("Actions", verified(blockers.action_items), i => resultCard(i.task, [i.owner, i.due_date, i.status], i))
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
    showStatus(status, refresh ? "Updating insights…" : "Loading saved analysis…");
    try {
      const data = refresh
        ? await request(projectPath("/insights/refresh"), { method: "POST" })
        : await request(projectPath("/dashboard"));
      if (refresh && data.analysis) {
        saveCache("analysis", data.analysis);
        saveCache("localFindings", false);
      }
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
