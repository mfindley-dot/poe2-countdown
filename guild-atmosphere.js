/**
 * GLG GUILD HALL — SPATIAL ATMOSPHERE, PARALLAX, SPECULAR FOIL & SVG ICON REGISTRY (V6.0)
 * Hardware-accelerated subtle motion, pointer-tracked antique-brass rim sheen,
 * staggered scroll reveals, and minimalist inline SVG iconography.
 */
(function (global) {
  "use strict";

  const ICON_PATHS = {
    cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    door: '<path d="M5 21h14"/><path d="M7 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16"/><circle cx="14" cy="12" r="1"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    vault: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M12 9v-2M12 17v-2M9 12H7M17 12h-2"/>',
    sword: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/>',
    crown: '<path d="M3 18h18l-2-10-4.5 4L12 5l-2.5 7L5 8l-2 10z"/>',
    flame: '<path d="M12 2c.5 3.5-2.5 5.5-2.5 8.5a3.5 3.5 0 0 0 7 0c0-1.8-.8-3.4-1.8-4.7C16.8 7.5 18 10 18 13a6 6 0 1 1-12 0c0-4 2.5-7 6-11z"/>',
    wind: '<path d="M9.59 4.59A2 2 0 1 1 11 8H2"/><path d="M12.59 19.41A2 2 0 1 0 14 16H2"/><path d="M17.73 7.73A2.5 2.5 0 1 1 19.5 12H2"/>',
    scroll: '<path d="M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v3h4"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/>',
    quill: '<path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z"/><line x1="16" y1="8" x2="2" y2="22"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>',
    sparkles: '<path d="m12 3-1.9 5.8L4.3 10.7l5.8 1.9L12 18.4l1.9-5.8 5.8-1.9-5.8-1.9z"/>',
    compass: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
    skull: '<circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><path d="M8 20v2h8v-2"/><path d="m12.5 17-.5-1-.5 1h1z"/><path d="M16 20a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'
  };

  function svg(name, className) {
    const d = ICON_PATHS[name] || ICON_PATHS.sparkles;
    const cls = className ? `ui-svg-icon ${className}` : "ui-svg-icon";
    return `<svg class="${cls}" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  }

  global.GuildIcons = { svg, paths: ICON_PATHS };

  function isGamePlaying() {
    try {
      const dbg = global.GLG_GAME_DEBUG;
      if (dbg && typeof dbg.getState === "function") {
        const st = dbg.getState();
        return st && st.state === "PLAY";
      }
    } catch (_) {}
    return false;
  }

  function initSpecularCards() {
    const selector = ".gothic-surface, .vault-stash-wrapper, .door-sign-plaque, .admin-card, .countdown-main-card, .bottom-panel, .stash-tab-container";
    let activeCard = null;
    let rafPending = false;
    let lastClientX = 0;
    let lastClientY = 0;

    function flush() {
      rafPending = false;
      if (!activeCard) return;
      const rect = activeCard.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const x = ((lastClientX - rect.left) / rect.width) * 100;
      const y = ((lastClientY - rect.top) / rect.height) * 100;
      activeCard.style.setProperty("--mx", `${x.toFixed(1)}%`);
      activeCard.style.setProperty("--my", `${y.toFixed(1)}%`);
    }

    document.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const card = e.target && e.target.closest ? e.target.closest(selector) : null;
      if (card !== activeCard) {
        if (activeCard) activeCard.classList.remove("is-hovered-surface");
        activeCard = card;
        if (activeCard) activeCard.classList.add("is-hovered-surface");
      }
      if (!activeCard) return;
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      if (!rafPending) {
        rafPending = true;
        requestAnimationFrame(flush);
      }
    }, { passive: true });
  }

  function initScrollReveals() {
    const targets = document.querySelectorAll(".reveal-up, .vault-stash-wrapper, .admin-card, .door-sign-plaque");
    if (!targets.length) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      targets.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    if (!("IntersectionObserver" in window)) {
      targets.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.06, rootMargin: "0px 0px -24px 0px" }
    );
    targets.forEach((el) => {
      el.classList.add("reveal-up");
      obs.observe(el);
    });
  }

  function initSubtleParallax() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const layers = document.querySelectorAll(".parallax-backdrop, #backgroundOverlayWrapper");
    if (!layers.length) return;

    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let ticking = false;

    function step() {
      if (document.hidden || isGamePlaying()) {
        ticking = false;
        return;
      }
      curX += (targetX - curX) * 0.07;
      curY += (targetY - curY) * 0.07;
      const scrollShift = Math.min(36, (window.scrollY || 0) * 0.045);

      layers.forEach((el) => {
        el.style.transform = `translate3d(${curX.toFixed(2)}px, ${(curY - scrollShift).toFixed(2)}px, 0) scale(1.045)`;
      });

      if (Math.abs(targetX - curX) > 0.05 || Math.abs(targetY - curY) > 0.05) {
        requestAnimationFrame(step);
      } else {
        ticking = false;
      }
    }

    function kick() {
      if (!ticking && !document.hidden && !isGamePlaying()) {
        ticking = true;
        requestAnimationFrame(step);
      }
    }

    document.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) - 0.5;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) - 0.5;
      targetX = -nx * 14;
      targetY = -ny * 10;
      kick();
    }, { passive: true });

    window.addEventListener("scroll", kick, { passive: true });
  }

  function initAmbientEmbers() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (document.getElementById("ambientSanctumCanvas")) return;

    const c = document.createElement("canvas");
    c.id = "ambientSanctumCanvas";
    c.setAttribute("aria-hidden", "true");
    c.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;opacity:0.55;";
    document.body.prepend(c);

    const ctx = c.getContext("2d");
    let w = (c.width = window.innerWidth);
    let h = (c.height = window.innerHeight);

    window.addEventListener("resize", () => {
      w = c.width = window.innerWidth;
      h = c.height = window.innerHeight;
    }, { passive: true });

    const motes = Array.from({ length: 22 }, (_, i) => ({
      x: ((i * 173) % 100) / 100 * w,
      y: ((i * 97) % 100) / 100 * h,
      r: 1.1 + (i % 3) * 0.65,
      vy: -(0.14 + (i % 4) * 0.07),
      vx: ((i % 5) - 2) * 0.06,
      phase: i * 0.7
    }));

    let lastTs = 0;
    function frame(ts) {
      requestAnimationFrame(frame);
      if (document.hidden || isGamePlaying()) return;
      if (ts - lastTs < 32) return; // ~30fps subtle ambient motes for low power draw
      lastTs = ts;

      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.x += m.vx + Math.sin(ts * 0.0008 + m.phase) * 0.12;
        m.y += m.vy;
        if (m.y < -8) {
          m.y = h + 8;
          m.x = Math.random() * w;
        }
        if (m.x < -8) m.x = w + 8;
        if (m.x > w + 8) m.x = -8;

        const alpha = 0.22 + Math.sin(ts * 0.0018 + m.phase) * 0.14;
        ctx.fillStyle = `rgba(218, 178, 92, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    requestAnimationFrame(frame);
  }

  function hydrateIcons() {
    document.querySelectorAll("[data-guild-icon]").forEach((el) => {
      const name = el.getAttribute("data-guild-icon");
      if (name && ICON_PATHS[name]) {
        el.innerHTML = svg(name);
      }
    });
  }

  function boot() {
    hydrateIcons();
    initSpecularCards();
    initScrollReveals();
    initSubtleParallax();
    initAmbientEmbers();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
