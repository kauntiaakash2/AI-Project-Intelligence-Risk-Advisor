// Configuration and Shared State
const API_BASE = window.location.protocol === "file:" ? "http://127.0.0.1:8000" : "";
const SUPPORTED_EXTENSIONS = [".pdf", ".docx", ".csv", ".txt", ".md"];
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // Matches max_upload_mb = 20 in app/config.py

const MODEL_SUGGESTIONS = {
  groq: ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
  gemini: ["gemini-3.7-flash", "gemini-2.5-flash", "gemini-2.5-pro"],
};

const state = {
  projectId: "demo",
  activeTab: "scope",
  llm: null,
  chatHistory: [],
  analysis: {
    scope: null,
    risks: null,
    blockers: null,
  },
};

// DOM References
const el = {
  projectForm: document.getElementById("projectForm"),
  projectIdInput: document.getElementById("projectIdInput"),
  activeProjectLabel: document.getElementById("activeProjectLabel"),
  keyStatusBtn: document.getElementById("keyStatusBtn"),
  keyStatusPillText: document.getElementById("keyStatusPillText"),
  llmKeyBadge: document.getElementById("llmKeyBadge"),
  llmModelSummary: document.getElementById("llmModelSummary"),
  llmStorageSummary: document.getElementById("llmStorageSummary"),
  toggleLlmFormBtn: document.getElementById("toggleLlmFormBtn"),
  llmConfigForm: document.getElementById("llmConfigForm"),
  llmProviderSelect: document.getElementById("llmProviderSelect"),
  llmModelEnvLabel: document.getElementById("llmModelEnvLabel"),
  llmModelInput: document.getElementById("llmModelInput"),
  llmModelOptions: document.getElementById("llmModelOptions"),
  llmKeyEnvLabel: document.getElementById("llmKeyEnvLabel"),
  llmApiKeyInput: document.getElementById("llmApiKeyInput"),
  toggleKeyVisibilityBtn: document.getElementById("toggleKeyVisibilityBtn"),
  llmStorageHint: document.getElementById("llmStorageHint"),
  saveLlmConfigBtn: document.getElementById("saveLlmConfigBtn"),
  cancelLlmConfigBtn: document.getElementById("cancelLlmConfigBtn"),
  llmConfigStatus: document.getElementById("llmConfigStatus"),
  checkHealthBtn: document.getElementById("checkHealthBtn"),
  healthText: document.getElementById("healthText"),
  runAllAgentsBtn: document.getElementById("runAllAgentsBtn"),
  agentsStatusBanner: document.getElementById("agentsStatusBanner"),
  agentStatuses: {
    scope: document.getElementById("agentStatusScope"),
    risks: document.getElementById("agentStatusRisks"),
    blockers: document.getElementById("agentStatusBlockers"),
  },
  agentRunButtons: document.querySelectorAll(".agent-run-btn"),
  dropZone: document.getElementById("dropZone"),
  fileInput: document.getElementById("fileInput"),
  browseFilesBtn: document.getElementById("browseFilesBtn"),
  uploadStatusList: document.getElementById("uploadStatusList"),
  refreshDocsBtn: document.getElementById("refreshDocsBtn"),
  docCountBadge: document.getElementById("docCountBadge"),
  documentsContainer: document.getElementById("documentsContainer"),
  queryForm: document.getElementById("queryForm"),
  queryInput: document.getElementById("queryInput"),
  queryKInput: document.getElementById("queryKInput"),
  queryBtn: document.getElementById("queryBtn"),
  queryStatus: document.getElementById("queryStatus"),
  queryResultsContainer: document.getElementById("queryResultsContainer"),
  generateDocsBtn: document.getElementById("generateDocsBtn"),
  generatedDocsStatus: document.getElementById("generatedDocsStatus"),
  generatedDocsResults: document.getElementById("generatedDocsResults"),
  scoreHealthBtn: document.getElementById("scoreHealthBtn"),
  scoreHealthStatus: document.getElementById("scoreHealthStatus"),
  scoreHealthResults: document.getElementById("scoreHealthResults"),
  assistantForm: document.getElementById("assistantForm"),
  assistantQuestion: document.getElementById("assistantQuestion"),
  assistantAskBtn: document.getElementById("assistantAskBtn"),
  assistantStatus: document.getElementById("assistantStatus"),
  assistantResults: document.getElementById("assistantResults"),
  analysisTabs: document.getElementById("analysisTabs"),
  analysisStatus: document.getElementById("analysisStatus"),
  panels: {
    scope: document.getElementById("panelScope"),
    risks: document.getElementById("panelRisks"),
    blockers: document.getElementById("panelBlockers"),
  },
};

