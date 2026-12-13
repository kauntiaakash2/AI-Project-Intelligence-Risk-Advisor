(() => {
  const projectPattern = /^[A-Za-z0-9_-]{1,50}$/;
  let projectId = localStorage.getItem("advisor.projectId") || "demo";
  if (!projectPattern.test(projectId)) projectId = "demo";
  const cacheKey = () => `advisor.${projectId}.conversation`;
  const readTurns = () => {
    try { return JSON.parse(sessionStorage.getItem(cacheKey())) || []; }
    catch { return []; }
  };
  const writeTurns = (turns) => sessionStorage.setItem(cacheKey(), JSON.stringify(turns));
  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  };

  const launcher = make("button", "assistant-launcher", "✳");
  launcher.type = "button";
  launcher.setAttribute("aria-label", "Open project chat");
  launcher.setAttribute("aria-expanded", "false");
  const panel = make("section", "assistant-widget");
  panel.hidden = true;
  panel.setAttribute("aria-label", "Project conversation");
  panel.innerHTML = '<div class="assistant-widget-head"><div><strong>Project chat</strong><span>Answers grounded in your files</span></div><button type="button" class="assistant-widget-close" aria-label="Close project chat">×</button></div><div class="assistant-widget-messages" aria-live="polite"></div><div class="assistant-widget-suggestions"><button type="button" data-question="What are our biggest risks?">Biggest risks?</button><button type="button" data-question="Which decisions are still pending?">Pending decisions?</button><button type="button" data-question="What is due next?">What is due next?</button></div><form class="assistant-widget-form"><label class="sr-only" for="assistantWidgetInput">Ask about this project</label><input id="assistantWidgetInput" maxlength="1000" placeholder="Ask about this project..." required><button type="submit">Send</button></form><p class="assistant-widget-status" aria-live="polite"></p>';
  document.body.append(panel, launcher);
  const messages = panel.querySelector(".assistant-widget-messages");
  const input = panel.querySelector("input");
  const status = panel.querySelector(".assistant-widget-status");

  function render() {
    messages.replaceChildren();
    const turns = readTurns();
    if (!turns.length) {
      messages.append(make("div", "assistant-widget-empty", "Ask about project scope, risks, blockers, or next steps."));
    }
    turns.forEach((turn) => {
      const row = make("article", "assistant-widget-turn");
      row.append(make("div", "chat-question", turn.question));
      const answer = make("div", "chat-answer");
      answer.append(make("p", "", turn.answer));
      (turn.citations || []).forEach((citation) => {
        const quote = make("div", "evidence-box");
        quote.append(make("span", "", `“${citation.evidence}”`), make("span", "evidence-source", `Source: ${citation.source}`));
        answer.append(quote);
      });
      row.append(answer);
      messages.append(row);
    });
    messages.scrollTop = messages.scrollHeight;
  }
  document.addEventListener("advisor:project-changed", () => {
    projectId = localStorage.getItem("advisor.projectId") || "demo";
    input.value = "";
    status.textContent = "";
    render();
  });
  function toggle(open) {
    panel.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    launcher.setAttribute("aria-label", open ? "Close project chat" : "Open project chat");
    if (open) { render(); input.focus(); }
  }
  launcher.addEventListener("click", () => toggle(panel.hidden));
  panel.querySelector(".assistant-widget-close").addEventListener("click", () => toggle(false));
  document.addEventListener("pointerdown", (event) => {
    if (!panel.hidden && !panel.contains(event.target) && !launcher.contains(event.target)) toggle(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) {
      toggle(false);
      launcher.focus();
    }
  });
  panel.querySelectorAll("[data-question]").forEach((button) => button.addEventListener("click", () => {
    input.value = button.dataset.question;
    input.focus();
  }));
  panel.querySelector("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question) return;
    const button = panel.querySelector('button[type="submit"]');
    const requestProject = projectId;
    const requestCacheKey = cacheKey();
    button.disabled = true;
    status.textContent = "Searching project files...";
    try {
      const turns = readTurns();
      const history = turns.flatMap((turn) => [
        { role: "user", content: turn.question }, { role: "assistant", content: turn.answer },
      ]).slice(-6);
      const response = await fetch(`/projects/${encodeURIComponent(requestProject)}/ask`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || `Request failed (HTTP ${response.status})`);
      turns.push({ question, answer: result.answer, citations: result.citations || [] });
      sessionStorage.setItem(requestCacheKey, JSON.stringify(turns));
      if (projectId !== requestProject) return;
      input.value = "";
      status.textContent = result.grounded ? "Answer grounded in cited files." : "No verified answer found.";
      render();
    } catch (error) { status.textContent = `Question failed: ${error.message}`; }
    finally { button.disabled = false; }
  });
  window.addEventListener("storage", (event) => {
    if (event.key === "advisor.projectId") {
      projectId = projectPattern.test(event.newValue || "") ? event.newValue : "demo";
      render();
    }
  });
})();
