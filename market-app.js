/* ==========================================================================
   GLG Market & Damage Suite — PoE 2 (1.0 Conquerors of Wraeclast)
   Client-side engine: Instant Buyout Trade2, Render Gemini Proxy,
   PoB2 XML/Share-Code Importer, 60FPS Canvas Passive Tree, Damage Sandbox.
   ========================================================================== */

(() => {
  "use strict";

  const LEAGUE_NAME = "Conquerors of Wraeclast";
  const TRADE2_BASE = `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(LEAGUE_NAME)}`;

  // Secure Render Gemini Proxy (zero exposed API keys — same endpoint as vault.html)
  const GEMINI_PROXY_URL = "https://ofa-online.onrender.com/api/glg-vault/functions/v1/generate-gemini";
  const GEMINI_PUBLISHABLE_KEY = "sb_publishable_T8G6w3OtwXRG_cXd_-h9YQ_s8U9iDnx";

  // Global State
  const state = {
    trade2Stats: {},      // normalized text -> { id, t }
    modTiers: null,       // poe2_mod_tiers_1_0.json
    skills: [],           // 419 PoE2 1.0 skills
    treeData: null,       // 5,458 PoE2 1.0 passive nodes
    economy: null,        // live poe2_economy_live.json
    ecoUnit: "chaos",     // "chaos" | "div"
    selectedEcoItem: null,
    parsedItem: null,
    selectedModIndices: new Set(),
    weaponDpsFilter: { enabled: false, type: "pdps", min: 0 },
    weightedStats: [],
    allocatedNodes: new Set(),
    weaponSet1: new Set(),
    weaponSet2: new Set(),
    weaponSet3: new Set(),
    activeStage: "base",
  };

  const ITEM_CLASS_TO_TRADE2_CATEGORY = {
    "Amulets": "accessory.amulet",
    "Rings": "accessory.ring",
    "Belts": "accessory.belt",
    "Helmets": "armour.helmet",
    "Body Armours": "armour.chest",
    "Gloves": "armour.gloves",
    "Boots": "armour.boots",
    "Shields": "armour.shield",
    "Bucklers": "armour.buckler",
    "Foci": "armour.focus",
    "Quivers": "armour.quiver",
    "One Hand Swords": "weapon.onesword",
    "Two Hand Swords": "weapon.twosword",
    "One Hand Axes": "weapon.oneaxe",
    "Two Hand Axes": "weapon.twoaxe",
    "One Hand Maces": "weapon.onemace",
    "Two Hand Maces": "weapon.twomace",
    "Bows": "weapon.bow",
    "Crossbows": "weapon.crossbow",
    "Quarterstaves": "weapon.warstaff",
    "Staves": "weapon.staff",
    "Wands": "weapon.wand",
    "Sceptres": "weapon.sceptre",
    "Daggers": "weapon.dagger",
    "Spears": "weapon.spear",
    "Flails": "weapon.flail",
    "Claws": "weapon.claw",
    "Jewels": "jewel",
  };

  const CHASE_BASES = new Set([
    "Dualstring Bow",
    "Breach Ring",
    "Solar Amulet",
    "Heavy Belt",
    "Siphoning Wand",
    "Gothic Quarterstaff",
  ]);

  // Maps PoE2 Item Class -> ModItem.lua / ModJewel.lua weightKey tags + exclusions
  const ITEM_CLASS_TO_MOD_TAGS = {
    "One Hand Swords": { inc: ["sword", "one_hand_weapon", "weapon"], exc: ["two_hand_weapon"] },
    "Two Hand Swords": { inc: ["sword", "two_hand_weapon", "weapon"], exc: ["one_hand_weapon"] },
    "One Hand Axes": { inc: ["axe", "one_hand_weapon", "weapon"], exc: ["two_hand_weapon"] },
    "Two Hand Axes": { inc: ["axe", "two_hand_weapon", "weapon"], exc: ["one_hand_weapon"] },
    "One Hand Maces": { inc: ["mace", "one_hand_weapon", "weapon"], exc: ["two_hand_weapon"] },
    "Two Hand Maces": { inc: ["mace", "two_hand_weapon", "weapon"], exc: ["one_hand_weapon"] },
    "Bows": { inc: ["bow", "ranged", "two_hand_weapon", "weapon"], exc: ["one_hand_weapon"] },
    "Crossbows": { inc: ["crossbow", "ranged", "two_hand_weapon", "weapon"], exc: ["one_hand_weapon"] },
    "Quarterstaves": { inc: ["warstaff", "two_hand_weapon", "weapon"], exc: ["one_hand_weapon"] },
    "Staves": { inc: ["staff", "two_hand_weapon", "weapon"], exc: ["one_hand_weapon"] },
    "Wands": { inc: ["wand", "one_hand_weapon", "weapon"], exc: ["two_hand_weapon"] },
    "Sceptres": { inc: ["sceptre", "one_hand_weapon", "weapon"], exc: ["two_hand_weapon"] },
    "Daggers": { inc: ["dagger", "one_hand_weapon", "weapon"], exc: ["two_hand_weapon"] },
    "Spears": { inc: ["spear", "one_hand_weapon", "weapon"], exc: ["two_hand_weapon"] },
    "Flails": { inc: ["flail", "one_hand_weapon", "weapon"], exc: ["two_hand_weapon"] },
    "Claws": { inc: ["claw", "one_hand_weapon", "weapon"], exc: ["two_hand_weapon"] },
    "Rings": { inc: ["ring"], exc: [] },
    "Amulets": { inc: ["amulet"], exc: [] },
    "Belts": { inc: ["belt"], exc: [] },
    "Body Armours": { inc: ["body_armour", "armour", "str_armour", "dex_armour", "int_armour", "str_dex_armour", "str_int_armour", "dex_int_armour", "str_dex_int_armour"], exc: [] },
    "Helmets": { inc: ["helmet", "armour", "str_armour", "dex_armour", "int_armour", "str_dex_armour", "str_int_armour", "dex_int_armour", "str_dex_int_armour"], exc: [] },
    "Gloves": { inc: ["gloves", "armour", "str_armour", "dex_armour", "int_armour", "str_dex_armour", "str_int_armour", "dex_int_armour", "str_dex_int_armour"], exc: [] },
    "Boots": { inc: ["boots", "armour", "str_armour", "dex_armour", "int_armour", "str_dex_armour", "str_int_armour", "dex_int_armour", "str_dex_int_armour"], exc: [] },
    "Shields": { inc: ["shield", "str_shield", "str_dex_shield", "str_int_shield", "armour"], exc: [] },
    "Bucklers": { inc: ["shield", "armour"], exc: [] },
    "Foci": { inc: ["focus", "armour"], exc: [] },
    "Quivers": { inc: ["quiver"], exc: [] },
    "Jewels": { inc: ["strjewel", "dexjewel", "intjewel"], exc: [] },
  };

  function getTierForValue(ladder, val) {
    if (!ladder || !ladder.length || val === null || val === undefined || Number.isNaN(Number(val))) return null;
    const v = Number(val);
    for (let i = 0; i < ladder.length; i++) {
      if (v >= ladder[i].min && v <= ladder[i].max) return { idx: i, tier: i + 1, entry: ladder[i] };
    }
    // If above T1 max -> T1; if below lowest min -> lowest tier
    if (v > ladder[0].max) return { idx: 0, tier: 1, entry: ladder[0] };
    // Find nearest bracket by lower bound
    for (let i = 0; i < ladder.length; i++) {
      if (v >= ladder[i].min) return { idx: i, tier: i + 1, entry: ladder[i] };
    }
    return { idx: ladder.length - 1, tier: ladder.length, entry: ladder[ladder.length - 1] };
  }

  function lookupModTierInfo(mod, itemClass) {
    if (!state.modTiers?.byHash || !mod.statId || mod.isPseudo || mod.isImplicit) return null;
    const mHash = String(mod.statId).match(/stat_(\d+)/);
    if (!mHash) return null;
    const rawList = state.modTiers.byHash[mHash[1]];
    if (!rawList || !rawList.length) return null;

    // Filter to slot-applicable tags (and exclude 2H-only mods on 1H weapons & vice versa)
    const slotRule = ITEM_CLASS_TO_MOD_TAGS[itemClass];
    let pool = rawList;
    if (slotRule) {
      const slotFiltered = rawList.filter((e) => {
        if (!e.tags || !e.tags.length) return false;
        const hasExc = slotRule.exc.some((x) => e.tags.includes(x)) && !slotRule.inc.some((x) => x !== "weapon" && x !== "sword" && x !== "axe" && x !== "mace" && e.tags.includes(x));
        if (hasExc) return false;
        return slotRule.inc.some((t) => e.tags.includes(t));
      });
      if (slotFiltered.length) pool = slotFiltered;
    }

    // Prefer non-hybrid single-line mods over hybrid multi-line mods
    const purePool = pool.filter((e) => !e.h);
    if (purePool.length) pool = purePool;

    // Group by mod group and pick the group that best matches advAffix or brackets avgVal
    const byGroup = new Map();
    for (const e of pool) {
      if (!byGroup.has(e.g)) byGroup.set(e.g, []);
      byGroup.get(e.g).push(e);
    }

    let bestLadder = null;
    if (mod.advAffix) {
      for (const arr of byGroup.values()) {
        if (arr.some((e) => e.a && e.a.toLowerCase() === mod.advAffix.toLowerCase())) {
          bestLadder = arr;
          break;
        }
      }
    }
    if (!bestLadder) {
      // Pick group with exact range hit for avgVal (tiebreak: largest ladder)
      let bestScore = -1;
      for (const arr of byGroup.values()) {
        const hit = mod.avgVal !== null && arr.some((e) => mod.avgVal >= e.min && mod.avgVal <= e.max);
        const score = (hit ? 1000 : 0) + arr.length;
        if (score > bestScore) {
          bestScore = score;
          bestLadder = arr;
        }
      }
    }
    if (!bestLadder || !bestLadder.length) return null;

    // Deduplicate by (min, max) and sort descending so index 0 = T1 (best)
    const seen = new Set();
    const ladder = [];
    for (const e of [...bestLadder].sort((a, b) => b.max - a.max || b.lvl - a.lvl)) {
      const key = `${e.min}-${e.max}`;
      if (seen.has(key)) continue;
      seen.add(key);
      ladder.push(e);
    }

    const hit = getTierForValue(ladder, mod.avgVal);
    if (!hit) return null;
    const entry = hit.entry;
    const span = entry.max - entry.min;
    const pctInTier = span > 0 && mod.avgVal !== null ? Math.min(100, Math.max(0, Math.round(((mod.avgVal - entry.min) / span) * 100))) : 100;

    return {
      tier: hit.tier,
      totalTiers: ladder.length,
      p: entry.p,
      affix: entry.a,
      lvl: entry.lvl,
      min: entry.min,
      max: entry.max,
      rng: entry.rng,
      pctInTier,
      nextTier: hit.idx > 0 ? { tier: hit.idx, ...ladder[hit.idx - 1] } : null,
      topTier: ladder[0],
      ladder,
    };
  }

  // Sample PoE 2 (1.0) Items
  const SAMPLES = {
    sword: `Item Class: One Hand Swords
Rarity: Rare
Viper Edge
Sable Sword
--------
Quality: +20% (augmented)
Physical Damage: 168-312 (augmented)
Critical Hit Chance: 6.50%
Attacks per Second: 1.55
--------
Requirements:
Level: 72
Str: 98
Dex: 112
--------
Item Level: 81
--------
+3 to Level of all Melee Skills
142% increased Physical Damage
Adds 24 to 48 Physical Damage
+22% to Critical Damage Bonus
16% increased Attack Speed`,

    ring: `Item Class: Rings
Rarity: Rare
Storm Band
Prismatic Ring
--------
Item Level: 80
--------
+10% to all Elemental Resistances (implicit)
--------
+78 to maximum Life
Adds 12 to 24 Physical Damage to Attacks
+38% to Cold Resistance
+34% to Lightning Resistance
+21% to Chaos Resistance`,

    jewel: `Item Class: Jewels
Rarity: Rare
Crimson Heart
Ruby
--------
Item Level: 81
--------
14% increased Melee Damage
12% increased Damage with Swords
15% increased Magnitude of Bleeding you inflict
+12% to Critical Damage Bonus`,
  };

  // =========================================================================
  // 1. TAB NAVIGATION
  // =========================================================================
  function initTabs() {
    const tabs = document.querySelectorAll(".suite-tab");
    const panels = document.querySelectorAll(".suite-panel");

    tabs.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        tabs.forEach((t) => {
          const active = t.dataset.tab === target;
          t.classList.toggle("active", active);
          t.setAttribute("aria-selected", String(active));
        });
        panels.forEach((p) => {
          const active = p.id === `panel-${target}`;
          p.classList.toggle("active", active);
          p.hidden = !active;
        });
        if (target === "build" && treeRenderer) {
          requestAnimationFrame(() => treeRenderer.resizeAndDraw());
        }
      });
    });
  }

  // =========================================================================
  // 2. SECURE GEMINI PROXY HELPER (NO EXPOSED API KEYS)
  // =========================================================================
  async function callGeminiProxy(prompt, systemInstruction, model = "gemini-3.5-flash-lite") {
    const resp = await fetch(GEMINI_PROXY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: GEMINI_PUBLISHABLE_KEY,
        Authorization: `Bearer ${GEMINI_PUBLISHABLE_KEY}`,
      },
      body: JSON.stringify({
        prompt,
        systemInstruction,
        model,
      }),
    });
    if (!resp.ok) {
      throw new Error(`Gemini proxy HTTP ${resp.status}`);
    }
    const data = await resp.json();
    return (
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      data?.text ||
      "No response text returned."
    );
  }

  // =========================================================================
  // 3. POE 2 ITEM PARSER & INSTANT BUYOUT TRADE2 QUERY BUILDER
  // =========================================================================
  function stripAdvancedAnnotations(line) {
    return line
      // Strip inline PoE2 Ctrl+Alt+C roll ranges like +84(70-89) or 142(140-159)%
      .replace(/\(\s*-?\d+(?:\.\d+)?\s*[-–]\s*-?\d+(?:\.\d+)?\s*\)/g, "")
      // Strip trailing advanced notes like "— Unscalable Value" or "(augmented)"
      .replace(/\s*[—–-]\s*unscalable value\s*$/i, "")
      .replace(/\s*\(augmented\)\s*/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeMod(line) {
    return stripAdvancedAnnotations(line)
      .replace(/\s*\((implicit|enchant|rune|fractured|crafted|desecrated)\)\s*$/i, "")
      .replace(/[+-]?\d+(\.\d+)?/g, "#")
      .replace(/\+#/g, "#")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function resolveTrade2Stat(line, isWeapon = false) {
    const norm = normalizeMod(line);
    if (!norm) return null;
    if (isWeapon && state.trade2Stats[`${norm} (local)`]) {
      return state.trade2Stats[`${norm} (local)`];
    }
    if (state.trade2Stats[norm]) return state.trade2Stats[norm];
    if (state.trade2Stats[`+${norm}`]) return state.trade2Stats[`+${norm}`];

    // Common PoE2 wording aliases
    const aliases = [
      norm.replace("critical strike", "critical hit"),
      norm.replace("critical hit", "critical strike"),
      norm.replace("all elemental resistance", "all elemental resistances"),
      norm.replace("all elemental resistances", "all elemental resistance"),
    ];
    for (const a of aliases) {
      if (isWeapon && state.trade2Stats[`${a} (local)`]) return state.trade2Stats[`${a} (local)`];
      if (state.trade2Stats[a]) return state.trade2Stats[a];
    }

    // High-precision token-overlap fuzzy fallback (>= 85% overlap, same # count)
    const hashCount = (norm.match(/#/g) || []).length;
    const tokens = norm.split(/\s+/).filter((t) => t.length > 1 && t !== "#");
    if (tokens.length >= 2) {
      let bestMatch = null;
      let bestScore = 0.84;
      for (const [key, val] of Object.entries(state.trade2Stats)) {
        if ((key.match(/#/g) || []).length !== hashCount) continue;
        const kTokens = key.replace(/\s*\(local\)$/, "").split(/\s+/).filter((t) => t.length > 1 && t !== "#");
        if (!kTokens.length) continue;
        const overlap = tokens.filter((t) => kTokens.includes(t)).length;
        const score = (2 * overlap) / (tokens.length + kTokens.length);
        if (score > bestScore) {
          bestScore = score;
          bestMatch = val;
        }
      }
      if (bestMatch) return bestMatch;
    }
    return null;
  }

  function isDiscreteStat(line) {
    const low = line.toLowerCase();
    return low.includes("to level of") || low.includes("additional arrow") || low.includes("charm slot");
  }

  function isLocalWeaponDpsMod(line) {
    const low = line.toLowerCase();
    return (
      low.includes("increased physical damage") ||
      low.includes("increased attack speed") ||
      /^adds \d+ to \d+ (?:physical|fire|cold|lightning) damage$/i.test(low)
    );
  }

  function extractNumbers(line) {
    const matches = line.match(/-?\d+(\.\d+)?/g);
    return matches ? matches.map(Number) : [];
  }

  function parsePoe2Item(rawText) {
    const clean = rawText.replace(/\r/g, "").trim();
    if (!clean) return null;
    const sections = clean.split(/--------+/g).map((s) => s.trim()).filter(Boolean);
    const headerLines = sections[0].split("\n").map((l) => l.trim()).filter(Boolean);

    let itemClass = "";
    let rarity = "Rare";
    let name = "";
    let baseType = "";

    const restHeader = [];
    for (const line of headerLines) {
      if (line.startsWith("Item Class:")) itemClass = line.replace("Item Class:", "").trim();
      else if (line.startsWith("Rarity:")) rarity = line.replace("Rarity:", "").trim();
      else restHeader.push(line);
    }
    if (restHeader.length >= 2) {
      name = restHeader[0];
      baseType = restHeader[1];
    } else if (restHeader.length === 1) {
      name = restHeader[0];
      baseType = restHeader[0];
    }

    let ilvl = null;
    let aps = null;
    let physMin = 0, physMax = 0;
    let eleMin = 0, eleMax = 0;
    let critChance = null;
    let armour = 0, evasion = 0, es = 0;
    const mods = [];

    for (let i = 1; i < sections.length; i++) {
      const lines = sections[i].split("\n").map((l) => l.trim()).filter(Boolean);
      const isMeta = lines.some((l) =>
        /^(Requirements:|Item Level:|Quality:|Physical Damage:|Elemental Damage:|Chaos Damage:|Critical Hit Chance:|Attacks per Second:|Weapon Range:|Block chance:|Armour:|Evasion Rating:|Energy Shield:|Sockets:|Spirit:|Charm Slots:|Reload Time:|Note:|Limited to:|Radius:)/i.test(l)
      );

      let pendingAdv = null;
      for (const rawLine of lines) {
        // Capture Ctrl+Alt+C advanced mod headers like { Prefix Modifier "Merciless" (Tier: 1) }
        if (/^\{.*\}$/.test(rawLine)) {
          const hm = rawLine.match(/\{\s*(Prefix|Suffix|Implicit)\s+Modifier\s+"([^"]+)"(?:\s*\(Tier:\s*(\d+)\))?/i);
          if (hm) {
            pendingAdv = { type: hm[1], affix: hm[2], tier: hm[3] ? parseInt(hm[3], 10) : null };
          }
          continue;
        }
        const line = stripAdvancedAnnotations(rawLine);
        if (!line) continue;

        if (/^Item Level:\s*(\d+)/i.test(line)) {
          ilvl = parseInt(RegExp.$1, 10);
          continue;
        }
        if (/^Attacks per Second:\s*([\d.]+)/i.test(line)) {
          aps = parseFloat(RegExp.$1);
          continue;
        }
        if (/^Physical Damage:\s*(\d+)-(\d+)/i.test(line)) {
          physMin = parseInt(RegExp.$1, 10);
          physMax = parseInt(RegExp.$2, 10);
          continue;
        }
        if (/^Elemental Damage:\s*(.+)/i.test(line)) {
          const pairs = RegExp.$1.match(/(\d+)-(\d+)/g) || [];
          for (const p of pairs) {
            const [a, b] = p.split("-").map(Number);
            eleMin += a;
            eleMax += b;
          }
          continue;
        }
        if (/^Critical Hit Chance:\s*([\d.]+)%/i.test(line)) {
          critChance = parseFloat(RegExp.$1);
          continue;
        }
        if (/^Armour:\s*(\d+)/i.test(line)) { armour = parseInt(RegExp.$1, 10); continue; }
        if (/^Evasion Rating:\s*(\d+)/i.test(line)) { evasion = parseInt(RegExp.$1, 10); continue; }
        if (/^Energy Shield:\s*(\d+)/i.test(line)) { es = parseInt(RegExp.$1, 10); continue; }

        if (!isMeta && !/^(Corrupted|Unidentified|Mirrored|Split|Place into |Right click |Can only be equipped)/i.test(line)) {
          const norm = normalizeMod(line);
          const isWeap = (ITEM_CLASS_TO_TRADE2_CATEGORY[itemClass] || "").startsWith("weapon.");
          const statMatch = resolveTrade2Stat(line, isWeap);
          const nums = extractNumbers(line);
          const avgVal = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
          const discrete = isDiscreteStat(line);
          const modObj = {
            raw: line,
            norm,
            statId: statMatch ? statMatch.id : null,
            nums,
            avgVal,
            customMin: avgVal !== null && avgVal > 0 ? (discrete ? Math.round(avgVal) : Math.max(1, Math.floor(avgVal * 0.8))) : null,
            isImplicit: /\(implicit\)/i.test(line),
            isDiscrete: discrete,
            isLocalDps: isWeap && isLocalWeaponDpsMod(line),
            isEleRes: /\+?\d+%\s+to (?:fire|cold|lightning|all elemental) resistance/i.test(line) && !/\(implicit\)/i.test(line),
            advAffix: pendingAdv?.affix || null,
            advTier: pendingAdv?.tier || null,
            advType: pendingAdv?.type || null,
            tierInfo: null,
          };
          modObj.tierInfo = lookupModTierInfo(modObj, itemClass);
          mods.push(modObj);
          pendingAdv = null;
        }
      }
    }

    const tradeCategory = ITEM_CLASS_TO_TRADE2_CATEGORY[itemClass] || "";
    const pdps = aps && physMax ? Math.round(((physMin + physMax) / 2) * aps) : 0;
    const edps = aps && eleMax ? Math.round(((eleMin + eleMax) / 2) * aps) : 0;
    const tdps = pdps + edps;

    // Synthesize Total Elemental Resistance pseudo mod when item has Fire/Cold/Lightning/All Ele Res
    let totalEleRes = 0;
    for (const m of mods) {
      if (!m.isEleRes) continue;
      const low = m.raw.toLowerCase();
      if (low.includes("all elemental")) totalEleRes += (m.avgVal || 0) * 3;
      else totalEleRes += m.avgVal || 0;
    }
    if (totalEleRes >= 25) {
      const roundedEle = Math.round(totalEleRes);
      mods.unshift({
        raw: `Total Elemental Resistance: +${roundedEle}% (pseudo rollup)`,
        norm: "+#% total elemental resistance",
        statId: "pseudo.pseudo_total_elemental_resistance",
        nums: [roundedEle],
        avgVal: roundedEle,
        customMin: Math.max(1, Math.floor(roundedEle * 0.8)),
        isImplicit: false,
        isDiscrete: false,
        isLocalDps: false,
        isEleRes: false,
        isPseudo: true,
      });
    }

    return {
      itemClass,
      tradeCategory,
      rarity,
      name,
      baseType,
      ilvl,
      aps,
      critChance,
      pdps,
      edps,
      tdps,
      armour,
      evasion,
      es,
      mods,
    };
  }

  function evaluateMetaSignals(item) {
    const badges = [];
    const allText = item.mods.map((m) => m.raw.toLowerCase()).join(" | ");
    const isUnique = item.rarity.toLowerCase() === "unique";

    if (isUnique) {
      badges.push({ text: "High Reliability · Fixed Unique Rolls", warn: false });
    } else if (item.tradeCategory.startsWith("weapon.") && (item.pdps >= 300 || item.tdps >= 350)) {
      badges.push({ text: "Med-High Reliability · Weapon DPS + Chase Comps", warn: false });
    } else {
      badges.push({ text: "Rare Multi-Mod · Toggle mods if 0 comps", warn: true });
    }

    if (/\+[3-6] to level of all melee skills/.test(allText) || (item.tradeCategory === "accessory.amulet" && /\+[2-4] to level of all melee/.test(allText))) {
      badges.push({ text: "🔥 Master at Arms 1.0 Meta Tax", warn: false });
    }
    if (/\+[4-6] to level of all projectile skills/.test(allText) || item.baseType === "Dualstring Bow") {
      badges.push({ text: "🏹 Dualstring / Proj Meta Demand", warn: false });
    }
    if (/\+[4-6] to level of all (?:lightning|spell)/.test(allText)) {
      badges.push({ text: "⚡ Spell / Archmage Meta Demand", warn: false });
    }
    if (/to spirit/.test(allText) && /\+\d+ to level of all minion/.test(allText)) {
      badges.push({ text: "👻 Spirit / Minion Meta Demand", warn: false });
    }
    if (/chaos resistance/.test(allText)) {
      badges.push({ text: "💀 Chaos Res Endgame Premium", warn: false });
    }
    if (!isUnique && item.mods.length <= 3 && item.tdps < 250) {
      badges.push({ text: "⚠️ Starter Rare (1.0 High Supply)", warn: true });
    }
    return badges;
  }

  function buildInstantBuyoutQuery(item) {
    const lockExactBase = document.getElementById("lockExactBase")?.checked;
    const query = {
      query: {
        status: { option: "securable" }, // INSTANT BUYOUT ONLY — NO WHISPER LISTINGS
        stats: [{ type: "and", filters: [] }],
        filters: {},
      },
      sort: { price: "asc" },
      engine: "new",
    };

    if (item.rarity.toLowerCase() === "unique" && item.name) {
      query.query.name = item.name;
      if (item.baseType && item.baseType !== item.name) query.query.type = item.baseType;
    } else {
      if (lockExactBase && item.baseType) {
        query.query.type = item.baseType;
      } else if (item.tradeCategory) {
        query.query.filters.type_filters = { filters: { category: { option: item.tradeCategory } } };
      } else if (item.baseType) {
        query.query.type = item.baseType;
      }
    }

    item.mods.forEach((m, idx) => {
      if (!state.selectedModIndices.has(idx) || !m.statId) return;
      const filter = { id: m.statId, disabled: false };
      if (m.customMin !== null && m.customMin !== "" && !Number.isNaN(Number(m.customMin)) && Number(m.customMin) > 0) {
        filter.value = { min: Number(m.customMin) };
      }
      query.query.stats[0].filters.push(filter);
    });

    if (state.weaponDpsFilter.enabled && state.weaponDpsFilter.min > 0) {
      query.query.filters.equipment_filters = {
        filters: { [state.weaponDpsFilter.type]: { min: Number(state.weaponDpsFilter.min) } },
      };
    }

    if (!Object.keys(query.query.filters).length) delete query.query.filters;
    return query;
  }

  function updateTradeButtonLabel() {
    const btn = document.getElementById("btnOpenTrade2");
    if (!btn || !state.parsedItem) return;
    const q = buildInstantBuyoutQuery(state.parsedItem);
    const statCount = q.query.stats[0].filters.length;
    const dpsCount = q.query.filters?.equipment_filters ? 1 : 0;
    const total = statCount + dpsCount;
    btn.textContent = `Open Instant Buyout on Trade2 (${total} filter${total === 1 ? "" : "s"}) ↗`;
  }

  function renderParsedItem() {
    const item = state.parsedItem;
    const summaryEl = document.getElementById("parsedItemSummary");
    const modsEl = document.getElementById("parsedModsList");
    const rollPct = Number(document.getElementById("rollPctSlider").value);

    if (!item) {
      summaryEl.className = "item-summary-box empty-state";
      summaryEl.textContent = "Paste an item on the left (or click a Sample button) to inspect its DPS, defenses, matched PoE2 Trade2 stat IDs, and Instant Buyout search filters.";
      modsEl.innerHTML = "";
      document.getElementById("btnOpenTrade2").disabled = true;
      document.getElementById("btnCopyTradeJson").disabled = true;
      document.getElementById("btnAiAppraise").disabled = true;
      return;
    }

    const titleClass =
      item.rarity.toLowerCase() === "unique"
        ? "item-title-unique"
        : item.rarity.toLowerCase() === "magic"
        ? "item-title-magic"
        : "item-title-rare";

    const metrics = [];
    if (item.ilvl) metrics.push(`<span class="metric-pill">iLvl ${item.ilvl}</span>`);
    if (item.pdps) metrics.push(`<span class="metric-pill text-gold">pDPS: ${item.pdps}</span>`);
    if (item.edps) metrics.push(`<span class="metric-pill">eDPS: ${item.edps}</span>`);
    if (item.tdps && item.edps) metrics.push(`<span class="metric-pill text-emerald">tDPS: ${item.tdps}</span>`);
    if (item.critChance) metrics.push(`<span class="metric-pill">Crit: ${item.critChance}%</span>`);
    if (item.armour) metrics.push(`<span class="metric-pill">Armour: ${item.armour}</span>`);
    if (item.evasion) metrics.push(`<span class="metric-pill">Evasion: ${item.evasion}</span>`);
    if (item.es) metrics.push(`<span class="metric-pill">ES: ${item.es}</span>`);

    const metaBadges = evaluateMetaSignals(item)
      .map((b) => `<span class="meta-badge ${b.warn ? "meta-badge-warn" : ""}">${escapeHtml(b.text)}</span>`)
      .join("");

    // Direct live economy lookup for Currencies / Lineage Support Gems
    const liveMatch = state.economy?.items?.find(
      (x) => x.name.toLowerCase() === (item.name || "").toLowerCase() || x.name.toLowerCase() === (item.baseType || "").toLowerCase()
    );
    const liveBadge = liveMatch
      ? `<span class="metric-pill text-emerald">Live Exchange: ${liveMatch.div >= 1 ? `${liveMatch.div.toFixed(2)} Div` : `${liveMatch.chaos.toFixed(1)}c`} (${liveMatch.chg >= 0 ? "+" : ""}${liveMatch.chg}% 7d)</span>`
      : "";

    summaryEl.className = "item-summary-box";
    summaryEl.innerHTML = `
      <div class="${titleClass}">${escapeHtml(item.name || item.baseType)}</div>
      <div class="muted-small">${escapeHtml(item.baseType)} · ${escapeHtml(item.itemClass || item.rarity)}${item.tradeCategory ? ` (<code>${escapeHtml(item.tradeCategory)}</code>)` : ""}</div>
      <div class="item-metrics">${metrics.join("")}${liveBadge}</div>
      <div class="meta-badges-row">${metaBadges}</div>
    `;

    const dpsRowHtml =
      item.tradeCategory.startsWith("weapon.") && (item.pdps > 0 || item.edps > 0)
        ? `
          <div class="mod-row mod-row-dps">
            <label>
              <input type="checkbox" id="cbWeaponDps" ${state.weaponDpsFilter.enabled ? "checked" : ""}>
              <span><strong>Weapon ${state.weaponDpsFilter.type === "pdps" ? "Physical DPS (pDPS)" : "Total DPS (tDPS)"}</strong></span>
            </label>
            <div class="mod-right-controls">
              <span class="muted-small">min ≥</span>
              <input type="number" class="mod-min-input" id="inpWeaponDpsMin" value="${state.weaponDpsFilter.min}" min="1">
            </div>
          </div>
        `
        : "";

    modsEl.innerHTML =
      dpsRowHtml +
      item.mods
        .map((m, idx) => {
          const checked = state.selectedModIndices.has(idx) ? "checked" : "";
          const badge = !m.statId
            ? `<span class="mod-tag-ai" title="Included in Gemini AI Appraisal; no exact Trade2 stat ID">AI-only</span>`
            : m.isLocalDps
            ? `<span class="muted-small">covered by DPS</span>`
            : m.isDiscrete
            ? `<span class="mod-min-val">exact</span>`
            : "";
          const minInput =
            m.avgVal !== null && m.avgVal > 0
              ? `<span class="muted-small">min ≥</span><input type="number" class="mod-min-input" data-mod-min-idx="${idx}" value="${m.customMin ?? ""}" min="0" step="1">`
              : `<span class="mod-min-val">exact</span>`;
          const ti = m.tierInfo;
          const tierClass = ti ? (ti.tier === 1 ? "tier-t1" : ti.tier === 2 ? "tier-t2" : ti.tier === 3 ? "tier-t3" : "tier-tlow") : "";
          const tierPill = ti
            ? `<span class="tier-pill ${tierClass}" title="${escapeHtml(`${ti.p === "P" ? "Prefix" : "Suffix"} "${ti.affix}" · iLvl ${ti.lvl} · Tier ${ti.tier} of ${ti.totalTiers}`)}">T${ti.tier}</span><span class="affix-ps-pill">${ti.p}</span>`
            : "";

          let tierSubHtml = "";
          if (ti) {
            const minTierHit = m.customMin !== null && m.customMin !== "" ? getTierForValue(ti.ladder, m.customMin) : null;
            const droppedTier = minTierHit && minTierHit.tier > ti.tier;
            const snapBtn = droppedTier
              ? `<button type="button" class="btn-snap-tier" data-snap-idx="${idx}" data-snap-val="${ti.min}" title="Your search min (${m.customMin}) drops down into T${minTierHit.tier}. Click to snap to T${ti.tier} floor (${ti.min}).">⚠ Min=T${minTierHit.tier} · Snap T${ti.tier} (${ti.min})</button>`
              : "";
            const nextTxt = ti.nextTier ? ` · Next T${ti.nextTier.tier}: ${ti.nextTier.rng}` : " · ★ Top Slot Tier";
            const topTxt = ti.tier > 1 ? ` · T1 Max: ${ti.topTier.rng}` : "";
            tierSubHtml = `
              <div class="mod-tier-meta">
                <div class="tier-bar-track" title="${ti.pctInTier}% within T${ti.tier} (${ti.rng})"><div class="tier-bar-fill ${tierClass}" style="width:${ti.pctInTier}%"></div></div>
                <span>T${ti.tier}/${ti.totalTiers} [${escapeHtml(ti.rng)}] · iLvl ${ti.lvl}${escapeHtml(nextTxt)}${escapeHtml(topTxt)}</span>
                ${snapBtn}
              </div>
            `;
          }

          return `
            <div class="mod-row mod-row-stacked">
              <div class="mod-row-top">
                <label>
                  <input type="checkbox" data-mod-idx="${idx}" ${checked}>
                  ${tierPill}
                  <span>${escapeHtml(m.raw)}</span>
                </label>
                <div class="mod-right-controls">
                  ${badge}
                  ${minInput}
                </div>
              </div>
              ${tierSubHtml}
            </div>
          `;
        })
        .join("");

    const cbDps = document.getElementById("cbWeaponDps");
    const inpDps = document.getElementById("inpWeaponDpsMin");
    if (cbDps) {
      cbDps.addEventListener("change", () => {
        state.weaponDpsFilter.enabled = cbDps.checked;
        updateTradeButtonLabel();
      });
    }
    if (inpDps) {
      inpDps.addEventListener("input", () => {
        state.weaponDpsFilter.min = Number(inpDps.value) || 0;
        updateTradeButtonLabel();
      });
    }

    modsEl.querySelectorAll("input[type='checkbox'][data-mod-idx]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const idx = Number(cb.dataset.modIdx);
        if (cb.checked) state.selectedModIndices.add(idx);
        else state.selectedModIndices.delete(idx);
        updateTradeButtonLabel();
      });
    });

    modsEl.querySelectorAll("input.mod-min-input[data-mod-min-idx]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.dataset.modMinIdx);
        if (item.mods[idx]) {
          item.mods[idx].customMin = inp.value === "" ? null : Number(inp.value);
          updateTradeButtonLabel();
        }
      });
      inp.addEventListener("change", () => renderParsedItem());
    });

    modsEl.querySelectorAll("button.btn-snap-tier[data-snap-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.snapIdx);
        const val = Number(btn.dataset.snapVal);
        if (item.mods[idx]) {
          item.mods[idx].customMin = val;
          renderParsedItem();
        }
      });
    });

    const mappedCount = item.mods.filter((m) => m.statId).length;
    const fb = document.getElementById("parseFeedback");
    if (fb) fb.textContent = `✓ ${item.mods.length} mods (${mappedCount} mapped to Trade2)`;
    const toolbar = document.getElementById("modsToolbar");
    if (toolbar) toolbar.hidden = false;

    document.getElementById("btnOpenTrade2").disabled = false;
    document.getElementById("btnCopyTradeJson").disabled = false;
    document.getElementById("btnAiAppraise").disabled = false;
    updateTradeButtonLabel();
  }

  let reanalyzeCurrentItem = null;

  function initPriceChecker() {
    const input = document.getElementById("itemPasteInput");
    const slider = document.getElementById("rollPctSlider");
    const pctDisplay = document.getElementById("rollPctDisplay");

    const applySmartDefaults = (item, rollPct) => {
      state.selectedModIndices.clear();
      const ratio = rollPct / 100;
      const isWeap = item.tradeCategory.startsWith("weapon.") && (item.pdps > 0 || item.edps > 0);
      if (isWeap) {
        const usePdps = item.pdps >= item.edps && item.pdps > 0;
        state.weaponDpsFilter = {
          enabled: true,
          type: usePdps ? "pdps" : "dps",
          min: Math.max(1, Math.floor((usePdps ? item.pdps : item.tdps) * ratio)),
        };
      } else {
        state.weaponDpsFilter = { enabled: false, type: "pdps", min: 0 };
      }

      const hasPseudoEle = item.mods.some((m) => m.isEleRes) && item.mods.some((m) => m.isPseudo);
      item.mods.forEach((m, idx) => {
        if (m.avgVal !== null && m.avgVal > 0) {
          m.customMin = m.isDiscrete ? Math.round(m.avgVal) : Math.max(1, Math.floor(m.avgVal * ratio));
        }
        if (!m.statId) return;
        if (isWeap && m.isLocalDps) return; // covered by weapon pDPS / tDPS
        if (hasPseudoEle && m.isEleRes) return; // covered by Total Elemental Resistance pseudo
        state.selectedModIndices.add(idx);
      });
    };

    const analyze = (flash = false) => {
      const raw = input.value;
      const rollPct = Number(slider.value);
      state.parsedItem = parsePoe2Item(raw);
      const lockBaseCb = document.getElementById("lockExactBase");
      if (state.parsedItem) {
        if (lockBaseCb) lockBaseCb.checked = CHASE_BASES.has(state.parsedItem.baseType);
        applySmartDefaults(state.parsedItem, rollPct);
      } else {
        state.selectedModIndices.clear();
        state.weaponDpsFilter = { enabled: false, type: "pdps", min: 0 };
        const toolbar = document.getElementById("modsToolbar");
        if (toolbar) toolbar.hidden = true;
      }
      renderParsedItem();
      if (flash && state.parsedItem) {
        const card = document.getElementById("parsedItemSummary")?.closest(".glass-card");
        if (card) {
          card.classList.remove("card-flash");
          void card.offsetWidth;
          card.classList.add("card-flash");
        }
      }
    };
    reanalyzeCurrentItem = analyze;

    document.getElementById("btnParseItem").addEventListener("click", () => analyze(true));
    input.addEventListener("paste", () => setTimeout(() => analyze(true), 30));

    slider.addEventListener("input", () => {
      const rollPct = Number(slider.value);
      pctDisplay.textContent = `${rollPct}%`;
      if (state.parsedItem) {
        const ratio = rollPct / 100;
        if (state.weaponDpsFilter.enabled) {
          const baseDps = state.weaponDpsFilter.type === "pdps" ? state.parsedItem.pdps : state.parsedItem.tdps;
          state.weaponDpsFilter.min = Math.max(1, Math.floor(baseDps * ratio));
        }
        state.parsedItem.mods.forEach((m) => {
          if (m.avgVal !== null && m.avgVal > 0) {
            m.customMin = m.isDiscrete ? Math.round(m.avgVal) : Math.max(1, Math.floor(m.avgVal * ratio));
          }
        });
        renderParsedItem();
      }
    });

    document.getElementById("btnModsSnapTier")?.addEventListener("click", () => {
      if (!state.parsedItem) return;
      state.parsedItem.mods.forEach((m, idx) => {
        if (state.selectedModIndices.has(idx) && m.tierInfo && m.tierInfo.min > 0) {
          m.customMin = m.tierInfo.min;
        }
      });
      renderParsedItem();
    });
    document.getElementById("btnModsSmart")?.addEventListener("click", () => {
      if (!state.parsedItem) return;
      applySmartDefaults(state.parsedItem, Number(slider.value));
      renderParsedItem();
    });
    document.getElementById("btnModsAll")?.addEventListener("click", () => {
      if (!state.parsedItem) return;
      state.parsedItem.mods.forEach((_, idx) => state.selectedModIndices.add(idx));
      renderParsedItem();
    });
    document.getElementById("btnModsNone")?.addEventListener("click", () => {
      if (!state.parsedItem) return;
      state.selectedModIndices.clear();
      state.weaponDpsFilter.enabled = false;
      renderParsedItem();
    });

    document.querySelectorAll(".sample-btns [data-sample]").forEach((btn) => {
      btn.addEventListener("click", () => {
        input.value = SAMPLES[btn.dataset.sample] || "";
        analyze(true);
      });
    });

    document.getElementById("btnClearItem").addEventListener("click", () => {
      input.value = "";
      state.parsedItem = null;
      document.getElementById("aiAppraisalBox").hidden = true;
      const toolbar = document.getElementById("modsToolbar");
      if (toolbar) toolbar.hidden = true;
      renderParsedItem();
    });

    document.getElementById("btnOpenTrade2").addEventListener("click", () => {
      if (!state.parsedItem) return;
      const q = buildInstantBuyoutQuery(state.parsedItem);
      const hasFilters = q.query.stats[0].filters.length > 0 || Boolean(q.query.filters?.equipment_filters) || state.parsedItem.rarity.toLowerCase() === "unique";
      if (!hasFilters) {
        alert("Select at least 1 mod (or Weapon DPS) in the Mods Breakdown before opening Trade2, otherwise PoE 2 Trade will open a generic search.");
        return;
      }
      const url = `${TRADE2_BASE}?q=${encodeURIComponent(JSON.stringify(q))}`;
      window.open(url, "_blank", "noopener");
    });

    document.getElementById("btnCopyTradeJson").addEventListener("click", async () => {
      if (!state.parsedItem) return;
      const q = buildInstantBuyoutQuery(state.parsedItem);
      await navigator.clipboard.writeText(JSON.stringify(q, null, 2));
      const btn = document.getElementById("btnCopyTradeJson");
      btn.textContent = "Copied Instant Buyout JSON ✓";
      setTimeout(() => (btn.textContent = "Copy Trade2 JSON"), 1800);
    });

    document.getElementById("btnAiAppraise").addEventListener("click", async () => {
      if (!state.parsedItem) return;
      const box = document.getElementById("aiAppraisalBox");
      const body = document.getElementById("aiAppraisalBody");
      const badge = document.getElementById("aiEstPrice");
      box.hidden = false;
      badge.textContent = "Analyzing...";
      body.textContent = "Querying Gemini via GLG secure Render proxy...";

      const selectedLines = [];
      if (state.weaponDpsFilter.enabled && state.weaponDpsFilter.min > 0) {
        selectedLines.push(`- Weapon ${state.weaponDpsFilter.type.toUpperCase()} >= ${state.weaponDpsFilter.min}`);
      }
      state.parsedItem.mods.forEach((m, idx) => {
        if (!state.selectedModIndices.has(idx)) return;
        const minTxt = m.customMin ? ` (target min >= ${m.customMin})` : "";
        const tierTxt = m.tierInfo ? ` [T${m.tierInfo.tier}/${m.tierInfo.totalTiers} ${m.tierInfo.p === "P" ? "Prefix" : "Suffix"} "${m.tierInfo.affix}", range ${m.tierInfo.rng}, slot T1 max ${m.tierInfo.topTier.rng}]` : "";
        selectedLines.push(`- ${m.raw}${minTxt}${tierTxt}`);
      });
      const lockBase = document.getElementById("lockExactBase")?.checked;

      try {
        const divChaos = state.economy?.rates?.chaos || 19.6;
        const divEx = state.economy?.rates?.exalted || 353;
        const text = await callGeminiProxy(
          `Appraise this Path of Exile 2 (Patch 1.0 - Conquerors of Wraeclast) item for Instant Buyout market value.\nLIVE EXCHANGE RATES: 1 Divine Orb = ${divChaos} Chaos Orbs = ${divEx} Exalted Orbs.\nSEARCH SCOPE: ${lockBase ? `Exact Base (${state.parsedItem.baseType})` : `Category (${state.parsedItem.tradeCategory || state.parsedItem.itemClass})`}\nUSER'S TARGETED COMP FILTERS (focus your primary price range strictly on these selected mods & min rolls):\n${selectedLines.length ? selectedLines.join("\n") : "(All mods)"}\n\nProvide:\n1) Targeted Instant Buyout Price Range (strictly for the user's selected filters above)\n2) Full-Item Upside (if extra unchecked mods or open affixes add value)\n3) Key 1.0 Meta Demand & Crafting/Rune Tip.\n\nFULL ITEM:\n${input.value}`,
          "You are an expert Path of Exile 2 (1.0 Conquerors of Wraeclast) trade appraiser. Never confuse PoE 1 mechanics with PoE 2. Be concise, practical, and give realistic Instant Buyout prices."
        );
        badge.textContent = "Targeted Appraisal Ready";
        body.textContent = text;
      } catch (err) {
        badge.textContent = "Proxy Offline";
        body.textContent = `Could not reach Render Gemini proxy (${err.message}). Your Instant Buyout Trade2 search button above still works directly!`;
      }
    });
  }

  // =========================================================================
  // 4. TAB 2: AI WEIGHTED TRADE SEARCH (INSTANT BUYOUT ONLY)
  // =========================================================================
  const WEIGHT_PRESETS = {
    phys_bleed: [
      { text: "+# to Level of all Melee Skills", weight: 45 },
      { text: "#% increased Physical Damage", weight: 1.0 },
      { text: "+# to maximum Life", weight: 0.8 },
      { text: "+#% to Chaos Resistance", weight: 1.5 },
      { text: "#% increased Magnitude of Bleeding you inflict", weight: 1.4 },
    ],
    ele_attack: [
      { text: "#% increased Elemental Damage with Attack Skills", weight: 1.2 },
      { text: "#% increased Attack Speed", weight: 2.5 },
      { text: "+#% to Critical Damage Bonus", weight: 1.6 },
      { text: "+# to maximum Life", weight: 0.8 },
      { text: "+#% to all Elemental Resistances", weight: 2.2 },
    ],
    spell_crit: [
      { text: "+# to Level of all Spell Skills", weight: 45 },
      { text: "#% increased Spell Damage", weight: 1.0 },
      { text: "#% increased Cast Speed", weight: 2.5 },
      { text: "+# to maximum Mana", weight: 0.6 },
      { text: "+# to maximum Energy Shield", weight: 0.7 },
    ],
    minion_spirit: [
      { text: "+# to Spirit", weight: 2.8 },
      { text: "+# to Level of all Minion Skills", weight: 45 },
      { text: "Minions deal #% increased Damage", weight: 1.2 },
      { text: "+# to maximum Life", weight: 0.8 },
      { text: "+#% to all Elemental Resistances", weight: 2.0 },
    ],
    res_life: [
      { text: "+# to maximum Life", weight: 1.0 },
      { text: "+#% to Fire Resistance", weight: 1.1 },
      { text: "+#% to Cold Resistance", weight: 1.1 },
      { text: "+#% to Lightning Resistance", weight: 1.1 },
      { text: "+#% to Chaos Resistance", weight: 1.8 },
    ],
  };

  function renderWeightsTable() {
    const tbody = document.getElementById("weightsTableBody");
    tbody.innerHTML = state.weightedStats
      .map(
        (row, idx) => `
        <tr>
          <td><input type="text" data-w-idx="${idx}" data-w-field="text" value="${escapeHtml(row.text)}"></td>
          <td><input type="number" step="0.1" data-w-idx="${idx}" data-w-field="weight" value="${row.weight}"></td>
          <td><button class="btn-mini btn-ghost" data-w-del="${idx}" title="Remove">×</button></td>
        </tr>
      `
      )
      .join("");

    tbody.querySelectorAll("input").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.dataset.wIdx);
        const field = inp.dataset.wField;
        state.weightedStats[idx][field] = field === "weight" ? Number(inp.value) : inp.value;
      });
    });

    tbody.querySelectorAll("[data-w-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.weightedStats.splice(Number(btn.dataset.wDel), 1);
        renderWeightsTable();
      });
    });
  }

  function buildWeightedTradeQuery() {
    const slot = document.getElementById("wsSlot").value;
    const maxPrice = Number(document.getElementById("wsMaxPrice").value) || 50;
    const currency = document.getElementById("wsCurrency").value;
    const minWeight = Number(document.getElementById("wsMinWeight").value) || 0;

    const filters = [];
    for (const row of state.weightedStats) {
      const norm = normalizeMod(row.text);
      const match = state.trade2Stats[norm];
      if (match) {
        filters.push({ id: match.id, value: { weight: Number(row.weight) || 1 } });
      }
    }

    return {
      query: {
        status: { option: "securable" }, // INSTANT BUYOUT ONLY
        filters: {
          type_filters: { filters: { category: { option: slot } } },
          trade_filters: {
            filters: {
              price: { max: maxPrice, option: currency },
            },
          },
        },
        stats: [
          {
            type: "weight",
            value: { min: minWeight },
            filters,
          },
        ],
      },
      sort: { "statgroup.0": "desc" },
    };
  }

  function initWeightedSearch() {
    const presetSel = document.getElementById("wsPreset");
    const loadPreset = () => {
      state.weightedStats = (WEIGHT_PRESETS[presetSel.value] || []).map((x) => ({ ...x }));
      renderWeightsTable();
    };
    presetSel.addEventListener("change", loadPreset);
    loadPreset();

    document.getElementById("btnAddWeightRow").addEventListener("click", () => {
      state.weightedStats.push({ text: "+# to maximum Life", weight: 1.0 });
      renderWeightsTable();
    });

    document.getElementById("btnOpenWeightedTrade").addEventListener("click", () => {
      const q = buildWeightedTradeQuery();
      window.open(`${TRADE2_BASE}?q=${encodeURIComponent(JSON.stringify(q))}`, "_blank", "noopener");
    });

    document.getElementById("btnCopyWeightedJson").addEventListener("click", async () => {
      const q = buildWeightedTradeQuery();
      await navigator.clipboard.writeText(JSON.stringify(q, null, 2));
      const btn = document.getElementById("btnCopyWeightedJson");
      btn.textContent = "Copied ✓";
      setTimeout(() => (btn.textContent = "Copy Trade2 JSON"), 1600);
    });

    document.getElementById("btnAiDesignWeights").addEventListener("click", async () => {
      const goal = document.getElementById("wsAiGoal").value.trim() || "Best endgame upgrade for this slot";
      const slot = document.getElementById("wsSlot").value;
      const notesBox = document.getElementById("wsAiNotes");
      const notesBody = document.getElementById("wsAiNotesBody");
      notesBox.hidden = false;
      notesBody.textContent = "Asking Gemini to design PoE 2 Instant Buyout stat weights...";

      try {
        const text = await callGeminiProxy(
          `Design a PoE 2 (1.0) weighted Trade2 search for slot "${slot}" with goal: "${goal}". Give 5-7 exact PoE2 mod templates using # for numbers (e.g. "+# to maximum Life") with recommended numeric weights, and a brief 2-sentence explanation.`,
          "You are a Path of Exile 2 (1.0) trade search architect. Keep answers concise and strictly PoE2."
        );
        notesBody.textContent = text;
      } catch (err) {
        notesBody.textContent = `Render Gemini proxy unavailable (${err.message}). You can still edit weights manually and open Instant Buyout Trade2.`;
      }
    });
  }

  // =========================================================================
  // 5. TAB 3: BUILD IMPORTER + 60 FPS INTERACTIVE PASSIVE TREE VIEWER
  // =========================================================================
  class PassiveTreeRenderer {
    constructor(canvas, wrap, tooltip) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.wrap = wrap;
      this.tooltip = tooltip;

      this.nodes = {};
      this.nodeList = [];
      this.edges = [];
      this.searchMatches = new Set();

      this.camX = 0;
      this.camY = 0;
      this.scale = 0.045;
      this.dragging = false;
      this.lastX = 0;
      this.lastY = 0;
      this.hoveredNode = null;

      this._bindEvents();
    }

    setData(treeJson) {
      this.nodes = treeJson.nodes || {};
      this.nodeList = Object.entries(this.nodes).map(([id, n]) => ({ id: Number(id), ...n }));
      this.edges = [];
      const seen = new Set();

      for (const node of this.nodeList) {
        if (!node.c) continue;
        for (const targetId of node.c) {
          const target = this.nodes[String(targetId)];
          if (!target) continue;
          const key = node.id < targetId ? `${node.id}-${targetId}` : `${targetId}-${node.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          this.edges.push([node, { id: targetId, ...target }]);
        }
      }

      document.getElementById("treeStatsLabel").textContent = `${this.nodeList.length.toLocaleString()} nodes · PoE 2 v${treeJson.version || "1.0"}`;
      this.resizeAndDraw();
    }

    _bindEvents() {
      this.canvas.addEventListener("mousedown", (e) => {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      });
      window.addEventListener("mouseup", () => (this.dragging = false));
      window.addEventListener("mousemove", (e) => {
        if (this.dragging) {
          const dx = e.clientX - this.lastX;
          const dy = e.clientY - this.lastY;
          this.camX -= dx / this.scale;
          this.camY -= dy / this.scale;
          this.lastX = e.clientX;
          this.lastY = e.clientY;
          this.draw();
        } else {
          this._handleHover(e);
        }
      });

      this.canvas.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.15 : 0.87;
          this.zoom(factor);
        },
        { passive: false }
      );

      window.addEventListener("resize", () => this.resizeAndDraw());
    }

    zoom(factor) {
      this.scale = Math.min(0.45, Math.max(0.018, this.scale * factor));
      this.draw();
    }

    resetView() {
      this.camX = 0;
      this.camY = 0;
      this.scale = 0.045;
      this.draw();
    }

    fitAllocated() {
      const ids = Array.from(state.allocatedNodes);
      if (!ids.length) return this.resetView();
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      let count = 0;
      for (const id of ids) {
        const n = this.nodes[String(id)];
        if (!n) continue;
        if (n.x < minX) minX = n.x;
        if (n.x > maxX) maxX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.y > maxY) maxY = n.y;
        count++;
      }
      if (!count) return this.resetView();
      this.camX = (minX + maxX) / 2;
      this.camY = (minY + maxY) / 2;
      const span = Math.max(maxX - minX, maxY - minY, 1200);
      const minDim = Math.min(this.canvas.width, this.canvas.height) / (window.devicePixelRatio || 1);
      this.scale = Math.min(0.28, Math.max(0.03, (minDim * 0.78) / span));
      this.draw();
    }

    setSearch(query) {
      this.searchMatches.clear();
      const q = query.trim().toLowerCase();
      if (q.length >= 2) {
        for (const n of this.nodeList) {
          const hay = `${n.n || ""} ${(n.s || []).join(" ")}`.toLowerCase();
          if (hay.includes(q)) this.searchMatches.add(n.id);
        }
      }
      this.draw();
    }

    resizeAndDraw() {
      const rect = this.wrap.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.floor(rect.width * dpr);
      this.canvas.height = Math.floor(rect.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.draw();
    }

    worldToScreen(wx, wy) {
      const w = this.wrap.clientWidth;
      const h = this.wrap.clientHeight;
      return [(wx - this.camX) * this.scale + w / 2, (wy - this.camY) * this.scale + h / 2];
    }

    screenToWorld(sx, sy) {
      const w = this.wrap.clientWidth;
      const h = this.wrap.clientHeight;
      return [(sx - w / 2) / this.scale + this.camX, (sy - h / 2) / this.scale + this.camY];
    }

    _handleHover(e) {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      if (sx < 0 || sy < 0 || sx > rect.width || sy > rect.height) {
        this.tooltip.hidden = true;
        return;
      }

      const [wx, wy] = this.screenToWorld(sx, sy);
      const hitRadius = Math.max(90, 14 / this.scale);
      const hitSq = hitRadius * hitRadius;

      let best = null;
      let bestD = hitSq;
      for (const n of this.nodeList) {
        const dx = n.x - wx;
        const dy = n.y - wy;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }

      if (best) {
        this.hoveredNode = best;
        const typeNames = { K: "Keystone", N: "Notable", S: "Jewel Socket", A: "Ascendancy", C: "Class Start", n: "Passive" };
        const statsHtml = (best.s || []).map((s) => `<li>${escapeHtml(s)}</li>`).join("");
        const extra = best.uc ? `<div style="color:#fde047;margin-top:4px;font-size:0.72rem;">★ Hidden Unlock Node (Y-Chain)</div>` : "";
        this.tooltip.innerHTML = `
          <div class="tt-name">${escapeHtml(best.n || `Node #${best.id}`)}</div>
          <div class="tt-type">${typeNames[best.t] || "Passive"}${best.a ? ` · ${escapeHtml(best.a)}` : ""}</div>
          ${statsHtml ? `<ul class="tt-stats">${statsHtml}</ul>` : ""}
          ${extra}
        `;
        this.tooltip.style.left = `${Math.min(rect.width - 330, sx + 16)}px`;
        this.tooltip.style.top = `${Math.max(10, Math.min(rect.height - 140, sy - 10))}px`;
        this.tooltip.hidden = false;
      } else {
        this.hoveredNode = null;
        this.tooltip.hidden = true;
      }
    }

    draw() {
      const ctx = this.ctx;
      const w = this.wrap.clientWidth;
      const h = this.wrap.clientHeight;
      ctx.clearRect(0, 0, w, h);

      // 1. Edges
      for (const [a, b] of this.edges) {
        const [ax, ay] = this.worldToScreen(a.x, a.y);
        const [bx, by] = this.worldToScreen(b.x, b.y);
        if ((ax < -50 && bx < -50) || (ax > w + 50 && bx > w + 50) || (ay < -50 && by < -50) || (ay > h + 50 && by > h + 50)) continue;

        const bothAlloc = state.allocatedNodes.has(a.id) && state.allocatedNodes.has(b.id);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        if (bothAlloc) {
          const isWs2 = state.weaponSet2.has(a.id) || state.weaponSet2.has(b.id);
          const isWs3 = state.weaponSet3.has(a.id) || state.weaponSet3.has(b.id);
          ctx.strokeStyle = isWs3 ? "#a78bfa" : isWs2 ? "#38bdf8" : "#fbbf24";
          ctx.lineWidth = Math.max(1.5, 42 * this.scale);
        } else {
          ctx.strokeStyle = "rgba(180, 160, 120, 0.14)";
          ctx.lineWidth = Math.max(0.6, 16 * this.scale);
        }
        ctx.stroke();
      }

      // 2. Nodes
      for (const n of this.nodeList) {
        const [sx, sy] = this.worldToScreen(n.x, n.y);
        if (sx < -30 || sx > w + 30 || sy < -30 || sy > h + 30) continue;

        const isAlloc = state.allocatedNodes.has(n.id);
        const isSearch = this.searchMatches.has(n.id);
        const baseR = n.t === "K" ? 95 : n.t === "N" ? 68 : n.t === "S" ? 62 : n.t === "C" ? 110 : 42;
        const r = Math.max(2, baseR * this.scale);

        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);

        if (isSearch) {
          ctx.fillStyle = "#34d399";
          ctx.fill();
          ctx.beginPath();
          ctx.arc(sx, sy, r + 4, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(52, 211, 153, 0.75)";
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (isAlloc) {
          if (state.weaponSet3.has(n.id)) ctx.fillStyle = "#a78bfa";
          else if (state.weaponSet2.has(n.id)) ctx.fillStyle = "#38bdf8";
          else if (state.weaponSet1.has(n.id)) ctx.fillStyle = "#f97316";
          else ctx.fillStyle = n.t === "K" ? "#fde047" : "#fbbf24";
          ctx.fill();
        } else {
          ctx.fillStyle =
            n.t === "K"
              ? "rgba(253, 224, 71, 0.35)"
              : n.t === "N"
              ? "rgba(212, 175, 55, 0.28)"
              : n.t === "S"
              ? "rgba(56, 189, 248, 0.32)"
              : "rgba(120, 113, 108, 0.35)";
          ctx.fill();
        }
      }
    }
  }

  let treeRenderer = null;

  async function decodePobShareCode(code) {
    const cleaned = code.trim().replace(/-/g, "+").replace(/_/g, "/");
    const binStr = atob(cleaned);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
    const ds = new DecompressionStream("deflate");
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return await new Response(stream).text();
  }

  function loadPobXml(xmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, "application/xml");
    const buildEl = doc.querySelector("Build");
    const specEl = doc.querySelector("Tree > Spec");

    const className = buildEl?.getAttribute("className") || "Exile";
    const ascendClass = buildEl?.getAttribute("ascendClassName") || "";
    const level = buildEl?.getAttribute("level") || "—";

    state.allocatedNodes.clear();
    state.weaponSet1.clear();
    state.weaponSet2.clear();
    state.weaponSet3.clear();

    const nodesAttr = specEl?.getAttribute("nodes") || "";
    nodesAttr
      .split(",")
      .map((s) => Number(s.trim()))
      .filter(Boolean)
      .forEach((id) => state.allocatedNodes.add(id));

    const itemEls = Array.from(doc.querySelectorAll("Items > Item"));
    const itemNames = itemEls.slice(0, 10).map((el) => {
      const lines = el.textContent.trim().split("\n").map((l) => l.trim()).filter(Boolean);
      return lines[2] || lines[1] || "Item";
    });

    document.getElementById("buildImportStatus").textContent = `Loaded ${className}${ascendClass ? ` (${ascendClass})` : ""}`;
    document.getElementById("buildClassBadge").textContent = ascendClass || className;
    document.getElementById("sumLevel").textContent = level;
    document.getElementById("sumNodes").textContent = state.allocatedNodes.size;
    document.getElementById("sumSets").textContent = `${state.weaponSet1.size} / ${state.weaponSet2.size}`;
    document.getElementById("sumItems").textContent = itemEls.length;
    document.getElementById("buildItemsChips").innerHTML = itemNames
      .map((n) => `<span class="item-chip">${escapeHtml(n)}</span>`)
      .join("");

    if (treeRenderer) treeRenderer.fitAllocated();
  }

  function loadPoeApiJson(jsonText) {
    const data = JSON.parse(jsonText);
    const char = data.character || data;
    state.allocatedNodes.clear();
    state.weaponSet1.clear();
    state.weaponSet2.clear();
    state.weaponSet3.clear();

    (char.passives?.hashes || []).forEach((id) => state.allocatedNodes.add(Number(id)));
    (char.passives?.hashes_ex || []).forEach((id) => state.allocatedNodes.add(Number(id)));

    document.getElementById("buildImportStatus").textContent = `Loaded API Character: ${char.name || "Exile"}`;
    document.getElementById("buildClassBadge").textContent = char.class || "PoE2";
    document.getElementById("sumLevel").textContent = char.level || "—";
    document.getElementById("sumNodes").textContent = state.allocatedNodes.size;
    document.getElementById("sumItems").textContent = (char.equipment || []).length;
    if (treeRenderer) treeRenderer.fitAllocated();
  }

  function initBuildAndTree() {
    treeRenderer = new PassiveTreeRenderer(
      document.getElementById("passiveTreeCanvas"),
      document.getElementById("treeCanvasWrap"),
      document.getElementById("treeTooltip")
    );

    document.getElementById("btnTreeZoomIn").addEventListener("click", () => treeRenderer.zoom(1.25));
    document.getElementById("btnTreeZoomOut").addEventListener("click", () => treeRenderer.zoom(0.8));
    document.getElementById("btnTreeFit").addEventListener("click", () => treeRenderer.fitAllocated());
    document.getElementById("btnTreeReset").addEventListener("click", () => treeRenderer.resetView());
    document.getElementById("treeSearchInput").addEventListener("input", (e) => treeRenderer.setSearch(e.target.value));

    document.getElementById("buildFileInput").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      if (file.name.endsWith(".json") || text.trim().startsWith("{")) loadPoeApiJson(text);
      else loadPobXml(text);
    });

    document.getElementById("btnImportPobCode").addEventListener("click", async () => {
      const val = document.getElementById("pobCodeInput").value.trim();
      if (!val) return;
      try {
        if (val.startsWith("<")) loadPobXml(val);
        else if (val.startsWith("{")) loadPoeApiJson(val);
        else {
          const xml = await decodePobShareCode(val);
          loadPobXml(xml);
        }
      } catch (err) {
        document.getElementById("buildImportStatus").textContent = `Import error: ${err.message}`;
      }
    });

    document.getElementById("btnLoadDemoTree").addEventListener("click", () => {
      state.allocatedNodes = new Set([48549, 25008, 12832, 36916]); // Aspect of the Sisters triad
      document.getElementById("buildImportStatus").textContent = "Demo: Aspect of the Sisters Y-Chain";
      document.getElementById("buildClassBadge").textContent = "Sisters Triad";
      document.getElementById("sumNodes").textContent = "4";
      treeRenderer.setSearch("Aspect of the Sisters");
      treeRenderer.fitAllocated();
    });

    // PoE 2 OAuth PKCE Panel
    document.getElementById("oauthRedirectUri").textContent = window.location.origin + window.location.pathname;
    document.getElementById("btnToggleOauth").addEventListener("click", () => {
      const p = document.getElementById("oauthPanel");
      p.hidden = !p.hidden;
    });
    document.getElementById("btnStartOauth").addEventListener("click", async () => {
      const clientId = document.getElementById("oauthClientId").value.trim();
      if (!clientId) {
        alert("Enter your registered GGG OAuth client_id first, or upload a PoB2 XML / poe_api_response.json file.");
        return;
      }
      const verifier = Array.from(crypto.getRandomValues(new Uint8Array(32)))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      sessionStorage.setItem("poe2_pkce_verifier", verifier);
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
      const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");

      const params = new URLSearchParams({
        client_id: clientId,
        response_type: "code",
        scope: "account:profile account:leagues account:characters",
        redirect_uri: window.location.origin + window.location.pathname,
        code_challenge: challenge,
        code_challenge_method: "S256",
        state: "glg_poe2_1_0",
      });
      window.location.href = `https://www.pathofexile.com/oauth/authorize?${params.toString()}`;
    });
  }

  // =========================================================================
  // 6. TAB 4: INTERACTIVE DAMAGE PIPELINE & NAPKIN-MATH SANDBOX
  // =========================================================================
  const STAGE_DOCS = {
    base: {
      title: "01 · Base Damage & Added Flat",
      desc: "Everything starts with your Weapon's local Physical/Elemental damage (or Spell Gem base damage) plus all global 'Adds X to Y Damage' from rings, gloves, and buffs. In PoE 2, +Level to Skills is huge because every gem level scales base spell damage or attack damage effectiveness.",
      napkin: "Mental Math: Adding +30 flat damage to a 300-base weapon is a flat +10% MORE total damage before any other multipliers!",
    },
    conv: {
      title: "02 · Conversion & Gain as Extra (PoE 2 Rule!)",
      desc: "Unlike PoE 1, PoE 2 conversion is strictly ONE-STEP and does NOT double-dip increased modifiers from the original type. However, 'Gain X% of Damage as Extra Fire/Cold/Lightning' adds brand-new elemental damage on top of your base hit!",
      napkin: "Mental Math: 'Gain 15% as Extra Fire' is roughly +15% MORE hit damage if your elemental scaling matches your physical scaling.",
    },
    inc: {
      title: "03 · Additive % Increased Pool",
      desc: "All applicable '% Increased Damage' (Physical, Melee, Sword, Elemental, Projectile, Spell) are ADDED together into one bucket. Because they add, each new 50% Increased gives diminishing relative returns.",
      napkin: "Mental Math: If you already have 300% Increased (×4.0), adding +40% Increased moves you to ×4.4 — that's only +10% real DPS (40 / 400).",
    },
    more: {
      title: "04 · Multiplicative % More Multipliers",
      desc: "Every '% More Damage' source (Support Gems, Frenzy Charge consumption, Ascendancy keystones) multiplies independently. Two 30% More multipliers give 1.30 × 1.30 = 1.69× (+69%), not +60%.",
      napkin: "Mental Math: A 25% More multiplier is ALWAYS a true +25% total DPS increase, no matter how much % Increased you have.",
    },
    crit: {
      title: "05 · Critical Strikes",
      desc: "PoE 2 base Critical Damage Bonus is +100% (2.0× hit). Effective Crit Multiplier = 1 + (CritChance × CritBonus). Local '+% Critical Hit Chance' on a weapon is much stronger than global '% Increased Crit' because it raises the base.",
      napkin: "Mental Math: 20% Crit Chance × 150% Crit Bonus = +30% average DPS (0.20 × 1.50).",
    },
    mit: {
      title: "06 · Enemy Resistance, Exposure & Penetration",
      desc: "Endgame bosses typically have 30%–50% Elemental Resistance. Exposure (-20% res) and Penetration reduce enemy resistance directly. Going from 50% enemy res to 30% enemy res makes enemies take 70% instead of 50% damage.",
      napkin: "Mental Math: Dropping a boss from 50% res to 30% res is a massive +40% MORE elemental DPS (70 / 50 = 1.40×)!",
    },
    ailment: {
      title: "07 · Damaging Ailments & Magnitude (PoE 2 Rule!)",
      desc: "In PoE 2, Bleed, Ignite, and Poison scale directly off the PRE-MITIGATION Hit Damage that inflicted them, multiplied by '% Increased Magnitude of Ailments'. Bigger hits = bigger Bleeds/Ignites automatically!",
      napkin: "Mental Math: +50% Ailment Magnitude directly multiplies your Bleed/Ignite DPS by 1.50× (additive with other Magnitude).",
    },
    dps: {
      title: "08 · Final DPS (Attack / Cast Speed)",
      desc: "Your final sustained DPS is (Average Hit × Attacks/Casts per Second) + Ailment DPS. For slow, big-hit screen-clear skills (like Eviscerate or Hammer of the Gods), Skill Speed also shrinks your vulnerable wind-up window.",
      napkin: "Mental Math: 15% Increased Attack/Cast Speed = ~10–15% MORE DPS AND faster animation safety.",
    },
  };

  function renderStageInspector(stageKey) {
    state.activeStage = stageKey;
    document.querySelectorAll(".pipe-node").forEach((n) => {
      n.classList.toggle("active", n.dataset.stage === stageKey);
    });
    const doc = STAGE_DOCS[stageKey] || STAGE_DOCS.base;
    document.getElementById("stageInspector").innerHTML = `
      <div>
        <h3>${doc.title}</h3>
        <p>${doc.desc}</p>
      </div>
      <div class="napkin-box">
        <strong>Back-of-the-Napkin Rule</strong>
        <p>${doc.napkin}</p>
      </div>
    `;
  }

  function extractItemSimDeltas(rawText) {
    const deltas = {
      flat: 0,
      incPct: 0,
      morePct: 0,
      extraPct: 0,
      critBonus: 0,
      speedPct: 0,
      ailmentMag: 0,
      skillLevels: 0,
      litStages: new Set(),
      notes: [],
    };
    if (!rawText.trim()) return deltas;

    const lines = rawText.split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;

      let m;
      if ((m = line.match(/^\+(\d+)\s+to Level of all/i))) {
        const lvls = Number(m[1]);
        deltas.skillLevels += lvls;
        deltas.morePct += lvls * 10; // ~10% more per gem level napkin rule
        deltas.litStages.add("base");
        deltas.litStages.add("more");
        deltas.notes.push(`+${lvls} Skill Levels (~+${lvls * 10}% More scaling)`);
      } else if ((m = line.match(/Adds (\d+) to (\d+) (?:Physical|Fire|Cold|Lightning|Chaos) Damage/i))) {
        const avg = (Number(m[1]) + Number(m[2])) / 2;
        deltas.flat += avg;
        deltas.litStages.add("base");
        deltas.notes.push(`+${avg.toFixed(0)} avg Flat Damage`);
      } else if ((m = line.match(/(\d+)% increased (?:Physical|Melee|Spell|Elemental|Attack|Damage with Swords|Damage)/i))) {
        const v = Number(m[1]);
        deltas.incPct += v;
        deltas.litStages.add("inc");
        deltas.notes.push(`+${v}% Increased Damage`);
      } else if ((m = line.match(/Gain (\d+)% of Damage as Extra/i))) {
        const v = Number(m[1]);
        deltas.extraPct += v;
        deltas.litStages.add("conv");
        deltas.notes.push(`+${v}% Gain as Extra`);
      } else if ((m = line.match(/\+?(\d+)% to Critical Damage Bonus/i))) {
        const v = Number(m[1]);
        deltas.critBonus += v;
        deltas.litStages.add("crit");
        deltas.notes.push(`+${v}% Crit Damage Bonus`);
      } else if ((m = line.match(/(\d+)% increased (?:Attack|Cast|Skill) Speed/i))) {
        const v = Number(m[1]);
        deltas.speedPct += v;
        deltas.litStages.add("dps");
        deltas.notes.push(`+${v}% Attack/Cast Speed`);
      } else if ((m = line.match(/(\d+)% increased Magnitude of/i))) {
        const v = Number(m[1]);
        deltas.ailmentMag += v;
        deltas.litStages.add("ailment");
        deltas.notes.push(`+${v}% Ailment Magnitude`);
      }
    }
    return deltas;
  }

  function runDamageSim() {
    const sel = document.getElementById("skillSelect");
    const skill = state.skills.find((s) => s.id === sel.value) || {
      name: "Basic Attack",
      baseMult: 1.5,
      speedMult: 1.0,
      castTime: 0.7,
      tags: [],
      desc: "",
    };

    const baseDmg = Number(document.getElementById("simBaseDmg").value) || 200;
    const incPct = Number(document.getElementById("simIncPct").value) || 0;
    const morePct = Number(document.getElementById("simMorePct").value) || 0;
    const extraPct = Number(document.getElementById("simExtraPct").value) || 0;
    const critChance = Math.min(100, Math.max(0, Number(document.getElementById("simCritChance").value) || 0)) / 100;
    const critBonus = (Number(document.getElementById("simCritBonus").value) || 100) / 100;
    const ailmentMag = Number(document.getElementById("simAilmentMag").value) || 0;
    const enemyRes = Number(document.getElementById("simEnemyRes").value) || 0;

    const skillMult = skill.baseMult || 1.5;
    const speedBase = skill.speedMult ? 1.4 * skill.speedMult : 1 / Math.max(0.25, skill.castTime || 0.75);

    const calc = (d) => {
      const b = (baseDmg + d.flat) * skillMult;
      const afterExtra = b * (1 + (extraPct + d.extraPct) / 100);
      const afterInc = afterExtra * (1 + (incPct + d.incPct) / 100);
      const afterMore = afterInc * (1 + morePct / 100) * (1 + d.morePct / 100);
      const critMult = 1 + critChance * (critBonus + d.critBonus / 100);
      const preMitHit = afterMore * critMult;
      const mitMult = Math.max(0.1, 1 - enemyRes / 100);
      const finalHit = preMitHit * mitMult;
      const aps = speedBase * (1 + d.speedPct / 100);
      const hitDps = finalHit * aps;
      const bleedDps = preMitHit * 0.15 * (1 + (ailmentMag + d.ailmentMag) / 100);
      return { b, afterExtra, finalHit, hitDps, bleedDps, totalDps: hitDps + bleedDps, critMult, mitMult };
    };

    const zero = { flat: 0, incPct: 0, morePct: 0, extraPct: 0, critBonus: 0, speedPct: 0, ailmentMag: 0 };
    const deltas = extractItemSimDeltas(document.getElementById("calcItemInput").value);
    const baseRes = calc(zero);
    const newRes = calc(deltas);
    const pctDelta = baseRes.totalDps > 0 ? ((newRes.totalDps - baseRes.totalDps) / baseRes.totalDps) * 100 : 0;

    // Update pipeline node readouts
    document.getElementById("pv-base").textContent = Math.round(newRes.b).toLocaleString();
    document.getElementById("pv-conv").textContent = `+${extraPct + deltas.extraPct}%`;
    document.getElementById("pv-inc").textContent = `×${(1 + (incPct + deltas.incPct) / 100).toFixed(2)}`;
    document.getElementById("pv-more").textContent = `×${((1 + morePct / 100) * (1 + deltas.morePct / 100)).toFixed(2)}`;
    document.getElementById("pv-crit").textContent = `×${newRes.critMult.toFixed(2)}`;
    document.getElementById("pv-mit").textContent = `×${newRes.mitMult.toFixed(2)}`;
    document.getElementById("pv-ailment").textContent = `+${Math.round(newRes.bleedDps).toLocaleString()}`;
    document.getElementById("pv-dps").textContent = Math.round(newRes.totalDps).toLocaleString();

    document.querySelectorAll(".pipe-node").forEach((n) => {
      n.classList.toggle("lit", deltas.litStages.has(n.dataset.stage));
    });

    document.getElementById("outBaseHit").textContent = Math.round(baseRes.finalHit).toLocaleString();
    document.getElementById("outNewHit").textContent = Math.round(newRes.finalHit).toLocaleString();
    document.getElementById("outBaseDps").textContent = Math.round(baseRes.totalDps).toLocaleString();
    document.getElementById("outNewDps").textContent = Math.round(newRes.totalDps).toLocaleString();
    document.getElementById("outDeltaPct").textContent = `${pctDelta >= 0 ? "+" : ""}${pctDelta.toFixed(1)}%`;

    document.getElementById("selectedSkillMeta").innerHTML = `
      <strong>${escapeHtml(skill.name)}</strong> · Lvl 20 Base Mult: <code>${(skill.baseMult || 1).toFixed(2)}×</code> · Speed Mult: <code>${(skill.speedMult || 1).toFixed(2)}×</code>
      ${skill.tags?.length ? ` · Tags: ${skill.tags.slice(0, 6).join(", ")}` : ""}
    `;

    document.getElementById("simBreakdownNotes").innerHTML = deltas.notes.length
      ? `<strong>Active Item Modifiers:</strong> ${deltas.notes.map(escapeHtml).join(" · ")}`
      : `<span class="muted-small">Paste any PoE 2 item above to light up the pipeline stages it modifies.</span>`;
  }

  function populateSkillDropdown(filterText = "") {
    const sel = document.getElementById("skillSelect");
    const q = filterText.trim().toLowerCase();
    const list = q
      ? state.skills.filter((s) => s.name.toLowerCase().includes(q) || (s.tags || []).join(" ").toLowerCase().includes(q))
      : state.skills;

    const prev = sel.value;
    sel.innerHTML = list
      .slice(0, 150)
      .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${(s.baseMult || 1).toFixed(2)}×)</option>`)
      .join("");

    if (prev && list.some((s) => s.id === prev)) sel.value = prev;
    else if (list.some((s) => s.name === "Eviscerate")) {
      sel.value = list.find((s) => s.name === "Eviscerate").id;
    }
    runDamageSim();
  }

  function initDamagePipeline() {
    document.querySelectorAll(".pipe-node").forEach((btn) => {
      btn.addEventListener("click", () => renderStageInspector(btn.dataset.stage));
      btn.addEventListener("mouseenter", () => renderStageInspector(btn.dataset.stage));
    });
    renderStageInspector("base");

    const inputs = [
      "skillSelect", "simBaseDmg", "simIncPct", "simMorePct",
      "simExtraPct", "simCritChance", "simCritBonus", "simAilmentMag", "simEnemyRes", "calcItemInput",
    ];
    inputs.forEach((id) => {
      document.getElementById(id).addEventListener("input", runDamageSim);
      document.getElementById(id).addEventListener("change", runDamageSim);
    });

    document.getElementById("skillSearchFilter").addEventListener("input", (e) => {
      populateSkillDropdown(e.target.value);
    });

    document.getElementById("btnCalcUsePasted").addEventListener("click", () => {
      document.getElementById("calcItemInput").value = document.getElementById("itemPasteInput").value;
      runDamageSim();
    });
    document.getElementById("btnCalcSampleSword").addEventListener("click", () => {
      document.getElementById("calcItemInput").value = SAMPLES.sword;
      runDamageSim();
    });
    document.getElementById("btnCalcClear").addEventListener("click", () => {
      document.getElementById("calcItemInput").value = "";
      runDamageSim();
    });
  }

  // =========================================================================
  // 7. LIVE ECONOMY, 7-DAY SVG PRICE GRAPH & BOOM/BUST RADAR
  // =========================================================================
  function formatEcoPrice(item, unit = state.ecoUnit) {
    if (unit === "div") return `${item.div >= 1 ? item.div.toFixed(2) : item.div.toFixed(3)} Div`;
    return item.chaos >= 100 ? `${Math.round(item.chaos).toLocaleString()}c` : `${item.chaos.toFixed(1)}c`;
  }

  function renderMiniSparkSvg(points, isUp) {
    const clean = (points || []).filter((v) => typeof v === "number");
    if (clean.length < 2) return `<svg width="64" height="22"></svg>`;
    const min = Math.min(...clean);
    const max = Math.max(...clean);
    const span = max - min || 1;
    const coords = clean
      .map((v, i) => {
        const x = (i / (clean.length - 1)) * 60 + 2;
        const y = 20 - ((v - min) / span) * 16 - 2;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
    const color = isUp ? "#34d399" : "#f87171";
    return `<svg width="64" height="22" viewBox="0 0 64 22"><polyline fill="none" stroke="${color}" stroke-width="1.8" points="${coords}"/></svg>`;
  }

  function renderPriceChart(item) {
    if (!item) return;
    state.selectedEcoItem = item;
    document.getElementById("chartItemTitle").textContent = item.name;
    document.getElementById("chartItemSub").textContent = `${item.cat} · 7-Day PoE 2 (1.0) Currency Exchange Trajectory`;

    const badge = document.getElementById("chartSignalBadge");
    if (item.chg >= 30) {
      badge.textContent = "🔥 Strong Uptrend (Hold / Farm)";
      badge.className = "pill-badge pill-emerald";
    } else if (item.chg <= -25) {
      badge.textContent = "🧊 Cooling / Dropping (Sell / Wait)";
      badge.className = "pill-badge pill-gold";
    } else {
      badge.textContent = "⚖️ Stable Benchmark";
      badge.className = "pill-badge pill-gold";
    }

    const svg = document.getElementById("priceChartSvg");
    const rawPts = (item.spark || []).filter((v) => typeof v === "number");
    const pts = rawPts.length >= 2 ? rawPts : [0, item.chg || 0];
    // Reconstruct approximate 7-day Chaos price curve from % change series
    const endPct = pts[pts.length - 1] || 0;
    const baseChaos = item.chaos / Math.max(0.05, 1 + endPct / 100);
    const priceSeries = pts.map((p) => Math.max(0.01, baseChaos * (1 + p / 100)));

    const minP = Math.min(...priceSeries);
    const maxP = Math.max(...priceSeries);
    const span = maxP - minP || 1;
    const W = 560, H = 220, padX = 18, padY = 22;

    const xy = priceSeries.map((val, i) => {
      const x = padX + (i / (priceSeries.length - 1)) * (W - padX * 2);
      const y = H - padY - ((val - minP) / span) * (H - padY * 2);
      return [x, y];
    });

    const linePts = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const areaPts = `${padX},${H - padY} ${linePts} ${W - padX},${H - padY}`;
    const isUp = item.chg >= 0;
    const stroke = isUp ? "#34d399" : "#f87171";
    const fill = isUp ? "rgba(52,211,153,0.16)" : "rgba(248,113,113,0.16)";

    svg.innerHTML = `
      <line x1="${padX}" y1="${padY}" x2="${W - padX}" y2="${padY}" stroke="rgba(255,255,255,0.07)" stroke-dasharray="4 4"/>
      <line x1="${padX}" y1="${H / 2}" x2="${W - padX}" y2="${H / 2}" stroke="rgba(255,255,255,0.07)" stroke-dasharray="4 4"/>
      <line x1="${padX}" y1="${H - padY}" x2="${W - padX}" y2="${H - padY}" stroke="rgba(255,255,255,0.12)"/>
      <polygon fill="${fill}" points="${areaPts}"/>
      <polyline fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round" points="${linePts}"/>
      ${xy.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="${stroke}"/>`).join("")}
      <text x="${padX}" y="14" fill="#a8a29e" font-size="11">High: ${maxP.toFixed(1)}c</text>
      <text x="${W - padX}" y="14" text-anchor="end" fill="${stroke}" font-size="11" font-weight="700">Now: ${item.chaos.toFixed(1)}c (${item.chg >= 0 ? "+" : ""}${item.chg}%)</text>
      <text x="${padX}" y="${H - 5}" fill="#a8a29e" font-size="11">Low: ${minP.toFixed(1)}c</text>
      <text x="${W - padX}" y="${H - 5}" text-anchor="end" fill="#a8a29e" font-size="11">7 Days Ago → Today</text>
    `;

    document.getElementById("chartStatsRow").innerHTML = `
      <div class="stat-tile"><span class="stat-k">Divine Price</span><span class="stat-v text-gold">${item.div.toFixed(2)} Div</span></div>
      <div class="stat-tile"><span class="stat-k">Chaos Price</span><span class="stat-v">${item.chaos.toFixed(1)}c</span></div>
      <div class="stat-tile"><span class="stat-k">7-Day Move</span><span class="stat-v ${isUp ? "text-emerald" : "text-crimson"}">${item.chg >= 0 ? "+" : ""}${item.chg}%</span></div>
      <div class="stat-tile"><span class="stat-k">Volume</span><span class="stat-v">${Math.round(item.vol).toLocaleString()} Div</span></div>
    `;
  }

  function renderEconomyTable() {
    if (!state.economy) return;
    const q = (document.getElementById("ecoSearchInput").value || "").trim().toLowerCase();
    const cat = document.getElementById("ecoCatFilter").value;
    const sortBy = document.getElementById("ecoSortFilter").value;

    let list = state.economy.items || [];
    if (cat !== "ALL") list = list.filter((x) => x.cat === cat);
    if (q) list = list.filter((x) => x.name.toLowerCase().includes(q) || x.cat.toLowerCase().includes(q));

    list = [...list];
    if (sortBy === "div") list.sort((a, b) => b.div - a.div);
    else if (sortBy === "chg_desc") list.sort((a, b) => b.chg - a.chg);
    else if (sortBy === "chg_asc") list.sort((a, b) => a.chg - b.chg);
    else list.sort((a, b) => b.vol - a.vol);

    const tbody = document.getElementById("ecoTableBody");
    tbody.innerHTML = list
      .slice(0, 80)
      .map(
        (x) => `
        <tr data-eco-id="${escapeHtml(x.id)}">
          <td><strong>${escapeHtml(x.name)}</strong><div class="mover-cat">${escapeHtml(x.cat)}</div></td>
          <td class="mover-price">${formatEcoPrice(x)}</td>
          <td><span class="mover-chg ${x.chg >= 0 ? "chg-up" : "chg-down"}">${x.chg >= 0 ? "+" : ""}${x.chg}%</span></td>
          <td class="mover-price">${Math.round(x.vol).toLocaleString()}</td>
        </tr>
      `
      )
      .join("");

    tbody.querySelectorAll("tr").forEach((tr) => {
      tr.addEventListener("click", () => {
        const found = state.economy.items.find((x) => x.id === tr.dataset.ecoId);
        if (found) renderPriceChart(found);
      });
    });
  }

  function renderEconomyDashboard() {
    const eco = state.economy;
    if (!eco) return;

    document.getElementById("divRate").textContent = `${eco.rates.chaos}c · ${Math.round(eco.rates.exalted)} Ex`;
    const updatedDate = eco.updatedAt ? new Date(eco.updatedAt).toLocaleString() : "Live";
    document.getElementById("ecoUpdatedLabel").textContent = `Updated: ${updatedDate}`;

    if (eco.booming?.length) {
      const top = eco.booming[0];
      document.getElementById("topBoomVal").textContent = `${top.name} (+${top.chg}%)`;
    }
    if (eco.busting?.length) {
      const bot = eco.busting[0];
      document.getElementById("topBustVal").textContent = `${bot.name} (${bot.chg}%)`;
    }

    const renderMoverList = (elId, arr, isUp) => {
      const el = document.getElementById(elId);
      el.innerHTML = (arr || [])
        .map(
          (x) => `
          <div class="mover-row" data-eco-id="${escapeHtml(x.id)}">
            <div><div class="mover-name">${escapeHtml(x.name)}</div><div class="mover-cat">${escapeHtml(x.cat)} · Vol ${Math.round(x.vol)} Div</div></div>
            ${renderMiniSparkSvg(x.spark, isUp)}
            <div class="mover-price">${x.div >= 1 ? `${x.div.toFixed(2)} Div` : `${x.chaos.toFixed(1)}c`}</div>
            <div class="mover-chg ${isUp ? "chg-up" : "chg-down"}">${x.chg >= 0 ? "+" : ""}${x.chg}%</div>
          </div>
        `
        )
        .join("");

      el.querySelectorAll(".mover-row").forEach((row) => {
        row.addEventListener("click", () => {
          const found = eco.items.find((x) => x.id === row.dataset.ecoId);
          if (found) renderPriceChart(found);
        });
      });
    };

    renderMoverList("boomRadarList", eco.booming, true);
    renderMoverList("bustRadarList", eco.busting, false);
    renderEconomyTable();

    const defaultChartItem = eco.booming?.[0] || eco.spotlight?.[0] || eco.items?.[0];
    if (defaultChartItem) renderPriceChart(defaultChartItem);
  }

  function initEconomyControls() {
    document.getElementById("ecoSearchInput").addEventListener("input", renderEconomyTable);
    document.getElementById("ecoCatFilter").addEventListener("change", renderEconomyTable);
    document.getElementById("ecoSortFilter").addEventListener("change", renderEconomyTable);

    const btnC = document.getElementById("btnUnitChaos");
    const btnD = document.getElementById("btnUnitDiv");
    btnC.addEventListener("click", () => {
      state.ecoUnit = "chaos";
      btnC.classList.add("active-unit");
      btnC.classList.remove("btn-ghost");
      btnD.classList.remove("active-unit");
      btnD.classList.add("btn-ghost");
      renderEconomyTable();
    });
    btnD.addEventListener("click", () => {
      state.ecoUnit = "div";
      btnD.classList.add("active-unit");
      btnD.classList.remove("btn-ghost");
      btnC.classList.remove("active-unit");
      btnC.classList.add("btn-ghost");
      renderEconomyTable();
    });

    const jumpToEco = () => document.getElementById("tab-economy")?.click();
    document.getElementById("tickerTopBoom")?.addEventListener("click", jumpToEco);
    document.getElementById("tickerTopBust")?.addEventListener("click", jumpToEco);
  }

  // =========================================================================
  // 8. IN-GAME STASH REGEX & TABLET / WAYSTONE GOLDMINE BUILDER
  // =========================================================================
  const REGEX_INCLUDE_GROUPS = [
    {
      title: "🩸 Ritual Tablet Jackpots (Multi-Div)",
      items: [
        { id: "rit_reroll", label: "Extra Reroll Favours", pat: "reroll" },
        { id: "rit_omen", label: "Omen Chance", pat: "omen" },
        { id: "rit_defer", label: "Defer Cost / Tribute", pat: "defer|tribute" },
        { id: "rit_revived", label: "Revived Magic/Rare", pat: "revived" },
      ],
    },
    {
      title: "🌀 Delirium Tablet Jackpots",
      items: [
        { id: "del_never", label: "Fog Never Dissipates", pat: "never dissip" },
        { id: "del_frac", label: "Fracturing Mirrors", pat: "fractur" },
        { id: "del_boss", label: "Unique Bosses", pat: "unique boss" },
        { id: "del_sim", label: "Simulacrum / Delirious", pat: "simulacrum|delirious" },
      ],
    },
    {
      title: "🖐️ Breach Tablet Jackpots",
      items: [
        { id: "br_vruun", label: "Vruun, Marshal of Xesht", pat: "vruun" },
        { id: "br_hive", label: "Hiveblood Quantity", pat: "hiveblood" },
        { id: "br_womb", label: "Wombgifts +1 Level", pat: "wombgift" },
        { id: "br_waves", label: "Additional Waves", pat: "additional waves" },
        { id: "br_eff", label: "Rare Breach Effectiveness", pat: "effectiveness of rare" },
      ],
    },
    {
      title: "🕳️ Abyss & Expedition Jackpots",
      items: [
        { id: "ab_depths", label: "Abyssal Depths", pat: "abyssal depths" },
        { id: "ab_desec", label: "Desecrated Currency", pat: "desecrated" },
        { id: "exp_ver", label: "Verisium Remnants", pat: "verisium" },
        { id: "exp_runic", label: "Runic Monster Modifiers", pat: "runic" },
        { id: "exp_surp", label: "Surpassing Chance", pat: "surpassing" },
      ],
    },
    {
      title: "✨ Universal Tablet & Waystone Value",
      items: [
        { id: "uni_mod", label: "+1 Additional Random Mod", pat: "additional random" },
        { id: "uni_chest", label: "Additional Rare Chests", pat: "rare chests" },
        { id: "uni_eff", label: "Monster Effectiveness", pat: "effectiveness" },
        { id: "uni_rar", label: "Rarity of Items in Map", pat: "rarity of items" },
        { id: "uni_rare", label: "Number of Rare Monsters", pat: "number of rare" },
        { id: "uni_pack", label: "Increased Pack Size", pat: "pack size" },
        { id: "ws_t1516", label: "Waystone Tier 15–16", pat: "tier 1[56]" },
      ],
    },
    {
      title: "💎 High-Value Rare Gear Sweep",
      items: [
        { id: "gear_lvl", label: "+Level of all Skills", pat: "level of all" },
        { id: "gear_spirit", label: "+Spirit", pat: "to spirit" },
        { id: "gear_chaos", label: "Chaos Resistance", pat: "chaos resist" },
        { id: "gear_ms", label: "Movement Speed", pat: "movement speed" },
        { id: "gear_crit", label: "Crit Damage Bonus", pat: "critical damage" },
      ],
    },
  ];

  const REGEX_EXCLUDE_GROUPS = [
    {
      title: "🚫 Rippy / Brick Waystone Mods",
      items: [
        { id: "ex_temp", label: "Temporal Chains", pat: "temporal" },
        { id: "ex_maxres", label: "-Max Player Res", pat: "maximum player" },
        { id: "ex_recov", label: "Less Recovery / Leech", pat: "recovery" },
        { id: "ex_chill", label: "Chilled Ground", pat: "chilled ground" },
        { id: "ex_ignite", label: "Ignited Ground", pat: "ignited ground" },
        { id: "ex_shock", label: "Shocked Ground", pat: "shocked ground" },
        { id: "ex_elew", label: "Elemental Weakness", pat: "elemental weakness" },
        { id: "ex_pen", label: "Monsters Penetrate Res", pat: "penetrates" },
        { id: "ex_chaos", label: "Extra Chaos Damage", pat: "extra chaos" },
        { id: "ex_crit", label: "Monster Crit Chance/Dmg", pat: "critical hit" },
        { id: "ex_arm", label: "Break Armour", pat: "break armour" },
        { id: "ex_bleed", label: "Avoid Bleeding/Ailments", pat: "avoid.*bleed" },
      ],
    },
  ];

  const REGEX_PRESETS = {
    jackpot_tablets: {
      raw: '"additional time|twice as many|never dissip|vruun|[5-9]\\d%.*(omen|hiveblood|wombgift)|additional random" "effectiveness|rarity of|pack size|number of rare"',
      inc: [],
      exc: [],
    },
    breach_tablets: {
      raw: '"vruun|[4-9]\\d%.*(hiveblood|wombgift)|[3-9] additional (waves|rare)|1[5-9]%.*effectiveness of rare" "effectiveness|rarity of|pack size|number of rare"',
      inc: [],
      exc: [],
    },
    ritual_tablets: {
      raw: '"additional time|twice as many|[5-9]\\d%.*omen|2[5-9]% reduced tribute" "omen|reduced tribute|number of rare|pack size|rarity of|sooner"',
      inc: [],
      exc: [],
    },
    delirium_tablets: {
      raw: '"never dissip|fractur|unique boss|mirror shard|pauses the|simulacrum" "effectiveness|rarity of|pack size|rare chests|number of rare|delirious"',
      inc: [],
      exc: [],
    },
    abyss_exp_tablets: {
      raw: '"abyssal depths|twice as likely|additional abyss|desecrated|verisium|logbook|surpassing|buried strongbox|vaal relic" "effectiveness|number of rare|additional random|rarity of|runic"',
      inc: [],
      exc: [],
    },
    overseer_tablets: {
      raw: '"additional random|additional rare modifier|1[4-9]%.*effectiveness|[12]\\d%.*quantity.*boss" "effectiveness|rarity of|number of rare|strongbox|rogue exile|azmeri"',
      inc: [],
      exc: [],
    },
    safe_waystones: { mode: "and", inc: ["ws_t1516"], exc: ["ex_temp", "ex_maxres", "ex_recov", "ex_chill", "ex_pen", "ex_elew"] },
    rare_gear: { mode: "or", inc: ["gear_lvl", "gear_spirit", "gear_chaos", "gear_ms", "gear_crit"], exc: [] },
  };

  function initStashRegex() {
    const incSelected = new Set();
    const excSelected = new Set();
    const allIncMap = new Map();
    const allExcMap = new Map();

    const renderGroup = (containerId, groups, selSet, mapObj, onClass) => {
      const wrap = document.getElementById(containerId);
      if (!wrap) return;
      wrap.innerHTML = groups
        .map((g) => {
          const chips = g.items
            .map((it) => {
              mapObj.set(it.id, it.pat);
              return `<label class="regex-chip" data-rx-id="${it.id}"><input type="checkbox" hidden><span>${escapeHtml(it.label)}</span></label>`;
            })
            .join("");
          return `<div class="regex-group-title">${g.title}</div><div class="regex-chip-grid">${chips}</div>`;
        })
        .join("");

      wrap.querySelectorAll(".regex-chip").forEach((chip) => {
        chip.addEventListener("click", (e) => {
          e.preventDefault();
          const id = chip.dataset.rxId;
          if (selSet.has(id)) selSet.delete(id);
          else selSet.add(id);
          syncUI();
        });
      });
    };

    const syncUI = () => {
      document.querySelectorAll("#regexIncludeGroups .regex-chip").forEach((c) => {
        c.classList.toggle("inc-on", incSelected.has(c.dataset.rxId));
      });
      document.querySelectorAll("#regexExcludeGroups .regex-chip").forEach((c) => {
        c.classList.toggle("exc-on", excSelected.has(c.dataset.rxId));
      });

      const mode = document.getElementById("regexJoinMode")?.value || "or";
      const customInc = (document.getElementById("regexCustomInc")?.value || "").trim();
      const customExc = (document.getElementById("regexCustomExc")?.value || "").trim();

      const incPats = Array.from(incSelected).map((id) => allIncMap.get(id)).filter(Boolean);
      if (customInc) incPats.push(customInc);

      const excPats = Array.from(excSelected).map((id) => allExcMap.get(id)).filter(Boolean);
      if (customExc) excPats.push(customExc);

      const parts = [];
      if (incPats.length) {
        if (mode === "and") {
          incPats.forEach((p) => parts.push(p.includes(" ") || p.includes("|") ? `"${p}"` : p));
        } else {
          parts.push(`"${incPats.join("|")}"`);
        }
      }
      if (excPats.length) {
        parts.push(`!"${excPats.join("|")}"`);
      }

      const out = parts.join(" ");
      const outEl = document.getElementById("regexOutput");
      const cntEl = document.getElementById("regexCharCount");
      if (outEl) outEl.value = out;
      if (cntEl) {
        cntEl.textContent = `${out.length} / 250 chars`;
        cntEl.classList.toggle("char-count-over", out.length > 250);
      }
    };

    renderGroup("regexIncludeGroups", REGEX_INCLUDE_GROUPS, incSelected, allIncMap, "inc-on");
    renderGroup("regexExcludeGroups", REGEX_EXCLUDE_GROUPS, excSelected, allExcMap, "exc-on");

    document.getElementById("regexJoinMode")?.addEventListener("change", syncUI);
    document.getElementById("regexCustomInc")?.addEventListener("input", syncUI);
    document.getElementById("regexCustomExc")?.addEventListener("input", syncUI);

    const setOutputText = (out) => {
      const outEl = document.getElementById("regexOutput");
      const cntEl = document.getElementById("regexCharCount");
      if (outEl) outEl.value = out;
      if (cntEl) {
        cntEl.textContent = `${out.length} / 250 chars`;
        cntEl.classList.toggle("char-count-over", out.length > 250);
      }
    };

    document.querySelectorAll("[data-regex-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = REGEX_PRESETS[btn.dataset.regexPreset];
        if (!p) return;
        incSelected.clear();
        excSelected.clear();
        if (p.raw) {
          syncUI();
          setOutputText(p.raw);
          return;
        }
        p.inc.forEach((id) => incSelected.add(id));
        p.exc.forEach((id) => excSelected.add(id));
        const modeEl = document.getElementById("regexJoinMode");
        if (modeEl) modeEl.value = p.mode || "or";
        syncUI();
      });
    });

    document.getElementById("btnClearRegex")?.addEventListener("click", () => {
      incSelected.clear();
      excSelected.clear();
      const ci = document.getElementById("regexCustomInc");
      const ce = document.getElementById("regexCustomExc");
      if (ci) ci.value = "";
      if (ce) ce.value = "";
      syncUI();
    });

    document.getElementById("btnCopyRegex")?.addEventListener("click", async () => {
      const val = document.getElementById("regexOutput")?.value || "";
      if (!val) return;
      await navigator.clipboard.writeText(val);
      const btn = document.getElementById("btnCopyRegex");
      btn.textContent = "Copied ✓";
      setTimeout(() => (btn.textContent = "Copy Regex"), 1600);
    });

    // Load Sniper Jackpot Tablets preset by default
    syncUI();
    setOutputText(REGEX_PRESETS.jackpot_tablets.raw);
  }

  // =========================================================================
  // 9. STATIC DATA LOADER (PoE 2 1.0 JSON PACKS)
  // =========================================================================
  async function loadDataPacks() {
    try {
      const [statsRes, tiersRes, skillsRes, treeRes, ecoRes] = await Promise.all([
        fetch("data/poe2_trade2_stats.json"),
        fetch("data/poe2_mod_tiers_1_0.json"),
        fetch("data/poe2_skills_1_0.json"),
        fetch("data/poe2_tree_1_0.json"),
        fetch("data/poe2_economy_live.json"),
      ]);

      if (tiersRes.ok) {
        state.modTiers = await tiersRes.json();
      }
      if (statsRes.ok) {
        const statsJson = await statsRes.json();
        state.trade2Stats = statsJson.stats || statsJson;
        const tierNote = state.modTiers ? ` · ${state.modTiers.modCount.toLocaleString()} Mod Tiers` : "";
        document.getElementById("statMatchBadge").textContent = `${Object.keys(state.trade2Stats).length.toLocaleString()} Trade2 stats${tierNote}`;
        if (reanalyzeCurrentItem && document.getElementById("itemPasteInput")?.value.trim()) {
          reanalyzeCurrentItem(false);
        }
      }
      if (skillsRes.ok) {
        const sd = await skillsRes.json();
        state.skills = sd.skills || [];
        document.getElementById("skillCountBadge").textContent = `${state.skills.length} PoE2 1.0 skills loaded`;
        populateSkillDropdown();
      }
      if (treeRes.ok) {
        state.treeData = await treeRes.json();
        if (treeRenderer) treeRenderer.setData(state.treeData);
      }
      if (ecoRes.ok) {
        state.economy = await ecoRes.json();
        renderEconomyDashboard();
      }
    } catch (err) {
      console.error("[GLG Market Suite] Failed to load data packs:", err);
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Boot
  document.addEventListener("DOMContentLoaded", () => {
    initTabs();
    initPriceChecker();
    initEconomyControls();
    initWeightedSearch();
    initBuildAndTree();
    initDamagePipeline();
    initStashRegex();
    loadDataPacks();
  });
})();
