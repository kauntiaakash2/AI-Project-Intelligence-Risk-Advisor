import { createRoot } from "react-dom/client";
import Strands from "./Strands";

// Draws the chat orb in a host element and returns a function that switches its listening motion.
window.mountAssistantOrb = (host) => {
  const root = createRoot(host);
  const show = (listening) => root.render(<Strands listening={listening} />);
  show(false);
  return show;
};
