/**
 * GLG GUILD HALL — POE 2 ARMORY & CURRENCY FORGE CONTROLLER (V4.0)
 * Bridges GuildCore.armory + GuildCore.profiles with Path of Looting 2.
 */
(function (global) {
  "use strict";

  const GUEST_KEY = "GLG_GUEST_ARMORY_PROFILE";
  let activeProfileCache = null;
  let selectedWeaponUid = null;

  const FORGE_ORBS = [
    { key: "transmute", name: "Transmute", desc: "Normal → Magic (1 mod)", img: "assets/images/currency/item_transmutation.png" },
    { key: "augmentation", name: "Augment", desc: "Magic +1 mod (max 2)", img: "assets/images/currency/item_augmentation.png" },
    { key: "alchemy", name: "Alchemy", desc: "Normal → Rare (3 mods)", img: "assets/images/currency/orb_alchemy.png" },
    { key: "regal", name: "Regal", desc: "Magic → Rare (+1 mod)", img: "assets/images/currency/item_regal.png" },
    { key: "chaos", name: "Chaos", desc: "Reroll 1 Rare mod", img: "assets/images/currency/item_chaos.png" },
    { key: "exalted", name: "Exalted", desc: "Rare +1 mod (max 4)", img: "assets/images/currency/item_exalted.png" },
    { key: "divine", name: "Divine", desc: "Reroll mod values", img: "assets/images/currency/item_divine.png" },
    { key: "vaal", name: "Vaal Orb", desc: "Corrupt! High risk/reward", img: "assets/images/currency/item_vaal.png" }
  ];

  function getGuestProfile() {
    if (!global.GuildCore) return null;
    try {
      const raw = localStorage.getItem(GUEST_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return { ...GuildCore.profiles.createDefaultProfile("guest"), ...parsed };
      }
    } catch (_) {}
    const def = GuildCore.profiles.createDefaultProfile("guest");
    try { localStorage.setItem(GUEST_KEY, JSON.stringify(def)); } catch (_) {}
    return def;
  }

  function saveGuestProfile(profile) {
    try { localStorage.setItem(GUEST_KEY, JSON.stringify(profile)); } catch (_) {}
  }

  async function refreshActiveProfile() {
    if (!global.GuildCore) return null;
    const user = GuildCore.auth.getLoggedInUser();
    if (user) {
      activeProfileCache = await GuildCore.profiles.loadProfile(user.toLowerCase());
    } else {
      activeProfileCache = getGuestProfile();
    }
    if (!selectedWeaponUid && activeProfileCache) {
      selectedWeaponUid = activeProfileCache.equippedWeaponId || activeProfileCache.armory?.[0]?.uid || null;
    }
    return activeProfileCache;
  }

  async function persistProfile(profile) {
    activeProfileCache = profile;
    if (!global.GuildCore) return;
    const user = GuildCore.auth.getLoggedInUser();
    if (user) {
      await GuildCore.profiles.saveProfile(user.toLowerCase(), profile);
      GuildCore.auth.renderGuildHeaderRibbon("guildHeaderRibbonMount", "index");
    } else {
      saveGuestProfile(profile);
    }
  }

  function getSyncProfile() {
    if (activeProfileCache) return activeProfileCache;
    if (global.GuildCore) {
      const user = GuildCore.auth.getLoggedInUser();
      if (user) {
        activeProfileCache = GuildCore.profiles.getCachedProfile(user.toLowerCase()) || GuildCore.profiles.createDefaultProfile(user.toLowerCase());
        return activeProfileCache;
      }
    }
    activeProfileCache = getGuestProfile();
    return activeProfileCache;
  }

  function renderWeaponCardHtml(weapon) {
    if (!weapon || !global.GuildCore) {
      return `<div class="poe-weapon-card"><div class="poe-weapon-sub">No weapon selected.</div></div>`;
    }
    const base = GuildCore.armory.WEAPON_BASES[weapon.baseId] || { icon: "⚔️", weaponClass: "Weapon", implicitText: "Standard PoE 2 Base" };
    const rarityClass = `rarity-${(weapon.rarity || "Normal").toLowerCase()}`;
    const affixes = Array.isArray(weapon.affixes) ? weapon.affixes : [];
    const esc = GuildCore.escapeHtml;

    return `
      <div class="poe-weapon-card ${rarityClass}">
        <div class="poe-weapon-header">${base.icon} ${esc(weapon.name)}</div>
        <div class="poe-weapon-sub">${esc(weapon.rarity || "Normal")} ${esc(base.weaponClass)} • Item Level ${weapon.ilvl || 1}</div>
        <div class="poe-weapon-implicit">
          <div>${esc(base.implicitText)}</div>
          ${weapon.vaalImplicit ? `<div style="color:#f87171;font-weight:bold;margin-top:3px;">${esc(weapon.vaalImplicit.label)}</div>` : ""}
        </div>
        <div>
          ${
            affixes.length > 0
              ? affixes.map((a) => `<div class="poe-weapon-affix">${esc(a.text)}</div>`).join("")
              : `<div class="poe-weapon-sub" style="margin:0;">No crafted modifiers yet. Use Orbs in the Forge!</div>`
          }
        </div>
        ${weapon.corrupted ? `<span class="poe-corrupted-tag">CORRUPTED</span>` : ""}
      </div>
    `;
  }

  async function renderArmoryModal() {
    const profile = await refreshActiveProfile();
    if (!profile || !global.GuildCore) return;

    const selectedCardEl = document.getElementById("armorySelectedCard");
    const boundedEl = document.getElementById("armoryBoundedSummary");
    const forgeEl = document.getElementById("armoryForgeButtons");
    const listEl = document.getElementById("armoryWeaponList");
    const countEl = document.getElementById("armoryCountLabel");
    if (!selectedCardEl || !forgeEl || !listEl) return;

    const armoryList = Array.isArray(profile.armory) ? profile.armory : [];
    const selected = armoryList.find((w) => w.uid === selectedWeaponUid) || armoryList.find((w) => w.uid === profile.equippedWeaponId) || armoryList[0];
    if (selected) selectedWeaponUid = selected.uid;

    selectedCardEl.innerHTML = renderWeaponCardHtml(selected);

    const eq = GuildCore.armory.getEquippedWeapon(profile);
    const bonuses = GuildCore.armory.computeWeaponBonuses(eq);
    if (boundedEl) {
      const parts = [];
      if (bonuses.dmgPct) parts.push(`+${bonuses.dmgPct}% DMG`);
      if (bonuses.atkSpdPct) parts.push(`+${bonuses.atkSpdPct}% Speed`);
      if (bonuses.critChance) parts.push(`+${bonuses.critChance}% Crit`);
      if (bonuses.critMult) parts.push(`+${bonuses.critMult}% Crit Mult`);
      if (bonuses.flatHp) parts.push(`+${bonuses.flatHp} HP`);
      if (bonuses.flatEs) parts.push(`+${bonuses.flatEs} ES`);
      if (bonuses.moveSpdPct) parts.push(`+${bonuses.moveSpdPct}% Move`);
      if (bonuses.rarityPct) parts.push(`+${bonuses.rarityPct}% Rarity`);
      if (bonuses.pierceBonus) parts.push(`+${bonuses.pierceBonus} Pierce`);
      if (bonuses.chainBonus) parts.push(`+${bonuses.chainBonus} Chain`);
      if (bonuses.extraProjectiles) parts.push(`+${bonuses.extraProjectiles} Proj`);
      if (bonuses.extraTraps) parts.push(`+${bonuses.extraTraps} Trap`);
      boundedEl.innerHTML = `<strong>Equipped Run Bonuses (${GuildCore.escapeHtml(eq ? eq.name : "None")}):</strong><br>${parts.length ? parts.join(" • ") : "Baseline Starter Stats"}`;
    }

    const stash = profile.lifetimeStash || {};
    forgeEl.innerHTML = "";
    FORGE_ORBS.forEach((orb) => {
      const qty = Math.floor(stash[orb.key] || 0);
      const btn = document.createElement("button");
      btn.className = "forge-orb-btn";
      btn.disabled = qty < 1 || !selected || !!selected.corrupted;
      btn.innerHTML = `
        <img src="${orb.img}" alt="${orb.name}">
        <div>
          <div style="font-weight:bold;color:#fde68a;">${orb.name} (${qty})</div>
          <div style="font-size:0.65rem;color:#94a3b8;">${orb.desc}</div>
        </div>
      `;
      btn.addEventListener("click", async () => {
        const res = GuildCore.armory.craftWeapon(selected, orb.key, profile.lifetimeStash);
        const statusEl = document.getElementById("armoryStatusMsg");
        if (!res.ok) {
          if (statusEl) statusEl.textContent = `⚠️ ${res.msg}`;
          return;
        }
        const idx = profile.armory.findIndex((w) => w.uid === selected.uid);
        if (idx >= 0) profile.armory[idx] = res.weapon;
        if (orb.key === "vaal") GuildCore.profiles.unlockAchievement(profile, "vaal_gambler");
        await persistProfile(profile);
        if (typeof global.syncArmoryStashIntoGame === "function") {
          global.syncArmoryStashIntoGame(profile.lifetimeStash);
        }
        if (typeof global.playDivineSound === "function" && (orb.key === "divine" || orb.key === "exalted")) global.playDivineSound();
        else if (typeof global.playChaosSound === "function") global.playChaosSound();
        if (statusEl) statusEl.textContent = `✨ ${res.msg}`;
        renderArmoryModal();
      });
      forgeEl.appendChild(btn);
    });

    if (countEl) countEl.textContent = String(armoryList.length);
    listEl.innerHTML = "";
    armoryList.forEach((w) => {
      const base = GuildCore.armory.WEAPON_BASES[w.baseId] || { icon: "⚔️", weaponClass: "Weapon" };
      const isEq = w.uid === profile.equippedWeaponId;
      const isSel = w.uid === selectedWeaponUid;
      const row = document.createElement("div");
      row.className = `armory-item-row ${isSel ? "selected" : ""} ${isEq ? "equipped" : ""}`;
      row.innerHTML = `
        <div style="min-width:0;flex:1;">
          <div style="font-size:0.78rem;font-weight:700;color:${w.rarity === "Rare" ? "#fde047" : w.rarity === "Magic" ? "#93c5fd" : "#e2e8f0"};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
            ${base.icon} ${GuildCore.escapeHtml(w.name)} ${w.corrupted ? '<span style="color:#ef4444;">[VAAL]</span>' : ""}
          </div>
          <div style="font-size:0.66rem;color:#94a3b8;">${base.weaponClass} • ${(w.affixes || []).length} mods ${isEq ? "• ✅ EQUIPPED" : ""}</div>
        </div>
        <div style="display:flex;gap:5px;">
          ${isEq ? "" : `<button class="gothic-btn" data-act="equip" style="padding:3px 8px;font-size:0.65rem;">EQUIP</button>`}
          ${armoryList.length > 1 && !isEq ? `<button class="gothic-btn danger" data-act="salvage" style="padding:3px 7px;font-size:0.65rem;">♻️</button>` : ""}
        </div>
      `;
      row.addEventListener("click", async (e) => {
        const act = e.target?.getAttribute?.("data-act");
        if (act === "equip") {
          e.stopPropagation();
          profile.equippedWeaponId = w.uid;
          selectedWeaponUid = w.uid;
          await persistProfile(profile);
          const statusEl = document.getElementById("armoryStatusMsg");
          if (statusEl) statusEl.textContent = `⚔️ Equipped ${w.name}!`;
          renderArmoryModal();
          return;
        }
        if (act === "salvage") {
          e.stopPropagation();
          profile.armory = profile.armory.filter((x) => x.uid !== w.uid);
          if (w.rarity === "Rare") {
            profile.lifetimeStash.alchemy = (profile.lifetimeStash.alchemy || 0) + 1;
            profile.lifetimeStash.chaos = (profile.lifetimeStash.chaos || 0) + 1;
          } else {
            profile.lifetimeStash.transmute = (profile.lifetimeStash.transmute || 0) + 1;
          }
          if (selectedWeaponUid === w.uid) selectedWeaponUid = profile.equippedWeaponId;
          await persistProfile(profile);
          if (typeof global.syncArmoryStashIntoGame === "function") {
            global.syncArmoryStashIntoGame(profile.lifetimeStash);
          }
          const statusEl = document.getElementById("armoryStatusMsg");
          if (statusEl) statusEl.textContent = `♻️ Salvaged ${w.name} into Crafting Orbs!`;
          renderArmoryModal();
          return;
        }
        selectedWeaponUid = w.uid;
        renderArmoryModal();
      });
      listEl.appendChild(row);
    });
  }

  function openArmoryModal() {
    const modal = document.getElementById("armoryOverlayModal");
    if (!modal) return;
    modal.classList.remove("hidden");
    renderArmoryModal();
  }

  function closeArmoryModal() {
    const modal = document.getElementById("armoryOverlayModal");
    if (modal) modal.classList.add("hidden");
  }

  global.GLG_ARMORY_BRIDGE = {
    refreshActiveProfile,
    getSyncProfile,
    persistProfile,
    openArmoryModal,
    closeArmoryModal,
    renderArmoryModal,
    getEquippedWeapon() {
      const p = getSyncProfile();
      return global.GuildCore ? GuildCore.armory.getEquippedWeapon(p) : null;
    },
    getEquippedWeaponBonuses() {
      const eq = this.getEquippedWeapon();
      return global.GuildCore ? GuildCore.armory.computeWeaponBonuses(eq) : {};
    },
    async grantDroppedWeapon(weapon) {
      const p = await refreshActiveProfile();
      if (!p || !weapon) return;
      p.armory = Array.isArray(p.armory) ? p.armory : [];
      if (p.armory.length >= 24) {
        // Keep equipped + most recent 23
        const idx = p.armory.findIndex((x) => x.uid !== p.equippedWeaponId);
        if (idx >= 0) p.armory.splice(idx, 1);
      }
      p.armory.unshift(weapon);
      selectedWeaponUid = weapon.uid;
      await persistProfile(p);
    },
    async syncLifetimeStash(stashObj) {
      const p = await refreshActiveProfile();
      if (!p || !stashObj) return;
      p.lifetimeStash = { ...p.lifetimeStash, ...stashObj };
      await persistProfile(p);
    },
    async recordCompletedRun(runSummary) {
      if (!global.GuildCore) return;
      const user = GuildCore.auth.getLoggedInUser();
      if (!user) return;
      const handle = user.toLowerCase();
      await GuildCore.profiles.saveProfile(handle, (p) => {
        p.arcadeStats.totalRuns = (p.arcadeStats.totalRuns || 0) + 1;
        p.arcadeStats.totalGrindChaos = Number(((p.arcadeStats.totalGrindChaos || 0) + (runSummary.chaosWorth || 0)).toFixed(1));
        if ((runSummary.chaosWorth || 0) > (p.arcadeStats.bestRunChaos || 0)) {
          p.arcadeStats.bestRunChaos = Number((runSummary.chaosWorth || 0).toFixed(1));
          p.arcadeStats.bestClass = runSummary.classLabel || p.arcadeStats.bestClass;
          p.arcadeStats.bestWeapon = runSummary.weaponName || p.arcadeStats.bestWeapon;
        }
        p.arcadeStats.highestWave = Math.max(p.arcadeStats.highestWave || 0, runSummary.wave || 1);
        p.arcadeStats.highestWaystone = Math.max(p.arcadeStats.highestWaystone || 1, runSummary.waystoneTier || 1);
        p.arcadeStats.bossesSlain = (p.arcadeStats.bossesSlain || 0) + (runSummary.bossesSlain || 0);
        p.arcadeStats.cregsRobbed = (p.arcadeStats.cregsRobbed || 0) + (runSummary.cregsRobbed || 0);
        p.arcadeStats.totalKills = (p.arcadeStats.totalKills || 0) + (runSummary.kills || 0);
        if (runSummary.lifetimeStash) {
          p.lifetimeStash = { ...p.lifetimeStash, ...runSummary.lifetimeStash };
        }
        GuildCore.profiles.unlockAchievement(p, "first_blood");
        if ((runSummary.bossesSlain || 0) > 0) GuildCore.profiles.unlockAchievement(p, "ape_slayer");
        if ((runSummary.cregsRobbed || 0) > 0) GuildCore.profiles.unlockAchievement(p, "banker_heist");
        if (runSummary.baseClass === "Shadow" && (runSummary.wave || 1) >= 8) GuildCore.profiles.unlockAchievement(p, "shadow_master");
        if ((runSummary.maxAleStacks || 0) >= 3 && (runSummary.chaosWorth || 0) > 0) GuildCore.profiles.unlockAchievement(p, "drunken_exile");
        if ((runSummary.waystoneTier || 1) >= 2 && (runSummary.wave || 1) >= 10) GuildCore.profiles.unlockAchievement(p, "waystone_conqueror");
        return p;
      });
      await refreshActiveProfile();
      GuildCore.auth.renderGuildHeaderRibbon("guildHeaderRibbonMount", "index");
    }
  };

  document.addEventListener("DOMContentLoaded", async () => {
    await refreshActiveProfile();
    const btnOpen = document.getElementById("btnOpenArmory");
    const btnOpenSide = document.getElementById("btnOpenArmorySidebar");
    const btnClose = document.getElementById("btnCloseArmory");
    const modal = document.getElementById("armoryOverlayModal");

    if (btnOpen) btnOpen.addEventListener("click", openArmoryModal);
    if (btnOpenSide) btnOpenSide.addEventListener("click", openArmoryModal);
    if (btnClose) btnClose.addEventListener("click", closeArmoryModal);
    if (modal) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeArmoryModal();
      });
    }
    global.addEventListener("guildAuthChanged", async () => {
      selectedWeaponUid = null;
      await refreshActiveProfile();
      if (typeof global.syncArmoryStashIntoGame === "function" && activeProfileCache?.lifetimeStash) {
        global.syncArmoryStashIntoGame(activeProfileCache.lifetimeStash);
      }
      if (modal && !modal.classList.contains("hidden")) {
        renderArmoryModal();
      }
    });
  });
})(window);