// Utility Helpers (safe DOM creation to avoid HTML injection)
function createNode(tag, className, textContent) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (textContent !== undefined && textContent !== null) {
    node.textContent = String(textContent);
  }
  return node;
}

function projectUrl(path) {
  return `${API_BASE}/projects/${encodeURIComponent(state.projectId)}${path}`;
}

async function apiFetch(url, options = {}) {
  const response = await fetch(url, options);
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json") ? await response.json() : await response.text();
  if (!response.ok) {
    const detail = payload && typeof payload === "object" && payload.detail
      ? payload.detail
      : `Request failed (HTTP ${response.status})`;
    throw new Error(detail);
  }
  return payload;
}

// Section 1: Service Health Check (GET /health)
async function checkHealth() {
  el.checkHealthBtn.classList.remove("is-ok", "is-error");
  el.healthText.textContent = "Checking API...";
  try {
    const data = await apiFetch(`${API_BASE}/health`);
    if (data && data.status === "ok") {
      el.checkHealthBtn.classList.add("is-ok");
      el.healthText.textContent = "API Online";
    } else {
      throw new Error("Unexpected health response");
    }
  } catch (err) {
    el.checkHealthBtn.classList.add("is-error");
    el.healthText.textContent = "API Unreachable";
  }
}

// Section 1b: LLM API Key Status, Storage Location & Model Configuration
function updateProviderFormFields(provider) {
  const pInfo = state.llm && state.llm.providers ? state.llm.providers[provider] : null;
  el.llmModelEnvLabel.textContent = pInfo ? pInfo.model_env : (provider === "gemini" ? "GEMINI_MODEL" : "GROQ_MODEL");
  el.llmKeyEnvLabel.textContent = pInfo ? pInfo.api_key_env : (provider === "gemini" ? "GEMINI_API_KEY" : "GROQ_API_KEY");
  el.llmModelInput.value = pInfo && pInfo.model ? pInfo.model : "";

  el.llmModelOptions.innerHTML = "";
  (MODEL_SUGGESTIONS[provider] || []).forEach((modelName) => {
    const opt = document.createElement("option");
    opt.value = modelName;
    el.llmModelOptions.appendChild(opt);
  });
}

function renderLlmSettings(info) {
  state.llm = info;
  const configured = Boolean(info.api_key_configured);
  const provider = info.provider || "groq";

  el.keyStatusBtn.classList.remove("is-ok", "is-warn", "is-error");
  el.keyStatusBtn.classList.add(configured ? "is-ok" : "is-warn");
  el.keyStatusPillText.textContent = configured
    ? `Key: Set (${provider})`
    : `Key: Missing (${provider})`;

  el.llmKeyBadge.className = `status-pill ${configured ? "status-done" : "status-error"}`;
  el.llmKeyBadge.textContent = configured
    ? `Configured (${info.api_key_masked})`
    : "Not configured";

  el.llmModelSummary.textContent = `${provider} / ${info.model || "not set"}`;
  const fileLabel = info.env_file_exists ? info.storage_path : `${info.storage_path} (will be created on save)`;
  el.llmStorageSummary.textContent = `${fileLabel} (${info.api_key_env || "LLM_PROVIDER"})`;
  el.llmStorageHint.textContent = `Stored in ${info.storage_path} under ${info.api_key_env || "API_KEY"} and ${info.model_env || "MODEL"} (real OS environment variables override .env if set externally).`;

  if (el.llmProviderSelect.querySelector(`option[value="${provider}"]`)) {
    el.llmProviderSelect.value = provider;
  }
  updateProviderFormFields(el.llmProviderSelect.value);
}

