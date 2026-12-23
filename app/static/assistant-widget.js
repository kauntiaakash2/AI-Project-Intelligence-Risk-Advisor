(() => {
  const projectId = "northstar";
  const cacheKey = () => `advisor.${projectId}.conversation`;
  const readTurns = () => {
    try {
      return JSON.parse(sessionStorage.getItem(cacheKey())) || [];
    } catch {
      return [];
    }
  };
  const writeTurns = (turns) => sessionStorage.setItem(cacheKey(), JSON.stringify(turns));
  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  };

  const launcher = make("button", "assistant-launcher");
  launcher.type = "button";
  launcher.setAttribute("aria-label", "Open project chat");
  launcher.setAttribute("aria-expanded", "false");
  launcher.setAttribute("aria-controls", "project-chat");
  launcher.innerHTML = '<span class="aura-orb" aria-hidden="true"></span>';
  const panel = make("section", "assistant-widget");
  panel.id = "project-chat";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Project conversation");
  panel.innerHTML = `
    <div class="assistant-widget-head">
      <span class="aura-avatar" aria-hidden="true"><span class="aura-orb"></span></span>
      <div><strong>Aura</strong><span>Project assistant · North Star</span></div>
      <button type="button" class="assistant-widget-close" aria-label="Close project chat">×</button>
    </div>
    <div class="assistant-widget-messages" role="log" aria-label="Messages"></div>
    <form class="assistant-widget-form">
      <label class="sr-only" for="assistantWidgetInput">Ask about this project</label>
      <input id="assistantWidgetInput" maxlength="1000" placeholder="Ask Aura a question…" required autocomplete="off">
      <canvas width="30" height="22" aria-hidden="true"></canvas>
      <button type="submit" aria-label="Send question">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>
      </button>
    </form>
    <p class="assistant-widget-status" role="status"></p>`;
  document.body.append(launcher, panel);
  const messages = panel.querySelector(".assistant-widget-messages");
  const input = panel.querySelector("input");
  const status = panel.querySelector(".assistant-widget-status");
  const send = panel.querySelector('button[type="submit"]');
  const welcome = make("div", "assistant-widget-empty");
  welcome.innerHTML = `<div class="aura-avatar" aria-hidden="true"><span class="aura-orb"></span></div>
    <strong>Hi, I’m Aura</strong>
    <p>Ask about your project and I’ll look for answers in your files.</p>
    <div class="assistant-widget-suggestions"></div>`;
  const suggestions = welcome.querySelector(".assistant-widget-suggestions");
  for (const question of [
    "What are our biggest risks?",
    "Which decisions are still pending?",
    "What is due next?",
  ]) {
    const chip = make("button", "", question);
    chip.type = "button";
    chip.dataset.question = question;
    chip.addEventListener("click", () => {
      input.value = question;
      syncOrbs();
      input.focus();
    });
    suggestions.append(chip);
  }

  let pending = "";
  function render() {
    const turns = readTurns();
    messages.replaceChildren();
    if (!turns.length && !pending) messages.append(welcome);
    for (const turn of turns) {
      const row = make("article", "assistant-widget-turn");
      const answer = make("div", "chat-answer");
      answer.append(make("p", "", turn.answer));
      for (const citation of turn.citations || []) {
        const quote = make("div", "evidence-box");
        quote.append(
          make("span", "", `“${citation.evidence}”`),
          make("span", "evidence-source", `Source: ${citation.source}`),
        );
        answer.append(quote);
      }
      row.append(make("div", "chat-question", turn.question), answer);
      messages.append(row);
    }
    if (pending) {
      const typing = make("div", "aura-typing");
      typing.setAttribute("aria-hidden", "true");
      typing.innerHTML = "<i></i><i></i><i></i>";
      messages.append(make("div", "chat-question", pending), typing);
    }
    syncOrbs();
    messages.scrollTop = turns.length || pending ? messages.scrollHeight : 0;
  }
  function toggle(open) {
    panel.hidden = !open;
    launcher.setAttribute("aria-expanded", String(open));
    launcher.setAttribute("aria-label", open ? "Close project chat" : "Open project chat");
    if (open) {
      launcher.style.translate = "";
      render();
      input.focus({ preventScroll: true });
    }
    syncOrbs();
  }
  launcher.addEventListener("click", () => toggle(panel.hidden));
  function close() {
    toggle(false);
    launcher.focus({ preventScroll: true });
  }
  panel.querySelector(".assistant-widget-close").addEventListener("click", close);
  document.addEventListener("pointerdown", (event) => {
    if (!panel.hidden && !panel.contains(event.target) && !launcher.contains(event.target)) toggle(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) close();
  });
  panel.querySelector("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question || pending) return;
    pending = question;
    input.value = "";
    input.readOnly = send.disabled = true;
    status.textContent = "Searching project files…";
    render();
    try {
      const turns = readTurns();
      const history = turns
        .flatMap((turn) => [
          { role: "user", content: turn.question },
          { role: "assistant", content: turn.answer },
        ])
        .slice(-6);
      const response = await fetch(`/projects/${encodeURIComponent(projectId)}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || `Request failed (HTTP ${response.status})`);
      turns.push({ question, answer: result.answer, citations: result.citations || [] });
      writeTurns(turns);
      const dropped = result.dropped_claims || 0;
      status.textContent = !result.grounded ? "No verified answer found."
        : dropped ? `Answer grounded in cited files. ${dropped} unsupported statement${dropped === 1 ? " was" : "s were"} removed.`
          : "Answer grounded in cited files.";
    } catch (error) {
      input.value = question;
      status.textContent = `Question failed: ${error.message}`;
    } finally {
      pending = "";
      input.readOnly = send.disabled = false;
      render();
    }
  });

  // The orbs move as if listening while a question is being typed or answered.
  let orbs = [];
  let listening = false;
  function syncOrbs() {
    const next = Boolean(pending || (!panel.hidden && input.value));
    if (next === listening) return;
    listening = next;
    orbs.forEach((show) => show(listening));
  }
  input.addEventListener("input", syncOrbs);
  const orbScript = make("script");
  orbScript.src = "/assets/assistant-orb.js";
  orbScript.addEventListener("load", () => {
    orbs = [launcher, panel, welcome].map((part) => window.mountAssistantOrb(part.querySelector(".aura-orb")));
    listening = false;
    syncOrbs();
  });
  document.head.append(orbScript);

  // Move the launcher towards the pointer and animate the typing waveform.
  function animateAura() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    function setup(c, w, h) {
      if (!c) return null;
      c.width = w * dpr;
      c.height = h * dpr;
      const ctx = c.getContext("2d");
      if (!ctx) return null;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { ctx, w, h };
    }
    const wave = setup(panel.querySelector(".assistant-widget-form canvas"), 30, 22);
    let waveAmp = 0.28;
    function roundRect(ctx, x, y, w, h, r) {
      r = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
    function drawWave(t) {
      if (!wave) return;
      const { ctx, w, h } = wave;
      ctx.clearRect(0, 0, w, h);
      waveAmp += ((pending || input.value ? 1 : 0.3) - waveAmp) * 0.08;
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, "#83bfff");
      grad.addColorStop(0.5, "#b195ff");
      grad.addColorStop(1, "#75e1ff");
      ctx.fillStyle = grad;
      const step = 4;
      const bw = 2.4;
      for (let x = 1; x + bw < w; x += step) {
        const i = x / step;
        const n = Math.sin(t * 6 + i * 0.7) * 0.5 + 0.5;
        const n2 = Math.sin(t * 3.3 + i * 1.1) * 0.5 + 0.5;
        const amp = 0.16 + (n * 0.5 + n2 * 0.4) * waveAmp;
        const bh = Math.max(2, amp * h);
        roundRect(ctx, x, (h - bh) / 2, bw, bh, 1.2);
        ctx.fill();
      }
    }
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let last = 0;
    function tick(now) {
      if (now - last >= 1000 / 30) {
        last = now;
        if (!panel.hidden) drawWave(now / 1000);
      }
      frame = requestAnimationFrame(tick);
    }
    function follow(event) {
      if (!panel.hidden || event.pointerType !== "mouse") return;
      const rect = launcher.getBoundingClientRect();
      const dx = event.clientX - rect.left - rect.width / 2;
      const dy = event.clientY - rect.top - rect.height / 2;
      const pull = Math.max(0, 1 - Math.hypot(dx, dy) / 150) * 0.26;
      launcher.style.translate = pull ? `${dx * pull}px ${dy * pull}px` : "";
    }
    function stop() {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", follow);
      launcher.style.translate = "";
    }
    function sync() {
      stop();
      if (document.hidden) return;
      if (reduced.matches) {
        drawWave(0);
        return;
      }
      document.addEventListener("pointermove", follow, { passive: true });
      frame = requestAnimationFrame(tick);
    }
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", sync);
    sync();
  }
  animateAura();
})();
