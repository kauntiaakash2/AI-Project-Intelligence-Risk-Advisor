"use strict";

const site = (() => {
  const repo =
    "https://github.com/kauntiaakash2/AI-Project-Intelligence-Risk-Advisor";
  const portfolio = "https://kauntiaakash2.tech/";
  const brand =
    '<a class="wordmark" href="/"><i aria-hidden="true"></i>project intelligence.</a>';
  const links =
    '<a href="/about.html">About</a><a href="/guides.html">Guides</a><a href="/setup.html">Setup</a>';
  const tools = ["Dashboard", "Workspace", "Agents", "Generate", "Health"]
    .map(
      (label) =>
        `<a href="/${label === "Generate" ? "documentation" : label.toLowerCase()}.html">${label}</a>`,
    )
    .join("");

  function renderFooter(footer) {
    footer.classList.add("site-footer");
    footer.innerHTML = `<div>${brand}<p>AI Project Intelligence &amp; Risk Advisor</p>
      <div class="social">
        <a href="${repo}">GitHub ↗</a>
        <a href="${portfolio}">Portfolio ↗</a>
        <a href="https://www.linkedin.com/in/kauntiakash2/">LinkedIn ↗</a>
      </div>
    </div>
    <nav aria-label="Information">Explore${links}<a href="/#faq">FAQ</a></nav>
    <nav aria-label="Project tools">App${tools}</nav>
    <div class="footer-base"><span>© Akash Agarwal</span><a href="/policies.html">Data &amp; usage</a></div>`;
  }

  return { brand, links, repo, renderFooter };
})();

// The portal imports this module after it has rendered the page shell.
const portalFooter = document.querySelector("#portalRoot footer");
if (portalFooter) site.renderFooter(portalFooter);
