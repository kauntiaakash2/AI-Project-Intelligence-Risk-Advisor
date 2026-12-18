"use strict";

const { brand, links, repo } = site;
const byId = (id) => document.getElementById(id);
const fill = (id, html) => {
  if (byId(id)) byId(id).innerHTML = html;
};

fill(
  "masthead",
  `${brand}
  <nav aria-label="Main" id="site-links">
    <a href="/dashboard.html">Dashboard</a>${links}
  </nav>
  <a class="action" href="${repo}">View on GitHub ↗</a>
  <button id="menu" aria-label="Toggle navigation" aria-controls="site-links" aria-expanded="false"></button>`,
);
byId("site-links").insertAdjacentHTML(
  "beforeend",
  `<a class="mobile-repo" href="${repo}">View on GitHub ↗</a>`,
);
const menu = byId("menu");
const toggleMenu = (open) => {
  menu.setAttribute("aria-expanded", open);
  byId("masthead").classList.toggle("open", open);
};
menu.onclick = () => toggleMenu(menu.getAttribute("aria-expanded") !== "true");
document.addEventListener("click", (e) => {
  if (!e.target.closest("#masthead")) toggleMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    toggleMenu(false);
    menu.focus();
  }
});

fill(
  "numbers",
  `<div><small>Inside the project</small>
  <h2>From the first proposal to the latest meeting notes, <span>keep the evidence close to every decision.</span></h2>
  <a class="action" href="/guides.html">Read the guides</a></div>
  <div>${[
    ["5", "File formats", "Index PDFs, Word documents, spreadsheets in CSV format, plain text and Markdown."],
    ["3", "Health dimensions", "Check scope clarity, timeline risks and unresolved blockers."],
    ["2", "Model providers", "Choose Groq or Gemini in Workspace and configure the model for your review."],
  ]
    .map(([n, h, p]) => `<article><b>${n}</b><h3>${h}</h3><p>${p}</p></article>`)
    .join("")}</div>`,
);
fill(
  "faq",
  `<div><small>FAQ</small><h2>Frequently<br>asked questions</h2></div><div>${[
    [
      "Where do I start?",
      'Open <a href="/workspace.html">Workspace</a> and add a proposal or meeting notes. Use your own API key to run the agents.',
    ],
    [
      "Can I try the app online?",
      "There’s no hosted demo yet. The screenshots show sample data. Follow the setup guide to run the app locally.",
    ],
    [
      "What does verified mean?",
      "The app found the quoted evidence in the retrieved text. Check the quote in context before relying on the interpretation.",
    ],
    [
      "How is project health calculated?",
      'The general score averages scope, timeline and blocker scores. See the <a href="/guides.html?topic=health">scoring guide</a> for the breakdown.',
    ],
    [
      "Where do my files go?",
      'The app indexes documents on the machine running the server. It sends relevant text to your configured AI provider for analysis. Read the <a href="/policies.html">data notes</a>.',
    ],
  ]
    .map(([q, a]) => `<details name="questions"><summary>${q}</summary><p>${a}</p></details>`)
    .join("")}</div>`,
);
fill(
  "start",
  `<h2>What could delay<br>your next milestone?</h2><p>Start with a project plan and the latest team update.</p><a class="action" href="/workspace.html">Open workspace</a>`,
);
site.renderFooter(document.querySelector(".site footer"));

fill(
  "about",
  `<small>About the project</small><h1>What changed since<br>the last review?</h1>
  <p>A change in one meeting can affect the whole release. Project Intelligence searches your team’s documents for the commitments, risks and decisions that explain why.</p>
  <a class="action" href="${repo}/blob/main/docs/ARCHITECTURE.md">Read the architecture ↗</a>
  <h2>Under the hood</h2>
  <div class="tiles">${[
    ["FastAPI", "Handles uploads, analysis requests and the saved dashboard."],
    ["ChromaDB", "Finds passages related to each question in the project index."],
    ["Groq & Gemini", "Turn retrieved passages into structured findings with source quotes."],
  ]
    .map(
      ([h, p], i) =>
        `<article><img src="/assets/site/${10 + i}.svg" alt=""><h3>${h}</h3><p>${p}</p></article>`,
    )
    .join("")}</div>
  <h2>Questions to try</h2><div class="examples">${["Which milestones depend on approval?", "What changed in the latest update?", "Which actions still need an owner?", "What could delay the pilot?"].map((q) => `<blockquote>“${q}”</blockquote>`).join("")}</div>`,
);

