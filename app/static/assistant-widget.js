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
  launcher.innerHTML = '<canvas width="74" height="74" aria-hidden="true"></canvas>';
  const panel = make("section", "assistant-widget");
  panel.id = "project-chat";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Project conversation");
  panel.innerHTML = `
    <div class="assistant-widget-head">
      <span class="aura-avatar" aria-hidden="true"></span>
      <div><strong>Aura</strong><span>Project assistant · North Star</span></div>
      <button type="button" class="assistant-widget-close" aria-label="Close project chat">×</button>
    </div>
    <div class="assistant-widget-messages" role="log" aria-label="Messages"></div>
    <form class="assistant-widget-form">
      <label class="sr-only" for="assistantWidgetInput">Ask about this project</label>
      <input id="assistantWidgetInput" maxlength="1000" placeholder="Ask Aura a question…" required autocomplete="off">
      <canvas width="30" height="22" aria-hidden="true"></canvas>
      <button type="submit" aria-label="Ask model">Ask model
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
  welcome.innerHTML = `<div class="aura-avatar" aria-hidden="true"></div>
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
      input.focus();
    });
    suggestions.append(chip);
  }

  window.renderAssistantAnswer = (turn) => {
    const answer = make("div", "chat-answer");
    answer.append(make("p", "", turn.answer));
    if (turn.answer_confidence) {
      answer.append(make("p", "answer-confidence", "Answer confidence: " + turn.answer_confidence));
    }
    const facts = turn.facts;
    if (facts?.statuses) {
      const block = make("section", "assistant-facts");
      block.append(make("strong", "", "Facts computed from task lists"));
      for (const [label, count] of [["Overdue", facts.overdue], ["Unowned", facts.unowned],
        ...Object.entries(facts.statuses)]) {
        if (Number.isInteger(count)) block.append(make("div", "", label + ": " + count));
      }
      answer.append(block);
    }
    if (turn.conflict) answer.append(make("strong", "", "Conflicting facts"));
    const sources = make("div", turn.conflict ? "assistant-conflict" : "");
    for (const citation of turn.citations || []) {
      const quote = make("div", "evidence-box");
      quote.append(make("span", "", citation.evidence || "No quote returned"),
        make("span", "evidence-source", "Source: " + (citation.source || "unknown")));
      sources.append(quote);
    }
    if (sources.childElementCount) answer.append(sources);
    return answer;
  };

  let pending = "";
  function render() {
    const turns = readTurns();
    messages.replaceChildren();
    if (!turns.length && !pending) messages.append(welcome);
    for (const turn of turns) {
      const row = make("article", "assistant-widget-turn");
      const answer = window.renderAssistantAnswer(turn);
      row.append(make("div", "chat-question", turn.question), answer);
      messages.append(row);
    }
    if (pending) {
      const typing = make("div", "aura-typing");
      typing.setAttribute("aria-hidden", "true");
      typing.innerHTML = "<i></i><i></i><i></i>";
      messages.append(make("div", "chat-question", pending), typing);
    }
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
      turns.push({ question, answer: result.answer, citations: result.citations || [],
        answer_confidence: result.answer_confidence, facts: result.facts, conflict: result.conflict });
      writeTurns(turns);
      status.textContent = result.grounded ? "Answer grounded in cited files." : "No verified answer found.";
    } catch (error) {
      input.value = question;
      status.textContent = `Question failed: ${error.message}`;
    } finally {
      pending = "";
      input.readOnly = send.disabled = false;
      render();
    }
  });

  // Aura's orb and waveform share a single animation clock.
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
    const orb = setup(launcher.querySelector("canvas"), 74, 74);
    const wave = setup(panel.querySelector("canvas"), 30, 22);
    const blobs = [
      { c: [60, 105, 255], sx: 0.7, sy: 0.9, rx: 0.2, ry: 0.22, p: 0, p2: 1.2 },
      {
        c: [160, 92, 255],
        sx: -0.6,
        sy: 0.7,
        rx: 0.24,
        ry: 0.18,
        p: 2.1,
        p2: 0.4,
      },
      {
        c: [77, 124, 255],
        sx: 0.9,
        sy: -0.8,
        rx: 0.18,
        ry: 0.24,
        p: 4,
        p2: 2.7,
      },
      {
        c: [52, 168, 255],
        sx: -0.8,
        sy: -0.6,
        rx: 0.22,
        ry: 0.2,
        p: 1.1,
        p2: 3.9,
      },
      {
        c: [45, 75, 225],
        sx: 0.5,
        sy: 0.6,
        rx: 0.16,
        ry: 0.16,
        p: 3.3,
        p2: 5.1,
      },
    ];
    const parts = [];
    for (let i = 0; i < 12; i++) {
      parts.push({
        r: 0.12 + (i % 5) * 0.06,
        s: 0.5 + (i % 4) * 0.45 * (i % 2 ? 1 : -1),
        p: i * 0.9,
        sz: 0.7 + (i % 3) * 0.5,
        a: 0.35 + (i % 4) * 0.14,
      });
    }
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
    function drawOrb(t) {
      if (!orb) return;
      const { ctx, w, h } = orb;
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#07060f";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      const R = w * 0.6;
      for (const b of blobs) {
        const x = w / 2 + Math.cos(t * b.sx + b.p) * w * b.rx;
        const y = h / 2 + Math.sin(t * b.sy + b.p2) * h * b.ry;
        const g = ctx.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, `rgba(${b.c[0]},${b.c[1]},${b.c[2]},0.95)`);
        g.addColorStop(0.5, `rgba(${b.c[0]},${b.c[1]},${b.c[2]},0.25)`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      for (const p of parts) {
        const a = t * p.s + p.p;
        const rad = w * p.r;
        const x = w / 2 + Math.cos(a) * rad;
        const y = h / 2 + Math.sin(a * 1.1) * rad;
        ctx.beginPath();
        ctx.arc(x, y, p.sz, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${p.a})`;
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
      const sg = ctx.createRadialGradient(w * 0.35, h * 0.3, 0, w * 0.35, h * 0.3, w * 0.55);
      sg.addColorStop(0, "rgba(255,255,255,0.4)");
      sg.addColorStop(0.4, "rgba(255,255,255,0.05)");
      sg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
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
        drawOrb(now / 1000);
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
        drawOrb(0);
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
