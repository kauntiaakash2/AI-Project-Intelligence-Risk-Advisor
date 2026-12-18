import Lenis from "lenis";

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const viewer = document.querySelector(".viewer");
let scroll;

function syncViewer() {
  if (viewer.open) scroll?.stop();
  else scroll?.start();
}

function syncScrolling() {
  scroll?.destroy();
  scroll = undefined;
  if (reduced.matches) return;

  scroll = new Lenis({
    autoRaf: true,
    lerp: 0.125,
    syncTouch: false,
    prevent: (node) => node.matches?.(".assistant-widget, .viewer, pre"),
  });
  if (viewer.open) scroll.stop();
}

new MutationObserver(syncViewer).observe(viewer, { attributes: true, attributeFilter: ["open"] });
reduced.addEventListener("change", syncScrolling);
syncScrolling();
