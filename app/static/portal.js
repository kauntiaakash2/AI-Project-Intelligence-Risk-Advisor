// Dedicated workflow pages share one project context and one navigation shell.
const pageName = document.body.dataset.page;
const projectPattern = /^[A-Za-z0-9_-]{1,50}$/;
const savedProject = localStorage.getItem("advisor.projectId") || "demo";
let projectId = projectPattern.test(savedProject) ? savedProject : "demo";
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

function htmlForPage() {
  const page = {
    dashboard: `
      <section class="portal-intro"><span class="section-index">05 / DASHBOARD</span>
        <h1>Project overview</h1><p id="dashboardSummary"></p>
        <button class="btn btn-dark" id="updateInsights" type="button" disabled>Update insights</button>
        <p id="dashboardStatus" role="status"></p>
      </section>
      <div id="dashboardResults"></div>`,
    workspace: `
      <section class="portal-intro"><span class="section-index">01 / WORKSPACE</span><h1>Start with the project.</h1><p>Give this work a project ID, then gather the files your team already has.</p></section>
      <section class="panel portal-project-panel"><form id="projectForm" class="portal-project-form"><div><label for="projectIdInput">PROJECT ID</label><input id="projectIdInput" type="text" maxlength="50" pattern="[A-Za-z0-9_-]{1,50}" required></div><button type="submit" class="btn btn-dark">Load project ↗</button></form><p>Use 1–50 letters, digits, underscores or hyphens. Documents and results stay with this ID.</p></section>
      <section class="portal-section"><div class="section-heading"><div><span class="section-index">THE KNOWLEDGE BASE</span><h2>Bring your documents together.</h2></div><p>PDF, DOCX, CSV, TXT and Markdown · up to 20 MB each.</p></div><div class="workspace-grid"><div class="panel upload-panel"><div class="panel-header"><div><h3>Upload project files</h3><p>Every file is indexed under the selected project.</p></div></div><div id="dropZone" class="dropzone" tabindex="0" role="button" aria-label="Upload project documents"><input id="fileInput" type="file" accept=".pdf,.docx,.csv,.txt,.md" multiple hidden><div class="dropzone-symbol" aria-hidden="true">＋</div><strong>Drop project files here</strong><span>or choose them from your device</span><button id="browseFilesBtn" type="button" class="btn btn-dark btn-sm">Choose files</button></div><ul id="uploadStatusList" class="upload-log" aria-live="polite"></ul></div><div class="panel documents-panel"><div class="panel-header"><div><h3>Indexed knowledge</h3><p>Ready for analysis, health and conversation.</p></div><button id="refreshDocsBtn" type="button" class="text-button">Refresh ↗</button></div><div class="doc-count-line"><span id="docCountBadge">0</span><span>documents in this project</span></div><div id="documentsContainer" class="documents-list"></div></div></div></section>
      <section id="model-settings" class="portal-section panel settings-section"><div class="panel-header"><div><h2>Model settings</h2><p>Choose the provider and model used by the agents.</p></div><span id="settingsKeyStatus" class="status-pill status-idle">Checking...</span></div><form id="settingsForm" class="llm-form"><div class="llm-form-grid"><div class="llm-field"><label for="settingsProvider">Provider</label><select id="settingsProvider"><option value="groq">Groq</option><option value="gemini">Gemini</option></select></div><div class="llm-field"><label for="settingsModel">Model</label><input id="settingsModel" type="text" list="settingsModelOptions" required><datalist id="settingsModelOptions"></datalist></div><div class="llm-field llm-field-wide"><label for="settingsApiKey">API key</label><div class="llm-key-input-row"><input id="settingsApiKey" type="password" autocomplete="off" placeholder="Leave blank to keep the existing key"><button id="toggleKeyVisibilityBtn" type="button" class="btn btn-outline btn-sm">Show</button></div></div></div><p id="settingsStorage" class="llm-storage-hint"></p><div class="llm-form-actions"><button type="submit" class="btn btn-dark btn-sm">Save model settings</button><span id="settingsStatus" class="status-inline" aria-live="polite"></span></div></form></section>
      <div class="portal-next"><span>FILES READY?</span><a class="btn btn-dark" href="agents.html">Meet the analysis agents ↗</a></div>`,
    agents: `
      <section class="portal-intro"><span class="section-index">02 / ANALYSIS AGENTS</span><h1>Three ways to see ahead.</h1><p>Run the agents together or focus on one question. Their findings carry document evidence.</p><button id="runAllAgentsBtn" type="button" class="btn btn-dark">Run all three agents ↗</button></section>
      <div id="agentsStatusBanner" class="status-banner" role="status" aria-live="polite" hidden></div>
      <section class="portal-agent-grid">
        <article class="agent-card agent-card-scope"><div class="agent-card-top"><span class="agent-number">01 / SCOPE</span><span id="agentStatusScope" class="status-pill status-idle">Idle</span></div><div class="agent-visual timeline-visual" aria-hidden="true"><div class="timeline-line"><i></i><i></i><i></i><i></i></div><span>GOAL</span><span>DELIVERY</span></div><h3>Scope &amp; deliverables</h3><p>Goals, milestones, owners and what done looks like.</p><div class="agent-readout"><strong id="scopeMiniCount">—</strong><span>verified milestones</span></div><button type="button" class="agent-run-btn" data-agent="scope">Run scope agent ↗</button></article>
        <article class="agent-card agent-card-risks"><div class="agent-card-top"><span class="agent-number">02 / RISK</span><span id="agentStatusRisks" class="status-pill status-idle">Idle</span></div><div class="agent-visual risk-visual" aria-hidden="true"><span class="risk-axis">IMPACT</span><div class="risk-matrix"><i></i><i></i><i></i><i></i><i></i></div><span class="risk-axis-bottom">LIKELIHOOD →</span></div><h3>Risk &amp; forecast</h3><p>Delivery threats and their stated severity.</p><div class="agent-readout"><strong id="riskMiniCount">—</strong><span>verified risks</span></div><button type="button" class="agent-run-btn" data-agent="risks">Run risk agent ↗</button></article>
        <article class="agent-card agent-card-blockers"><div class="agent-card-top"><span class="agent-number">03 / BLOCKERS</span><span id="agentStatusBlockers" class="status-pill status-idle">Idle</span></div><div class="agent-visual flow-visual" aria-hidden="true"><span>PLAN</span><i></i><span class="flow-alert">!</span><i></i><span>DONE</span></div><h3>Blockers &amp; actions</h3><p>Unresolved decisions, stalled work and the next owner action.</p><div class="agent-readout"><strong id="blockerMiniCount">—</strong><span>verified blockers</span></div><button type="button" class="agent-run-btn" data-agent="blockers">Run blocker agent ↗</button></article>
      </section>
      <section class="portal-section"><div class="section-heading"><div><span class="section-index">THE SIGNAL</span><h2>What the agents found.</h2></div><p>These charts update from the verified findings in this project.</p></div><div id="agentVisualization" class="portal-visualization"></div></section>
      <section class="portal-section"><div class="section-heading"><div><span class="section-index">THE FINDINGS</span><h2>Read the source-backed details.</h2></div><p>Open an agent’s findings to review every returned item and its evidence.</p></div><div id="agentFindings" class="portal-results"></div></section>
      <div class="portal-next"><span>READY TO GO DEEPER?</span><a class="btn btn-dark" href="documentation.html">Generate project documents ↗</a></div>`,
    documentation: `
      <section class="portal-intro"><span class="section-index">03 / DOCUMENT GENERATION</span><h1>Turn findings into working drafts.</h1><p>Create user stories, a risk register and action items grounded in uploaded files.</p><button id="generateDocsBtn" type="button" class="btn btn-dark">Generate documents ↗</button></section>
      <section class="portal-section"><div class="section-heading"><div><span class="section-index">THE DRAFTS</span><h2>Review before you use.</h2></div><p>Each item shows its source and whether the evidence quote was verified.</p></div><div id="generatedDocsStatus" class="status-inline" aria-live="polite"></div><div id="downloadDrafts" class="draft-downloads" hidden><button type="button" class="btn btn-outline btn-sm" data-draft="user_stories">Download user stories ↓</button><button type="button" class="btn btn-outline btn-sm" data-draft="risk_register">Download risk register ↓</button><button type="button" class="btn btn-outline btn-sm" data-draft="action_items">Download action items ↓</button></div><div id="generatedDocsResults" class="portal-results"></div></section>`,
    health: `
      <section class="portal-intro"><span class="section-index">04 / PROJECT HEALTH</span><h1>A score you can take apart.</h1><p>Compare Scope Clarity, Timeline Health and Blocker Health with a planning profile, then inspect the evidence behind every number.</p></section>
      <section class="portal-section"><div class="health-controls"><div><label for="industrySelect">Industry profile</label><select id="industrySelect"><option value="auto">Detect from project evidence</option><option value="general">General project</option><option value="software">Software product</option><option value="education">Education</option><option value="healthcare">Healthcare</option><option value="finance">Financial services</option><option value="commerce">Commerce</option></select></div><button id="scoreHealthBtn" type="button" class="btn btn-dark">Calculate project health ↗</button></div><div id="scoreHealthStatus" class="status-inline" aria-live="polite"></div><div id="scoreHealthResults" class="health-results"></div></section>`,
  };
  return page[pageName] || "";
}

