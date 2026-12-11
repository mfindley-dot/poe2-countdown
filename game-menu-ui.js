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
        syncCoopClassPills(e.detail.heroClass);
        if (global.GLGCoop && global.GLGCoop.isActive && !global.GLGCoop.inGame) {
          global.GLGCoop.updateLobbyMe(getLocalCoopMeta());
        }
      }
    });
  }

  let coopLocalReady = false;
  let coopHostConfig = { act: 1, waystoneTier: 1, cutscenesEnabled: true };

  function escapeCoopHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getLocalCoopMeta() {
    const handle = (global.GuildCore && global.GuildCore.auth && global.GuildCore.auth.getLoggedInUser()) ||
      localStorage.getItem("loggedInUser") ||
      "Exile";
    const eqWpn = global.GLG_ARMORY_BRIDGE && typeof global.GLG_ARMORY_BRIDGE.getEquippedWeapon === "function"
      ? global.GLG_ARMORY_BRIDGE.getEquippedWeapon()
      : null;
    const bonuses = global.GLG_ARMORY_BRIDGE && typeof global.GLG_ARMORY_BRIDGE.getEquippedWeaponBonuses === "function"
      ? global.GLG_ARMORY_BRIDGE.getEquippedWeaponBonuses()
      : {};
    const prof = global.GLG_ARMORY_BRIDGE && typeof global.GLG_ARMORY_BRIDGE.getSyncProfile === "function"
      ? global.GLG_ARMORY_BRIDGE.getSyncProfile()
      : null;

    return {
      handle,
      heroClass: activeClass,
      weaponName: eqWpn ? eqWpn.name : "Starter",
      weaponBonuses: bonuses || {},
      faction: (prof && prof.faction) || "Ezomyte",
      ready: coopLocalReady,
      act: coopHostConfig.act,
      waystoneTier: coopHostConfig.waystoneTier,
      cutscenesEnabled: coopHostConfig.cutscenesEnabled,
    };
  }

  function syncCoopClassPills(heroClass) {
    document.querySelectorAll(".coop-class-pill").forEach((b) => {
      b.classList.toggle("active", b.getAttribute("data-coop-class") === heroClass);
    });
  }

  function renderCoopLobby(lobby) {
    const entryView = document.getElementById("coopEntryView");
    const roomView = document.getElementById("coopRoomView");
    const codeDisplay = document.getElementById("coopRoomCodeDisplay");
    const slotHost = document.getElementById("coopSlotHost");
    const slotGuest = document.getElementById("coopSlotGuest");
    const hostCfgRow = document.getElementById("coopHostConfigRow");
    const guestReadout = document.getElementById("coopGuestConfigReadout");
    const btnLaunch = document.getElementById("btnCoopLaunchRun");
    const btnReady = document.getElementById("btnCoopToggleReady");
    const btnLeave = document.getElementById("btnCoopLeaveRoom");
    const roomStatus = document.getElementById("coopRoomStatus");

    if (!lobby || !global.GLGCoop || !global.GLGCoop.isActive) {
      if (entryView) entryView.classList.remove("hidden");
      if (roomView) roomView.classList.add("hidden");
      return;
    }

    if (entryView) entryView.classList.add("hidden");
    if (roomView) roomView.classList.remove("hidden");
    if (codeDisplay) codeDisplay.textContent = lobby.code || global.GLGCoop.roomCode;

    const isHost = global.GLGCoop.role === "host";
    if (lobby.config) {
      coopHostConfig = { ...coopHostConfig, ...lobby.config };
    }

    if (slotHost && lobby.host) {
      slotHost.className = "coop-slot-card";
      slotHost.innerHTML = `
        <div class="coop-slot-top">
          <span class="coop-slot-role">PLAYER 1 &bull; HOST</span>
          <span class="coop-ready-tag">READY</span>
        </div>
        <div class="coop-slot-handle">${escapeCoopHtml(lobby.host.handle)}</div>
        <div class="coop-slot-meta">${escapeCoopHtml(lobby.host.heroClass)} &bull; ${escapeCoopHtml(lobby.host.weaponName || "Starter")}</div>
      `;
    }

    if (slotGuest) {
      if (lobby.guest) {
        slotGuest.className = "coop-slot-card";
        const rTag = lobby.guest.ready
          ? `<span class="coop-ready-tag">READY</span>`
          : `<span class="coop-ready-tag not-ready">NOT READY</span>`;
        slotGuest.innerHTML = `
          <div class="coop-slot-top">
            <span class="coop-slot-role">PLAYER 2 &bull; ALLY</span>
            ${rTag}
          </div>
          <div class="coop-slot-handle">${escapeCoopHtml(lobby.guest.handle)}</div>
          <div class="coop-slot-meta">${escapeCoopHtml(lobby.guest.heroClass)} &bull; ${escapeCoopHtml(lobby.guest.weaponName || "Starter")}</div>
        `;
      } else {
        slotGuest.className = "coop-slot-card is-empty";
        slotGuest.textContent = "Waiting for guildmate to join with room code...";
      }
    }

    if (hostCfgRow) hostCfgRow.classList.toggle("hidden", !isHost);
    if (guestReadout) {
      guestReadout.classList.toggle("hidden", isHost);
      if (!isHost && lobby.config) {
        guestReadout.textContent = `EXPEDITION CONFIG: Act ${lobby.config.act === 2 ? "II (Vastiri)" : "I (Ogham)"} • Waystone T${lobby.config.waystoneTier || 1} • Cutscenes ${lobby.config.cutscenesEnabled ? "ON" : "OFF"}`;
      }
    }

    if (btnLaunch) {
      btnLaunch.classList.toggle("hidden", !isHost);
      const hasGuest = Boolean(lobby.guest);
      btnLaunch.disabled = !hasGuest;
      btnLaunch.textContent = !hasGuest
        ? "WAITING FOR ALLY..."
        : lobby.guest.ready
          ? "LAUNCH 2P EXPEDITION"
          : "LAUNCH 2P (ALLY NOT READY)";
    }

    if (btnReady) {
      btnReady.classList.toggle("hidden", isHost);
      btnReady.textContent = coopLocalReady ? "READY ✓ (CLICK TO UNREADY)" : "MARK READY";
    }

    if (btnLeave) {
      btnLeave.textContent = isHost ? "CLOSE ROOM" : "LEAVE ROOM";
    }

    if (roomStatus) {
      if (isHost) {
        roomStatus.textContent = lobby.guest
          ? (lobby.guest.ready ? "Both exiles ready! Click Launch to enter Wraeclast." : "Ally connected! Waiting for them to mark ready (or launch now).")
          : "Share your room code with a guildmate.";
      } else {
        roomStatus.textContent = coopLocalReady
          ? "Ready! Waiting for Host to launch the expedition..."
          : "Choose your class and click Mark Ready.";
      }
    }
  }

  function initCoopLobbyUI() {
    const modal = document.getElementById("coopLobbyModal");
    const btnOpen = document.getElementById("btnMenuCoop");
    const btnClose = document.getElementById("btnCloseCoopLobby");
    const btnHost = document.getElementById("btnCoopHostRoom");
    const btnJoin = document.getElementById("btnCoopJoinRoom");
    const inputCode = document.getElementById("inputCoopRoomCode");
    const entryStatus = document.getElementById("coopEntryStatus");
    const btnCopy = document.getElementById("btnCopyRoomCode");
    const btnLaunch = document.getElementById("btnCoopLaunchRun");
    const btnReady = document.getElementById("btnCoopToggleReady");
    const btnLeave = document.getElementById("btnCoopLeaveRoom");
    const pingBadge = document.getElementById("coopRoomPingBadge");
    const chkCutscenes = document.getElementById("chkCoopCutscenes");

    if (!modal || !global.GLGCoop) return;

    function openModal() {
      modal.classList.remove("hidden");
      if (entryStatus) entryStatus.textContent = "";
      syncCoopClassPills(activeClass);
      renderCoopLobby(global.GLGCoop.lobby);
    }

    function closeModal() {
      modal.classList.add("hidden");
    }

    if (btnOpen) btnOpen.addEventListener("click", openModal);
    if (btnClose) btnClose.addEventListener("click", closeModal);

    if (btnHost) {
      btnHost.addEventListener("click", async () => {
        if (entryStatus) entryStatus.textContent = "Connecting to guild relay & generating room code...";
        btnHost.disabled = true;
        try {
          coopLocalReady = true;
          await global.GLGCoop.hostRoom(getLocalCoopMeta());
          if (entryStatus) entryStatus.textContent = "";
        } catch (err) {
          if (entryStatus) entryStatus.textContent = err.message || "Could not create room.";
        } finally {
          btnHost.disabled = false;
        }
      });
    }

    async function doJoin() {
      const raw = inputCode ? inputCode.value.trim() : "";
      if (!raw) {
        if (entryStatus) entryStatus.textContent = "Enter a room code (e.g. GLG-7K2M).";
        return;
      }
      if (entryStatus) entryStatus.textContent = `Joining room ${raw.toUpperCase()}...`;
      if (btnJoin) btnJoin.disabled = true;
      try {
        coopLocalReady = false;
        await global.GLGCoop.joinRoom(raw, getLocalCoopMeta());
      } catch (err) {
        if (entryStatus) entryStatus.textContent = err.message || "Could not join room.";
      } finally {
        if (btnJoin) btnJoin.disabled = false;
      }
    }

    if (btnJoin) btnJoin.addEventListener("click", doJoin);
    if (inputCode) {
      inputCode.addEventListener("keydown", (e) => {
        if (e.key === "Enter") doJoin();
      });
    }

    if (btnCopy) {
      btnCopy.addEventListener("click", () => {
        const code = global.GLGCoop.roomCode;
        if (!code) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code).catch(() => {});
        }
        btnCopy.textContent = "COPIED!";
        setTimeout(() => { btnCopy.textContent = "COPY CODE"; }, 1400);
      });
    }

    document.querySelectorAll(".coop-class-pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        const cls = pill.getAttribute("data-coop-class");
        if (!cls) return;
        if (typeof global.GLG_SET_CLASS === "function") {
          global.GLG_SET_CLASS(cls);
        } else {
          updateShowcaseUI(cls);
          syncCoopClassPills(cls);
        }
      });
    });

    document.querySelectorAll("[data-coop-act]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-coop-act]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        coopHostConfig.act = parseInt(btn.getAttribute("data-coop-act") || "1", 10) === 2 ? 2 : 1;
        if (global.GLGCoop.role === "host") global.GLGCoop.updateLobbyMe(getLocalCoopMeta());
      });
    });

    document.querySelectorAll("[data-coop-tier]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-coop-tier]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        coopHostConfig.waystoneTier = Math.max(1, Math.min(5, parseInt(btn.getAttribute("data-coop-tier") || "1", 10)));
        if (global.GLGCoop.role === "host") global.GLGCoop.updateLobbyMe(getLocalCoopMeta());
      });
    });

    if (chkCutscenes) {
      chkCutscenes.addEventListener("change", () => {
        coopHostConfig.cutscenesEnabled = chkCutscenes.checked;
        if (global.GLGCoop.role === "host") global.GLGCoop.updateLobbyMe(getLocalCoopMeta());
      });
    }

    if (btnReady) {
      btnReady.addEventListener("click", () => {
        coopLocalReady = !coopLocalReady;
        global.GLGCoop.updateLobbyMe(getLocalCoopMeta());
      });
    }

    if (btnLaunch) {
      btnLaunch.addEventListener("click", () => {
        if (global.GLGCoop.role !== "host") return;
        global.GLGCoop.startCoopRun(coopHostConfig);
      });
    }

    if (btnLeave) {
      btnLeave.addEventListener("click", () => {
        global.GLGCoop.leaveRoom();
        coopLocalReady = false;
        renderCoopLobby(null);
      });
    }

    global.GLGCoop.on("lobbyUpdate", (lobby) => {
      if (entryStatus) entryStatus.textContent = "";
      renderCoopLobby(lobby);
    });

    global.GLGCoop.on("roomError", ({ message }) => {
      if (entryStatus) entryStatus.textContent = message || "Room error.";
    });

    global.GLGCoop.on("ping", ({ pingMs }) => {
      if (pingBadge) pingBadge.textContent = `PING ${pingMs}ms`;
      const hudPing = document.getElementById("coopAllyPing");
      if (hudPing) hudPing.textContent = `${pingMs}ms`;
    });

    global.GLGCoop.on("peerLeft", ({ role, reason }) => {
      if (role === "host" && !global.GLGCoop.inGame) {
        renderCoopLobby(null);
        if (entryStatus) entryStatus.textContent = reason || "Host closed the room.";
      }
    });

    global.GLGCoop.on("gameStart", (payload) => {
      closeModal();
      if (typeof global.GLG_START_COOP_RUN === "function") {
        global.GLG_START_COOP_RUN(payload);
      }
    });
  }

  function boot() {
    initBootLoader();
    updateShowcaseUI("Shadow");
    startMenuSpritePreviewLoop();
    initStashDrawer();
    bindMenuInteractions();
    initCoopLobbyUI();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