function toggleLlmForm(forceOpen) {
  const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : el.llmConfigForm.hidden;
  el.llmConfigForm.hidden = !shouldOpen;
  el.toggleLlmFormBtn.setAttribute("aria-expanded", String(shouldOpen));
  el.toggleLlmFormBtn.textContent = shouldOpen ? "Hide Key & Model" : "Change Key & Model";
}

async function loadLlmSettings() {
  try {
    const info = await apiFetch(`${API_BASE}/settings/llm`);
    renderLlmSettings(info);
    if (!info.api_key_configured) {
      toggleLlmForm(true);
    }
  } catch (err) {
    el.keyStatusBtn.classList.remove("is-ok", "is-warn");
    el.keyStatusBtn.classList.add("is-error");
    el.keyStatusPillText.textContent = "Key: Unknown";
    el.llmKeyBadge.className = "status-pill status-error";
    el.llmKeyBadge.textContent = "Unavailable";
    el.llmStorageSummary.textContent = `Could not read LLM config: ${err.message}`;
  }
}

async function handleLlmConfigSubmit(event) {
  event.preventDefault();
  const provider = el.llmProviderSelect.value;
  const model = el.llmModelInput.value.trim();
  const apiKey = el.llmApiKeyInput.value.trim();

  el.saveLlmConfigBtn.disabled = true;
  el.llmConfigStatus.className = "status-inline";
  el.llmConfigStatus.textContent = "Saving...";

  const body = { provider };
  if (model) body.model = model;
  if (apiKey) body.api_key = apiKey;

  try {
    const updated = await apiFetch(`${API_BASE}/settings/llm`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    el.llmApiKeyInput.value = "";
    renderLlmSettings(updated);
    el.llmConfigStatus.textContent = "Saved to .env and active runtime.";
  } catch (err) {
    el.llmConfigStatus.className = "status-inline is-error";
    el.llmConfigStatus.textContent = `Save failed: ${err.message}`;
  } finally {
    el.saveLlmConfigBtn.disabled = false;
  }
}

// Section 2: Project Context Switching
function switchProject(nextProjectId) {
  const cleaned = nextProjectId.trim() || "demo";
  state.projectId = cleaned;
  el.projectIdInput.value = cleaned;
  el.activeProjectLabel.textContent = cleaned;
  state.analysis = { scope: null, risks: null, blockers: null };
  state.chatHistory = [];
  el.uploadStatusList.innerHTML = "";
  el.queryResultsContainer.innerHTML = "";
  el.queryStatus.textContent = "";
  el.analysisStatus.textContent = "";
  el.generatedDocsResults.innerHTML = "";
  el.generatedDocsStatus.textContent = "";
  el.scoreHealthResults.innerHTML = "";
  el.scoreHealthStatus.textContent = "";
  el.assistantResults.innerHTML = "";
  el.assistantStatus.textContent = "";
  setBanner("");
  ["scope", "risks", "blockers"].forEach((name) => setAgentStatus(name, "idle", "Idle"));
  renderAllAnalysisPanels();
  loadDocuments();
}

// Section 3: Document Upload (POST /projects/{id}/documents) and Document Management
function validateFileClientSide(file) {
  const lower = file.name.toLowerCase();
  const hasValidExt = SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasValidExt) {
    return `Unsupported file type. Allowed: ${SUPPORTED_EXTENSIONS.join(", ")}`;
  }
  if (file.size === 0) {
    return "File is empty.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return "File exceeds 20 MB upload limit.";
  }
  return null;
}