fill(
  "setup",
  `<small>Local setup</small><h1>Run Project Intelligence<br>on your machine</h1>
  <p>Use Python 3.10 or newer. The first run downloads the embedding model.<br><strong>Use your own API key.</strong></p>
  <div class="reading"><h2>Start the server</h2><p>Run these commands in a macOS or Linux terminal. For Windows instructions, see the <a href="${repo}#quick-start">README</a>.</p>
  <pre>git clone ${repo}.git
cd AI-Project-Intelligence-Risk-Advisor
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload</pre>
  <p>Open <a href="http://127.0.0.1:8000/workspace.html">your local workspace</a> and upload the four sample documents in sample_docs. Leave out ground_truth.json, which is the answer key.</p></div>`,
);
fill(
  "policies",
  `<h1>Data &amp; usage</h1><div class="reading">
  <h2>Project files</h2><p>Uploaded files, the search index and saved results live on the server running this app. Use files you have permission to process and restrict access to your server.</p>
  <h2>Model requests</h2><p>Agents and chat send retrieved passages and prompts to the selected provider. Check the provider’s data terms before using sensitive documents. Keep API keys out of source control.</p>
  <h2>Chat and analysis</h2><p>Chat history uses browser session storage. Always review the original documents before acting on generated findings or health scores.</p>
  <h2>Project license</h2><p>See the project’s <a href="${repo}/blob/main/LICENSE">MIT license</a>.</p></div>`,
);
fill("404", '<small>404</small><h1>Page not found</h1><a class="action" href="/">Back to home</a>');

const guides = {
  workspace: [
    "Build a searchable workspace",
    "Start with a plan and a recent update. Add a task list if you want to check who owns each action.",
    "Index the files",
    "Drop PDF, DOCX, Markdown, CSV or TXT files into Workspace. Wait for the files to appear in the index. Select a provider in Model settings and save your key.",
    "Check retrieval",
    "Open project chat and ask about a specific milestone. Compare the source quote with your document before moving on.",
  ],
  agents: [
    "Review scope, risks and blockers",
    "Start with the promised deliverables, then look for anything that could change the timeline.",
    "Run a review",
    "Select Run all three agents or run one agent for a narrower question. Wait until its status reads Complete and open a finding to check its evidence.",
    "Turn findings into drafts",
    "Open Generate to prepare user stories, a risk register or action items. Check each draft before downloading it as Markdown.",
  ],
  health: [
    "Read the health score",
    "The general score averages three dimensions. Without verified scope evidence, there’s no score yet.",
    "Scope and timeline",
    "Goals, milestones, deliverables and responsibilities each earn 25 points when verified. Timeline starts at 100 and loses 30, 15 or 5 points for each verified high, medium or low risk.",
    "Blockers and decisions",
    "Each verified blocker costs 25 points and each pending decision costs 10, starting from 100. Scores stop at zero. An industry profile changes the weights. Treat the result as a review aid.",
  ],
  dashboard: [
    "Plan the next review",
    "The dashboard brings together the saved findings and health scores for your project.",
    "Refresh the evidence",
    "After adding updates, select Update insights. Compare the scope, timeline and blocker scores to find the weakest dimension.",
    "Set the agenda",
    "Review the highest risks and open work together. Check the sources and confirm an owner and due date for each action before the meeting ends.",
  ],
};
if (byId("guides")) {
  const topic = new URLSearchParams(location.search).get("topic");
  const selected = Object.hasOwn(guides, topic) && guides[topic];
  if (selected) document.title = selected[0] + " · Project Intelligence";
  fill(
    "guides",
    selected
      ? `<a href="/guides.html">← All guides</a><h1>${selected[0]}</h1><p>${selected[1]}</p>
    <button class="shot" data-shot="${topic}"><img src="/assets/site/${topic}.png" alt="Enlarge sample ${topic} screen"></button>
    <div class="reading"><h2>${selected[2]}</h2><p>${selected[3]}</p><h2>${selected[4]}</h2><p>${selected[5]}</p><a class="action" href="/${topic}.html">Open ${topic}</a></div>`
      : `<small>Project Intelligence</small><h1>Project guides</h1><div class="pairs">${Object.entries(guides)
          .map(
            ([id, [title, intro]]) =>
              `<a href="?topic=${id}"><div><img src="/assets/site/${id}.png" alt=""></div><small>${id}</small><h3>${title} ↗</h3><p>${intro}</p></a>`,
          )
          .join("")}</div>`,
  );
}

const choices = document.querySelectorAll(".choices button");
const screens = [
  [
    "workspace",
    "Bring plans, meeting notes and task lists into one searchable workspace.",
    "Index up to 20 MB per file across five formats.",
  ],
  [
    "agents",
    "Run a full project review or investigate one issue at a time.",
    "Trace scope, risks and blockers back to your files.",
  ],
  [
    "health",
    "See which findings lowered your score and how your industry profile affects it.",
    "Compare the three dimensions with your targets.",
  ],
];
choices.forEach(
  (choice, i) =>
    (choice.onclick = () => {
      choices.forEach((button) => button.setAttribute("aria-pressed", button === choice));
      const [page, copy, caption] = screens[i];
      byId("explain").textContent = copy;
      byId("caption").textContent = caption;
      byId("destination").href = page + ".html";
      byId("destination").textContent = "Open " + page;
      const shot = document.querySelector(".film .shot");
      shot.dataset.shot = page;
      shot.firstElementChild.src = "/assets/site/" + page + ".png";
      shot.firstElementChild.alt = "Enlarge " + page + " preview";
      if (!reduced.matches)
        shot.animate(
          [
            { opacity: 0, translate: "0 12px" },
            { opacity: 1, translate: "none" },
          ],
          { duration: 450 },
        );
    }),
);
const viewer = document.createElement("dialog");
viewer.className = "viewer";
viewer.innerHTML =
  '<form method="dialog"><strong id="preview-title"></strong><button aria-label="Close preview">×</button></form><div><img alt=""></div>';