function renderShell() {
  document.getElementById("portalRoot").innerHTML = `
    <div class="portal-header"><header class="topbar container"><a class="brand" href="index.html" aria-label="Project Intelligence home"><span class="brand-symbol" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="brand-title">project intelligence<span class="brand-dot">.</span></span></a><nav class="primary-nav" aria-label="Main navigation"><a href="workspace.html" data-nav="workspace">Workspace</a><a href="agents.html" data-nav="agents">Agents</a><a href="documentation.html" data-nav="documentation">Generate</a><a href="health.html" data-nav="health">Health</a><a href="dashboard.html" data-nav="dashboard">Dashboard</a></nav><a class="nav-cta" href="workspace.html">Open workspace ↗</a></header></div>
    <div class="utility-strip"><div class="container utility-inner"><a class="portal-context" href="workspace.html"><span>PROJECT</span><strong id="currentProject"></strong><span aria-hidden="true">↗</span></a><div class="utility-status"><a id="modelStatus" class="health-pill" href="workspace.html#model-settings">Model: Checking...</a><button id="checkHealthBtn" type="button" class="health-pill"><span class="health-dot" aria-hidden="true"></span><span id="healthText">Checking API...</span></button></div></div></div>
    <main class="container portal-main">${htmlForPage()}</main>
    <footer class="site-footer"><div class="container footer-inner"><div><span class="footer-mark">✳</span><strong>project intelligence.</strong><p>Project intelligence, grounded in what your team actually wrote.</p></div><a href="index.html">Back to home ↑</a></div></footer>`;
  document.getElementById("currentProject").textContent = projectId;
  document.querySelector(`[data-nav="${pageName}"]`)?.setAttribute("aria-current", "page");
}