async function handleFileUploads(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;

  for (const file of files) {
    const li = createNode("li", "upload-log-item", `Uploading ${file.name}...`);
    el.uploadStatusList.prepend(li);

    const validationError = validateFileClientSide(file);
    if (validationError) {
      li.className = "upload-log-item is-error";
      li.textContent = `${file.name}: ${validationError}`;
      continue;
    }

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await apiFetch(projectUrl("/documents"), { method: "POST", body: formData });
      li.className = "upload-log-item is-ok";
      const warningText = res.warnings && res.warnings.length
        ? ` | Warnings: ${res.warnings.join("; ")}`
        : "";
      li.textContent = `${res.filename} indexed (${res.chunks_indexed} chunks, ${res.word_count} words, id: ${res.doc_id})${warningText}`;
    } catch (err) {
      li.className = "upload-log-item is-error";
      li.textContent = `${file.name}: ${err.message}`;
    }
  }

  el.fileInput.value = "";
  await loadDocuments();
}

async function loadDocuments() {
  el.documentsContainer.innerHTML = "";
  el.documentsContainer.appendChild(createNode("div", "empty-state", "Loading documents..."));

  try {
    const docs = await apiFetch(projectUrl("/documents"));
    el.docCountBadge.textContent = String(docs.length);
    el.documentsContainer.innerHTML = "";

    if (!docs.length) {
      el.documentsContainer.appendChild(
        createNode("div", "empty-state", `No documents indexed yet for project "${state.projectId}".`)
      );
      return;
    }

    docs.forEach((doc) => {
      const row = createNode("div", "doc-row");
      const info = createNode("div");
      info.appendChild(createNode("div", "doc-name", doc.filename));
      info.appendChild(
        createNode(
          "div",
          "doc-meta",
          `${String(doc.source_type).toUpperCase()} | ${doc.chunks} chunks | ID: ${doc.doc_id}`
        )
      );

      const delBtn = createNode("button", "btn btn-danger-outline", "Delete");
      delBtn.type = "button";
      delBtn.addEventListener("click", () => deleteDocument(doc.doc_id, delBtn));

      row.appendChild(info);
      row.appendChild(delBtn);
      el.documentsContainer.appendChild(row);
    });
  } catch (err) {
    el.documentsContainer.innerHTML = "";
    el.documentsContainer.appendChild(createNode("div", "empty-state", `Could not load documents: ${err.message}`));
  }
}

async function deleteDocument(docId, button) {
  button.disabled = true;
  button.textContent = "Deleting...";
  try {
    await apiFetch(projectUrl(`/documents/${encodeURIComponent(docId)}`), { method: "DELETE" });
    await loadDocuments();
  } catch (err) {
    button.disabled = false;
    button.textContent = "Delete";
    setBanner(`Delete failed: ${err.message}`, "error");
  }
}

// Section 4: Knowledge Base Semantic Query (POST /projects/{id}/query)
async function handleQuerySubmit(event) {
  event.preventDefault();
  const query = el.queryInput.value.trim();
  if (!query) return;

  const parsedK = Number.parseInt(el.queryKInput.value, 10);
  const k = Number.isFinite(parsedK) ? Math.min(20, Math.max(1, parsedK)) : 5;
  el.queryKInput.value = String(k);

  el.queryBtn.disabled = true;
  el.queryStatus.className = "status-inline";
  el.queryStatus.textContent = "Searching knowledge base...";
  el.queryResultsContainer.innerHTML = "";

  try {
    const data = await apiFetch(projectUrl("/query"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, k }),
    });
    const results = data.results || [];
    el.queryStatus.textContent = results.length
      ? `Found ${results.length} matching chunk(s) for "${data.query}".`
      : "No matching chunks found. Upload documents to this project first.";

    results.forEach((hit) => {
      const md = hit.metadata || {};
      const card = createNode("article", "chunk-card");
      const header = createNode("div", "chunk-header");
      const pageLabel = md.page_start ? ` | page ${md.page_start}` : "";
      header.appendChild(
        createNode("span", "", `${md.filename || "unknown"} (chunk ${md.chunk_index ?? "?"}${pageLabel})`)
      );
      header.appendChild(createNode("span", "", `Score: ${hit.score}`));
      card.appendChild(header);
      card.appendChild(createNode("p", "chunk-text", hit.text));
      el.queryResultsContainer.appendChild(card);
    });
  } catch (err) {
    el.queryStatus.className = "status-inline is-error";
    el.queryStatus.textContent = `Query failed: ${err.message}`;
  } finally {
    el.queryBtn.disabled = false;
  }
}

