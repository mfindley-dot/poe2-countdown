/**
 * PATH OF LOOTING 2 — AAA STANDALONE BOOT LOADER, TITLE MENU & CHARACTER SHOWCASE (V7.0)
 * Drives the animated astrolabe preloader, live 2.5D + Hades portrait character pedestal,
 * tactile menu navigation, and slide-out Guild Stash & Tavern drawer on play.html.
 */
(function (global) {
  "use strict";

  const CLASS_SHOWCASE = {
    Shadow: {
      spriteId: "hero_shadow",
      portrait: "assets/portraits/portrait_shadow.png",
      theme: "theme-shadow",
      role: "1.0 LAUNCH CLASS • ASSASSIN / TRAPPER",
      tagline: "Vanish into Darkness, leave a Spectral Shade to draw aggro, and detonate sequential Venom Traps on guaranteed Crits.",
      skills: [
        { key: "AUTO", label: "Viper Daggers & Close Slash" },
        { key: "E", label: "Shroud & Ambush Strike" },
        { key: "SPACE", label: "Shadow Step (+Caltrop)" }
      ]
    },
    Ranger: {
      spriteId: "hero_ranger",
      portrait: "assets/portraits/portrait_ranger.png",
      theme: "theme-ranger",
      role: "DEADEYE / PATHFINDER • RANGED KITER",
      tagline: "Unleash piercing Split Arrow volleys at high velocity, weaving between boss telegraphs with lethal mobility.",
      skills: [
        { key: "AUTO", label: "3-Arrow Split Volley" },
        { key: "E", label: "8-Arrow Spreadshot Fan" },
        { key: "SPACE", label: "Evasive Dodge Roll" }
      ]
    },
    Witch: {
      spriteId: "hero_witch",
      portrait: "assets/portraits/portrait_witch.png",
      theme: "theme-witch",
      role: "INFERNALIST / BLOOD MAGE • OCCULTIST",
      tagline: "Flood the arena with chaining arcane Sparks behind a regenerating Energy Shield and shatter packs with Bone-Chaos Nova.",
      skills: [
        { key: "AUTO", label: "Homing Arcane Sparks" },
        { key: "E", label: "Bone-Chaos Nova" },
        { key: "SPACE", label: "Phase Dash (+ES)" }
      ]
    }
  };

  let activeClass = "Shadow";
  let previewAnimRunning = false;

  function playMenuTick() {
    try {
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return;
      if (!global.__glgMenuAudio) global.__glgMenuAudio = new Ctx();
      const ctx = global.__glgMenuAudio;
      if (ctx.state === "suspended") return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);
    } catch (_) {}
  }

  function initBootLoader() {
    const overlay = document.getElementById("gameBootOverlay");
    if (!overlay) return;

    const fill = document.getElementById("bootProgressFill");
    const status = document.getElementById("bootStatusText");
    const startTs = performance.now();
    const MIN_MS = 1100;
    const MAX_MS = 2500;
    let dismissed = false;

    function computeReadiness() {
      const eng = global.Engine25D;
      if (!eng) return { loaded: 1, total: 1, label: "Awakening Wraeclast..." };
      const actorList = Object.values(eng.actors || {});
      const vfxList = Object.values(eng.vfxSheets || {});
      const envList = Object.values(eng.envImages || {});
      const total = Math.max(1, actorList.length + vfxList.length + envList.length);
      let loaded = 0;
      actorList.forEach((a) => { if (a.ready || (a.img && a.img.complete && a.img.naturalWidth > 0)) loaded++; });
      vfxList.forEach((v) => { if (v.ready || (v.img && v.img.complete && v.img.naturalWidth > 0)) loaded++; });
      envList.forEach((im) => { if (im && im.complete && im.naturalWidth > 0) loaded++; });
      const label = loaded < actorList.length
        ? `Forging 2.5D Actor Spritesheets (${loaded}/${total})...`
        : loaded < total
          ? `Compiling VFX & Act Environments (${loaded}/${total})...`
          : "Sanctum Ready — Entering Wraeclast";
      return { loaded, total, label };
    }

    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      if (fill) fill.style.width = "100%";
      if (status) status.textContent = "Sanctum Ready — Entering Wraeclast";
      overlay.classList.add("is-fading");
      setTimeout(() => {
        overlay.classList.add("hidden");
      }, 420);
    }

    function poll() {
      if (dismissed) return;
      const elapsed = performance.now() - startTs;
      const { loaded, total, label } = computeReadiness();
      const rawPct = Math.min(100, Math.round((loaded / total) * 100));
      const smoothPct = Math.min(100, Math.max(rawPct, Math.round((elapsed / MIN_MS) * 85)));
      if (fill) fill.style.width = `${smoothPct}%`;
      if (status) status.textContent = label;

      if ((loaded >= total && elapsed >= MIN_MS) || elapsed >= MAX_MS) {
        dismiss();
        return;
      }
      requestAnimationFrame(poll);
    }

    requestAnimationFrame(poll);
  }

  function updateShowcaseUI(heroClass) {
    const key = CLASS_SHOWCASE[heroClass] ? heroClass : "Shadow";
    activeClass = key;
    const cfg = CLASS_SHOWCASE[key];

    const stage = document.getElementById("menuShowcaseStage");
    if (stage) {
      stage.classList.remove("theme-shadow", "theme-ranger", "theme-witch");
      stage.classList.add(cfg.theme);
    }

    const portrait = document.getElementById("menuPortraitImg");
    if (portrait && portrait.getAttribute("data-active-src") !== cfg.portrait) {
      portrait.style.opacity = "0";
      portrait.setAttribute("data-active-src", cfg.portrait);
      setTimeout(() => {
        portrait.src = cfg.portrait;
        portrait.style.opacity = "1";
      }, 110);
    }

    const nameEl = document.getElementById("menuHeroName");
    const roleEl = document.getElementById("menuHeroRole");
    const tagEl = document.getElementById("menuHeroTagline");
    const skillsEl = document.getElementById("menuHeroSkills");

    if (nameEl) nameEl.textContent = key.toUpperCase();
    if (roleEl) roleEl.textContent = cfg.role;
    if (tagEl) tagEl.textContent = cfg.tagline;
    if (skillsEl) {
      skillsEl.innerHTML = cfg.skills
        .map((s) => `<div class="menu-skill-pill"><span class="skill-key">${s.key}</span><span>${s.label}</span></div>`)
        .join("");
    }
  }

  function startMenuSpritePreviewLoop() {
    if (previewAnimRunning) return;
    const canvas = document.getElementById("menuHeroPreviewCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    previewAnimRunning = true;

    const dirs = ["S", "E", "N", "W"];
    function tick(ts) {
      requestAnimationFrame(tick);
      if (document.hidden) return;
      const startScr = document.getElementById("startScreen");
      if (!startScr || startScr.classList.contains("hidden")) return;

      const sec = ts / 1000;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Subtle stone pedestal glow under the 2.5D hero
      const cx = canvas.width / 2;
      const cy = canvas.height * 0.78;
      const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 58);
      grad.addColorStop(0, "rgba(212, 175, 55, 0.28)");
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 58, 18, 0, 0, Math.PI * 2);
      ctx.fill();

      const cfg = CLASS_SHOWCASE[activeClass] || CLASS_SHOWCASE.Shadow;
      if (global.Engine25D && global.Engine25D.hasActor(cfg.spriteId)) {
        const cycle = sec % 8;
        const dir = dirs[Math.floor(cycle / 2) % 4];
        const anim = (cycle % 2) > 1.35 ? "attack" : "walk";
        global.Engine25D.drawActor(ctx, cfg.spriteId, anim, dir, sec, cx, cy, 2.35, { drawShadow: true });
      }
    }
    requestAnimationFrame(tick);
  }

  function initStashDrawer() {
    const drawer = document.getElementById("gameStashDrawer");
    const openBtn = document.getElementById("btnToggleStashDrawer");
    const menuBtn = document.getElementById("btnMenuOpenStash");
    const closeBtn = document.getElementById("btnCloseStashDrawer");
    if (!drawer) return;

    function toggle(force) {
      const isOpen = drawer.classList.contains("is-open");
      const next = force !== undefined ? force : !isOpen;
      drawer.classList.toggle("is-open", next);
    }

    if (openBtn) openBtn.addEventListener("click", () => toggle());
    if (menuBtn) menuBtn.addEventListener("click", () => toggle(true));
    if (closeBtn) closeBtn.addEventListener("click", () => toggle(false));

    window.addEventListener("keydown", (e) => {
      if (document.activeElement && (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "TEXTAREA")) return;
      if (e.key === "i" || e.key === "I") {
        toggle();
      } else if (e.key === "Escape" && drawer.classList.contains("is-open")) {
        toggle(false);
      }
    });
  }

  function bindMenuInteractions() {
    document.querySelectorAll(".aaa-menu-btn").forEach((btn) => {
      btn.addEventListener("mouseenter", playMenuTick);
    });

    const btnArmory = document.getElementById("btnMenuArmory");
    if (btnArmory) {
      btnArmory.addEventListener("click", () => {
        const real = document.getElementById("btnOpenArmory");
        if (real) real.click();
      });
    }

    const btnLeaders = document.getElementById("btnMenuLeaderboard");
    if (btnLeaders) {
      btnLeaders.addEventListener("click", () => {
        const real = document.getElementById("btnToggleLeaderboard");
        if (real) real.click();
      });
    }

    const btnCodex = document.getElementById("btnMenuCodex");
    if (btnCodex) {
      btnCodex.addEventListener("click", () => {
        const real = document.getElementById("btnShowInstructions");
        if (real) real.click();
      });
    }

    const btnBackFromCodex = document.getElementById("btnBackToTitleFromCodex");
    if (btnBackFromCodex) {
      btnBackFromCodex.addEventListener("click", () => {
        const inst = document.getElementById("instructionsScreen");
        const start = document.getElementById("startScreen");
        if (inst) inst.classList.add("hidden");
        if (start) start.classList.remove("hidden");
      });
    }

    window.addEventListener("glgClassSelected", (e) => {
      if (e && e.detail && e.detail.heroClass) {
        updateShowcaseUI(e.detail.heroClass);
      }
    });
  }

  function boot() {
    initBootLoader();
    updateShowcaseUI("Shadow");
    startMenuSpritePreviewLoop();
    initStashDrawer();
    bindMenuInteractions();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