viewer.setAttribute("aria-labelledby", "preview-title");
document.body.append(viewer);
viewer.onclick = (e) => {
  if (e.target === viewer) viewer.close();
};
document.querySelectorAll("[data-shot]").forEach(
  (button) =>
    (button.onclick = () => {
      const screen = button.dataset.shot;
      byId("preview-title").textContent = "Sample " + screen;
      viewer.querySelector("img").src = "/assets/site/" + screen + ".png";
      viewer.querySelector("img").alt = "Project Intelligence " + screen;
      viewer.showModal();
    }),
);

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const pitch = document.querySelector(".pitch");
const stage = document.querySelector(".stage");
const tablet = document.querySelector(".tablet");
const sky = document.querySelector(".sky");
const film = document.querySelector(".film video");
const story = document.querySelectorAll(".story p");
for (const p of story) {
  p.innerHTML = p.textContent.trim()
    .split(/\s+/)
    .map((word) => `<span>${word}</span>`)
    .join(" ");
}
const clamp = (n) => Math.max(0, Math.min(1, n));
function paintScroll() {
  if (!stage) return;
  if (reduced.matches) {
    pitch.inert = false;
    return;
  }
  const mobile = innerWidth <= 740;
  const height = stage.offsetHeight;
  const distance = Math.max(0, scrollY);
  const progress = clamp((distance / height - 0.1) / (mobile ? 0.96 : 0.64));
  const fade = mobile ? clamp(distance / (height * 0.25)) : clamp((distance / height - 0.22) / 0.26);
  const style = stage.parentElement.style;
  // On phones the tablet starts below the copy and rises into the report.
  const cover = mobile
    ? Math.max(2.1, (height * 0.72) / tablet.offsetHeight)
    : Math.max(2.4, (stage.clientWidth * 1.05) / tablet.offsetWidth, (height * 1.2) / tablet.offsetHeight);
  style.setProperty("--zoom", 1 + progress * (cover - 1));
  style.setProperty("--lift", progress * height * (mobile ? -0.25 : 0.1) + "px");
  style.setProperty("--fade", 1 - fade);
  style.setProperty("--report-fade", clamp((distance / height - 0.28) / 0.22));
  style.setProperty("--pitch-lift", -Math.min(distance, height * 0.74) * (mobile ? 0.3 : 0.08) + "px");
  style.setProperty("--sky-fade", 1 - clamp(distance / (height * 0.55)));
  pitch.inert = fade === 1;
  for (const p of story) {
    const t = clamp((innerHeight * 0.88 - p.getBoundingClientRect().top) / (innerHeight * 0.45));
    Array.from(p.children).forEach((span, i) => {
      span.style.opacity = 0.22 + 0.78 * clamp(t * (p.children.length + 3) - i);
    });
  }
}
let queued = false;
function update() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    paintScroll();
    queued = false;
  });
}
if (stage) {
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
  tablet.querySelector("img").addEventListener("load", update);
  update();
}
if (sky) {
  // A single star field behind the slowly moving shafts of light.
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 900;
  const ctx = canvas.getContext("2d");
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = "rgba(210,224,255," + Math.random() * 0.52 + ")";
    ctx.beginPath();
    ctx.arc(Math.random() * 1600, Math.random() * 900, Math.random() ** 3 * 1.3 + 0.25, 0, 2 * Math.PI);
    ctx.fill();
  }
  sky.append(canvas);
}
let filmVisible = false;
function syncMotion() {
  update();
  if (filmVisible && !reduced.matches) film.play().catch(() => {});
  else film?.pause();
}
reduced.addEventListener("change", syncMotion);
const reveal = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (target === film) {
      filmVisible = isIntersecting;
      syncMotion();
    } else if (isIntersecting) {
      target.classList.add("visible");
      reveal.unobserve(target);
    }
  }
});
if (film) reveal.observe(film);
document
  .querySelectorAll(
    ".wrap > h2,.display > *, .tour,.tiles > *,#numbers article,#faq details,.pairs > *,#start",
  )
  .forEach((el) => {
    el.classList.add("enter");
    reveal.observe(el);
  });