// Section 5: Agent Execution (POST /projects/{id}/analyze?agent=...)
function setBanner(message, type = "") {
  if (!message) {
    el.agentsStatusBanner.hidden = true;
    el.agentsStatusBanner.textContent = "";
    el.agentsStatusBanner.className = "status-banner";
    return;
  }
  el.agentsStatusBanner.hidden = false;
  el.agentsStatusBanner.textContent = message;
  el.agentsStatusBanner.className = `status-banner ${type ? `is-${type}` : ""}`;
}

function setAgentStatus(agentName, stateKind, label) {
  const pill = el.agentStatuses[agentName];
  if (!pill) return;
  pill.className = `status-pill status-${stateKind}`;
  pill.textContent = label;
}

function setAgentButtonsDisabled(disabled) {
  el.runAllAgentsBtn.disabled = disabled;
  el.agentRunButtons.forEach((btn) => {
    btn.disabled = disabled;
  });
}

async function runAnalysis(which) {
  const targetAgents = which === "all" ? ["scope", "risks", "blockers"] : [which];
  setAgentButtonsDisabled(true);
  targetAgents.forEach((name) => setAgentStatus(name, "running", "Running..."));
  setBanner(`Running ${which === "all" ? "all project advisor agents" : `${which} agent`} for project "${state.projectId}"...`);
  el.analysisStatus.className = "status-inline";
  el.analysisStatus.textContent = "Agent execution in progress...";

  try {
    const result = await apiFetch(projectUrl(`/analyze?agent=${encodeURIComponent(which)}`), {
      method: "POST",
    });

    targetAgents.forEach((name) => {
      if (result[name]) {
        state.analysis[name] = result[name];
        setAgentStatus(name, "done", "Complete");
      }
    });

    const tabToOpen = which === "all" ? "scope" : which;
    activateTab(tabToOpen);
    renderAllAnalysisPanels();
    setBanner("Agent analysis complete. Items marked Unconfirmed lack an exact quote match in retrieved text.", "ok");
    el.analysisStatus.textContent = "";
  } catch (err) {
    targetAgents.forEach((name) => setAgentStatus(name, "error", "Error"));
    setBanner(`Analysis failed: ${err.message}`, "error");
    el.analysisStatus.className = "status-inline is-error";
    el.analysisStatus.textContent = err.message;
  } finally {
    setAgentButtonsDisabled(false);
  }
}

// Section 6: Rendering Agent Schemas & Evidence Verification Badges
function activateTab(tabName) {
  state.activeTab = tabName;
  el.analysisTabs.querySelectorAll(".tab-btn").forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  Object.entries(el.panels).forEach(([key, panel]) => {
    panel.hidden = key !== tabName;
  });
}