async function loadShellStatus() {
  const health = document.getElementById("checkHealthBtn");
  try {
    if ((await request("/health")).status !== "ok") throw new Error("Unexpected response");
    health.classList.add("is-ok");
    document.getElementById("healthText").textContent = "API Online";
  } catch {
    health.classList.add("is-error");
    document.getElementById("healthText").textContent = "API Unreachable";
  }
  try {
    const settings = await request("/settings/llm");
    document.getElementById("modelStatus").textContent = `Model: ${settings.model || "not set"}`;
  } catch {
    document.getElementById("modelStatus").textContent = "Model: Unavailable";
  }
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

function renderDocumentDetails(container, documents) {
  container.innerHTML = "";
  if (!documents) {
    container.appendChild(node("div", "empty-state", "No drafts yet. Open Document Generation to create them."));
    return;
  }
  const groups = [
    ["User stories", documents.user_stories || [], (item) => resultCard(item.story,
      (item.acceptance_criteria || []).map((criterion) => `Acceptance: ${criterion}`), item)],
    ["Risk register", documents.risk_register || [], (item) => resultCard(item.risk,
      [`Impact: ${item.impact || "Not stated"}`, `Mitigation: ${item.mitigation || "Not stated"}`,
        `Owner: ${item.owner || "Unassigned"}`], item)],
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

function renderAgentFindings(container, analysis) {
  const openAgent = container.querySelector(".agent-findings-panel[open]")?.dataset.agent;
  container.replaceChildren();
  const sections = [
    ["Scope & deliverables", analysis.scope, [
      ["Goals", "goals", (item) => resultCard(item.description, [], item)],
      ["Milestones", "milestones", (item) => resultCard(item.name,
        [item.due_date ? `Due: ${item.due_date}` : "Due: Not stated"], item)],
      ["Deliverables", "deliverables", (item) => resultCard(item.name, [item.description], item)],
      ["Out of scope", "out_of_scope", (item) => resultCard(item.description, [], item)],
      ["Responsibilities", "responsibilities", (item) => resultCard(item.person, [item.role_or_task], item)],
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
  const input = document.getElementById("projectIdInput");
  input.value = projectId;
  document.getElementById("projectForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const next = input.value.trim();
    if (!projectPattern.test(next)) { input.setCustomValidity("Use 1–50 letters, digits, _ or -."); input.reportValidity(); return; }
    input.setCustomValidity("");
    localStorage.setItem("advisor.projectId", next);
    projectId = next;
    document.getElementById("currentProject").textContent = next;
    document.dispatchEvent(new Event("advisor:project-changed"));
    loadDocuments();
  });
  input.addEventListener("input", () => input.setCustomValidity(""));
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
  initModelSettings();
  loadDocuments();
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
    groq: ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "llama-3.3-70b-versatile"],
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
      info = await request("/settings/llm");
      provider.value = info.provider;
      showProvider();
      document.getElementById("settingsStorage").textContent =
        `Stored in ${info.storage_path}. Shell environment variables override .env values.`;
    } catch (error) { showStatus(status, `Could not load model settings: ${error.message}`, true); }
  };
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

async function loadDocuments() {
  const container = document.getElementById("documentsContainer");
  container.replaceChildren(node("div", "empty-state", "Loading documents..."));
  try {
    const documents = await request(projectPath("/documents"));
    container.replaceChildren();
    document.getElementById("docCountBadge").textContent = documents.length;
    if (!documents.length) container.appendChild(node("div", "empty-state", "No documents indexed for this project yet."));
    documents.forEach((documentInfo) => {
      const row = node("div", "doc-row");
      const info = node("div");
      info.appendChild(node("div", "doc-name", documentInfo.filename));
      info.appendChild(node("div", "doc-meta", `${documentInfo.chunks} chunks · ${documentInfo.source_type.toUpperCase()}`));
      const button = node("button", "btn btn-danger-outline", "Delete");
      button.type = "button";
      button.addEventListener("click", async () => {
        button.disabled = true;
        try { await request(projectPath(`/documents/${encodeURIComponent(documentInfo.doc_id)}`), { method: "DELETE" });
          clearProjectResults(); await loadDocuments(); }
        catch (error) { button.disabled = false; button.textContent = `Error: ${error.message}`; }
      });
      row.append(info, button);
      container.appendChild(row);
    });
  } catch (error) { container.replaceChildren(node("div", "empty-state", `Could not load documents: ${error.message}`)); }
}

function clearProjectResults() {
  ["analysis", "documentation", "health", "conversation"].forEach((name) =>
    sessionStorage.removeItem(cacheKey(name)));
}

async function uploadFiles(fileList) {
  const logs = document.getElementById("uploadStatusList");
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
      const result = await request(projectPath("/documents"), { method: "POST", body });
      entry.classList.add("is-ok");
      entry.textContent = `${result.filename} indexed · ${result.chunks_indexed} chunks${result.warnings?.length ? ` · ${result.warnings.join("; ")}` : ""}`;
      clearProjectResults();
    } catch (error) { entry.classList.add("is-error"); entry.textContent = `${file.name}: ${error.message}`; }
  }
  document.getElementById("fileInput").value = "";
  loadDocuments();
}

function metricCard(label, value, detail) {
  const card = node("div", "portal-metric");
  card.appendChild(node("span", "", label));
  card.appendChild(node("strong", "", value));
  card.appendChild(node("small", "", detail));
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
  stats.appendChild(metricCard("SCOPE", verified(scope.milestones).length, "verified milestones"));
  stats.appendChild(metricCard("RISK", verified(risks.risks).length, "verified risks"));
  stats.appendChild(metricCard("BLOCKERS", verified(blockers.blockers).length, "verified blockers"));
  stats.appendChild(metricCard("ACTIONS", verified(blockers.action_items).length, "verified action items"));
  container.appendChild(stats);
  const charts = node("div", "portal-chart-grid");
  const scopePanel = node("div", "panel portal-chart-panel");
  scopePanel.appendChild(node("h3", "", "Scope coverage"));
  scopePanel.appendChild(node("p", "chart-note", "Verified findings across four planning sections"));
  ["goals", "milestones", "deliverables", "responsibilities"].forEach((name) =>
    scopePanel.appendChild(chartRow(name[0].toUpperCase() + name.slice(1), verified(scope[name]).length ? 1 : 0, 1)));
  charts.appendChild(scopePanel);
  const riskPanel = node("div", "panel portal-chart-panel");
  riskPanel.appendChild(node("h3", "", "Risk severity"));
  riskPanel.appendChild(node("p", "chart-note", "Only risks with checked quotes are counted"));
  const riskItems = verified(risks.risks);
  ["high", "medium", "low"].forEach((level) => {
    const row = chartRow(riskLabel(level),
      riskItems.filter((item) => riskLevel(item.severity) === level).length, riskItems.length);
    row.querySelector(".portal-chart-fill").classList.add(`risk-fill-${level}`);
    riskPanel.appendChild(row);
  });
  charts.appendChild(riskPanel);
  const blockerPanel = node("div", "panel portal-chart-panel");
  blockerPanel.appendChild(node("h3", "", "Open work"));
  blockerPanel.appendChild(node("p", "chart-note", "Verified blockers, decisions and assigned actions"));
  const counts = [verified(blockers.blockers).length,
    verified(blockers.pending_decisions).length, verified(blockers.action_items).length];
  ["Blockers", "Decisions", "Action items"].forEach((name, index) =>
    blockerPanel.appendChild(chartRow(name, counts[index], Math.max(1, ...counts))));
  charts.appendChild(blockerPanel);
  container.appendChild(charts);
}

function renderAgentPage() {
  const analysis = readCache("analysis", {});
  document.getElementById("scopeMiniCount").textContent = analysis.scope ? verified(analysis.scope.milestones).length : "—";
  document.getElementById("riskMiniCount").textContent = analysis.risks ? verified(analysis.risks.risks).length : "—";
  document.getElementById("blockerMiniCount").textContent = analysis.blockers ? verified(analysis.blockers.blockers).length : "—";
  analysisAgents.forEach((agent) => {
    const id = `agentStatus${agent[0].toUpperCase() + agent.slice(1)}`;
    const status = document.getElementById(id);
    status.className = `status-pill status-${analysis[agent] ? "done" : "idle"}`;
    status.textContent = analysis[agent] ? "Complete" : "Idle";
  });
  renderAgentVisualization(document.getElementById("agentVisualization"), analysis);
  renderAgentFindings(document.getElementById("agentFindings"), analysis);
}

async function runAgents(which, statusTarget) {
  const buttons = document.querySelectorAll("#runAllAgentsBtn, .agent-run-btn");
  buttons.forEach((button) => { button.disabled = true; });
  let analysis = readCache("analysis", {});
  const wanted = which === "all" ? analysisAgents.filter((agent) => !analysis[agent]) : [which];
  try {
    if (!wanted.length) {
      showStatus(statusTarget, "All three agent results are available. Run an individual agent to refresh it.");
      return;
    }
    for (const agent of wanted) {
      const name = agent === "risks" ? "risk" : agent === "blockers" ? "blocker" : agent;
      showStatus(statusTarget, `Running ${name} agent (${wanted.indexOf(agent) + 1} of ${wanted.length})...`);
      const options = { method: "POST" };
      if (agent === "risks" && analysis.scope) {
        options.headers = { "Content-Type": "application/json" };
        options.body = JSON.stringify({ scope: analysis.scope });
      }
      try {
        const result = await request(projectPath(`/analyze?agent=${encodeURIComponent(agent)}`), options);
        analysis = { ...analysis, ...result };
        saveCache("analysis", analysis);
        sessionStorage.removeItem(cacheKey("health"));
        if (pageName === "agents") renderAgentPage();
      } catch (error) {
        const completed = wanted.indexOf(agent);
        const progress = completed ? `${completed} agent result(s) saved. ` : "";
        showStatus(statusTarget, `${progress}Stopped at the ${name} agent: ${error.message}`, true);
        return;
      }
    }
    showStatus(statusTarget, "Analysis complete. Unconfirmed findings need review.");
  } finally { buttons.forEach((button) => { button.disabled = false; }); }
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
  else showStatus(status, "Run the document agent to create grounded drafts.");
  document.querySelectorAll("[data-draft]").forEach((downloadButton) =>
    downloadButton.addEventListener("click", () => downloadDraft(downloadButton.dataset.draft)));
  const button = document.getElementById("generateDocsBtn");
  button.addEventListener("click", async () => {
    button.disabled = true;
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
    finally { button.disabled = false; }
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
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" }));
  const link = node("a");
  link.href = url;
  link.download = `${projectId}-${kind.replaceAll("_", "-")}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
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

function healthRadar(dimensions) {
  const wrapper = node("div", "radar-interactive");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 360 320");
  svg.setAttribute("class", "radar-svg");
  svg.setAttribute("role", "group");
  const keys = ["scope_clarity", "timeline_risk", "blockers"];
  const labels = ["Scope clarity", "Timeline health", "Blocker health"];
  svg.setAttribute("aria-label", keys.map((key, index) =>
    `${labels[index]} ${dimensions[key].score} of 100; target ${dimensions[key].target}`).join("; "));
  const tooltip = node("div", "radar-tooltip");
  tooltip.hidden = true;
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
  [25, 50, 75, 100].forEach((level) => add("polygon", { class: "radar-grid", points: shape([level, level, level]) }));
  add("polygon", { class: "radar-target", points: shape(keys.map((key) => dimensions[key].target)) });
  add("polygon", { class: "radar-actual", points: shape(keys.map((key) => dimensions[key].score)) });
  const showTooltip = (key, index, value) => {
    const dimension = dimensions[key];
    const gap = dimension.score - dimension.target;
    const difference = gap < 0 ? `${Math.abs(gap)} points below target` :
      gap > 0 ? `${gap} points above target` : "On target";
    tooltip.replaceChildren(node("strong", "", labels[index]),
      node("span", "", `Project: ${dimension.score}/100`),
      node("span", "", `Planning target: ${dimension.target}/100`),
      node("span", "radar-tooltip-gap", difference));
    const [x, y] = point(index, value).split(",").map(Number);
    tooltip.style.left = `${Math.max(96, Math.min(264, x)) / 360 * 100}%`;
    tooltip.style.top = `${y / 320 * 100}%`;
    tooltip.classList.toggle("is-below", y < 110);
    tooltip.hidden = false;
  };
  const bindTooltip = (element, key, index, value, kind) => {
    const dimension = dimensions[key];
    element.setAttribute("tabindex", "0");
    element.setAttribute("role", "img");
    element.setAttribute("aria-label", `${labels[index]} ${kind}: project ${dimension.score} of 100, planning target ${dimension.target} of 100`);
    element.addEventListener("mouseenter", () => showTooltip(key, index, value));
    element.addEventListener("focus", () => showTooltip(key, index, value));
    element.addEventListener("mouseleave", () => { tooltip.hidden = true; });
    element.addEventListener("blur", () => { tooltip.hidden = true; });
  };
  keys.forEach((key, index) => {
    const [cx, cy] = point(index, dimensions[key].score).split(",");
    add("circle", { class: "radar-point", cx, cy, r: "5" });
  });
  [[180, 31, "middle"], [346, 270, "end"], [14, 270, "start"]].forEach(([x, y, anchor], index) => {
    const label = add("text", { class: "radar-label", x: String(x), y: String(y), "text-anchor": anchor });
    label.textContent = labels[index];
    bindTooltip(label, keys[index], index, 100, "axis label");
  });
  keys.forEach((key, index) => {
    ["target", "score"].forEach((type) => {
      const value = type === "target" ? dimensions[key].target : dimensions[key].score;
      const [cx, cy] = point(index, value).split(",");
      const marker = add("circle", { class: `radar-hit radar-hit-${type}`, cx, cy, r: "14" });
      bindTooltip(marker, key, index, value, type === "target" ? "target node" : "project score node");
    });
  });
  wrapper.append(svg, tooltip);
  return wrapper;
}

function renderHealthPage(data, container = document.getElementById("scoreHealthResults")) {
  container.replaceChildren();
  if (data.score === null) { container.appendChild(node("div", "empty-state", data.method)); return; }
  const summary = node("div", "health-summary");
  const feature = node("div", "score-feature");
  feature.appendChild(node("span", "section-index", data.industry_label.toUpperCase()));
  const ring = node("div", "score-ring");
  ring.style.setProperty("--score-angle", `${data.industry_score}%`);
  const inside = node("div", "score-ring-inner");
  inside.appendChild(node("strong", "", data.industry_score));
  inside.appendChild(node("span", "", "OUT OF 100"));
  ring.appendChild(inside); feature.appendChild(ring);
  feature.appendChild(node("p", "", "Weighted project health for this profile"));
  summary.appendChild(feature);
  const comparison = node("div", "score-comparison");
  const gap = data.industry_score - data.industry_target;
  const gapLabel = gap < 0 ? `${Math.abs(gap)} points below` :
    gap > 0 ? `${gap} points above` : "On target";
  [["Equal-weight score", `${data.score}/100`, "Average of the three health dimensions"],
    ["Profile planning target", `${data.industry_target}/100`, "Internal threshold for this profile"],
    ["Difference from target", gapLabel, `Weighted score ${data.industry_score} · target ${data.industry_target}`,
      gap < 0 ? "is-below-target" : "is-on-target"],
    ["Industry profile", data.industry_label, data.industry_detection === "manual" ? "Selected by you" : "Detected from verified findings"]]
    .forEach(([label, value, detail, state]) => {
      const card = node("div", `score-stat ${state || ""}`);
      card.append(node("span", "", label), node("strong", "", value), node("p", "", detail));
      comparison.appendChild(card);
    });
  summary.appendChild(comparison); container.appendChild(summary);

  const first = node("div", "health-detail-grid");
  const radar = node("div", "panel radar-panel");
  radar.appendChild(node("h3", "", "Project health radar"));
  radar.appendChild(node("p", "chart-note", "Project score compared with profile targets"));
  radar.appendChild(healthRadar(data.dimensions));
  const legend = node("div", "radar-legend");
  legend.append(node("span", "radar-legend-actual", "Project score"),
    node("span", "radar-legend-target", "Planning target"));
  radar.appendChild(legend); first.appendChild(radar);
  const contribution = node("div", "panel contribution-panel");
  contribution.appendChild(node("h3", "", "What makes up the score"));
  contribution.appendChild(node("p", "chart-note", "Points earned from each dimension after applying the profile weight"));
  const labels = { scope_clarity: "Scope clarity", timeline_risk: "Timeline health", blockers: "Blocker health" };
  Object.entries(data.dimensions).forEach(([key, dim]) => {
    const earned = (dim.score * dim.weight).toFixed(1).replace(/\.0$/, "");
    const row = chartRow(labels[key], earned, dim.weight * 100, ` of ${(dim.weight * 100).toFixed(0)} pts`);
    row.querySelector(".portal-chart-fill").style.width = `${dim.score}%`;
    contribution.appendChild(row);
  });
  contribution.appendChild(node("p", "chart-note", "Contributions are shown before the final score is rounded."));
  first.appendChild(contribution); container.appendChild(first);

  const second = node("div", "health-chart-grid");
  const dimensionPanel = node("div", "panel");
  dimensionPanel.appendChild(node("h3", "", "Health dimensions"));
  dimensionPanel.appendChild(node("p", "chart-note", "Bar = project score · marker = planning target"));
  Object.entries(data.dimensions).forEach(([key, dim]) => {
    const row = node("div", "dimension-row");
    const head = node("div", "dimension-head");
    head.append(node("span", "", labels[key]), node("small", "", `${dim.score}/100 · ${Math.round(dim.weight * 100)}% weight`));
    const track = node("div", "dimension-track");
    const fill = node("span", "dimension-fill"); fill.style.width = `${dim.score}%`;
    const target = node("span", "dimension-target"); target.style.left = `${dim.target}%`;
    const difference = dim.gap < 0 ? `${Math.abs(dim.gap)} points below target` :
      dim.gap > 0 ? `${dim.gap} points above target` : "On target";
    track.append(fill, target); row.append(head, track,
      node("div", "dimension-foot", `Planning target ${dim.target}/100 · ${difference}`));
    dimensionPanel.appendChild(row);
  });
  second.appendChild(dimensionPanel);
  const riskPanel = node("div", "panel");
  riskPanel.appendChild(node("h3", "", "Verified risk mix"));
  riskPanel.appendChild(node("p", "chart-note", "Severity counts from checked evidence"));
  const counts = data.dimensions.timeline_risk.severity_counts;
  const total = counts.high + counts.medium + counts.low;
  if (total) {
    const stack = node("div", "risk-stack");
    ["high", "medium", "low"].forEach((level) => {
      const part = node("span", `risk-${level}`);
      part.style.width = `${counts[level] / total * 100}%`;
      stack.appendChild(part);
    }); riskPanel.appendChild(stack);
  } else riskPanel.appendChild(node("div", "empty-state", "No verified risks found."));
  ["high", "medium", "low"].forEach((level) => riskPanel.appendChild(node("p", `risk-count-line severity-${level}`,
    `${riskLabel(level)} · ${counts[level]}`)));
  second.appendChild(riskPanel); container.appendChild(second);

  const third = node("div", "health-detail-grid");
  const coverage = node("div", "panel scope-coverage-panel");
  coverage.appendChild(node("h3", "", "Scope evidence coverage"));
  coverage.appendChild(node("p", "chart-note", "Four verified planning sections determine Scope Clarity"));
  const grid = node("div", "coverage-grid");
  const covered = new Set(data.dimensions.scope_clarity.verified_fields);
  ["goals", "milestones", "deliverables", "responsibilities"].forEach((field, index) => {
    const tile = node("div", `coverage-tile ${covered.has(field) ? "is-covered" : ""}`);
    tile.append(node("span", "coverage-index", `0${index + 1}`),
      node("strong", "", field[0].toUpperCase() + field.slice(1)),
      node("span", "coverage-state", covered.has(field) ? "Verified · +25" : "No verified finding"));
    grid.appendChild(tile);
  }); coverage.appendChild(grid); third.appendChild(coverage);
  const deductions = node("div", "panel deduction-panel");
  deductions.appendChild(node("h3", "", "Pressure on delivery"));
  deductions.appendChild(node("p", "chart-note", "Point deductions from verified findings"));
  [["High risks", counts.high, 30], ["Moderate risks", counts.medium, 15], ["Low risks", counts.low, 5],
    ["Blockers", data.dimensions.blockers.verified_blockers, 25],
    ["Pending decisions", data.dimensions.blockers.verified_pending_decisions, 10]]
    .forEach(([label, count, rate]) => deductions.appendChild(chartRow(label, count * rate, 100, ` points · ${count} × ${rate}`)));
  deductions.appendChild(node("p", "chart-note", "Timeline and Blocker Health each start at 100 and cannot go below 0."));
  third.appendChild(deductions); container.appendChild(third);

  const evidence = node("div", "panel health-evidence");
  evidence.appendChild(node("h3", "", "How this score was calculated"));
  Object.entries(data.dimensions).forEach(([key, dim]) => {
    const details = node("details");
    details.appendChild(node("summary", "", `${labels[key]} · ${dim.score}/100`));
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
  const cached = readCache("health", null);
  const status = document.getElementById("scoreHealthStatus");
  if (cached) {
    const select = document.getElementById("industrySelect");
    select.value = cached.industry_detection === "manual" ? cached.industry : "auto";
    renderHealthPage(cached);
  } else document.getElementById("scoreHealthResults").appendChild(
    node("div", "empty-state", "Calculate after uploading documents to see your project health dashboard."));
  const button = document.getElementById("scoreHealthBtn");
  button.addEventListener("click", async () => {
    button.disabled = true;
    showStatus(status, "Calculating from project documents...");
    try {
      const industry = encodeURIComponent(document.getElementById("industrySelect").value);
      const data = await request(projectPath(`/health-score?industry=${industry}`), { method: "POST" });
      saveCache("health", data);
      renderHealthPage(data);
      showStatus(status, "");
    } catch (error) { showStatus(status, `Scoring failed: ${error.message}`, true); }
    finally { button.disabled = false; }
  });
}

function renderDashboard(data) {
  const content = document.getElementById("dashboardResults");
  const summary = document.getElementById("dashboardSummary");
  const count = data.document_count;
  summary.textContent = `${count} indexed document${count === 1 ? "" : "s"}`;
  document.getElementById("updateInsights").disabled = !count;
  content.replaceChildren();
  if (!data.analysis) {
    content.appendChild(node("p", "panel empty-state", count
      ? "No saved analysis yet. Select Update insights to run the three agents."
      : "No documents yet. Upload files in Workspace to get started."));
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
  const { scope, risks, blockers } = data.analysis;
  const { score, dimensions } = data.health;
  const metrics = node("section", "portal-metric-grid");
  metrics.setAttribute("aria-label", "Project health");
  metrics.appendChild(metricCard("Overall health", score ?? "—", score == null ? "Insufficient scope evidence" : "Equal weights"));
  for (const [key, label] of [["scope_clarity", "Scope clarity"], ["timeline_risk", "Timeline health"], ["blockers", "Blocker health"]]) {
    metrics.appendChild(metricCard(label, dimensions?.[key].score ?? "—", "Out of 100"));
  }
  const grid = node("div", "dashboard-grid");
  const order = ["high", "medium", "low"];
  const ranked = verified(risks.risks).sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  grid.append(
    resultGroup("Top risks", ranked.slice(0, 5), i => resultCard(i.description, [i.forecast], i, i.severity)),
    resultGroup("Actions", verified(blockers.action_items), i => resultCard(i.task, [i.owner, i.due_date, i.status], i)),
    resultGroup("Pending decisions", verified(blockers.pending_decisions), i => resultCard(i.description, [i.needs_input_from], i)),
    resultGroup("Blockers", verified(blockers.blockers), i => resultCard(i.description, [i.affected_work, i.owner], i)),
    resultGroup("Goals", verified(scope.goals), i => resultCard(i.description, [], i)),
    resultGroup("Milestones", verified(scope.milestones), i => resultCard(i.name, [i.due_date], i)),
    resultGroup("Deliverables", verified(scope.deliverables), i => resultCard(i.name, [i.description], i)),
    resultGroup("Responsibilities", verified(scope.responsibilities), i => resultCard(i.person, [i.role_or_task], i))
  );
  content.append(metrics, grid);
}

function initDashboard() {
  const button = document.getElementById("updateInsights");
  const status = document.getElementById("dashboardStatus");
  async function load(refresh) {
    button.disabled = true;
    showStatus(status, refresh ? "Updating insights…" : "Loading saved analysis…");
    try {
      const data = refresh
        ? await request(projectPath("/insights/refresh"), { method: "POST" })
        : await request(projectPath("/dashboard"));
      renderDashboard(data);
      showStatus(status, refresh ? "Insights updated." : "");
    } catch (error) {
      showStatus(status, error.message, true);
      button.disabled = false;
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
