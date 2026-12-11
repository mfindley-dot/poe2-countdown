/**
 * HADES-STYLE VISUAL NOVEL CUTSCENE ENGINE (V5.0)
 * Pairs high-detail Supergiant-inspired inked portraits against the 2.5D pixel-art world
 * with kinetic slide-ins, Web Audio character voice blips, highlighted keywords, and Act 1-2 PoE 2 parody scripts.
 */
(function (global) {
  "use strict";

  const PORTRAITS = {
    shadow: "assets/portraits/portrait_shadow.png",
    ranger: "assets/portraits/portrait_ranger.png",
    witch: "assets/portraits/portrait_witch.png",
    hooded: "assets/portraits/portrait_hooded_one.png",
    geonor: "assets/portraits/portrait_count_geonor.png",
    jamanra: "assets/portraits/portrait_jamanra.png",
    creg: "assets/portraits/portrait_creg.png"
  };

  const SPEAKER_META = {
    hooded: { name: "THE HOODED ONE", title: "Weary Campaign Exposition Vendor", pitch: 185, wave: "triangle", accent: "#a8f5e8" },
    shadow: { name: "THE SHADOW", title: "Professional Backstab Contractor", pitch: 265, wave: "sawtooth", accent: "#68a653" },
    ranger: { name: "THE RANGER", title: "Kiting Enthusiast & Flask Abuser", pitch: 350, wave: "triangle", accent: "#ffd257" },
    witch: { name: "THE WITCH", title: "Unlicensed Necromantic Consultant", pitch: 310, wave: "sine", accent: "#b386f2" },
    geonor: { name: "COUNT GEONOR", title: "The Mildly Inconvenienced Wolf-Lord", pitch: 145, wave: "sawtooth", accent: "#69d4cf" },
    jamanra: { name: "JAMANRA", title: "The Unreasonably Dramatic Abomination", pitch: 122, wave: "square", accent: "#ffe07d" },
    creg: { name: "CREG THE BANKER", title: "Guild Treasury & Receipt Auditor", pitch: 230, wave: "square", accent: "#f78c59" }
  };

  function getHeroSpeakerId(heroClass) {
    const k = String(heroClass || "Shadow").toLowerCase();
    if (k === "ranger" || k === "witch" || k === "shadow") return k;
    return "shadow";
  }

  function buildSceneLines(sceneId, context = {}) {
    const hero = getHeroSpeakerId(context.heroClass);
    const heroReply1 = hero === "shadow"
      ? "Let me guess: 1,500 passive nodes on the wall, and zero pairs of [[boots|gold]] in my inventory?"
      : hero === "ranger"
        ? "Look, if I stop moving for two seconds in this game, I evaporate. Just point me at something flammable."
        : "Charming beach. Horrible [[manicure humidity|violet]]. Where is my skull staff, old man?";
    const heroReplyGeonor = hero === "shadow"
      ? "Relax, Count. Two [[Viper Daggers|emerald]] to the ribs takes thirty seconds. Less if you hold still."
      : hero === "ranger"
        ? "Nice cape. Terrible [[evasion rating|gold]] against eight arrows from half a screen away."
        : "Adorable armor. My [[Chaos Nova|violet]] does not respect noble tax brackets.";

    const SCENES = {
      act1_intro: {
        banner: "ACT I • CLEARFELL BEACH & OGHAM WILDS",
        left: "hooded",
        right: hero,
        lines: [
          {
            speaker: "hooded",
            side: "left",
            text: "Ah, you finally washed ashore, Exile. Try not to bleed on the [[Clearfell driftwood|cyan]]—this beach is zoned for dramatic openings."
          },
          {
            speaker: hero,
            side: "right",
            text: heroReply1
          },
          {
            speaker: "hooded",
            side: "left",
            text: "Naturally. Meanwhile, [[The Bloated Miller|crimson]] has foreclosed on the waterwheel, and [[Count Geonor|cyan]] is howling over the Ogham property taxes."
          },
          {
            speaker: "hooded",
            side: "left",
            text: "Keep moving, grab [[Skill Gems|gold]], and remember: in Path of Looting 2, standing inside a red circle is strictly a lifestyle choice."
          }
        ]
      },
      act1_boss_geonor: {
        banner: "ACT I FINALE • OGHAM MANOR COURTYARD",
        left: hero,
        right: "geonor",
        lines: [
          {
            speaker: "geonor",
            side: "right",
            text: "Halt, vagrant! Do you have any idea what it costs to dry-clean frostbitten [[aristocratic wolf fur|cyan]] every time an Exile kicks down my courtyard gate?"
          },
          {
            speaker: hero,
            side: "left",
            text: heroReplyGeonor
          },
          {
            speaker: "geonor",
            side: "right",
            text: "Insolent wretch! When I summon the [[Eternal Wolf Mist|crimson]], kindly remain politely inside the freezing circle like a proper tragic peasant!"
          }
        ]
      },
      act2_intro: {
        banner: "ACT II • VASTIRI OUTSKIRTS & THE ARDURA CARAVAN",
        left: "hooded",
        right: "creg",
        lines: [
          {
            speaker: "creg",
            side: "right",
            text: "Three hundred Chaos Orbs for [[sand-wheel lubrication|gold]]?! Who expensed an entire Ardura Caravan into the Vastiri desert without a requisition slip?!"
          },
          {
            speaker: "hooded",
            side: "left",
            text: "Count Geonor refused to pay his estate [[portal fee|cyan]], Creg. And the desert air is positively bristling with [[Vaal Obelisks|violet]] and Hyena-Lords."
          },
          {
            speaker: "creg",
            side: "right",
            text: "Wonderful. [[Rathbreaker|crimson]] stole my spare ledger and [[Jamanra|gold]] plugged himself into a Dreadnought lightning pylon. Slay them both before fiscal quarter-end!"
          }
        ]
      },
      act2_boss_jamanra: {
        banner: "ACT II CLIMAX • PROW OF THE DREADNOUGHT",
        left: hero,
        right: "jamanra",
        lines: [
          {
            speaker: "jamanra",
            side: "right",
            text: "TREMBLE, INSECT! Four centuries beneath the [[Vastiri dunes|gold]], only to be interrupted during my monologuing by a loot-crazed grease-stain with an [[Atlas Waystone|cyan]]!"
          },
          {
            speaker: "hooded",
            side: "left",
            text: "Pay attention to his [[Sandstorm Dome|gold]], Exile! When the gale howls, stand inside my glowing ward beacon or get shredded like cheap parchment!"
          },
          {
            speaker: "jamanra",
            side: "right",
            text: "Stop dispensing tactical patch notes during my [[boss phase transition|crimson]]!! WITNESS THE STORM OF THE CONQUERORS!"
          }
        ]
      },
      act2_victory: {
        banner: "ACTS I & II CONQUERED • THE ATLAS NEXUS OPENS",
        left: hero,
        right: "creg",
        lines: [
          {
            speaker: "creg",
            side: "right",
            text: "By the Mirror! You actually looted [[Geonor's Signet|cyan]] AND pried [[Jamanra's Halberd|gold]] out of a lightning storm. I am almost tempted not to tax it."
          },
          {
            speaker: "hooded",
            side: "left",
            text: "Both Acts lie broken behind you, Exile. Beyond Wave 10 awaits the endless [[Atlas Conqueror Push|crimson]]—let us see how much [[Chambers glory|gold]] you haul home."
          }
        ]
      }
    };

    return SCENES[sceneId] || SCENES.act1_intro;
  }

  let audioCtx = null;
  function playVoiceBlip(speakerId) {
    try {
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      const meta = SPEAKER_META[speakerId] || SPEAKER_META.hooded;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = meta.wave;
      osc.frequency.setValueAtTime(meta.pitch * (0.94 + Math.random() * 0.12), now);
      gain.gain.setValueAtTime(0.032, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch (_) {}
  }

  function formatRichLine(rawText) {
    const escaped = String(rawText || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    return escaped.replace(/\[\[([^|\]]+)\|([a-z]+)\]\]/gi, (_m, phrase, tone) => {
      return `<span class="cutscene-kw cutscene-kw-${tone.toLowerCase()}">${phrase}</span>`;
    });
  }

  let activeResolve = null;
  let typingTimer = null;
  let keyHandler = null;

  function cleanupListeners() {
    if (typingTimer) {
      clearInterval(typingTimer);
      typingTimer = null;
    }
    if (keyHandler) {
      global.removeEventListener("keydown", keyHandler);
      keyHandler = null;
    }
  }

  function play(sceneId, context = {}) {
    const overlay = document.getElementById("hadesCutsceneOverlay");
    if (!overlay) return Promise.resolve();

    cleanupListeners();
    if (activeResolve) {
      const prev = activeResolve;
      activeResolve = null;
      prev();
    }

    const scene = buildSceneLines(sceneId, context);
    const leftImg = document.getElementById("cutscenePortraitLeft");
    const rightImg = document.getElementById("cutscenePortraitRight");
    const bannerEl = document.getElementById("cutsceneBannerTitle");
    const speakerNameEl = document.getElementById("cutsceneSpeakerName");
    const speakerTitleEl = document.getElementById("cutsceneSpeakerTitle");
    const textEl = document.getElementById("cutsceneDialogueText");
    const nextBtn = document.getElementById("btnCutsceneNext");
    const skipBtn = document.getElementById("btnCutsceneSkip");
    const boxEl = document.getElementById("cutsceneDialogueCard");

    if (!leftImg || !rightImg || !textEl) return Promise.resolve();

    leftImg.src = PORTRAITS[scene.left] || PORTRAITS.hooded;
    rightImg.src = PORTRAITS[scene.right] || PORTRAITS.shadow;
    if (bannerEl) bannerEl.textContent = scene.banner;

    overlay.classList.remove("hidden");
    overlay.style.display = "flex";

    let idx = 0;
    let isTyping = false;
    let currentLineHtml = "";
    let charPos = 0;
    let plainLength = 0;

    return new Promise((resolve) => {
      activeResolve = resolve;

      const finish = () => {
        cleanupListeners();
        overlay.classList.add("hidden");
        overlay.style.display = "none";
        const r = activeResolve;
        activeResolve = null;
        if (r) r();
      };

      const renderLine = () => {
        if (idx >= scene.lines.length) {
          finish();
          return;
        }
        const line = scene.lines[idx];
        const meta = SPEAKER_META[line.speaker] || SPEAKER_META.hooded;

        // Swap portrait dynamically if a 3rd speaker chimes in (e.g. Hooded One in Act 2 boss)
        if (line.side === "left") {
          leftImg.src = PORTRAITS[line.speaker] || leftImg.src;
          leftImg.classList.add("active-speaker");
          rightImg.classList.remove("active-speaker");
        } else {
          rightImg.src = PORTRAITS[line.speaker] || rightImg.src;
          rightImg.classList.add("active-speaker");
          leftImg.classList.remove("active-speaker");
        }

        if (speakerNameEl) {
          speakerNameEl.textContent = meta.name;
          speakerNameEl.style.color = meta.accent;
        }
        if (speakerTitleEl) {
          speakerTitleEl.textContent = meta.title;
        }
        if (nextBtn) {
          nextBtn.textContent = idx === scene.lines.length - 1 ? "⚔️ ENGAGE" : "CONTINUE ▶";
        }

        const rawPlain = line.text.replace(/\[\[([^|\]]+)\|[a-z]+\]\]/gi, "$1");
        currentLineHtml = formatRichLine(line.text);
        plainLength = rawPlain.length;
        charPos = 0;
        isTyping = true;
        textEl.textContent = "";

        if (typingTimer) clearInterval(typingTimer);
        typingTimer = setInterval(() => {
          charPos += 2;
          if (charPos >= plainLength) {
            clearInterval(typingTimer);
            typingTimer = null;
            isTyping = false;
            textEl.innerHTML = currentLineHtml;
            return;
          }
          textEl.textContent = rawPlain.slice(0, charPos);
          if (charPos % 6 === 0 && !global.__GLG_MUTED__) {
            playVoiceBlip(line.speaker);
          }
        }, 16);
      };

      const advance = () => {
        if (isTyping) {
          if (typingTimer) {
            clearInterval(typingTimer);
            typingTimer = null;
          }
          isTyping = false;
          textEl.innerHTML = currentLineHtml;
          return;
        }
        idx += 1;
        renderLine();
      };

      if (boxEl) boxEl.onclick = advance;
      if (nextBtn) nextBtn.onclick = (e) => { e.stopPropagation(); advance(); };
      if (skipBtn) skipBtn.onclick = (e) => { e.stopPropagation(); finish(); };

      keyHandler = (e) => {
        if (e.code === "Space" || e.code === "Enter") {
          e.preventDefault();
          advance();
        } else if (e.code === "Escape") {
          e.preventDefault();
          finish();
        }
      };
      global.addEventListener("keydown", keyHandler);

      renderLine();
    });
  }

  function forceClose() {
    const skipBtn = document.getElementById("btnCutsceneSkip");
    const overlay = document.getElementById("hadesCutsceneOverlay");
    if (overlay && !overlay.classList.contains("hidden") && skipBtn) {
      skipBtn.click();
    }
  }

  global.GLGCutscene = {
    play,
    forceClose,
    buildSceneLines,
    PORTRAITS
  };
})(window);