function createEvidenceItemCard(titleText, detailLines, item, extraBadges = []) {
  const card = createNode("article", "item-card");
  const top = createNode("div", "item-card-top");
  top.appendChild(createNode("h4", "item-title", titleText));

  const badges = createNode("div", "badge-row");
  extraBadges.forEach((b) => badges.appendChild(createNode("span", `badge ${b.className || ""}`, b.label)));
  badges.appendChild(
    createNode(
      "span",
      `badge ${item.verified ? "badge-verified" : "badge-unconfirmed"}`,
      item.verified ? "Verified" : "Unconfirmed"
    )
  );
  top.appendChild(badges);
  card.appendChild(top);

  detailLines.filter(Boolean).forEach((line) => {
    card.appendChild(createNode("p", "item-details", line));
  });

  if (item.evidence || item.source) {
    const ev = createNode("div", "evidence-box");
    ev.appendChild(createNode("span", "", item.evidence ? `"${item.evidence}"` : "No quote returned"));
    ev.appendChild(createNode("span", "evidence-source", `Source: ${item.source || "unknown"}`));
    card.appendChild(ev);
  }

  return card;
}

function appendResultGroup(container, title, items, cardBuilder) {
  const group = createNode("div", "result-group");
  group.appendChild(createNode("h3", "result-group-title", `${title} (${items.length})`));
  if (!items.length) {
    group.appendChild(createNode("div", "empty-state", "None reported."));
  } else {
    const grid = createNode("div", "result-cards");
    items.forEach((item) => grid.appendChild(cardBuilder(item)));
    group.appendChild(grid);
  }
  container.appendChild(group);
}

function appendNotFoundGroup(container, notFound) {
  if (!notFound || !notFound.length) return;
  const group = createNode("div", "result-group");
  group.appendChild(createNode("h3", "result-group-title", `Not Found (${notFound.length})`));
  const ul = createNode("ul", "not-found-list");
  notFound.forEach((entry) => ul.appendChild(createNode("li", "", entry)));
  group.appendChild(ul);
  container.appendChild(group);
}

function renderScopePanel(data) {
  const panel = el.panels.scope;
  panel.innerHTML = "";
  if (!data) {
    panel.appendChild(createNode("div", "empty-state", "Run the Scope Agent or Run All Agents to view scope results."));
    return;
  }

  appendResultGroup(panel, "Goals", data.goals || [], (g) =>
    createEvidenceItemCard(g.description, [], g)
  );
  appendResultGroup(panel, "Milestones", data.milestones || [], (m) =>
    createEvidenceItemCard(m.name, [m.due_date ? `Due: ${m.due_date}` : "Due: Not stated"], m)
  );
  appendResultGroup(panel, "Deliverables", data.deliverables || [], (d) =>
    createEvidenceItemCard(d.name, [d.description || null], d)
  );
  appendResultGroup(panel, "Out of Scope", data.out_of_scope || [], (o) =>
    createEvidenceItemCard(o.description, [], o)
  );
  appendResultGroup(panel, "Responsibilities", data.responsibilities || [], (r) =>
    createEvidenceItemCard(r.person, [r.role_or_task], r)
  );
  appendNotFoundGroup(panel, data.not_found);
}

function renderRisksPanel(data) {
  const panel = el.panels.risks;
  panel.innerHTML = "";
  if (!data) {
    panel.appendChild(createNode("div", "empty-state", "Run the Risk Agent or Run All Agents to view risk forecasts."));
    return;
  }

  appendResultGroup(panel, "Risks", data.risks || [], (r) => {
    const sev = String(r.severity || "medium").toLowerCase();
    return createEvidenceItemCard(
      r.description,
      [
        r.forecast ? `Forecast: ${r.forecast}` : null,
        r.suggested_mitigation ? `Mitigation: ${r.suggested_mitigation}` : null,
      ],
      r,
      [
        { label: r.category || "other" },
        { label: `Severity: ${sev}`, className: `badge-${sev}` },
      ]
    );
  });
  appendNotFoundGroup(panel, data.not_found);
}

