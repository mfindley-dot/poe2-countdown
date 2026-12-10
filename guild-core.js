/**
 * GLG GUILD HALL — SHARED CORE MODULE (V4.0)
 * Unified Database Adapter, Guild Auth, Member Profiles, Achievements,
 * and Path of Exile 2 1.0 Armory & Crafting Forge Engine.
 */
(function (global) {
  "use strict";

  const DEFAULT_API_BASE_URL = "https://ofa-online.onrender.com/api/glg-vault";
  const DEFAULT_SUPABASE_URL = DEFAULT_API_BASE_URL;
  const DEFAULT_SUPABASE_ANON_KEY = "sb_publishable_T8G6w3OtwXRG_cXd_-h9YQ_s8U9iDnx";
  const DEFAULT_WRITE_KEY = "BCU5C-reDUecvjLm4tV6QkGVvTGbX-Uyuyz5Xtpml5A";

  const DEFAULT_EXILES = [
    "baoRunner",
    "Chaz",
    "Creg",
    "HuneyButta",
    "pseudofro",
    "Radiocommander",
    "Smooth",
    "Petejohn"
  ];

  const DEFAULT_PASSCODE_HASHES = {
    baorunner: "f00bf0465d1fede533b97579707f2557931fcf992d37eacbec7f034edd50c2ec",
    chaz: "ddb17e5b8507c3a861fe23bfc9a38a3ac6462cf0ed331f2cc2ae8b8e587683de",
    creg: "01dcef73763a5e49774bff772269f818be1ceb86600b486668ac7a659b06463a",
    huneybutta: "b042927dd1b6249c78655880ab617219dcb971b5176fabdac61c626614340a42",
    pseudofro: "394d29b7998e3510c930746d15e2a61d5cb87a08f0fb59ad94d0b8212fae0d80",
    radiocommander: "1bc844f5e006387edaf2de438063666b0c21c72dfd4636666d6db2b64cd6bf9b",
    smooth: "9741cb6124b4184fa4d7c24400a9d35079bdc3ea98c59590af05b15f1da3cd62",
    petejohn: "61cd970e71bf78349a0c6a501a3d7944a70a7ac4c2f8f3b639efc7c9bd60511d"
  };

  const FACTIONS = {
    Karui: {
      id: "Karui",
      title: "Karui Warband",
      badge: "KARUI",
      color: "#ef4444",
      bonuses: "+5% Base Damage"
    },
    Ezomyte: {
      id: "Ezomyte",
      title: "Ezomyte Vanguard",
      badge: "EZOMYTE",
      color: "#fbbf24",
      bonuses: "+10 Max HP & +5% Armor/ES"
    },
    Maraketh: {
      id: "Maraketh",
      title: "Maraketh Windstriders",
      badge: "MARAKETH",
      color: "#10b981",
      bonuses: "+4% Move Speed & +5% Crit"
    }
  };

  const ACHIEVEMENT_CATALOG = [
    { id: "first_blood", name: "First Blood of Wraeclast", icon: "I", desc: "Complete your first Path of Looting 2 run." },
    { id: "ape_slayer", name: "King of the Canopy", icon: "II", desc: "Defeat Ole-Ape Pillar Demon in battle." },
    { id: "banker_heist", name: "Audit the Auditor", icon: "III", desc: "Slay Creg the Guild Banker before he portals out." },
    { id: "shadow_master", name: "One With Darkness", icon: "IV", desc: "Reach Wave 8+ with the 1.0 Shadow class." },
    { id: "drunken_exile", name: "Three Sheets to Wraeclast", icon: "V", desc: "Fight at 3x Guild Ale Blur stacks and loot currency." },
    { id: "waystone_conqueror", name: "Atlas Conqueror", icon: "VI", desc: "Clear Wave 10+ on Waystone Tier 2 or higher." },
    { id: "vaal_gambler", name: "Vaal or No Balls", icon: "VII", desc: "Corrupt a PoE 2 weapon with a Vaal Orb in the Forge." },
    { id: "launch_pioneer", name: "1.0 Pioneer", icon: "VIII", desc: "Visit Guild Chambers & align with a Conqueror Faction." }
  ];

  // =========================================================================
  // 1. PLUGGABLE DATABASE ADAPTER (supabase | custom_rest)
  // =========================================================================
  function getDbConfig() {
    const runtimeCfg = global.GUILD_DB_CONFIG || {};
    let storedEndpoint = "";
    try {
      storedEndpoint = localStorage.getItem("GLG_CUSTOM_DB_ENDPOINT") || "";
    } catch (_) {}

    const adapter = runtimeCfg.adapter || "custom_rest";
    return {
      adapter,
      supabaseUrl: runtimeCfg.supabaseUrl || DEFAULT_SUPABASE_URL,
      supabaseAnonKey: runtimeCfg.supabaseAnonKey || DEFAULT_SUPABASE_ANON_KEY,
      writeKey: runtimeCfg.writeKey || DEFAULT_WRITE_KEY,
      customBaseUrl: (runtimeCfg.customBaseUrl || storedEndpoint || DEFAULT_API_BASE_URL).replace(/\/+$/, "")
    };
  }

  async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  const db = {
    getConfig: getDbConfig,

    async fetchAllRows(timeoutMs = 5000) {
      const cfg = getDbConfig();
      if (cfg.adapter === "custom_rest" && cfg.customBaseUrl) {
        const res = await fetchWithTimeout(`${cfg.customBaseUrl}/api/kv`, {
          headers: { "Content-Type": "application/json" }
        }, timeoutMs);
        if (!res.ok) throw new Error(`REST fetchAllRows HTTP ${res.status}`);
        return await res.json();
      }
      const res = await fetchWithTimeout(`${cfg.supabaseUrl}/rest/v1/poe2_guild_vault?select=*`, {
        headers: {
          apikey: cfg.supabaseAnonKey,
          Authorization: `Bearer ${cfg.supabaseAnonKey}`
        }
      }, timeoutMs);
      if (!res.ok) throw new Error(`Supabase fetchAllRows HTTP ${res.status}`);
      return await res.json();
    },

    async fetchRow(name, timeoutMs = 4000) {
      const cfg = getDbConfig();
      if (cfg.adapter === "custom_rest" && cfg.customBaseUrl) {
        const res = await fetchWithTimeout(`${cfg.customBaseUrl}/api/kv/${encodeURIComponent(name)}`, {
          headers: { "Content-Type": "application/json" }
        }, timeoutMs);
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`REST fetchRow HTTP ${res.status}`);
        return await res.json();
      }
      const res = await fetchWithTimeout(
        `${cfg.supabaseUrl}/rest/v1/poe2_guild_vault?name=eq.${encodeURIComponent(name)}&select=*`,
        {
          headers: {
            apikey: cfg.supabaseAnonKey,
            Authorization: `Bearer ${cfg.supabaseAnonKey}`
          }
        },
        timeoutMs
      );
      if (!res.ok) throw new Error(`Supabase fetchRow HTTP ${res.status}`);
      const rows = await res.json();
      return rows && rows.length > 0 ? rows[0] : null;
    },

    async syncRow(name, data, timeoutMs = 4500) {
      const cfg = getDbConfig();
      if (cfg.adapter === "custom_rest" && cfg.customBaseUrl) {
        const res = await fetchWithTimeout(`${cfg.customBaseUrl}/api/kv/${encodeURIComponent(name)}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "X-Guild-Write-Key": cfg.writeKey
          },
          body: JSON.stringify({ data })
        }, timeoutMs);
        if (!res.ok) throw new Error(`REST syncRow HTTP ${res.status}`);
        return await res.json().catch(() => ({ ok: true }));
      }
      const res = await fetchWithTimeout(`${cfg.supabaseUrl}/rest/v1/rpc/sync_vault_item`, {
        method: "POST",
        headers: {
          apikey: cfg.supabaseAnonKey,
          Authorization: `Bearer ${cfg.supabaseAnonKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          p_name: name,
          p_data: data,
          p_write_key: cfg.writeKey
        })
      }, timeoutMs);
      if (!res.ok) throw new Error(`Supabase syncRow HTTP ${res.status}`);
      return await res.json().catch(() => ({ ok: true }));
    },

    async purgeRows(prefix, timeoutMs = 4500) {
      const cfg = getDbConfig();
      if (cfg.adapter === "custom_rest" && cfg.customBaseUrl) {
        const res = await fetchWithTimeout(`${cfg.customBaseUrl}/api/kv?prefix=${encodeURIComponent(prefix)}`, {
          method: "DELETE",
          headers: {
            "X-Guild-Write-Key": cfg.writeKey
          }
        }, timeoutMs);
        if (!res.ok) throw new Error(`REST purgeRows HTTP ${res.status}`);
        return await res.json().catch(() => ({ ok: true }));
      }
      const res = await fetchWithTimeout(`${cfg.supabaseUrl}/rest/v1/rpc/purge_vault_items`, {
        method: "POST",
        headers: {
          apikey: cfg.supabaseAnonKey,
          Authorization: `Bearer ${cfg.supabaseAnonKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          p_prefix: prefix,
          p_write_key: cfg.writeKey
        })
      }, timeoutMs);
      if (!res.ok) throw new Error(`Supabase purgeRows HTTP ${res.status}`);
      return await res.json().catch(() => ({ ok: true }));
    }
  };

  // =========================================================================
  // 2. UNIFIED GUILD AUTHENTICATION
  // =========================================================================
  let liveExilesList = [...DEFAULT_EXILES];
  let livePasscodeHashes = { ...DEFAULT_PASSCODE_HASHES };

  async function sha256(message) {
    const msgBuffer = new TextEncoder().encode(message);
    const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const auth = {
    DEFAULT_EXILES,
    DEFAULT_PASSCODE_HASHES,
    sha256,

    getExilesList() {
      return [...liveExilesList];
    },

    getPasscodeHashes() {
      return { ...livePasscodeHashes };
    },

    getLoggedInUser() {
      try {
        return localStorage.getItem("loggedInUser") || "";
      } catch (_) {
        return "";
      }
    },

    setLoggedInUser(name) {
      try {
        if (name) localStorage.setItem("loggedInUser", name);
        else localStorage.removeItem("loggedInUser");
      } catch (_) {}
      global.dispatchEvent(new CustomEvent("guildAuthChanged", { detail: { user: name || "" } }));
    },

    logOut() {
      auth.setLoggedInUser("");
    },

    async loadLivePasscodes() {
      try {
        const row = await db.fetchRow("__GUILD_PASSCODES__");
        if (row && row.data) {
          const data = row.data;
          livePasscodeHashes = { ...DEFAULT_PASSCODE_HASHES, ...data };
          if (Array.isArray(data.__EXILES_LIST__) && data.__EXILES_LIST__.length > 0) {
            liveExilesList = [...data.__EXILES_LIST__];
          } else {
            const keys = Object.keys(data).filter((k) => k !== "__EXILES_LIST__");
            const next = [...DEFAULT_EXILES];
            keys.forEach((k) => {
              if (!next.some((p) => p.toLowerCase() === k.toLowerCase())) {
                next.push(k.charAt(0).toUpperCase() + k.slice(1));
              }
            });
            liveExilesList = next;
          }
        }
      } catch (err) {
        console.warn("[GuildCore] Live passcodes fallback:", err.message || err);
      }
      return { exiles: [...liveExilesList], hashes: { ...livePasscodeHashes } };
    },

    async authenticate(profileKeyOrName, passcode) {
      const key = String(profileKeyOrName || "").trim().toLowerCase();
      const raw = String(passcode || "").trim();
      if (!key || !raw) return { ok: false, error: "Missing handle or passcode." };

      const expected = livePasscodeHashes[key];
      if (!expected) return { ok: false, error: "Profile not found." };

      const [exactHash, lowerHash] = await Promise.all([sha256(raw), sha256(raw.toLowerCase())]);
      if (exactHash === expected || lowerHash === expected) {
        const matched =
          liveExilesList.find((p) => p.toLowerCase() === key) ||
          key.charAt(0).toUpperCase() + key.slice(1);
        auth.setLoggedInUser(matched);
        return { ok: true, name: matched, handle: key };
      }
      return { ok: false, error: "Invalid passcode." };
    },

    async renderGuildHeaderRibbon(targetId, activePage) {
      const container = document.getElementById(targetId);
      if (!container) return;

      const user = auth.getLoggedInUser();
      const handle = user.toLowerCase();
      let profile = null;
      let portraitSrc = "";

      if (handle) {
        profile = await profiles.loadProfile(handle).catch(() => null);
        try {
          if (global.__GUILD_PORTRAITS__ && global.__GUILD_PORTRAITS__[handle]) {
            portraitSrc = global.__GUILD_PORTRAITS__[handle];
          } else {
            const pRow = await db.fetchRow("__GUILD_PORTRAITS__").catch(() => null);
            if (pRow && pRow.data) {
              global.__GUILD_PORTRAITS__ = pRow.data;
              portraitSrc = pRow.data[handle] || "";
            }
          }
        } catch (_) {}
      }

      const eqWeapon = profile ? armory.getEquippedWeapon(profile) : null;
      const factionInfo = profile && FACTIONS[profile.faction] ? FACTIONS[profile.faction] : FACTIONS.Ezomyte;
      const totalGrind = profile?.arcadeStats?.totalGrindChaos ? Number(profile.arcadeStats.totalGrindChaos).toFixed(1) : "0.0";

      const ico = (name) => (global.GuildIcons ? global.GuildIcons.svg(name) : "");
      const navLinks = [
        { id: "index", href: "index.html", label: `${ico("compass")} Guild Hall` },
        { id: "play", href: "play.html", label: `${ico("sword")} Play Game` },
        { id: "room", href: handle ? `room.html?user=${encodeURIComponent(handle)}` : "room.html", label: `${ico("door")} Chambers` },
        { id: "vault", href: "vault.html", label: `${ico("vault")} Guild Vault` },
        { id: "admin", href: "admin.html", label: `${ico("cog")} Admin` }
      ];

      container.innerHTML = `
        <div class="guild-core-ribbon gothic-surface">
          <div class="guild-ribbon-left">
            ${
              user
                ? `
              <div class="guild-ribbon-avatar">${portraitSrc ? `<img src="${portraitSrc}" alt="${escapeHtml(user)}">` : ico("shield")}</div>
              <div class="guild-ribbon-meta">
                <div class="guild-ribbon-name">
                  <strong>${escapeHtml(user)}</strong>
                  <span class="guild-faction-pill" style="border-color:${factionInfo.color};color:${factionInfo.color};">${factionInfo.badge}</span>
                </div>
                <div class="guild-ribbon-sub">
                  <span>${ico("sword")} ${escapeHtml(eqWeapon ? eqWeapon.name : "Starter Gear")}</span>
                  <span>•</span>
                  <span>${totalGrind}c Grind</span>
                </div>
              </div>`
                : `
              <div class="guild-ribbon-avatar">${ico("user")}</div>
              <div class="guild-ribbon-meta">
                <div class="guild-ribbon-name"><strong>GUEST EXILE</strong></div>
                <div class="guild-ribbon-sub">Sign in to persist Armory gear, Stash &amp; Faction Honors</div>
              </div>`
            }
          </div>
          <div class="guild-ribbon-nav">
            ${navLinks
              .map(
                (n) =>
                  `<a href="${n.href}" class="guild-ribbon-link ${activePage === n.id ? "active" : ""}">${n.label}</a>`
              )
              .join("")}
          </div>
        </div>
      `;
    }
  };

  // =========================================================================
  // 3. POE 2 1.0 COMMON WEAPONS ARMORY & CRAFTING FORGE ENGINE
  // =========================================================================
  const WEAPON_BASES = {
    short_bow: {
      id: "short_bow",
      name: "Short Bow",
      weaponClass: "Bow",
      classes: ["Ranger"],
      icon: "🏹",
      implicitText: "+4% Attack Speed",
      implicitBonus: { atkSpdPct: 4 }
    },
    composite_bow: {
      id: "composite_bow",
      name: "Composite Bow",
      weaponClass: "Bow",
      classes: ["Ranger"],
      icon: "🏹",
      implicitText: "+1 Pierce & +8% Projectile Speed",
      implicitBonus: { pierceBonus: 1 }
    },
    dualstring_bow: {
      id: "dualstring_bow",
      name: "Dualstring Bow",
      weaponClass: "Bow",
      classes: ["Ranger"],
      icon: "🎯",
      implicitText: "+1 Additional Projectile (-6% Attack Speed)",
      implicitBonus: { extraProjectiles: 1, atkSpdPct: -6 }
    },
    withered_wand: {
      id: "withered_wand",
      name: "Withered Wand",
      weaponClass: "Wand",
      classes: ["Witch"],
      icon: "🪄",
      implicitText: "+8% Spell & Chaos Damage",
      implicitBonus: { dmgPct: 8 }
    },
    siphoning_wand: {
      id: "siphoning_wand",
      name: "Siphoning Wand",
      weaponClass: "Wand",
      classes: ["Witch"],
      icon: "🔮",
      implicitText: "+18 Max Energy Shield & +1 Chain",
      implicitBonus: { flatEs: 18, chainBonus: 1 }
    },
    voltaic_staff: {
      id: "voltaic_staff",
      name: "Voltaic Staff",
      weaponClass: "Staff",
      classes: ["Witch"],
      icon: "⚡",
      implicitText: "Conduit Surge: +12% Crit Chance",
      implicitBonus: { critChance: 12 }
    },
    glass_shank: {
      id: "glass_shank",
      name: "Glass Shank",
      weaponClass: "Dagger",
      classes: ["Shadow"],
      icon: "🗡️",
      implicitText: "+8% Critical Strike Chance",
      implicitBonus: { critChance: 8 }
    },
    cinquedea: {
      id: "cinquedea",
      name: "Cinquedea",
      weaponClass: "Dagger",
      classes: ["Shadow"],
      icon: "⚔️",
      implicitText: "+10% Crit Chance & +15% Poison Damage",
      implicitBonus: { critChance: 10, poisonDmgPct: 15 }
    },
    shadowfang_trap: {
      id: "shadowfang_trap",
      name: "Shadowfang Trap Rig",
      weaponClass: "Trap",
      classes: ["Shadow"],
      icon: "🕸️",
      implicitText: "+1 Dormant Trap & +15% Trap AoE",
      implicitBonus: { extraTraps: 1, aoePct: 15 }
    },
    gothic_quarterstaff: {
      id: "gothic_quarterstaff",
      name: "Gothic Quarterstaff",
      weaponClass: "Quarterstaff",
      classes: ["Shadow", "Ranger"],
      icon: "🥢",
      implicitText: "+7% Move Speed & -12% Dodge Cooldown",
      implicitBonus: { moveSpdPct: 7, cdrPct: 12 }
    },
    commanders_longsword: {
      id: "commanders_longsword",
      name: "Commander's Longsword",
      weaponClass: "One-Hand Sword",
      classes: ["Shadow", "Ranger", "Witch"],
      icon: "⚔️",
      implicitText: "+10% Damage & +15 Max HP",
      implicitBonus: { dmgPct: 10, flatHp: 15 }
    },
    ezomyte_greatblade: {
      id: "ezomyte_greatblade",
      name: "Ezomyte Greatblade",
      weaponClass: "Two-Hand Sword",
      classes: ["Shadow", "Ranger", "Witch"],
      icon: "🗡️",
      implicitText: "+14% Damage & +12% Area of Effect",
      implicitBonus: { dmgPct: 14, aoePct: 12 }
    }
  };

  const AFFIX_POOL = [
    { key: "dmgPct", slot: "prefix", label: (v) => `+${v}% Increased Weapon Damage`, min: 5, max: 18 },
    { key: "flatHp", slot: "prefix", label: (v) => `+${v} to Maximum Life`, min: 8, max: 26 },
    { key: "flatEs", slot: "prefix", label: (v) => `+${v} to Maximum Energy Shield`, min: 10, max: 28 },
    { key: "poisonDmgPct", slot: "prefix", label: (v) => `+${v}% Poison & Ailment Damage`, min: 8, max: 24 },
    { key: "aoePct", slot: "prefix", label: (v) => `+${v}% Area of Effect`, min: 6, max: 18 },
    { key: "atkSpdPct", slot: "suffix", label: (v) => `+${v}% Attack & Cast Speed`, min: 4, max: 14 },
    { key: "critChance", slot: "suffix", label: (v) => `+${v}% Critical Strike Chance`, min: 3, max: 10 },
    { key: "critMult", slot: "suffix", label: (v) => `+${v}% Critical Damage Bonus`, min: 12, max: 35 },
    { key: "moveSpdPct", slot: "suffix", label: (v) => `+${v}% Movement Speed`, min: 3, max: 10 },
    { key: "rarityPct", slot: "suffix", label: (v) => `+${v}% Rarity of Currency Found`, min: 6, max: 22 },
    { key: "cdrPct", slot: "suffix", label: (v) => `+${v}% Cooldown Recovery Rate`, min: 5, max: 14 }
  ];

  const VAAL_IMPLICITS = [
    { label: "Vaal Implicit: +1 Pierce on Projectiles", bonus: { pierceBonus: 1 } },
    { label: "Vaal Implicit: +8% Critical Strike Chance", bonus: { critChance: 8 } },
    { label: "Vaal Implicit: +15% Rarity of Currency Found", bonus: { rarityPct: 15 } },
    { label: "Vaal Implicit: +20 Maximum Energy Shield", bonus: { flatEs: 20 } }
  ];

  const RARE_NAME_PREFIXES = ["Wraeclast", "Conqueror's", "Viper", "Dusk", "Karui", "Ezomyte", "Maraketh", "Shadow", "Blood", "Gilded"];
  const RARE_NAME_SUFFIXES = ["Bite", "Fang", "Edge", "Song", "Reach", "Whisper", "Bane", "Ruin", "Spark", "Spire"];

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function makeAffix(def, biasHigh = false) {
    const span = def.max - def.min;
    const raw = biasHigh ? def.min + Math.floor((0.35 + Math.random() * 0.65) * span) : randInt(def.min, def.max);
    return {
      key: def.key,
      slot: def.slot,
      value: raw,
      text: def.label(raw)
    };
  }

  function makeRareTitle(baseName) {
    const p = RARE_NAME_PREFIXES[Math.floor(Math.random() * RARE_NAME_PREFIXES.length)];
    const s = RARE_NAME_SUFFIXES[Math.floor(Math.random() * RARE_NAME_SUFFIXES.length)];
    return `${p} ${s} ${baseName}`;
  }

  const armory = {
    WEAPON_BASES,
    AFFIX_POOL,

    createStarterWeapon(charClass = "Shadow") {
      const baseId = charClass === "Ranger" ? "short_bow" : charClass === "Witch" ? "withered_wand" : "glass_shank";
      const base = WEAPON_BASES[baseId];
      return {
        uid: `wpn_${baseId}_starter`,
        baseId,
        name: base.name,
        rarity: "Normal",
        corrupted: false,
        ilvl: 1,
        affixes: [],
        vaalImplicit: null,
        droppedAt: new Date().toISOString()
      };
    },

    rollWeaponDrop(wave = 1, source = "elite", rarityBonusPct = 0) {
      const keys = Object.keys(WEAPON_BASES);
      const baseId = keys[Math.floor(Math.random() * keys.length)];
      const base = WEAPON_BASES[baseId];
      const roll = Math.random() * 100 + rarityBonusPct * 0.25 + wave * 1.5;

      let rarity = "Normal";
      let affixCount = 0;
      if (source === "boss" || roll > 82) {
        rarity = "Rare";
        affixCount = randInt(3, 4);
      } else if (roll > 38) {
        rarity = "Magic";
        affixCount = randInt(1, 2);
      }

      const pool = [...AFFIX_POOL].sort(() => Math.random() - 0.5);
      const affixes = pool.slice(0, affixCount).map((def) => makeAffix(def, rarity === "Rare"));
      return {
        uid: `wpn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        baseId,
        name: rarity === "Rare" ? makeRareTitle(base.name) : rarity === "Magic" ? `Augmented ${base.name}` : base.name,
        rarity,
        corrupted: false,
        ilvl: Math.min(84, 15 + wave * 4),
        affixes,
        vaalImplicit: null,
        droppedAt: new Date().toISOString()
      };
    },

    computeWeaponBonuses(weapon) {
      const totals = {
        dmgPct: 0,
        flatHp: 0,
        flatEs: 0,
        poisonDmgPct: 0,
        aoePct: 0,
        atkSpdPct: 0,
        critChance: 0,
        critMult: 0,
        moveSpdPct: 0,
        rarityPct: 0,
        cdrPct: 0,
        pierceBonus: 0,
        chainBonus: 0,
        extraProjectiles: 0,
        extraTraps: 0
      };
      if (!weapon) return totals;

      const base = WEAPON_BASES[weapon.baseId];
      if (base && base.implicitBonus) {
        Object.entries(base.implicitBonus).forEach(([k, v]) => {
          totals[k] = (totals[k] || 0) + v;
        });
      }
      if (Array.isArray(weapon.affixes)) {
        weapon.affixes.forEach((af) => {
          if (af && af.key in totals) totals[af.key] += Number(af.value) || 0;
        });
      }
      if (weapon.vaalImplicit && weapon.vaalImplicit.bonus) {
        Object.entries(weapon.vaalImplicit.bonus).forEach(([k, v]) => {
          totals[k] = (totals[k] || 0) + v;
        });
      }

      // Bounded anti-trivialization caps
      totals.dmgPct = Math.min(28, totals.dmgPct);
      totals.atkSpdPct = Math.min(18, totals.atkSpdPct);
      totals.critChance = Math.min(18, totals.critChance);
      totals.critMult = Math.min(45, totals.critMult);
      totals.moveSpdPct = Math.min(12, totals.moveSpdPct);
      totals.rarityPct = Math.min(28, totals.rarityPct);
      totals.cdrPct = Math.min(18, totals.cdrPct);
      totals.flatHp = Math.min(40, totals.flatHp);
      totals.flatEs = Math.min(45, totals.flatEs);
      return totals;
    },

    getEquippedWeapon(profile) {
      if (!profile || !Array.isArray(profile.armory) || profile.armory.length === 0) return null;
      return profile.armory.find((w) => w.uid === profile.equippedWeaponId) || profile.armory[0];
    },

    craftWeapon(weapon, orbKey, stash) {
      if (!weapon) return { ok: false, msg: "No weapon selected." };
      if (weapon.corrupted) return { ok: false, msg: "Corrupted items cannot be modified!" };
      if (!stash || (stash[orbKey] || 0) < 1) {
        return { ok: false, msg: `Not enough ${orbKey} orbs in Lifetime Stash.` };
      }

      const clone = JSON.parse(JSON.stringify(weapon));
      const base = WEAPON_BASES[clone.baseId] || { name: clone.name };
      const existingKeys = new Set((clone.affixes || []).map((a) => a.key));
      const availablePool = AFFIX_POOL.filter((a) => !existingKeys.has(a.key));
      const pickRandomDef = (list) => list[Math.floor(Math.random() * list.length)];

      if (orbKey === "transmute") {
        if (clone.rarity !== "Normal") return { ok: false, msg: "Orb of Transmutation requires a Normal (white) item." };
        clone.rarity = "Magic";
        clone.affixes = [makeAffix(pickRandomDef(AFFIX_POOL))];
        clone.name = `Honed ${base.name}`;
      } else if (orbKey === "augmentation") {
        if (clone.rarity !== "Magic" || clone.affixes.length >= 2) {
          return { ok: false, msg: "Orb of Augmentation requires a Magic item with 1 modifier." };
        }
        if (availablePool.length > 0) clone.affixes.push(makeAffix(pickRandomDef(availablePool)));
      } else if (orbKey === "alchemy") {
        if (clone.rarity !== "Normal") return { ok: false, msg: "Orb of Alchemy requires a Normal (white) item." };
        clone.rarity = "Rare";
        const shuffled = [...AFFIX_POOL].sort(() => Math.random() - 0.5).slice(0, 3);
        clone.affixes = shuffled.map((d) => makeAffix(d, true));
        clone.name = makeRareTitle(base.name);
      } else if (orbKey === "regal") {
        if (clone.rarity !== "Magic") return { ok: false, msg: "Regal Orb requires a Magic (blue) item." };
        clone.rarity = "Rare";
        if (availablePool.length > 0) clone.affixes.push(makeAffix(pickRandomDef(availablePool), true));
        clone.name = makeRareTitle(base.name);
      } else if (orbKey === "chaos") {
        if (clone.rarity !== "Rare" || clone.affixes.length === 0) {
          return { ok: false, msg: "Chaos Orb requires a Rare (yellow) item." };
        }
        const idx = Math.floor(Math.random() * clone.affixes.length);
        const candidates = availablePool.length > 0 ? availablePool : AFFIX_POOL;
        clone.affixes[idx] = makeAffix(pickRandomDef(candidates), true);
      } else if (orbKey === "exalted") {
        if (clone.rarity !== "Rare" || clone.affixes.length >= 4) {
          return { ok: false, msg: "Exalted Orb requires a Rare item with fewer than 4 modifiers." };
        }
        if (availablePool.length > 0) clone.affixes.push(makeAffix(pickRandomDef(availablePool), true));
      } else if (orbKey === "divine") {
        if (clone.affixes.length === 0) return { ok: false, msg: "Divine Orb requires modifiers to re-roll." };
        clone.affixes = clone.affixes.map((af) => {
          const def = AFFIX_POOL.find((d) => d.key === af.key);
          return def ? makeAffix(def, clone.rarity === "Rare") : af;
        });
      } else if (orbKey === "vaal") {
        clone.corrupted = true;
        const r = Math.random();
        if (r < 0.48) {
          clone.vaalImplicit = VAAL_IMPLICITS[Math.floor(Math.random() * VAAL_IMPLICITS.length)];
        } else if (r > 0.80 && clone.affixes.length > 1) {
          clone.affixes.pop();
        }
      } else {
        return { ok: false, msg: "Unsupported crafting orb." };
      }

      stash[orbKey] = Math.max(0, (stash[orbKey] || 0) - 1);
      return { ok: true, weapon: clone, msg: `Applied ${orbKey.toUpperCase()} to ${clone.name}!` };
    }
  };

  // =========================================================================
  // 4. UNIFIED GUILD MEMBER PROFILES (Supabase PROFILE_<handle> + Local Cache)
  // =========================================================================
  function createDefaultProfile(handle) {
    const clean = String(handle || "exile").trim().toLowerCase();
    const display =
      liveExilesList.find((p) => p.toLowerCase() === clean) ||
      clean.charAt(0).toUpperCase() + clean.slice(1);
    const starter = armory.createStarterWeapon("Shadow");
    return {
      handle: clean,
      displayName: display,
      faction: "Ezomyte",
      favoriteClass: "Shadow",
      arcadeStats: {
        totalRuns: 0,
        bestRunChaos: 0,
        totalGrindChaos: 0,
        highestWave: 0,
        bossesSlain: 0,
        cregsRobbed: 0,
        totalKills: 0,
        bestClass: "Shadow",
        bestWeapon: starter.name,
        highestWaystone: 1
      },
      lifetimeStash: {
        scroll: 0,
        transmute: 2,
        augmentation: 1,
        alchemy: 1,
        regal: 0,
        chaos: 1,
        vaal: 0,
        annulment: 0,
        exalted: 0,
        divine: 0,
        mirror: 0
      },
      armory: [starter],
      equippedWeaponId: starter.uid,
      achievements: [],
      campaignProgress: {
        act1Cleared: false,
        act2Cleared: false,
        bossesDefeated: [],
        relicsUnlocked: [],
        cutscenesSeen: []
      },
      pobSummary: null,
      vaultContributions: 0,
      dopamineClicks: 0,
      lastActive: new Date().toISOString()
    };
  }

  function mergeProfile(base, incoming) {
    const merged = {
      ...base,
      ...(incoming || {}),
      arcadeStats: { ...base.arcadeStats, ...(incoming?.arcadeStats || {}) },
      lifetimeStash: { ...base.lifetimeStash, ...(incoming?.lifetimeStash || {}) },
      armory: Array.isArray(incoming?.armory) && incoming.armory.length > 0 ? incoming.armory : base.armory,
      achievements: Array.isArray(incoming?.achievements) ? Array.from(new Set(incoming.achievements)) : base.achievements,
      campaignProgress: {
        ...(base.campaignProgress || {}),
        ...(incoming?.campaignProgress || {}),
        bossesDefeated: Array.isArray(incoming?.campaignProgress?.bossesDefeated)
          ? Array.from(new Set(incoming.campaignProgress.bossesDefeated))
          : (base.campaignProgress?.bossesDefeated || []),
        relicsUnlocked: Array.isArray(incoming?.campaignProgress?.relicsUnlocked)
          ? Array.from(new Set(incoming.campaignProgress.relicsUnlocked))
          : (base.campaignProgress?.relicsUnlocked || []),
        cutscenesSeen: Array.isArray(incoming?.campaignProgress?.cutscenesSeen)
          ? Array.from(new Set(incoming.campaignProgress.cutscenesSeen))
          : (base.campaignProgress?.cutscenesSeen || [])
      }
    };
    if (!merged.equippedWeaponId && merged.armory.length > 0) {
      merged.equippedWeaponId = merged.armory[0].uid;
    }
    return merged;
  }

  const profiles = {
    FACTIONS,
    ACHIEVEMENT_CATALOG,
    createDefaultProfile,

    getCachedProfile(handle) {
      const key = String(handle || "").trim().toLowerCase();
      if (!key) return null;
      try {
        const raw = localStorage.getItem(`GLG_PROFILE_${key}`);
        if (raw) return mergeProfile(createDefaultProfile(key), JSON.parse(raw));
      } catch (_) {}
      return null;
    },

    cacheProfile(profile) {
      if (!profile || !profile.handle) return;
      try {
        localStorage.setItem(`GLG_PROFILE_${profile.handle.toLowerCase()}`, JSON.stringify(profile));
      } catch (_) {}
    },

    async loadProfile(handle) {
      const key = String(handle || "").trim().toLowerCase();
      if (!key) return null;
      const fallback = profiles.getCachedProfile(key) || createDefaultProfile(key);
      try {
        const row = await db.fetchRow(`PROFILE_${key}`);
        if (row && row.data) {
          const merged = mergeProfile(fallback, row.data);
          profiles.cacheProfile(merged);
          return merged;
        }
      } catch (err) {
        console.warn(`[GuildCore] loadProfile(${key}) offline fallback:`, err.message || err);
      }
      return fallback;
    },

    async saveProfile(handle, updaterOrPatch) {
      const key = String(handle || "").trim().toLowerCase();
      if (!key) return null;
      const current = await profiles.loadProfile(key);
      const nextRaw = typeof updaterOrPatch === "function" ? updaterOrPatch(current) : { ...current, ...updaterOrPatch };
      const next = mergeProfile(createDefaultProfile(key), {
        ...nextRaw,
        handle: key,
        lastActive: new Date().toISOString()
      });
      profiles.cacheProfile(next);
      try {
        await db.syncRow(`PROFILE_${key}`, next);
      } catch (err) {
        console.warn(`[GuildCore] saveProfile(${key}) cached locally:`, err.message || err);
      }
      return next;
    },

    async loadAllProfiles(allRowsOptional) {
      const rows = Array.isArray(allRowsOptional) ? allRowsOptional : await db.fetchAllRows().catch(() => []);
      const map = {};
      liveExilesList.forEach((name) => {
        const h = name.toLowerCase();
        map[h] = profiles.getCachedProfile(h) || createDefaultProfile(h);
      });
      rows.forEach((r) => {
        if (r && typeof r.name === "string" && r.name.startsWith("PROFILE_") && r.data) {
          const h = r.name.slice("PROFILE_".length).toLowerCase();
          map[h] = mergeProfile(createDefaultProfile(h), r.data);
          profiles.cacheProfile(map[h]);
        }
      });
      return map;
    },

    unlockAchievement(profile, achievementId) {
      if (!profile) return false;
      if (!Array.isArray(profile.achievements)) profile.achievements = [];
      if (profile.achievements.includes(achievementId)) return false;
      profile.achievements.push(achievementId);
      return true;
    }
  };

  global.GuildCore = {
    version: "4.0.0",
    db,
    auth,
    profiles,
    armory,
    FACTIONS,
    ACHIEVEMENT_CATALOG,
    escapeHtml
  };
})(window);
