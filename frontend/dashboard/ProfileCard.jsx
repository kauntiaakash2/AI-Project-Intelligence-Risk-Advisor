import { memo, useEffect, useRef } from "react";
import "./ProfileCard.css";

function ProfileCard({
  name,
  title,
  avatarUrl,
  profileUrl,
  children,
  enableTilt = true,
  tiltStrength = 12,
  parallax = 8,
  intro = true,
}) {
  const rootRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const x = { p: 0, v: 0, target: 0 };
    const y = { p: 0, v: 0, target: 0 };
    const light = { p: 0, target: 0 };
    let raf = 0,
      last = 0,
      slowUntil = 0;
    const write = () => {
      const angle = enableTilt ? tiltStrength : 0;
      const set = (key, value, unit = "") => root.style.setProperty("--pc-" + key, value.toFixed(4) + unit);
      set("pointer-x", (x.p + 1) * 50, "%");
      set("pointer-y", (y.p + 1) * 50, "%");
      set("rotate-x", y.p * angle, "deg");
      set("rotate-y", -x.p * angle, "deg");
      set("shift-x", x.p * parallax, "px");
      set("shift-y", y.p * parallax, "px");
      set("active", light.p);
    };

    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const slow = now < slowUntil;
      const steps = Math.max(1, Math.ceil(dt * 120));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        for (const axis of [x, y]) {
          axis.v += ((slow ? 24 : 120) * (axis.target - axis.p) - (slow ? 9 : 16) * axis.v) * h;
          axis.p += axis.v * h;
        }
      }
      const tau = light.target > light.p ? 0.18 : slow ? 0.9 : 0.45;
      light.p += (light.target - light.p) * (1 - Math.exp(-dt / tau));
      if (
        [x, y].some((axis) => Math.abs(axis.target - axis.p) + Math.abs(axis.v) > 0.0005) ||
        Math.abs(light.target - light.p) > 0.002
      ) {
        raf = requestAnimationFrame(frame);
      } else {
        x.p = x.target;
        y.p = y.target;
        light.p = light.target;
        raf = 0;
      }
      write();
    };
    const wake = () => {
      if (raf || reduced.matches) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const aim = (event) => {
      if (reduced.matches) return;
      const rect = root.getBoundingClientRect();
      const normalize = (n) => Math.max(-1, Math.min(1, n * 2 - 1));
      x.target = normalize((event.clientX - rect.left) / rect.width);
      y.target = normalize((event.clientY - rect.top) / rect.height);
      light.target = 1;
      slowUntil = 0;
      wake();
    };
    const release = () => {
      x.target = y.target = light.target = slowUntil = 0;
      wake();
    };
    const reset = () => {
      cancelAnimationFrame(raf);
      raf = x.v = y.v = x.p = y.p = light.p = 0;
      release();
      write();
    };
    const events = new AbortController();
    const options = { signal: events.signal };
    root.addEventListener("pointermove", aim, options);
    root.addEventListener("pointerdown", aim, options);
    root.addEventListener("pointerleave", release, options);
    root.addEventListener("pointercancel", release, options);
    root.addEventListener(
      "pointerup",
      (e) => {
        if (e.pointerType !== "mouse") release();
      },
      options,
    );
    reduced.addEventListener("change", reset, options);

    // Wait for the developer section to reach the viewport before playing the intro.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        if (!intro || reduced.matches || light.target) return;
        x.p = 0.62;
        y.p = -0.55;
        light.p = 1;
        slowUntil = performance.now() + 1400;
        wake();
      },
      { threshold: 0.25 },
    );
    observer.observe(root);
    return () => {
      cancelAnimationFrame(raf);
      events.abort();
      observer.disconnect();
    };
  }, [enableTilt, tiltStrength, parallax, intro]);

  return (
    <div ref={rootRef} className="profile-card">
      <a className="portrait" href={profileUrl}>
        <div className="portrait-photo">
          <img src={avatarUrl} alt={name} loading="lazy" draggable="false" />
        </div>
        <h3>
          {name} <span aria-hidden="true">↗</span>
        </h3>
        <small>{title}</small>
        <p>{children}</p>
      </a>
    </div>
  );
}
export default memo(ProfileCard);