function renderBlockersPanel(data) {
  const panel = el.panels.blockers;
  panel.innerHTML = "";
  if (!data) {
    panel.appendChild(createNode("div", "empty-state", "Run the Blocker Agent or Run All Agents to view blockers and actions."));
    return;
  }

  appendResultGroup(panel, "Action Items", data.action_items || [], (a) =>
    createEvidenceItemCard(
      a.task,
      [
        `Owner: ${a.owner || "Unassigned"}`,
        a.due_date ? `Due: ${a.due_date}` : "Due: Not stated",
      ],
      a,
      a.status ? [{ label: a.status }] : []
    )
  );
  appendResultGroup(panel, "Blockers", data.blockers || [], (b) =>
    createEvidenceItemCard(
      b.description,
      [
        b.affected_work ? `Affected work: ${b.affected_work}` : null,
        `Owner: ${b.owner || "Unassigned"}`,
      ],
      b
    )
  );
  appendResultGroup(panel, "Pending Decisions", data.pending_decisions || [], (d) =>
    createEvidenceItemCard(
      d.description,
      [d.needs_input_from ? `Needs input from: ${d.needs_input_from}` : "Needs input from: Not stated"],
      d
    )
  );
  appendNotFoundGroup(panel, data.not_found);
}

function renderAllAnalysisPanels() {
  renderScopePanel(state.analysis.scope);
  renderRisksPanel(state.analysis.risks);
  renderBlockersPanel(state.analysis.blockers);
}

async function generateProjectDocuments() {
  el.generateDocsBtn.disabled = true;
  el.generatedDocsStatus.textContent = "Generating grounded drafts...";
  el.generatedDocsResults.innerHTML = "";
  try {
    const data = await apiFetch(projectUrl("/documentation"), { method: "POST" });
    appendResultGroup(el.generatedDocsResults, "User Stories", data.user_stories || [], (item) =>
      createEvidenceItemCard(item.story, (item.acceptance_criteria || []).map((criterion) => `Acceptance: ${criterion}`), item)
    );
    appendResultGroup(el.generatedDocsResults, "Risk Register", data.risk_register || [], (item) =>
      createEvidenceItemCard(item.risk, [`Impact: ${item.impact || "Not stated"}`,
        `Mitigation: ${item.mitigation || "Not stated"}`,
        `Owner: ${item.owner || "Unassigned"}`], item)
    );
    appendResultGroup(el.generatedDocsResults, "Action Items", data.action_items || [], (item) =>
      createEvidenceItemCard(item.task, [`Owner: ${item.owner || "Unassigned"}`,
        `Due: ${item.due_date || "Not stated"}`], item)
    );
    appendNotFoundGroup(el.generatedDocsResults, data.not_found);
    el.generatedDocsStatus.textContent = "Drafts ready. Review unconfirmed entries before use.";
  } catch (err) {
    el.generatedDocsStatus.textContent = `Generation failed: ${err.message}`;
    el.generatedDocsStatus.className = "status-inline is-error";
  } finally {
    el.generateDocsBtn.disabled = false;
  }
}

async function calculateProjectHealth() {
  el.scoreHealthBtn.disabled = true;
  el.scoreHealthStatus.textContent = "Calculating from project documents...";
  el.scoreHealthResults.innerHTML = "";
  try {
    const data = await apiFetch(projectUrl("/health-score"), { method: "POST" });
    if (data.score === null) {
      el.scoreHealthResults.appendChild(createNode("div", "empty-state", data.method));
    } else {
      el.scoreHealthResults.appendChild(createNode("h3", "result-group-title", `Overall: ${data.score}/100`));
      Object.entries(data.dimensions).forEach(([name, dimension]) => {
        el.scoreHealthResults.appendChild(createNode("p", "item-details",
          `${name.replaceAll("_", " ")}: ${dimension.score}/100`));
      });
      el.scoreHealthResults.appendChild(createNode("p", "item-details", data.method));
    }
    el.scoreHealthStatus.textContent = "";
  } catch (err) {
    el.scoreHealthStatus.textContent = `Scoring failed: ${err.message}`;
    el.scoreHealthStatus.className = "status-inline is-error";
  } finally {
    el.scoreHealthBtn.disabled = false;
  }
}

async function askProject(event) {
  event.preventDefault();
  const question = el.assistantQuestion.value.trim();
  if (!question) return;
  el.assistantAskBtn.disabled = true;
  el.assistantStatus.textContent = "Searching documents and checking the answer...";
  try {
    const data = await apiFetch(projectUrl("/ask"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, history: state.chatHistory.slice(-6) }),
    });
    const card = createNode("article", "item-card");
    card.appendChild(createNode("h3", "item-title", question));
    card.appendChild(createNode("p", "item-details", data.answer));
    (data.citations || []).forEach((citation) => {
      const quote = createNode("div", "evidence-box");
      quote.appendChild(createNode("span", "", `"${citation.evidence}"`));
      quote.appendChild(createNode("span", "evidence-source", `Source: ${citation.source}`));
      card.appendChild(quote);
    });
    el.assistantResults.prepend(card);
    state.chatHistory.push({ role: "user", content: question }, { role: "assistant", content: data.answer });
    state.chatHistory = state.chatHistory.slice(-6);
    el.assistantQuestion.value = "";
    el.assistantStatus.textContent = data.grounded ? "Answer grounded in cited documents." : "No verified answer found.";
  } catch (err) {
    el.assistantStatus.textContent = `Question failed: ${err.message}`;
    el.assistantStatus.className = "status-inline is-error";
  } finally {
    el.assistantAskBtn.disabled = false;
  }
}

// Section 7: Event Wiring and Initial Page Hydration
function bindEvents() {
  el.checkHealthBtn.addEventListener("click", checkHealth);
  el.keyStatusBtn.addEventListener("click", () => {
    toggleLlmForm();
    if (!el.llmConfigForm.hidden) {
      el.llmConfigForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });
  el.toggleLlmFormBtn.addEventListener("click", () => toggleLlmForm());
  el.cancelLlmConfigBtn.addEventListener("click", () => toggleLlmForm(false));
  el.llmProviderSelect.addEventListener("change", () => updateProviderFormFields(el.llmProviderSelect.value));
  el.toggleKeyVisibilityBtn.addEventListener("click", () => {
    const show = el.llmApiKeyInput.type === "password";
    el.llmApiKeyInput.type = show ? "text" : "password";
    el.toggleKeyVisibilityBtn.textContent = show ? "Hide" : "Show";
  });
  el.llmConfigForm.addEventListener("submit", handleLlmConfigSubmit);

  el.projectForm.addEventListener("submit", (event) => {
    event.preventDefault();
    switchProject(el.projectIdInput.value);
  });

  el.runAllAgentsBtn.addEventListener("click", () => runAnalysis("all"));
  el.agentRunButtons.forEach((btn) => {
    btn.addEventListener("click", () => runAnalysis(btn.dataset.agent));
  });

  el.browseFilesBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    el.fileInput.click();
  });

  el.dropZone.addEventListener("click", () => el.fileInput.click());
  el.dropZone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      el.fileInput.click();
    }
  });

  el.fileInput.addEventListener("change", () => handleFileUploads(el.fileInput.files));

  el.dropZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    el.dropZone.classList.add("is-dragover");
  });

  el.dropZone.addEventListener("dragleave", () => {
    el.dropZone.classList.remove("is-dragover");
  });

  el.dropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    el.dropZone.classList.remove("is-dragover");
    handleFileUploads(event.dataTransfer.files);
  });

  el.refreshDocsBtn.addEventListener("click", loadDocuments);
  el.queryForm.addEventListener("submit", handleQuerySubmit);
  el.generateDocsBtn.addEventListener("click", generateProjectDocuments);
  el.scoreHealthBtn.addEventListener("click", calculateProjectHealth);
  el.assistantForm.addEventListener("submit", askProject);

  el.analysisTabs.addEventListener("click", (event) => {
    const btn = event.target.closest(".tab-btn");
    if (btn && btn.dataset.tab) {
      activateTab(btn.dataset.tab);
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  checkHealth();
  loadLlmSettings();
  renderAllAnalysisPanels();
  loadDocuments();
});
