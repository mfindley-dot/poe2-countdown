/**
 * GLG GUILD HALL ARCADE - GAME ENGINE
 * Auto-Shooter Action Game (PoE2 Style)
 */

(() => {
// ==========================================================================
// Hard Reset for V3.2 to wipe old stats and mock scores
if (!localStorage.getItem("GLG_RESET_V3.2")) {
  localStorage.removeItem("GLG_LIFETIME_STASH");
  localStorage.removeItem("poe_guild_leaderboard_cache");
  localStorage.setItem("GLG_RESET_V3.2", "true");
}
// ==========================================================================
// 1. GAME SETUP, CONSTANTS & STASH TAB CONFIG
// ==========================================================================

const canvas = document.getElementById("gameCanvas");
if (!canvas) {
  return;
}
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false; // Retro pixel feel

// Live Guild Vault REST API configuration (Hosted Persistent Backend)
const SUPABASE_URL = "https://ofa-online.onrender.com/api/glg-vault";
const SUPABASE_ANON_KEY = "sb_publishable_T8G6w3OtwXRG_cXd_-h9YQ_s8U9iDnx";
const GUILD_WRITE_KEY = "BCU5C-reDUecvjLm4tV6QkGVvTGbX-Uyuyz5Xtpml5A";

// Game State Enum
const GameState = {
  SELECT: "select",
  PLAY: "play",
  LEVEL_UP: "levelup",
  GAMEOVER: "gameover"
};

let levelUpChoices = [];
let mousePos = { x: 0, y: 0 };
let lastPickupSoundTime = 0;
const PICKUP_SOUND_COOLDOWN = 150;

// Dynamic Game Music Soundtracks (Google Flow Music generated)
const bgMusic = new Audio("music/the-grind-begins.mp3");
const bossMusic = new Audio("music/monkey-boss-smash.mp3");
const bankerMusic = new Audio("music/banker-stash-dash.mp3");
const tavernMusic = new Audio("music/GLG_tavern_theme.mp3");
let bankerMusicMissing = false;
bankerMusic.addEventListener("error", () => {
  bankerMusicMissing = true;
});

bgMusic.loop = true;
bossMusic.loop = true;
bankerMusic.loop = true;
tavernMusic.loop = true;

// Frame-rate independent Delta-Time tracking (normalized to 60fps baseline: dt60 = 1.0 at 60Hz)
let lastFrameTime = performance.now();
let dtSeconds = 1 / 60;
let dt60 = 1.0;

let aimMode = "auto"; // "auto" | "cursor" (toggle with Tab)
let selectedWaystoneTier = 1; // 1..5
let runStats = {
  kills: 0,
  bossesSlain: 0,
  cregsRobbed: 0,
  maxAleStacks: 0,
  rampageKills: 0,
  rampageTimer: 0,
  ascendancy: null
};

// Music Mute and Crossfading States
let musicMuted = false;
const maxVolumes = {
  tavern: 0.35,
  bg: 0.28,
  boss: 0.32,
  banker: 0.35
};
const currentVolumes = {
  tavern: 0.0,
  bg: 0.0,
  boss: 0.0,
  banker: 0.0
};

// Track live currency deducted from reserves during active Banker chase
let bankerDeductedChaosThisRun = 0;

let currentGameState = GameState.SELECT;
let gameMuted = false;
let gameScoreSubmitted = false;
let gamePaused = false;
let joystickActive = false;
let joystickMoveX = 0;
let joystickMoveY = 0;
let prevGamepadButtons = {};

// Global settings for UI HUD & damage hit flash
let showItemLabels = true;
let damageFlashIntensity = 0;

function toggleItemLabels() {
  showItemLabels = !showItemLabels;
  const labelsBtn = document.getElementById("btnToggleLabels");
  if (labelsBtn) {
    if (showItemLabels) {
      labelsBtn.textContent = "SHOW ITEMS: ON (V)";
      labelsBtn.classList.remove("muted");
    } else {
      labelsBtn.textContent = "SHOW ITEMS: OFF (V)";
      labelsBtn.classList.add("muted");
    }
  }
}

let lastHitShakeTime = 0;
function triggerPlayerHitEffect() {
  player.lastDamageTime = Date.now(); // Record hit timestamp globally to safely interrupt regen!
  
  // Throttle screen shakes & flash overlays to prevent visual strobe effects during heavy horde hits
  const nowMs = Date.now();
  if (nowMs - lastHitShakeTime < 150) return;
  lastHitShakeTime = nowMs;
  
  damageFlashIntensity = 0.45; // Soft translucent full-screen red hit flash
  triggerCameraShake(14, 6);   // Softer rumble for comfortable long-term play
}

// Custom 16-Bit Graphics Preloader & Cache
const CurrencyImages = {};
const currencyListKeys = [
  "scroll", "transmute", "augmentation", "alchemy", "regal", 
  "chaos", "vaal", "annulment", "exalted", "divine", "mirror"
];

currencyListKeys.forEach(key => {
  const img = new Image();
  let fileName = `item_${key}.png`;
  if (key === "alchemy") fileName = "orb_alchemy.png";
  else if (key === "transmute") fileName = "item_transmutation.png";
  
  img.src = `assets/images/currency/${fileName}`;
  CurrencyImages[key] = img;
});

// Preload Chase Unique Items to render high-resolution icons in stock ticker marquee
const chaseItemsList = {
  mageblood: "assets/images/items/mageblood_icon.png",
  headhunter: "assets/images/items/headhunter_icon.png"
};

Object.keys(chaseItemsList).forEach(key => {
  const img = new Image();
  img.src = chaseItemsList[key];
  CurrencyImages[key] = img;
});

// Preload Stash Frame visual texture background
const stashFrameImg = new Image();
stashFrameImg.src = "assets/images/currency/stash-tab_frame.png";

// Preload Player Character Sprites
const PlayerSprites = {
  ranger: new Image(),
  shadow: new Image(),
  witch: new Image()
};
PlayerSprites.ranger.src = "assets/images/characters/ranger_spritesheet.png";
PlayerSprites.shadow.src = "assets/images/characters/shadow_spritesheet.png";
PlayerSprites.witch.src = "assets/images/characters/witch_spritesheet.png";

// Preload Enemy Character Sprites
const EnemySprites = {
  zombie: new Image(),
  ape: new Image(),
  banker: new Image(),
  spider: new Image(),
  ghost: new Image()
};
EnemySprites.zombie.src = "assets/images/enemies/zombie_spritesheet.png";
EnemySprites.ape.src = "assets/images/bosses/ape_boss_spritesheet.png";
EnemySprites.banker.src = "assets/images/characters/creg_banker_spritesheet.png";
EnemySprites.spider.src = "assets/images/enemies/spider_spritesheet.png";
EnemySprites.ghost.src = "assets/images/enemies/ghost_spritesheet.png";

// Reusable offscreen canvas for damage hit flashes (prevents whole-canvas destination compositing!)
const scratchCanvas = document.createElement("canvas");
const scratchCtx = scratchCanvas.getContext("2d");

function drawApeFlashRed(apeImg, srcX, srcY, frameW, frameH, drawX, drawY, drawW, drawH) {
  scratchCanvas.width = frameW;
  scratchCanvas.height = frameH;
  scratchCtx.clearRect(0, 0, frameW, frameH);
  
  // Draw the exact sprite frame onto the offscreen canvas
  scratchCtx.drawImage(apeImg, srcX, srcY, frameW, frameH, 0, 0, frameW, frameH);
  
  // Apply the source-atop composite fill locally
  scratchCtx.globalCompositeOperation = "source-atop";
  scratchCtx.fillStyle = "rgba(239, 68, 68, 0.55)";
  scratchCtx.fillRect(0, 0, frameW, frameH);
  
  // Draw the offscreen canvas onto the main game context
  ctx.drawImage(scratchCanvas, drawX, drawY, drawW, drawH);
}

// Preload Parallax Background (8-frame sequence) & Canopy Layer
const forestBgFrames = [];
for (let i = 1; i <= 8; i++) {
  const img = new Image();
  img.src = `assets/images/backgrounds/dark-forest/dark-forest_bg-${i}.png`;
  forestBgFrames.push(img);
}

const canopyImg = new Image();
canopyImg.src = "assets/images/backgrounds/dark-forest/dark-forest_canopy.png";

// Runtime offscreen scaling canvas to solve "Sprite Math Trap" of 57.2px height per frame
let processedApeImg = null;
function getProcessedApeImg() {
  if (processedApeImg) return processedApeImg;
  const rawImg = EnemySprites.ape;
  if (!rawImg.complete || rawImg.naturalWidth === 0) return null;
  
  const originalW = rawImg.naturalWidth;
  const originalH = rawImg.naturalHeight;
  
  // Find a height that is a multiple of 5 close to originalH
  // For 286px height, Math.round(286 / 5) * 5 = 285px (5 rows * 57px each)!
  const targetH = Math.round(originalH / 5) * 5;
  
  // Create offscreen canvas
  const canvas = document.createElement("canvas");
  canvas.width = originalW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  
  // Disable image smoothing to preserve pixel art crispness
  ctx.imageSmoothingEnabled = false;
  ctx.mozImageSmoothingEnabled = false;
  ctx.webkitImageSmoothingEnabled = false;
  ctx.msImageSmoothingEnabled = false;
  
  // Scale raw image onto the integer-aligned canvas
  ctx.drawImage(rawImg, 0, 0, originalW, originalH, 0, 0, originalW, targetH);
  
  // Programmatically clean up semi-transparent white/gray halo edges to nix jaggies
  try {
    const imgData = ctx.getImageData(0, 0, originalW, targetH);
    const data = imgData.data;
    
    // First pass: clear very faint pixels
    for (let i = 0; i < data.length; i += 4) {
      if (data[i+3] < 60) {
        data[i+3] = 0;
      }
    }
    
    // Second pass: detect and eliminate white/grey border halo jaggies using 3x3 neighborhood edge check
    const tempAlpha = new Uint8Array(originalW * targetH);
    for (let i = 0; i < data.length; i += 4) {
      tempAlpha[i/4] = data[i+3];
    }
    
    for (let y = 1; y < targetH - 1; y++) {
      for (let x = 1; x < originalW - 1; x++) {
        const idx = (y * originalW + x) * 4;
        const r = data[idx];
        const g = data[idx+1];
        const b = data[idx+2];
        const a = data[idx+3];
        
        if (a > 0) {
          // If the pixel is white-ish or grey-ish
          if (r > 165 && g > 165 && b > 165) {
            // Check if it borders a transparent pixel (anti-aliasing artifact!)
            let bordersTransparency = false;
            for (let ny = -1; ny <= 1; ny++) {
              for (let nx = -1; nx <= 1; nx++) {
                const nIdx = ((y + ny) * originalW + (x + nx));
                if (tempAlpha[nIdx] < 30) {
                  bordersTransparency = true;
                  break;
                }
              }
              if (bordersTransparency) break;
            }
            
            // Clear the pixel completely if it borders transparency
            if (bordersTransparency) {
              data[idx+3] = 0;
            }
          }
        }
      }
    }
    
    ctx.putImageData(imgData, 0, 0);
  } catch (e) {
    console.warn("Could not clean up sprite halos programmatically:", e);
  }
  
  processedApeImg = canvas;
  return processedApeImg;
}

// Preload Terrain Tiles
const TerrainTiles = {
  grass1: new Image(),
  grass2: new Image(),
  grass3: new Image(),
  grass4: new Image(),
  dirt1: new Image(),
  dirt2: new Image()
};
TerrainTiles.grass1.src = "assets/images/terrain/grass/grass-tile_1.jpg";
TerrainTiles.grass2.src = "assets/images/terrain/grass/grass-tile_2.jpg";
TerrainTiles.grass3.src = "assets/images/terrain/grass/grass-tile_3.jpg";
TerrainTiles.grass4.src = "assets/images/terrain/grass/grass-tile_4.jpg";
TerrainTiles.dirt1.src = "assets/images/terrain/dirt/dirt-tile_1.jpg";
TerrainTiles.dirt2.src = "assets/images/terrain/dirt/dirt-tile_2.jpg";

// Procedural Forest Parallax Special Effects
let forestFogParticles = [];
let forestEyes = [];

// Background Dark Forest Animation Sequence State
let forestBgCurrentFrame = 0; // index 0 corresponds to dark-forest_bg-1.png
let forestAnimSequence = [];
let forestAnimSeqIndex = 0;
let forestAnimTick = 0;
let forestAnimDelay = 8; // ticks per frame
let forestNextTriggerTime = Date.now() + 4000 + Math.random() * 4000;

// Initialize procedural fog particles in the background
function initProceduralFog() {
  forestFogParticles = [];
  // Spawn 6 volumetric fog puffs
  for (let i = 0; i < 6; i++) {
    forestFogParticles.push({
      x: Math.random() * 1600,
      y: 50 + Math.random() * 220, // strictly within the woods zone
      vx: (0.1 + Math.random() * 0.2) * (Math.random() < 0.5 ? 1 : -1),
      vy: (0.02 + Math.random() * 0.04) * (Math.random() < 0.5 ? 1 : -1),
      radius: 90 + Math.random() * 70, // slightly larger for widescreen scaling
      opacity: 0.15 + Math.random() * 0.25,
      maxOpacity: 0.3 + Math.random() * 0.2,
      fadeDir: Math.random() < 0.5 ? 1 : -1
    });
  }
}

// Initialize random blinking red eye positions in dark forest corners
function initProceduralEyes() {
  forestEyes = [
    { x: 225, y: 180, state: "closed", timer: Math.random() * 200, opacity: 0, pulse: Math.random() * Math.PI },
    { x: 550, y: 135, state: "closed", timer: Math.random() * 200 + 100, opacity: 0, pulse: Math.random() * Math.PI },
    { x: 1125, y: 202, state: "closed", timer: Math.random() * 200 + 200, opacity: 0, pulse: Math.random() * Math.PI },
    { x: 1450, y: 157, state: "closed", timer: Math.random() * 200 + 300, opacity: 0, pulse: Math.random() * Math.PI },
    { x: 350, y: 292, state: "closed", timer: Math.random() * 200 + 150, opacity: 0, pulse: Math.random() * Math.PI },
    { x: 1250, y: 315, state: "closed", timer: Math.random() * 200 + 250, opacity: 0, pulse: Math.random() * Math.PI }
  ];
}

// Update procedural animations
function updateProceduralForestEffects() {
  // Update Fog Particles
  forestFogParticles.forEach(f => {
    f.x += f.vx;
    f.y += f.vy;
    
    // Bounce/wrap fog (scaled to 1600x900)
    if (f.x < -150) f.x = 1750;
    if (f.x > 1750) f.x = -150;
    if (f.y < 20 || f.y > 330) f.vy *= -1; // bounce within woods zone
    
    // Gentle opacity breath cycle
    f.opacity += f.fadeDir * 0.0005;
    if (f.opacity >= f.maxOpacity) {
      f.opacity = f.maxOpacity;
      f.fadeDir = -1;
    } else if (f.opacity <= 0.05) {
      f.opacity = 0.05;
      f.fadeDir = 1;
    }
  });
  
  // Update Glowing Eyes
  forestEyes.forEach(eye => {
    eye.timer--;
    
    if (eye.state === "closed") {
      eye.opacity = 0;
      if (eye.timer <= 0) {
        eye.state = "opening";
        eye.timer = 30 + Math.random() * 30; // opening speed
      }
    } 
    else if (eye.state === "opening") {
      eye.opacity = Math.min(1.0, eye.opacity + 0.05);
      if (eye.opacity >= 1.0) {
        eye.state = "open";
        eye.timer = 120 + Math.random() * 180; // duration open
      }
    } 
    else if (eye.state === "open") {
      eye.opacity = 1.0;
      eye.pulse += 0.05; // pulsation speed
      if (eye.timer <= 0) {
        eye.state = "closing";
        eye.timer = 30 + Math.random() * 30; // closing speed
      }
    } 
    else if (eye.state === "closing") {
      eye.opacity = Math.max(0.0, eye.opacity - 0.05);
      if (eye.opacity <= 0.0) {
        eye.state = "closed";
        eye.timer = 200 + Math.random() * 400; // time until next blink
      }
    }
  });

  // Spawn drifting forest ambient leaves (4% chance per frame if game is active)
  if (currentGameState === GameState.PLAY && Math.random() < 0.04) {
    particleEffects.push({
      x: 1650, // slightly off-screen right
      y: Math.random() * 900,
      vx: -1.2 - Math.random() * 1.8, // drift left
      vy: 0.4 + Math.random() * 1.0,  // drift down
      isAmbientLeaf: true,
      color: ["#166534", "#15803d", "#14532d", "#854d0e", "#a16207", "#ca8a04"][Math.floor(Math.random() * 6)], // greens and autumn tones
      radius: 3 + Math.random() * 4,
      angle: Math.random() * Math.PI * 2,
      va: (Math.random() - 0.5) * 0.03, // slow spin
      age: 0,
      maxAge: 600 // long max lifetime fallback
    });
  }

  // Tick the dark forest backgrounds sequence animator
  updateForestBgAnimation();
}

// Background Dark Forest sequence animator update function
function updateForestBgAnimation() {
  const now = Date.now();
  
  // If we are idle (showing base frame) and it's time to trigger a spooky event
  if (forestAnimSequence.length === 0 && now > forestNextTriggerTime) {
    // Choose one of three scary blink/mist surge sequences!
    const roll = Math.random();
    if (roll < 0.35) {
      // Slow fade open, hold, slow fade shut
      forestAnimSequence = [0, 1, 2, 3, 4, 5, 6, 7, 7, 7, 7, 6, 5, 4, 3, 2, 1, 0];
      forestAnimDelay = 8; // slow/atmospheric
    } else if (roll < 0.70) {
      // Panicked rapid double-blink
      forestAnimSequence = [0, 1, 2, 3, 2, 3, 4, 5, 6, 7, 7, 6, 7, 6, 5, 4, 2, 1, 0];
      forestAnimDelay = 4; // fast and sudden!
    } else {
      // Mist surge / eyes pulsing
      forestAnimSequence = [0, 1, 2, 3, 4, 5, 6, 7, 5, 6, 7, 5, 6, 7, 4, 3, 2, 1, 0];
      forestAnimDelay = 6;
    }
    
    forestAnimSeqIndex = 0;
    forestAnimTick = 0;
    forestBgCurrentFrame = forestAnimSequence[0];
  }
  
  // If actively playing a sequence
  if (forestAnimSequence.length > 0) {
    forestAnimTick++;
    if (forestAnimTick >= forestAnimDelay) {
      forestAnimTick = 0;
      forestAnimSeqIndex++;
      
      if (forestAnimSeqIndex >= forestAnimSequence.length) {
        // Sequence completed! Reset to base frame and schedule next trigger
        forestAnimSequence = [];
        forestAnimSeqIndex = 0;
        forestBgCurrentFrame = 0;
        // Schedule next blink in 6 to 18 seconds
        forestNextTriggerTime = Date.now() + 6000 + Math.random() * 12000;
      } else {
        forestBgCurrentFrame = forestAnimSequence[forestAnimSeqIndex];
      }
    }
  }
}

const terrainMap = [];
const mapCols = 20;
const mapRows = 12;

function generateTerrainMap() {
  for (let r = 0; r < mapRows; r++) {
    terrainMap[r] = [];
    for (let c = 0; c < mapCols; c++) {
      const roll = Math.random() * 100;
      let tileKey = "grass1";
      if (roll < 45) tileKey = "grass1";
      else if (roll < 70) tileKey = "grass2";
      else if (roll < 80) tileKey = "grass3";
      else if (roll < 88) tileKey = "grass4";
      else if (roll < 94) tileKey = "dirt1";
      else tileKey = "dirt2";
      
      terrainMap[r][c] = tileKey;
    }
  }
}

// Player Sprite Sheet animation state variables
let playerAnimFrame = 0;
let playerAnimTick = 0;
let lastPlayerDirectionRow = 0;

// Currency items configuration (Extended to 11 currencies)
const CURRENCY_CONFIG = {
  scroll: { name: "Scroll of Wisdom", char: "📜", worth: 0.1, color: "#e2e8f0", border: "#78716c", bg: "#1c1917" },
  transmute: { name: "Orb of Transmutation", char: "🔵", worth: 0.2, color: "#3b82f6", border: "#2563eb", bg: "#1e3a8a" },
  augmentation: { name: "Orb of Augmentation", char: "🔧", worth: 0.15, color: "#93c5fd", border: "#3b82f6", bg: "#172554" },
  alchemy: { name: "Orb of Alchemy", char: "🟡", worth: 0.5, color: "#eab308", border: "#ca8a04", bg: "#422006" },
  regal: { name: "Regal Orb", char: "👑", worth: 0.8, color: "#d97706", border: "#b45309", bg: "#451a03" },
  chaos: { name: "Chaos Orb", char: "🌀", worth: 1.0, color: "#ffd700", border: "#ffd700", bg: "#2a2100", sound: "AlertSound2.mp3" },
  vaal: { name: "Vaal Orb", char: "🔴", worth: 2.0, color: "#ef4444", border: "#dc2626", bg: "#450a0a" },
  annulment: { name: "Orb of Annulment", char: "🧿", worth: 5.0, color: "#a855f7", border: "#7e22ce", bg: "#3b0764" },
  exalted: { name: "Exalted Orb", char: "👑", worth: 15.0, color: "#f97316", border: "#ea580c", bg: "#431407", sound: "AlertSound1.mp3" },
  divine: { name: "Divine Orb", char: "🪙", worth: 150.0, color: "#fff", border: "#ffd700", bg: "#422006", sound: "AlertSound16.mp3" },
  mirror: { name: "Mirror of Kalandra", char: "🪞", worth: 40000.0, color: "#fff", border: "#dc2626", bg: "#450a0a", sound: "AlertSound16.mp3", special: true }
};

// Guild Stash Tab state (Active run)
let playerStash = {
  scroll: 0,
  transmute: 0,
  augmentation: 0,
  alchemy: 0,
  regal: 0,
  chaos: 0,
  vaal: 0,
  annulment: 0,
  exalted: 0,
  divine: 0,
  mirror: 0
};

// Player's Lifetime Inventory (Persistent local storage)
let lifetimeStash = {
  scroll: 0,
  transmute: 0,
  augmentation: 0,
  alchemy: 0,
  regal: 0,
  chaos: 0,
  vaal: 0,
  annulment: 0,
  exalted: 0,
  divine: 0,
  mirror: 0
};

// Active stash UI tab state
let activeStashView = "run"; // "run", "lifetime", "guild"
let globalOverallGuildChaos = 0; // Derived mathematically from online dreamlo entries

function loadLifetimeStash() {
  if (window.GLG_ARMORY_BRIDGE) {
    const prof = window.GLG_ARMORY_BRIDGE.getSyncProfile();
    if (prof && prof.lifetimeStash) {
      Object.keys(lifetimeStash).forEach(key => {
        if (typeof prof.lifetimeStash[key] === "number") {
          lifetimeStash[key] = prof.lifetimeStash[key];
        }
      });
      return;
    }
  }
  try {
    const data = localStorage.getItem("GLG_LIFETIME_STASH");
    if (data) {
      const parsed = JSON.parse(data);
      Object.keys(lifetimeStash).forEach(key => {
        if (typeof parsed[key] === "number") {
          lifetimeStash[key] = parsed[key];
        }
      });
    }
  } catch (err) {
    console.error("Failed to load lifetime stash:", err);
  }
}

function saveLifetimeStash() {
  try {
    localStorage.setItem("GLG_LIFETIME_STASH", JSON.stringify(lifetimeStash));
  } catch (err) {
    console.error("Failed to save lifetime stash:", err);
  }
}

window.syncArmoryStashIntoGame = function (newStash) {
  if (!newStash) return;
  Object.keys(lifetimeStash).forEach(k => {
    if (typeof newStash[k] === "number") lifetimeStash[k] = newStash[k];
  });
  saveLifetimeStash();
  updateStashTabUI();
};

function formatStashQty(qty) {
  if (qty >= 1000000) {
    return (qty / 1000000).toFixed(1) + "M";
  }
  if (qty >= 1000) {
    return (qty / 1000).toFixed(1) + "K";
  }
  return qty;
}

function updateActiveStashTabHighlight() {
  const btns = {
    run: document.getElementById("btnStashViewRun"),
    lifetime: document.getElementById("btnStashViewLifetime"),
    guild: document.getElementById("btnStashViewGuild")
  };
  
  Object.keys(btns).forEach(key => {
    const btn = btns[key];
    if (!btn) return;
    if (key === activeStashView) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });
}

// ==========================================================================
// 2. PLAYER CLASSES & STATS
// ==========================================================================

let player = {
  id: "p1",
  handle: "Host",
  isDowned: false,
  reviveProgress: 0,
  x: 320,
  y: 200,
  vx: 0,
  vy: 0,
  speed: 3.1,
  radius: 22,
  class: "Ranger",
  ascendancy: null,
  hp: 100,
  maxHp: 100,
  es: 0,
  maxEs: 0,
  esRechargeTimer: 0,
  level: 1,
  xp: 0,
  maxXp: 28,
  lastShotTime: 0,
  shotCooldown: 280, // ms
  damage: 7,
  critChance: 0.12,
  critMult: 1.75,
  poisonBonusPct: 0,
  aoeScale: 1.0,
  pickupRadius: 135,
  rarityBonus: 0,
  extraProjectiles: 0,
  extraPierce: 0,
  extraChain: 0,
  cdrMult: 1.0,
  invulnTimer: 0,
  facingRight: true,
  lastDamageTime: 0,
  frozen: false,
  freezeTimer: 0,
  slowStacks: 0,
  slowTimer: 0,
  poisonRemaining: 0,

  // Active Skill & Support Gem ranks
  skills: {
    bladeVortex: 0,
    lightningConduit: 0,
    frostNova: 0,
    trapChain: 0,
    heraldOfPlague: 0,
    vampiricLeech: 0
  },
  bladeVortexAngle: 0,
  lastConduitTime: 0,
  lastFrostNovaTime: 0,
  lastAutoTrapTime: 0,

  // Shadow 1.0 Stealth / Darkness / Shades / Traps
  stealthTimer: 0,
  darkness: 0,
  maxDarkness: 30,
  lastShroudTime: 0,
  shroudCooldown: 5500,
  extraTraps: 0,
  maxShades: 1,

  // Witch Nova
  lastNovaTime: 0,
  novaCooldown: 4500,

  // Dodge Roll properties (Spacebar dash)
  isRolling: false,
  rollTimer: 0,
  rollDuration: 14,
  rollVx: 0,
  rollVy: 0,
  lastRollTime: 0,
  rollCooldown: 1000,
  rollSpeedMultiplier: 1.95,

  // Active Special ability (E Key)
  lastSpreadshotTime: 0,
  spreadshotCooldown: 1500
};

// Keyboard state
const keys = {
  w: false, a: false, s: false, d: false,
  ArrowUp: false, ArrowLeft: false, ArrowDown: false, ArrowRight: false
};

function applyWeaponAndFactionBonusesTo(target, bonuses = {}, faction = "Ezomyte") {
  let dmgMult = 1 + (bonuses.dmgPct || 0) / 100 + (faction === "Karui" ? 0.05 : 0);
  let spdMult = 1 + (bonuses.moveSpdPct || 0) / 100 + (faction === "Maraketh" ? 0.04 : 0);
  let atkMult = 1 + (bonuses.atkSpdPct || 0) / 100;

  target.damage = Math.max(4, Math.round(target.damage * dmgMult * 10) / 10);
  target.speed = Math.round(target.speed * spdMult * 100) / 100;
  target.shotCooldown = Math.max(120, Math.round(target.shotCooldown / atkMult));
  target.maxHp += (bonuses.flatHp || 0) + (faction === "Ezomyte" ? 10 : 0);
  target.hp = target.maxHp;
  target.maxEs += (bonuses.flatEs || 0) + (faction === "Ezomyte" ? 8 : 0);
  target.es = target.maxEs;
  target.critChance = Math.min(0.75, target.critChance + (bonuses.critChance || 0) / 100 + (faction === "Maraketh" ? 0.05 : 0));
  target.critMult += (bonuses.critMult || 0) / 100;
  target.poisonBonusPct = (bonuses.poisonDmgPct || 0);
  target.aoeScale = 1 + (bonuses.aoePct || 0) / 100;
  target.rarityBonus = bonuses.rarityPct || 0;
  target.cdrMult = Math.max(0.75, 1 - (bonuses.cdrPct || 0) / 100);
  target.rollCooldown = Math.round(1000 * target.cdrMult);
  target.extraProjectiles = bonuses.extraProjectiles || 0;
  target.extraPierce = bonuses.pierceBonus || 0;
  target.extraChain = bonuses.chainBonus || 0;
  target.extraTraps = bonuses.extraTraps || 0;
}

function applyEquippedWeaponAndFactionBonuses() {
  const bonuses = (window.GLG_ARMORY_BRIDGE && window.GLG_ARMORY_BRIDGE.getEquippedWeaponBonuses()) || {};
  const prof = window.GLG_ARMORY_BRIDGE ? window.GLG_ARMORY_BRIDGE.getSyncProfile() : null;
  const faction = prof ? prof.faction : "Ezomyte";
  applyWeaponAndFactionBonusesTo(player, bonuses, faction);
}

function configurePlayerClassStats(target, className, bonuses = {}, faction = "Ezomyte") {
  const cls = ["Shadow", "Witch", "Ranger"].includes(className) ? className : "Shadow";
  target.class = cls;
  if (cls === "Shadow") {
    target.maxHp = 95; target.hp = 95; target.maxEs = 20; target.es = 20;
    target.speed = 3.45; target.damage = 8.5; target.shotCooldown = 300;
    target.critChance = 0.22; target.critMult = 2.0;
  } else if (cls === "Witch") {
    target.maxHp = 85; target.hp = 85; target.maxEs = 35; target.es = 35;
    target.speed = 2.85; target.damage = 10; target.shotCooldown = 390;
    target.critChance = 0.14; target.critMult = 1.75;
  } else {
    target.maxHp = 100; target.hp = 100; target.maxEs = 10; target.es = 10;
    target.speed = 3.15; target.damage = 7; target.shotCooldown = 270;
    target.critChance = 0.15; target.critMult = 1.8;
  }
  applyWeaponAndFactionBonusesTo(target, bonuses, faction);
}

function createPlayer2Entity(meta = {}) {
  const p2 = {
    id: "p2",
    handle: meta.handle || "Ally",
    connected: true,
    isDowned: false,
    reviveProgress: 0,
    x: canvas.width / 2 + 72,
    y: 600,
    vx: 0,
    vy: 0,
    speed: 3.15,
    radius: 22,
    class: meta.heroClass || "Ranger",
    ascendancy: null,
    hp: 100,
    maxHp: 100,
    es: 10,
    maxEs: 10,
    esRechargeTimer: 0,
    level: 1,
    xp: 0,
    maxXp: 28,
    lastShotTime: 0,
    shotCooldown: 280,
    damage: 7,
    critChance: 0.15,
    critMult: 1.8,
    poisonBonusPct: 0,
    aoeScale: 1.0,
    pickupRadius: 135,
    rarityBonus: 0,
    extraProjectiles: 0,
    extraPierce: 0,
    extraChain: 0,
    cdrMult: 1.0,
    invulnTimer: 0,
    facingRight: true,
    dir4: "S",
    lastDamageTime: 0,
    frozen: false,
    freezeTimer: 0,
    slowStacks: 0,
    slowTimer: 0,
    poisonRemaining: 0,
    skills: { bladeVortex: 0, lightningConduit: 0, frostNova: 0, trapChain: 0, heraldOfPlague: 0, vampiricLeech: 0 },
    bladeVortexAngle: 0,
    lastConduitTime: 0,
    lastFrostNovaTime: 0,
    lastAutoTrapTime: 0,
    stealthTimer: 0,
    darkness: 0,
    maxDarkness: 30,
    lastShroudTime: 0,
    shroudCooldown: 5500,
    extraTraps: 0,
    maxShades: 1,
    lastNovaTime: 0,
    novaCooldown: 4500,
    isRolling: false,
    rollTimer: 0,
    rollDuration: 14,
    rollVx: 0,
    rollVy: 0,
    lastRollTime: 0,
    rollCooldown: 1000,
    rollSpeedMultiplier: 1.95,
    lastSpreadshotTime: 0,
    spreadshotCooldown: 1500,
    input: { mx: 0, my: 0, aimX: 800, aimY: 450, aimMode: "auto", rollQueued: false, skillQueued: false }
  };
  configurePlayerClassStats(p2, meta.heroClass || "Ranger", meta.weaponBonuses || {}, meta.faction || "Ezomyte");
  return p2;
}

// ==========================================================================
// 2.5 2-PLAYER CO-OP RUNTIME STATE
// ==========================================================================
let coopMode = false;
let coopRole = null; // "host" | "guest" | null
let coopPartnerHandle = "";
let player2 = null;
let nextEnemyId = 1;
let sniperTelegraphs = [];
let lastSnapSendTime = 0;
let lastInputSendTime = 0;
let guestBossHud = null;
let guestPickedUpgrade = false;
let coopLevelUpState = {
  active: false,
  p1Picked: false,
  p2Picked: false,
  p1Choice: null,
  p2Choice: null,
  p2Choices: [],
  deadline: 0
};

function isCoopActive() {
  return Boolean(coopMode && player2 && player2.connected);
}
function getActivePlayers() {
  return isCoopActive() ? [player, player2] : [player];
}
function getAlivePlayers() {
  return getActivePlayers().filter(p => p && !p.isDowned && p.hp > 0);
}
function getLocalPlayer() {
  return (coopMode && coopRole === "guest" && player2) ? player2 : player;
}
function getAllyPlayer() {
  return (coopMode && coopRole === "guest") ? player : player2;
}

window.GLG_SET_CLASS = function (cls) {
  if (cls === "Shadow") setShadowClass();
  else if (cls === "Witch") setWitchClass();
  else setRangerClass();
};

function updateClassSelectionUI(selectedClass) {
  const btnShadow = document.getElementById("btnSelectShadow");
  const btnRanger = document.getElementById("btnSelectRanger");
  const btnWitch = document.getElementById("btnSelectWitch");
  const preview = document.getElementById("classKitPreview");

  if (btnShadow) btnShadow.classList.toggle("active-class", selectedClass === "Shadow");
  if (btnRanger) btnRanger.classList.toggle("active-class", selectedClass === "Ranger");
  if (btnWitch) btnWitch.classList.toggle("active-class", selectedClass === "Witch");

  window.dispatchEvent(new CustomEvent("glgClassSelected", { detail: { heroClass: selectedClass } }));

  if (preview) {
    if (selectedClass === "Shadow") {
      preview.innerHTML = `<strong style="color:#e879f9;">🗡️ SHADOW (1.0 NEW):</strong> Twin piercing Venom Daggers + melee slash • <strong>E:</strong> Shroud Stealth, Spectral Shade, Dormant Traps &amp; guaranteed-Crit Ambush • <strong>Space:</strong> Shadow Step`;
    } else if (selectedClass === "Witch") {
      preview.innerHTML = `<strong style="color:#67e8f9;">🧙‍♀️ WITCH:</strong> Homing-arc Sparks + Energy Shield • <strong>E:</strong> Bone-Chaos Nova + Despair Curse (+25% dmg taken) • <strong>Space:</strong> Arcane Blink`;
    } else {
      preview.innerHTML = `<strong style="color:#fde68a;">🏹 RANGER:</strong> Piercing 3-arrow Split Arrow fan • <strong>E:</strong> 8-Arrow Spreadshot • <strong>Space:</strong> Dodge Roll`;
    }
  }
}

function setShadowClass() {
  player.class = "Shadow";
  player.maxHp = 95;
  player.hp = 95;
  player.maxEs = 20;
  player.es = 20;
  player.speed = 3.45;
  player.damage = 8.5;
  player.shotCooldown = 300;
  player.critChance = 0.22;
  player.critMult = 2.0;
  applyEquippedWeaponAndFactionBonuses();
  updateClassSelectionUI("Shadow");
}

function setWitchClass() {
  player.class = "Witch";
  player.maxHp = 85;
  player.hp = 85;
  player.maxEs = 35;
  player.es = 35;
  player.speed = 2.85;
  player.damage = 10;
  player.shotCooldown = 390;
  player.critChance = 0.14;
  player.critMult = 1.75;
  applyEquippedWeaponAndFactionBonuses();
  updateClassSelectionUI("Witch");
}

function setRangerClass() {
  player.class = "Ranger";
  player.maxHp = 100;
  player.hp = 100;
  player.maxEs = 10;
  player.es = 10;
  player.speed = 3.15;
  player.damage = 7;
  player.shotCooldown = 270;
  player.critChance = 0.15;
  player.critMult = 1.8;
  applyEquippedWeaponAndFactionBonuses();
  updateClassSelectionUI("Ranger");
}

// ==========================================================================
// 3. GAME RUNTIME ENTITIES
// ==========================================================================

let projectiles = [];
let enemyProjectiles = [];
let enemies = [];
let groundLoot = [];
let xpGems = [];
let shades = [];
let dormantTraps = [];
let trapDetonateQueue = [];
let shrines = [];
let bloodRunes = [];
let particleEffects = [];
let activeApeBoss = null;
let delayedSlams = [];
let distortionCanvas = null;
let distortionCtx = null;

// V5.0 2-Act Campaign & 2.5D State
let selectedStartingAct = 1;
let currentAct = 1;
let cutscenesEnabled = true;
let cutscenePlaying = false;
let hitStopTimer = 0;
let sandstormActive = false;
let sandstormTickTimer = 0;
let wardBeacon = null;
let lightningPylons = [];
let runRelics = { frostSignet: false, stormCore: false };
let activeBossEntity = null;

const ENEMY_SPRITE_25D = {
  ogham_husk: { id: "mob_ogham_husk", scale: 1.85 },
  zombie: { id: "mob_ogham_husk", scale: 1.85 },
  briar_stalker: { id: "mob_briar_stalker", scale: 1.85 },
  spider: { id: "mob_briar_stalker", scale: 1.85 },
  vastiri_raider: { id: "mob_vastiri_raider", scale: 1.85 },
  zealot: { id: "mob_vastiri_raider", scale: 1.85 },
  sun_construct: { id: "mob_sun_construct", scale: 1.95 },
  ghost: { id: "mob_sun_construct", scale: 1.95 },
  banker: { id: "boss_creg_banker", scale: 2.0 },
  miller: { id: "miniboss_miller", scale: 2.25 },
  geonor: { id: "boss_count_geonor", scale: 2.45 },
  rathbreaker: { id: "miniboss_rathbreaker", scale: 2.3 },
  jamanra: { id: "boss_jamanra", scale: 2.55 }
};

function getPlayfieldMinY(radius = 0) {
  if (window.Engine25D) return 96 + radius;
  const forestLoaded = forestBgFrames.length > 0 && forestBgFrames[0].complete && forestBgFrames[0].naturalWidth > 0;
  return (forestLoaded ? 360 : 0) + radius;
}

async function playCampaignCutscene(sceneId) {
  if (!cutscenesEnabled || !window.GLGCutscene || typeof window.GLGCutscene.play !== "function") return;
  cutscenePlaying = true;
  keys.w = keys.a = keys.s = keys.d = false;
  keys.ArrowUp = keys.ArrowDown = keys.ArrowLeft = keys.ArrowRight = false;
  if (coopMode && coopRole === "host" && window.GLGCoop) {
    window.GLGCoop.sendEvent({ kind: "CUTSCENE_START", sceneId });
  }
  try {
    await window.GLGCutscene.play(sceneId, { heroClass: getLocalPlayer().class });
  } catch (err) {
    console.warn("[Cutscene] Skipped due to error:", err);
  }
  cutscenePlaying = false;
  if (coopMode && coopRole === "host" && window.GLGCoop) {
    window.GLGCoop.sendEvent({ kind: "CUTSCENE_END", sceneId });
  }
  lastFrameTime = performance.now();
  lastWaveSpawnTime = Date.now();
}

function recordCampaignUnlock(opts = {}) {
  try {
    const bridge = window.GLG_ARMORY_BRIDGE;
    const prof = bridge && typeof bridge.getSyncProfile === "function" ? bridge.getSyncProfile() : null;
    const handle = prof && prof.handle ? prof.handle : null;
    if (!handle || !window.GuildCore || !window.GuildCore.profiles) return;
    window.GuildCore.profiles.saveProfile(handle, (p) => {
      const cp = p.campaignProgress || { act1Cleared: false, act2Cleared: false, bossesDefeated: [], relicsUnlocked: [], cutscenesSeen: [] };
      const bosses = Array.from(new Set([...(cp.bossesDefeated || []), ...(opts.bossId ? [opts.bossId] : [])]));
      const relics = Array.from(new Set([...(cp.relicsUnlocked || []), ...(opts.relic ? [opts.relic] : [])]));
      return {
        ...p,
        campaignProgress: {
          ...cp,
          act1Cleared: Boolean(cp.act1Cleared || opts.act1Cleared),
          act2Cleared: Boolean(cp.act2Cleared || opts.act2Cleared),
          bossesDefeated: bosses,
          relicsUnlocked: relics
        }
      };
    }).catch(() => {});
  } catch (_) {}
}

function syncBossHudBanner() {
  const actEl = document.getElementById("gameActLabel");
  if (actEl) {
    const activeWaveNum = Math.max(1, wave - (lastWaveSpawnTime > 0 ? 1 : 0));
    actEl.textContent = (activeWaveNum >= 11 && !activeBossEntity) ? "ENDLESS ATLAS" : currentAct === 2 ? "ACT II • VASTIRI" : "ACT I • OGHAM";
    actEl.style.color = currentAct === 2 ? "#ffd257" : "#a8f5e8";
  }
  const banner = document.getElementById("bossHudBanner");
  if (!banner) return;
  if (coopMode && coopRole === "guest") {
    if (guestBossHud && currentGameState === GameState.PLAY) {
      banner.classList.remove("hidden");
      const nameEl = document.getElementById("bossHudName");
      const phaseEl = document.getElementById("bossHudPhase");
      const fillEl = document.getElementById("bossHudBarFill");
      if (nameEl) nameEl.textContent = guestBossHud.name || "WRAECLAST BOSS";
      if (phaseEl) phaseEl.textContent = guestBossHud.phase || "PHASE 1";
      if (fillEl) fillEl.style.width = `${Math.max(0, Math.min(100, (guestBossHud.ratio || 0) * 100)).toFixed(1)}%`;
    } else {
      banner.classList.add("hidden");
    }
    return;
  }
  const boss = activeBossEntity || activeApeBoss;
  if (boss && boss.active && !boss.isDead && boss.hp > 0 && currentGameState === GameState.PLAY) {
    banner.classList.remove("hidden");
    const nameEl = document.getElementById("bossHudName");
    const phaseEl = document.getElementById("bossHudPhase");
    const fillEl = document.getElementById("bossHudBarFill");
    if (nameEl) nameEl.textContent = boss.bossTitle || "WRAECLAST BOSS";
    let phaseText = boss.bossPhaseLabel || (boss.enraged ? "PHASE 2" : "PHASE 1");
    if (isCoopActive() && boss.primaryTargetId) {
      const tName = boss.primaryTargetId === "p2" ? (player2.handle || "P2") : (player.handle || "P1");
      phaseText += ` • AGGRO: ${tName.toUpperCase()}`;
    }
    if (phaseEl) phaseEl.textContent = phaseText;
    if (fillEl) {
      const ratio = boss.introActive ? (boss.introHPProgress || 0) : (boss.hp / Math.max(1, boss.maxHp));
      fillEl.style.width = `${Math.max(0, Math.min(100, ratio * 100)).toFixed(1)}%`;
    }
  } else {
    banner.classList.add("hidden");
  }
}

let wave = 1;
let lastWaveSpawnTime = 0;
let baseEnemyCount = 4;
let enemyWorthMultiplier = 1.0;

class GameProjectile {
  constructor(x, y, vx, vy, color, damage, isSpark = false, opts = {}) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.radius = opts.radius || 4.5;
    this.color = color;
    this.damage = damage;
    this.isSpark = isSpark;
    this.isDagger = !!opts.isDagger;
    this.isCrit = !!opts.isCrit;
    this.appliesPoison = !!opts.appliesPoison;
    this.appliesDespair = !!opts.appliesDespair;
    this.sparkAge = 0;
    this.sparkChangeDirTime = 0;
    this.active = true;
    this.piercing = opts.pierceCount !== undefined ? opts.pierceCount > 0 : !isSpark;
    this.pierceCount = opts.pierceCount !== undefined ? opts.pierceCount : (isSpark ? 0 : 2);
    this.chainCount = opts.chainCount !== undefined ? opts.chainCount : (isSpark ? 1 : 0);
    this.ownerId = opts.ownerId || "p1";
    this.hitEnemyIds = new Set();
  }

  update() {
    if (this.isSpark) {
      this.sparkAge += dt60;
      if (this.sparkAge > this.sparkChangeDirTime) {
        // Gentle homing bias toward nearest enemy within 220px
        let targetAngle = Math.random() * Math.PI * 2;
        let nearest = null;
        let bestDist = 240;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (!e.active || e.isDead || this.hitEnemyIds.has(e)) continue;
          const d = Math.hypot(e.x - this.x, e.y - this.y);
          if (d < bestDist) {
            bestDist = d;
            nearest = e;
          }
        }
        if (nearest) {
          targetAngle = Math.atan2(nearest.y - this.y, nearest.x - this.x) + (Math.random() - 0.5) * 0.7;
        }
        const speed = 4.6;
        this.vx = Math.cos(targetAngle) * speed;
        this.vy = Math.sin(targetAngle) * speed;
        this.sparkChangeDirTime = this.sparkAge + 14 + Math.floor(Math.random() * 14);
      }

      if (this.x <= 0 || this.x >= canvas.width) this.vx = -this.vx;
      if (this.y <= 360 || this.y >= canvas.height) this.vy = -this.vy;
    }

    this.x += this.vx * dt60;
    this.y += this.vy * dt60;

    if (this.x < -10 || this.x > canvas.width + 10 || this.y < -10 || this.y > canvas.height + 10) {
      if (!this.isSpark) this.active = false;
    }

    if (this.isSpark && this.sparkAge > 170) {
      this.active = false;
    }

    if (this.active && Math.random() < 0.4) {
      particleEffects.push({
        isProjectileTrail: true,
        x: this.x - this.vx * 0.3,
        y: this.y - this.vy * 0.3,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        radius: Math.random() * 2.5 + 1.1,
        color: this.color,
        age: 0,
        maxAge: 10 + Math.floor(Math.random() * 10)
      });
    }
  }

  draw() {
    if (this.isSpark) {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fillStyle = this.color;
      ctx.shadowColor = this.color;
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
    } else if (this.isDagger) {
      const angle = Math.atan2(this.vy, this.vx);
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(angle);
      ctx.shadowColor = this.isCrit ? "#e879f9" : "#34d399";
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.moveTo(-8, -2.5);
      ctx.lineTo(10, 0);
      ctx.lineTo(-8, 2.5);
      ctx.closePath();
      ctx.fillStyle = this.color;
      ctx.fill();
      ctx.restore();
    } else {
      const angle = Math.atan2(this.vy, this.vx);
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(angle);

      ctx.shadowColor = this.color || "#38bdf8";
      ctx.shadowBlur = 8;

      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(6, 0);
      ctx.strokeStyle = this.color || "#38bdf8";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(1, -4);
      ctx.moveTo(6, 0);
      ctx.lineTo(1, 4);
      ctx.strokeStyle = this.color || "#38bdf8";
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.restore();
    }
  }
}

// Enemy Class
const ELITE_MODIFIERS = ["Hasted", "Armoured", "Frostweaver", "Soul Eater", "Wealthy"];

function resolveEnemyTarget(e) {
  let targetPlayer = player;
  let secondaryPlayer = null;
  const alive = getAlivePlayers();

  if (alive.length === 1) {
    targetPlayer = alive[0];
  } else if (alive.length >= 2) {
    const p1 = alive[0];
    const p2 = alive[1];
    if (e.isBoss) {
      e.aggro.p1 = (e.aggro.p1 || 0) * Math.max(0, 1 - 0.12 * dtSeconds);
      e.aggro.p2 = (e.aggro.p2 || 0) * Math.max(0, 1 - 0.12 * dtSeconds);
      const d1 = Math.hypot(p1.x - e.x, p1.y - e.y);
      const d2 = Math.hypot(p2.x - e.x, p2.y - e.y);
      const s1 = ((e.aggro.p1 || 0) + Math.max(0, 340 - d1) * 0.14) * (p1.stealthTimer > 0 ? 0.35 : 1.0);
      const s2 = ((e.aggro.p2 || 0) + Math.max(0, 340 - d2) * 0.14) * (p2.stealthTimer > 0 ? 0.35 : 1.0);

      if (e.primaryTargetId !== "p2" && s2 > s1 * 1.15) {
        e.primaryTargetId = "p2";
      } else if (e.primaryTargetId === "p2" && s1 > s2 * 1.15) {
        e.primaryTargetId = "p1";
      }
      targetPlayer = e.primaryTargetId === "p2" ? p2 : p1;
      secondaryPlayer = targetPlayer === p1 ? p2 : p1;
    } else {
      const p1Hidden = p1.stealthTimer > 0 && Math.hypot(p1.x - e.x, p1.y - e.y) > 105;
      const p2Hidden = p2.stealthTimer > 0 && Math.hypot(p2.x - e.x, p2.y - e.y) > 105;
      if (p1Hidden && !p2Hidden) {
        targetPlayer = p2;
      } else if (p2Hidden && !p1Hidden) {
        targetPlayer = p1;
      } else {
        const d1 = Math.hypot(p1.x - e.x, p1.y - e.y);
        const d2 = Math.hypot(p2.x - e.x, p2.y - e.y);
        targetPlayer = d2 < d1 ? p2 : p1;
      }
      secondaryPlayer = targetPlayer === p1 ? p2 : p1;
    }
  } else {
    targetPlayer = player;
  }

  let targetX = targetPlayer.x;
  let targetY = targetPlayer.y;
  let isShadeTarget = false;
  if (shades.length > 0 && e.type !== "banker") {
    let bestShade = null;
    let bestD = e.isBoss ? 220 : 320;
    for (let i = 0; i < shades.length; i++) {
      const sd = Math.hypot(shades[i].x - e.x, shades[i].y - e.y);
      if (sd < bestD) {
        bestD = sd;
        bestShade = shades[i];
      }
    }
    if (bestShade) {
      targetX = bestShade.x;
      targetY = bestShade.y;
      isShadeTarget = true;
    }
  }

  return { targetPlayer, secondaryPlayer, targetX, targetY, isShadeTarget };
}

function maybeTriggerAntiSnipe(boss, secondaryPlayer) {
  if (!isCoopActive() || !boss || !boss.isBoss || !secondaryPlayer || secondaryPlayer.isDowned || secondaryPlayer.hp <= 0) {
    return false;
  }
  boss.specialCount = (boss.specialCount || 0) + 1;
  const distToSec = Math.hypot(secondaryPlayer.x - boss.x, secondaryPlayer.y - boss.y);
  if (distToSec <= 360 && boss.specialCount % 3 !== 0) {
    return false;
  }

  const labelMap = {
    geonor: "FROST POUNCE LOCK!",
    jamanra: "SKY-SPEAR SNIPE!",
    miller: "CLEAVER THROW!",
    rathbreaker: "HYENA BARRAGE!",
    ape: "METEOR BOULDER!"
  };
  const rad = (boss.type === "jamanra" || boss.type === "geonor") ? 112 : 96;
  const tx = Math.max(80, Math.min(canvas.width - 80, secondaryPlayer.x));
  const ty = Math.max(getPlayfieldMinY(40), Math.min(canvas.height - 60, secondaryPlayer.y));

  sniperTelegraphs.push({
    x: tx,
    y: ty,
    bx: boss.x,
    by: boss.y,
    radius: rad,
    timer: 1.05,
    maxTimer: 1.05,
    bossType: boss.type,
    damage: Math.round((boss.damage || 14) * 1.15),
    label: labelMap[boss.type] || "SNIPER LOCK!",
    targetId: secondaryPlayer.id
  });
  particleEffects.push({
    x: boss.x,
    y: boss.y - 54,
    text: "HUNTING SNIPER!",
    color: "#f43f5e",
    age: 0,
    maxAge: 55
  });
  return true;
}

class Enemy {
  constructor(x, y, type, isElite = false) {
    this.netId = nextEnemyId++;
    this.aggro = { p1: 0, p2: 0 };
    this.primaryTargetId = "p1";
    this.specialCount = 0;
    this.lastDamageTimeBy = { p1: 0, p2: 0 };
    this.x = x;
    this.y = y;
    this.type = type; // "spider", "ghost", "zombie", "zealot", "ogham_husk", "briar_stalker", "vastiri_raider", "sun_construct", "miller", "geonor", "rathbreaker", "jamanra", "ape", "banker"
    this.isElite = !!isElite;
    this.eliteMod = this.isElite ? ELITE_MODIFIERS[Math.floor(Math.random() * ELITE_MODIFIERS.length)] : null;
    this.isMiniBoss = (type === "miller" || type === "rathbreaker");
    this.isBoss = (type === "ape" || type === "geonor" || type === "jamanra" || this.isMiniBoss);

    this.vx = 0;
    this.vy = 0;
    this.active = true;
    this.poisonDmg = 0;
    this.poisonTimer = 0;
    this.despairTimer = 0;
    this.chillTimer = 0;

    // 2.5D & legacy sprite animation states
    this.dir4 = "S";
    this.animTime = Math.random() * 2.0;
    this.attackAnimTimer = 0;
    this.deathAnimTime = 0;
    this.phase = 1;
    this.specialCooldown = 2.2;
    this.summonCooldown = 6.5;
    this.animFrame = 0;
    this.animTick = 0;
    this.isDead = false;
    this.deathTimer = 0;
    this.bossTitle = "";
    this.bossPhaseLabel = "PHASE 1";

    const tierHpMult = 1 + (selectedWaystoneTier - 1) * 0.28;
    const tierSpdMult = 1 + (selectedWaystoneTier - 1) * 0.05;

    if (type === "spider" || type === "briar_stalker") {
      this.radius = 22;
      this.hp = (45 + wave * 4.5) * tierHpMult;
      this.maxHp = this.hp;
      this.speed = (type === "briar_stalker" ? 1.72 : 1.6) + Math.random() * 0.35;
      this.speed *= tierSpdMult;
      this.color = "#4b5563";
      this.damage = 4;
    } else if (type === "ghost" || type === "sun_construct") {
      this.radius = 24;
      this.hp = ((type === "sun_construct" ? 105 : 80) + wave * 6.5) * tierHpMult;
      this.maxHp = this.hp;
      this.speed = (type === "sun_construct" ? 1.05 : 1.15) * tierSpdMult;
      this.color = type === "sun_construct" ? "#fbbf24" : "#a5f3fc";
      this.damage = type === "sun_construct" ? 9 : 7;
      this.lastFreezeBeamTime = 0;
      this.beamCharging = false;
      this.beamChargeTimer = 0;
      this.beamTargetAngle = 0;
    } else if (type === "zombie" || type === "ogham_husk") {
      this.radius = 24;
      this.hp = ((type === "ogham_husk" ? 68 : 62) + wave * 5.2) * tierHpMult;
      this.maxHp = this.hp;
      this.speed = (1.3 + Math.random() * 0.3) * tierSpdMult;
      this.color = "#15803d";
      this.damage = 5;
    } else if (type === "zealot" || type === "vastiri_raider") {
      this.radius = 24;
      this.hp = ((type === "vastiri_raider" ? 100 : 95) + wave * 7.5) * tierHpMult;
      this.maxHp = this.hp;
      this.speed = (type === "vastiri_raider" ? 1.48 : 1.2) * tierSpdMult;
      this.color = type === "vastiri_raider" ? "#d97706" : "#dc2626";
      this.damage = 8;
      this.lastBloodRuneTime = Date.now() - 1500;
    } else if (type === "miller") {
      this.radius = 40;
      this.hp = (780 + wave * 120) * tierHpMult;
      this.maxHp = this.hp;
      this.speed = 1.18 * tierSpdMult;
      this.color = "#f59e0b";
      this.damage = 14;
      this.bossTitle = "THE BLOATED TAX-MILLER";
      this.bossPhaseLabel = "ACT I MINI-BOSS";
      this.specialCooldown = 2.5;
    } else if (type === "geonor") {
      this.radius = 48;
      this.hp = (1950 + wave * 240) * tierHpMult;
      this.maxHp = this.hp;
      this.speed = 1.32 * tierSpdMult;
      this.color = "#69d4cf";
      this.damage = 17;
      this.bossTitle = "COUNT GEONOR, THE PUTRID WOLF";
      this.bossPhaseLabel = "PHASE 1 • FROST CLEAVE";
      this.specialCooldown = 2.6;
      this.pounceTimer = 0;
    } else if (type === "rathbreaker") {
      this.radius = 42;
      this.hp = (1450 + wave * 180) * tierHpMult;
      this.maxHp = this.hp;
      this.speed = 1.45 * tierSpdMult;
      this.color = "#ea580c";
      this.damage = 15;
      this.bossTitle = "HYENA-LORD RATHBREAKER";
      this.bossPhaseLabel = "ACT II MINI-BOSS";
      this.specialCooldown = 2.2;
    } else if (type === "jamanra") {
      this.radius = 52;
      this.hp = (3100 + wave * 320) * tierHpMult;
      this.maxHp = this.hp;
      this.speed = 1.12 * tierSpdMult;
      this.color = "#ffe07d";
      this.damage = 20;
      this.bossTitle = "JAMANRA, THE ABOMINATION";
      this.bossPhaseLabel = "PHASE 1 • LIGHTNING PYLONS";
      this.specialCooldown = 2.4;
    } else if (type === "ape") {
      this.radius = 54;
      this.hp = (1150 + wave * 280) * tierHpMult;
      this.maxHp = this.hp;
      this.speed = 0.78 * tierSpdMult;
      this.color = "#7c2d12";
      this.damage = 18;
      this.bossTitle = "OLE-APE PILLAR DEMON";
      this.bossPhaseLabel = "ENDLESS TITAN";
      this.lastSlamTime = Date.now();
      this.slamCharging = false;
      this.slamTargetX = 0;
      this.slamTargetY = 0;
      this.slamChargeTimer = 0;
      this.rollTimer = 0;
      this.lastRollTime = 0;
      this.rollVx = 0;
      this.rollVy = 0;
      this.rollMax = 45;
      this.isLeaping = false;
      this.leapArcY = 0;
      this.isSuperLeaping = false;
      this.superLeapTimer = 0;
      this.superLeapTargetX = null;
      this.superLeapTargetY = null;
      this.enraged = false;
      this.isEnrageCasting = false;
      this.enrageTimer = 0;
      this.introActive = true;
      this.introHPProgress = 0;
      this.comboState = "idle";
      this.comboTimer = 0;
      this.comboStep = 0;
      this.currentCombo = null;
      this.lastComboTime = Date.now() + 2000;
    } else if (type === "banker") {
      this.radius = 28;
      this.hp = 200;
      this.maxHp = this.hp;
      this.speed = player.speed * 1.05;
      this.color = "#fbbf24";
      this.damage = 0;
      this.bankerTimer = 1500;
      this.bounceY = 0;
      this.isBoss = false;
    }

    if (this.isElite && !this.isBoss && type !== "banker") {
      this.hp *= 2.8;
      this.maxHp = this.hp;
      this.radius += 5;
      if (this.eliteMod === "Hasted") this.speed *= 1.35;
      if (this.eliteMod === "Armoured") { this.hp *= 1.35; this.maxHp = this.hp; }
    }

    if (isCoopActive() && type !== "banker") {
      const coopMult = this.isBoss ? 1.85 : 1.6;
      this.hp = Math.round(this.hp * coopMult);
      this.maxHp = this.hp;
    }
  }

  update() {
    this.animTime += dtSeconds;
    if (this.attackAnimTimer > 0) this.attackAnimTimer = Math.max(0, this.attackAnimTimer - dtSeconds);

    if (this.isDead) {
      this.deathAnimTime += dtSeconds;
      this.vx = 0;
      this.vy = 0;
      this.deathTimer -= dt60;
      if (this.deathTimer <= 0) {
        this.active = false;
      }
      return;
    }

    // Status ailments on enemies (Shadow Poison DoT, Despair, Chill)
    if (this.poisonTimer > 0 && this.poisonDmg > 0) {
      this.hp -= this.poisonDmg * dtSeconds;
      this.poisonTimer -= dtSeconds;
    }
    if (this.despairTimer > 0) this.despairTimer -= dtSeconds;
    if (this.chillTimer > 0) this.chillTimer -= dtSeconds;

    this.animTick += dt60;
    const animInterval = (this.isBoss || this.type === "ape") ? 4 : 6;
    if (this.animTick >= animInterval) {
      this.animTick = 0;
      this.animFrame = (this.animFrame + 1) % 8;
    }

    // Determine aggro target (2P boss threat + hysteresis, Shadow Shades taunt, Stealth break)
    const tgt = resolveEnemyTarget(this);
    const targetPlayer = tgt.targetPlayer;
    const secondaryPlayer = tgt.secondaryPlayer;
    const targetX = tgt.targetX;
    const targetY = tgt.targetY;
    let distracted = false;

    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (targetPlayer.stealthTimer > 0 && !tgt.isShadeTarget && dist > 105 && !this.isBoss && this.type !== "banker") {
      distracted = true;
    }

    const effectiveSpeed = this.speed * (this.chillTimer > 0 ? 0.65 : 1.0);
    if (distracted) {
      const wander = Math.sin(Date.now() * 0.002 + this.x * 0.03);
      this.vx = Math.cos(wander) * effectiveSpeed * 0.35;
      this.vy = Math.sin(wander) * effectiveSpeed * 0.35;
    } else if (dist > 2) {
      this.vx = (dx / dist) * effectiveSpeed;
      this.vy = (dy / dist) * effectiveSpeed;
    } else {
      this.vx = 0;
      this.vy = 0;
    }

    if (window.Engine25D) {
      this.dir4 = Engine25D.vecToDir4(this.vx, this.vy, this.dir4);
    }

    if (this.type === "spider" || this.type === "briar_stalker") {
      this.x += this.vx * dt60;
      this.y += this.vy * dt60;
      const isMoving = (this.vx !== 0 || this.vy !== 0);
      if (isMoving && !this.isDead) {
        this.bounceY = Math.abs(Math.sin((this.animFrame + this.x * 0.05) * 0.9)) * 4;
      } else {
        this.bounceY = 0;
      }
    } else if (this.type === "zombie" || this.type === "ogham_husk") {
      this.x += this.vx * dt60;
      this.y += this.vy * dt60;
    } else if (this.type === "zealot" || this.type === "vastiri_raider") {
      const now = Date.now();
      if (dist < 260 && !distracted) {
        this.vx *= this.type === "vastiri_raider" ? 0.55 : 0.25;
        this.vy *= this.type === "vastiri_raider" ? 0.55 : 0.25;
        if (now - this.lastBloodRuneTime > 4200) {
          this.lastBloodRuneTime = now;
          this.attackAnimTimer = 0.4;
          bloodRunes.push({
            x: player.x + (Math.random() * 40 - 20),
            y: Math.max(getPlayfieldMinY(20), player.y + (Math.random() * 40 - 20)),
            radius: 48,
            timer: 1.25,
            maxTimer: 1.25,
            damage: 11 + Math.floor(wave * 0.4)
          });
        }
      }
      this.x += this.vx * dt60;
      this.y += this.vy * dt60;
    } else if (this.type === "ghost" || this.type === "sun_construct") {
      const now = Date.now();
      if (this.beamCharging) {
        this.beamChargeTimer += dt60;
        this.vx = 0;
        this.vy = 0;
        if (this.beamChargeTimer > 45) {
          this.beamCharging = false;
          this.beamChargeTimer = 0;
          this.lastFreezeBeamTime = now;
          this.attackAnimTimer = 0.45;
          fireGhostProjectile(this.x, this.y, this.beamTargetAngle);
        }
      } else if (!distracted && now - this.lastFreezeBeamTime > 3500 && dist < 290) {
        this.beamCharging = true;
        this.beamChargeTimer = 0;
        this.beamTargetAngle = Math.atan2(dy, dx);
      } else {
        this.x += this.vx * dt60;
        this.y += this.vy * dt60;
      }
    } else if (this.type === "miller") {
      this.x += this.vx * dt60;
      this.y += this.vy * dt60;
      this.specialCooldown -= dtSeconds;
      if (this.specialCooldown <= 0) {
        this.specialCooldown = 3.2;
        this.attackAnimTimer = 0.55;
        const slamX = Math.max(80, Math.min(canvas.width - 80, targetPlayer.x));
        const slamY = Math.max(getPlayfieldMinY(40), Math.min(canvas.height - 60, targetPlayer.y));
        executeApeSlam(slamX, slamY, 95);
        maybeTriggerAntiSnipe(this, secondaryPlayer);
        if (enemies.length < 18) {
          enemies.push(new Enemy(this.x + (Math.random() * 70 - 35), this.y + 25, "ogham_husk"));
        }
        particleEffects.push({ x: this.x, y: this.y - 45, text: "TAX AUDIT CLEAVER!", color: "#fbbf24", age: 0, maxAge: 55 });
      }
    } else if (this.type === "geonor") {
      if (this.phase === 1 && this.hp <= this.maxHp * 0.5) {
        this.phase = 2;
        this.enraged = true;
        this.speed *= 1.28;
        this.bossPhaseLabel = "PHASE 2 • ETERNAL WOLF-MIST";
        triggerCameraShake(26, 18);
        if (window.Engine25D) Engine25D.spawnVfx("chaos_nova", this.x, this.y, { scale: 2.8 });
        particleEffects.push({ x: this.x, y: this.y - 55, text: "ETERNAL WOLF-MIST AWAKENS!", color: "#69d4cf", age: 0, maxAge: 90 });
        for (let w = 0; w < 3; w++) {
          enemies.push(new Enemy(this.x + (w - 1) * 65, Math.max(getPlayfieldMinY(25), this.y + 35), "briar_stalker"));
        }
      }
      this.x += this.vx * dt60;
      this.y += this.vy * dt60;
      this.specialCooldown -= dtSeconds;
      if (this.specialCooldown <= 0) {
        this.specialCooldown = this.phase === 2 ? 2.1 : 2.9;
        this.attackAnimTimer = 0.55;
        const ang = Math.atan2(dy, dx);
        this.x += Math.cos(ang) * 46;
        this.y += Math.sin(ang) * 46;
        executeApeSlam(targetPlayer.x, targetPlayer.y, this.phase === 2 ? 120 : 100);
        maybeTriggerAntiSnipe(this, secondaryPlayer);
        const bolts = this.phase === 2 ? 6 : 3;
        for (let b = 0; b < bolts; b++) {
          const bAng = ang - 0.55 + (b / Math.max(1, bolts - 1)) * 1.1;
          fireGhostProjectile(this.x, this.y, bAng);
        }
      }
    } else if (this.type === "rathbreaker") {
      this.x += this.vx * dt60;
      this.y += this.vy * dt60;
      this.specialCooldown -= dtSeconds;
      if (this.specialCooldown <= 0) {
        this.specialCooldown = 2.6;
        this.attackAnimTimer = 0.5;
        const ang = Math.atan2(dy, dx);
        for (let k = -1; k <= 1; k++) {
          enemyProjectiles.push(new EnemyProjectile(this.x, this.y, Math.cos(ang + k * 0.25) * 4.1, Math.sin(ang + k * 0.25) * 4.1, "#f78c59", 14, 9));
        }
        if (enemies.length < 20) {
          enemies.push(new Enemy(Math.max(40, this.x - 45), this.y + 20, "vastiri_raider"));
        }
        particleEffects.push({ x: this.x, y: this.y - 45, text: "HYENA VOLLEY!", color: "#f78c59", age: 0, maxAge: 50 });
        maybeTriggerAntiSnipe(this, secondaryPlayer);
      }
    } else if (this.type === "jamanra") {
      if (this.phase === 1 && this.hp <= this.maxHp * 0.5) {
        this.phase = 2;
        this.enraged = true;
        sandstormActive = true;
        sandstormTickTimer = 0.5;
        wardBeacon = {
          x: Math.max(260, Math.min(canvas.width - 260, player.x)),
          y: Math.max(220, Math.min(canvas.height - 160, player.y)),
          radius: 135,
          moveTimer: 8.5
        };
        this.bossPhaseLabel = "PHASE 2 • VASTIRI SANDSTORM (SEEK WARD!)";
        triggerCameraShake(32, 20);
        if (window.Engine25D) Engine25D.spawnVfx("sandstorm_vortex", this.x, this.y, { scale: 3.0 });
        particleEffects.push({ x: canvas.width / 2, y: 150, text: "VASTIRI SANDSTORM! STAND IN HOODED ONE'S WARD!", color: "#ffe07d", age: 0, maxAge: 110 });
      }
      this.x += this.vx * dt60;
      this.y += this.vy * dt60;
      this.specialCooldown -= dtSeconds;
      if (this.specialCooldown <= 0) {
        this.specialCooldown = this.phase === 2 ? 2.0 : 2.7;
        this.attackAnimTimer = 0.6;
        if (window.Engine25D) Engine25D.spawnVfx("sandstorm_vortex", targetPlayer.x, targetPlayer.y, { scale: 2.2 });
        executeApeSlam(targetPlayer.x, targetPlayer.y, this.phase === 2 ? 125 : 105);
        maybeTriggerAntiSnipe(this, secondaryPlayer);
        const bolts = this.phase === 2 ? 8 : 5;
        for (let b = 0; b < bolts; b++) {
          const bAng = (b / bolts) * Math.PI * 2 + this.animTime;
          enemyProjectiles.push(new EnemyProjectile(this.x, this.y, Math.cos(bAng) * 3.4, Math.sin(bAng) * 3.4, "#ffe07d", 15, 8));
        }
      }
    } else if (this.type === "ape") {
      const now = Date.now();
      if (this.introActive) {
        const targetY = 440;
        if (this.y < targetY) {
          this.y += 18 * dt60;
          this.introHPProgress = Math.min(1.0, Math.max(0.0, (this.y - (-350)) / (440 - (-350))));
          if (this.y >= targetY) {
            this.y = targetY;
            this.introHPProgress = 1.0;
            triggerCameraShake(35, 20);
            damageFlashIntensity = 0.6;
            for (let i = 0; i < 4; i++) {
              particleEffects.push({
                isSlamRing: true,
                x: this.x,
                y: this.y + 60,
                radius: (80 + i * 18) * 0.6,
                color: i % 2 === 0 ? "rgba(239, 68, 68, 0.45)" : "rgba(251, 191, 36, 0.45)",
                age: 0,
                maxAge: 35 + i * 5,
                hasHitPlayer: true
              });
            }
            for (let i = 0; i < 16; i++) {
              const angle = (i / 16) * Math.PI * 2;
              const spd = 4 + Math.random() * 8;
              particleEffects.push({
                x: this.x,
                y: this.y + 60,
                vx: Math.cos(angle) * spd,
                vy: Math.sin(angle) * spd * 0.45,
                radius: 3 + Math.random() * 5,
                color: "#78716c",
                age: 0,
                maxAge: 25 + Math.random() * 15
              });
            }
            if (!gameMuted) {
              try { playSynthRoarSound(); } catch (e) {}
            }
            particleEffects.push({
              x: this.x,
              y: this.y - 100,
              text: "🔥 DESTRUCTION BEGINS! 🔥",
              color: "#fbbf24",
              age: 0,
              maxAge: 90
            });
            this.introActive = false;
            this.lastComboTime = now;
          }
        }
        return;
      }
      
      // 1. Enrage state check (Invincible phase-change enrage transition when <= 1/3 HP)
      if (this.hp <= this.maxHp / 3 && !this.enraged && !this.isEnrageCasting) {
        this.isEnrageCasting = true;
        this.enrageTimer = 90; // 1.5 seconds invincibility/channeling!
        
        // Stop boss movement
        this.vx = 0;
        this.vy = 0;
        
        // Hype enraged text particle
        particleEffects.push({
          x: this.x,
          y: this.y - 45,
          text: "🚨 BOSS ENRAGING! SHIELD UP!",
          color: "#dc2626",
          age: 0,
          maxAge: 90
        });
        
        if (!gameMuted) {
          try {
            playSynthRoarSound();
          } catch (e) {
            console.log("Synth roar error:", e);
          }
        }
      }
      
      if (this.isEnrageCasting) {
        this.enrageTimer--;
        this.vx = 0;
        this.vy = 0;
        
        // Spawn rising enrage flames
        if (Math.random() < 0.35) {
          particleEffects.push({
            isProjectileTrail: true,
            x: this.x + (Math.random() * 60 - 30),
            y: this.y + 40,
            vx: 0,
            vy: -Math.random() * 2 - 1,
            radius: Math.random() * 4 + 2,
            color: "#ef4444",
            age: 0,
            maxAge: 25
          });
        }
        
        if (this.enrageTimer <= 0) {
          this.isEnrageCasting = false;
          this.enraged = true;
          this.speed = 0.75 * 1.35; // 35% faster in enraged phase!
          triggerCameraShake(20, 15);
          
          particleEffects.push({
            x: this.x,
            y: this.y - 45,
            text: "🔥 UNLEASHED ENRAGE!",
            color: "#ef4444",
            age: 0,
            maxAge: 60
          });
        }
        return; // Skip other behaviors while enrage is casting!
      }

      // 1.5 Combo Controller
      if (this.comboState === "active") {
        if (this.currentCombo === "doubleslam") {
          if (!this.slamCharging && !this.isRolling) {
            if (this.comboStep === 0) {
              this.slamCharging = true;
              this.slamChargeTimer = 0;
              this.slamTargetX = player.x;
              this.slamTargetY = player.y;
              this.comboStep = 1;
              particleEffects.push({
                x: this.x, y: this.y - 30,
                text: "⚠️ COMBO: DOUBLE SLAM (1/2)!",
                color: "#f59e0b", age: 0, maxAge: 50
              });
            } else if (this.comboStep === 1) {
              this.slamCharging = true;
              this.slamChargeTimer = 0;
              this.slamTargetX = player.x;
              this.slamTargetY = player.y;
              this.comboStep = 2;
              particleEffects.push({
                x: this.x, y: this.y - 30,
                text: "⚠️ COMBO: DOUBLE SLAM (2/2)!",
                color: "#ef4444", age: 0, maxAge: 50
              });
            } else {
              this.comboState = "idle";
              this.currentCombo = null;
              this.lastComboTime = now;
            }
          }
        }
        else if (this.currentCombo === "rollslam") {
          if (!this.isRolling && !this.slamCharging) {
            if (this.comboStep === 0) {
              this.isRolling = true;
              this.rollTimer = 45;
              this.rollMax = 45;
              this.lastRollTime = now;
              const rollSpeed = this.speed * 3.0;
              this.rollVx = (dx / dist) * rollSpeed;
              this.rollVy = (dy / dist) * rollSpeed;
              this.comboStep = 1;
              particleEffects.push({
                x: this.x, y: this.y - 30,
                text: "🌀 COMBO: ROLL & SLAM (ROLLING)!",
                color: "#3b82f6", age: 0, maxAge: 50
              });
            } else if (this.comboStep === 1) {
              this.slamCharging = true;
              this.slamChargeTimer = 0;
              this.slamTargetX = player.x;
              this.slamTargetY = player.y;
              this.comboStep = 2;
              particleEffects.push({
                x: this.x, y: this.y - 30,
                text: "💥 COMBO: ROLL & SLAM (SLAM!)!",
                color: "#ef4444", age: 0, maxAge: 50
              });
            } else {
              this.comboState = "idle";
              this.currentCombo = null;
              this.lastComboTime = now;
            }
          }
        }
        else if (this.currentCombo === "tripleroll") {
          if (!this.isRolling) {
            if (this.comboStep === 0) {
              this.isRolling = true;
              this.rollTimer = 35;
              this.rollMax = 35;
              this.lastRollTime = now;
              const rollSpeed = this.speed * 3.2;
              this.rollVx = (dx / dist) * rollSpeed;
              this.rollVy = (dy / dist) * rollSpeed;
              this.comboStep = 1;
              this.comboTimer = 20;
              particleEffects.push({
                x: this.x, y: this.y - 30,
                text: "🏃 COMBO: TRIPLE ROLL (1/3)!",
                color: "#f59e0b", age: 0, maxAge: 40
              });
            } else if (this.comboStep === 1) {
              this.comboTimer--;
              if (this.comboTimer <= 0) {
                this.isRolling = true;
                this.rollTimer = 35;
                this.rollMax = 35;
                this.lastRollTime = now;
                const rollSpeed = this.speed * 3.2;
                this.rollVx = (dx / dist) * rollSpeed;
                this.rollVy = (dy / dist) * rollSpeed;
                this.comboStep = 2;
                this.comboTimer = 20;
                particleEffects.push({
                  x: this.x, y: this.y - 30,
                  text: "🏃 COMBO: TRIPLE ROLL (2/3)!",
                  color: "#f59e0b", age: 0, maxAge: 40
                });
              }
            } else if (this.comboStep === 2) {
              this.comboTimer--;
              if (this.comboTimer <= 0) {
                this.isRolling = true;
                this.rollTimer = 35;
                this.rollMax = 35;
                this.lastRollTime = now;
                const rollSpeed = this.speed * 3.2;
                this.rollVx = (dx / dist) * rollSpeed;
                this.rollVy = (dy / dist) * rollSpeed;
                this.comboStep = 3;
                particleEffects.push({
                  x: this.x, y: this.y - 30,
                  text: "🔥 COMBO: TRIPLE ROLL (3/3)!",
                  color: "#ef4444", age: 0, maxAge: 40
                });
              }
            } else {
              this.comboState = "idle";
              this.currentCombo = null;
              this.lastComboTime = now;
            }
          }
        }
        else if (this.currentCombo === "crossslam") {
          if (!this.slamCharging) {
            if (this.comboStep === 0) {
              this.slamCharging = true;
              this.slamChargeTimer = 0;
              this.slamTargetX = this.x; // Static around gorilla's position!
              this.slamTargetY = this.y; // Static around gorilla's position!
              this.comboStep = 1;
              particleEffects.push({
                x: this.x, y: this.y - 30,
                text: "⚠️ COMBO: STATIC CROSS SLAM!",
                color: "#fbbf24", age: 0, maxAge: 50
              });
            } else {
              this.comboState = "idle";
              this.currentCombo = null;
              this.lastComboTime = now;
            }
          }
        }
        else if (this.currentCombo === "xslam") {
          if (!this.slamCharging) {
            if (this.comboStep === 0) {
              this.slamCharging = true;
              this.slamChargeTimer = 0;
              this.slamTargetX = this.x; // Static around gorilla's position!
              this.slamTargetY = this.y; // Static around gorilla's position!
              this.comboStep = 1;
              particleEffects.push({
                x: this.x, y: this.y - 30,
                text: "⚠️ COMBO: STATIC X SLAM!",
                color: "#f59e0b", age: 0, maxAge: 50
              });
            } else {
              this.comboState = "idle";
              this.currentCombo = null;
              this.lastComboTime = now;
            }
          }
        }
        else if (this.currentCombo === "sidejump") {
          if (!this.isLeaping) {
            if (this.comboStep === 0) {
              this.isLeaping = true;
              this.leapTimer = 50;
              this.leapMaxTime = 50;
              this.leapStartX = this.x;
              this.leapStartY = this.y;
              
              const targetX = this.x < canvas.width / 2 ? canvas.width - 220 : 220;
              const targetY = Math.max(420, Math.min(canvas.height - 100, player.y));
              this.leapEndX = targetX;
              this.leapEndY = targetY;
              this.comboStep = 1;
              
              particleEffects.push({
                x: this.x, y: this.y - 30,
                text: "🦘 COMBO: METEOR SIDE LEAP!",
                color: "#3b82f6", age: 0, maxAge: 50
              });
              
              if (!gameMuted) {
                try {
                  playSynthRoarSound();
                } catch (e) {}
              }
            } else {
              this.comboState = "idle";
              this.currentCombo = null;
              this.lastComboTime = now;
            }
          }
        }
        else if (this.currentCombo === "superleap") {
          if (!this.isSuperLeaping) {
            if (this.comboStep === 0) {
              this.isSuperLeaping = true;
              this.superLeapTimer = 180;
              this.superLeapTargetX = player.x;
              this.superLeapTargetY = player.y;
              this.comboStep = 1;
              
              particleEffects.push({
                x: this.x, y: this.y - 30,
                text: "☄️ ULTIMATE COMBO: METEOR SUPER MOVE!",
                color: "#ef4444", age: 0, maxAge: 70
              });
            } else {
              this.comboState = "idle";
              this.currentCombo = null;
              this.lastComboTime = now;
            }
          }
        }
      }
      else {
        const comboCooldown = this.enraged ? 4500 : 7500;
        if (now - this.lastComboTime > comboCooldown && !this.isRolling && !this.slamCharging && !this.isLeaping && !this.isSuperLeaping) {
          let comboOptions = ["doubleslam", "rollslam", "tripleroll", "crossslam", "xslam", "sidejump"];
          if (this.enraged || Math.random() < 0.4) {
            comboOptions.push("superleap");
          }
          this.currentCombo = comboOptions[Math.floor(Math.random() * comboOptions.length)];
          this.comboState = "active";
          this.comboStep = 0;
          this.comboTimer = 0;
        }
      }
      
      // 2. State Machine: Super Leap vs Side Leap vs Roll Charge vs Slam Charge vs Normal Walk
      if (this.isSuperLeaping) {
        this.superLeapTimer--;
        
        if (this.superLeapTimer > 0) {
          this.vx = 0;
          this.vy = 0;
        }
        
        if (this.superLeapTimer > 150) {
          this.y -= 25;
          this.x += (player.x - this.x) * 0.02;
        }
        else if (this.superLeapTimer <= 150 && this.superLeapTimer > 45) {
          this.y = -600;
          if (!this.superLeapTargetX) {
            this.superLeapTargetX = player.x;
            this.superLeapTargetY = player.y;
          }
          this.superLeapTargetX += (player.x - this.superLeapTargetX) * 0.06;
          this.superLeapTargetY += (player.y - this.superLeapTargetY) * 0.06;
          
          if (this.superLeapTimer % 10 === 0) {
            particleEffects.push({
              isProjectileTrail: true,
              x: this.superLeapTargetX + (Math.random() * 20 - 10),
              y: this.superLeapTargetY + (Math.random() * 10 - 5),
              vx: 0,
              vy: 0,
              radius: 4,
              color: "rgba(251, 191, 36, 0.4)",
              age: 0,
              maxAge: 15
            });
          }
        }
        else if (this.superLeapTimer <= 45 && this.superLeapTimer > 0) {
          this.y = -600;
          if (this.superLeapTimer % 8 === 0) {
            particleEffects.push({
              x: this.superLeapTargetX,
              y: this.superLeapTargetY - 10,
              text: "🚨 LOCK-ON! 🚨",
              color: "#ef4444",
              age: 0,
              maxAge: 20
            });
          }
        }
        else if (this.superLeapTimer <= 0) {
          this.x = this.superLeapTargetX;
          this.y += 40;
          
          if (this.y >= this.superLeapTargetY) {
            this.y = this.superLeapTargetY;
            this.isSuperLeaping = false;
            this.superLeapTargetX = null;
            
            triggerCameraShake(45, 25);
            damageFlashIntensity = 0.75;
            executeApeSlam(this.x, this.y);
            
            const offsets = [
              { dx: -66, dy: 0 },
              { dx: 66, dy: 0 },
              { dx: 0, dy: -66 },
              { dx: 0, dy: 66 },
              { dx: -48, dy: -48 },
              { dx: 48, dy: -48 },
              { dx: 48, dy: 48 },
              { dx: -48, dy: 48 }
            ];
            offsets.forEach(off => {
              delayedSlams.push({
                delay: 15,
                x: this.x + off.dx,
                y: this.y + off.dy,
                radius: 60 // scaled down by 40%
              });
            });
            
            for (let i = 0; i < 20; i++) {
              const angle = (i / 20) * Math.PI * 2;
              const spd = 6 + Math.random() * 10;
              particleEffects.push({
                x: this.x,
                y: this.y + 60,
                vx: Math.cos(angle) * spd,
                vy: Math.sin(angle) * spd * 0.45,
                radius: 3 + Math.random() * 6,
                color: "#ef4444",
                age: 0,
                maxAge: 30
              });
            }
            
            if (!gameMuted) {
              try {
                playSynthRoarSound();
              } catch (e) {}
            }
            
            particleEffects.push({
              x: this.x,
              y: this.y - 120,
              text: "☄️ METEOR IMPACT! ☄️",
              color: "#dc2626",
              age: 0,
              maxAge: 90
            });
          }
        }
        return;
      }

      if (this.isLeaping) {
        this.leapTimer -= dt60;
        
        const pct = Math.min(1, (this.leapMaxTime - this.leapTimer) / this.leapMaxTime);
        this.x = this.leapStartX + (this.leapEndX - this.leapStartX) * pct;
        
        const arcY = Math.sin(pct * Math.PI) * 200;
        this.y = this.leapStartY + (this.leapEndY - this.leapStartY) * pct;
        this.leapArcY = arcY;
        
        if (this.leapTimer % 3 === 0) {
          particleEffects.push({
            isProjectileTrail: true,
            x: this.x,
            y: this.y + 40,
            vx: 0,
            vy: 0,
            radius: Math.random() * 3 + 2,
            color: "rgba(220, 38, 38, 0.4)",
            age: 0,
            maxAge: 15
          });
        }
        
        if (this.leapTimer <= 0) {
          this.isLeaping = false;
          this.leapArcY = 0;
          
          triggerCameraShake(35, 18);
          damageFlashIntensity = 0.3;
          executeApeSlam(this.x, this.y);
          
          for (let i = 0; i < 10; i++) {
            const angle = (i / 10) * Math.PI * 2;
            const spd = 3 + Math.random() * 5;
            particleEffects.push({
              x: this.x,
              y: this.y + 50,
              vx: Math.cos(angle) * spd,
              vy: Math.sin(angle) * spd * 0.5,
              radius: 2 + Math.random() * 4,
              color: "#78716c",
              age: 0,
              maxAge: 20
            });
          }
        }
        return;
      }

      if (this.isRolling) {
        this.rollTimer -= dt60;
        
        this.x += this.rollVx * dt60;
        this.y += this.rollVy * dt60;
        
        const forestLoaded = forestBgFrames.length > 0 && forestBgFrames[0].complete && forestBgFrames[0].naturalWidth > 0;
        const minY = forestLoaded ? 360 + this.radius : this.radius;
        this.x = Math.max(this.radius, Math.min(canvas.width - this.radius, this.x));
        this.y = Math.max(minY, Math.min(canvas.height - this.radius, this.y));
        
        if (this.rollTimer % 3 === 0) {
          particleEffects.push({
            x: this.x + (Math.random() * 20 - 10),
            y: this.y + 18 + (Math.random() * 8 - 4),
            text: "💨",
            color: "#d97706",
            age: 0,
            maxAge: 20
          });
        }
        
        const rDx = player.x - this.x;
        const rDy = player.y - this.y;
        const rDist = Math.sqrt(rDx * rDx + rDy * rDy);
        
        if (rDist < this.radius + player.radius) {
          if (player.hp > 0 && currentGameState === GameState.PLAY && !player.isRolling && !player.frozen) {
            player.hp = Math.max(0, player.hp - 30);
            
            player.x += (rDx / rDist) * 22;
            player.y += (rDy / rDist) * 22;
            
            particleEffects.push({
              x: player.x,
              y: player.y - 12,
              text: "CHARGED!",
              color: "#ef4444",
              age: 0,
              maxAge: 40
            });
            
            triggerPlayerHitEffect();
            if (!gameMuted) playRipAudioFallback();
            
            if (player.hp <= 0) {
              handlePlayerDeath();
            }
          }
        }
        
        if (this.rollTimer <= 0) {
          this.isRolling = false;
          this.lastRollTime = now;
        }
      }
      else if (this.slamCharging) {
        this.slamChargeTimer += dt60;
        this.vx = 0;
        this.vy = 0;
        
        if (this.slamChargeTimer > 40) {
          this.slamCharging = false;
          this.slamChargeTimer = 0;
          this.lastSlamTime = now;
          
          executeApeSlam(this.slamTargetX, this.slamTargetY);
          
          if (this.currentCombo === "crossslam") {
            // Outward radiating static sequence (scaled down)
            const offsets1 = [
              { dx: 0, dy: -66 },
              { dx: 66, dy: 0 },
              { dx: 0, dy: 66 },
              { dx: -66, dy: 0 }
            ];
            offsets1.forEach(off => {
              delayedSlams.push({
                delay: 12,
                x: this.x + off.dx,
                y: this.y + off.dy,
                radius: 60
              });
            });
            
            const offsets2 = [
              { dx: 0, dy: -132 },
              { dx: 132, dy: 0 },
              { dx: 0, dy: 132 },
              { dx: -132, dy: 0 }
            ];
            offsets2.forEach(off => {
              delayedSlams.push({
                delay: 24,
                x: this.x + off.dx,
                y: this.y + off.dy,
                radius: 60
              });
            });
            
            particleEffects.push({
              x: this.x, y: this.y - 20,
              text: "⚡ OUTWARD CROSS RIPPLES! ⚡",
              color: "#fbbf24", age: 0, maxAge: 35
            });
          }
          else if (this.currentCombo === "xslam") {
            const offsets1 = [
              { dx: -48, dy: -48 },
              { dx: 48, dy: -48 },
              { dx: 48, dy: 48 },
              { dx: -48, dy: 48 }
            ];
            offsets1.forEach(off => {
              delayedSlams.push({
                delay: 12,
                x: this.x + off.dx,
                y: this.y + off.dy,
                radius: 60
              });
            });
            
            const offsets2 = [
              { dx: -96, dy: -96 },
              { dx: 96, dy: -96 },
              { dx: 96, dy: 96 },
              { dx: -96, dy: 96 }
            ];
            offsets2.forEach(off => {
              delayedSlams.push({
                delay: 24,
                x: this.x + off.dx,
                y: this.y + off.dy,
                radius: 60
              });
            });
            
            particleEffects.push({
              x: this.x, y: this.y - 20,
              text: "⚡ OUTWARD X RIPPLES! ⚡",
              color: "#f59e0b", age: 0, maxAge: 35
            });
          }
        }
      } 
      else {
        this.x += this.vx * dt60;
        this.y += this.vy * dt60;
        
        this.x = Math.max(this.radius, Math.min(canvas.width - this.radius, this.x));
        const forestLoaded = forestBgFrames.length > 0 && forestBgFrames[0].complete && forestBgFrames[0].naturalWidth > 0;
        const minY = forestLoaded ? 360 + this.radius : this.radius;
        this.y = Math.max(minY, Math.min(canvas.height - this.radius, this.y));
        
        if (now - this.lastRollTime > (this.enraged ? 4000 : 6000) && dist > 130 && dist < 280) {
          this.isRolling = true;
          this.rollTimer = 45;
          this.rollMax = 45;
          this.lastRollTime = now;
          
          const rollSpeed = this.speed * 3.0;
          this.rollVx = (dx / dist) * rollSpeed;
          this.rollVy = (dy / dist) * rollSpeed;
          
          for (let i = 0; i < 5; i++) {
            particleEffects.push({
              x: this.x + (Math.random() * 24 - 12),
              y: this.y + (Math.random() * 24 - 12),
              text: "💨",
              color: "#fbbf24",
              age: 0,
              maxAge: 25
            });
          }
          
          if (!gameMuted) {
            try {
              playSynthRollSound();
            } catch (e) {}
          }
        }
        else if (now - this.lastSlamTime > (this.enraged ? 3000 : 4500) && dist < 120) {
          this.slamCharging = true;
          this.slamChargeTimer = 0;
          this.slamTargetX = player.x;
          this.slamTargetY = player.y;
        }
      }
    }
    else if (this.type === "banker") {
      this.bankerTimer -= dt60;
      
      if (this.bankerTimer <= 60) {
        // Stop moving and channel TP scroll escape animation!
        this.vx = 0;
        this.vy = 0;
        this.bounceY = 0; // stop hopping while casting TP scroll
      } else {
        // Flee away from player position with erratic zig-zag wobble
        const dx = this.x - player.x;
        const dy = this.y - player.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        if (dist > 2) {
          // High-frequency comical zig-zag wobble angle offset
          const wobble = Math.sin(this.bankerTimer * 0.22) * 0.75;
          const angle = Math.atan2(dy, dx) + wobble;
          
          let fleeX = Math.cos(angle);
          let fleeY = Math.sin(angle);
          
          // Edge-avoidance steering vector overrides
          if (this.x < 60) fleeX = 1;
          if (this.x > canvas.width - 60) fleeX = -1;
          if (this.y < 60) fleeY = 1;
          if (this.y > canvas.height - 60) fleeY = -1;
          
          const fleeLen = Math.sqrt(fleeX * fleeX + fleeY * fleeY);
          if (fleeLen > 0) {
            // Comical rapid sprint dashes: every 50 frames, do a high-speed sprint burst for 12 frames
            const isDashing = (this.bankerTimer % 50) < 12;
            const currentSpeed = isDashing ? this.speed * 1.4 : this.speed;
            
            this.vx = (fleeX / fleeLen) * currentSpeed;
            this.vy = (fleeY / fleeLen) * currentSpeed;
          }
        } else {
          this.vx = 0;
          this.vy = 0;
        }
        
        this.x += this.vx * dt60;
        this.y += this.vy * dt60;
        
        // Edge clamping
        this.x = Math.max(this.radius, Math.min(canvas.width - this.radius, this.x));
        this.y = Math.max(getPlayfieldMinY(this.radius), Math.min(canvas.height - this.radius, this.y));
        
        // Hop bounce offset for comical hopping animation
        this.bounceY = Math.abs(Math.sin(this.bankerTimer * 0.3)) * 14;
        
        // Spawn panicked sweat droplets in game world!
        if (Math.random() < 0.14) {
          particleEffects.push({
            x: this.x + (Math.random() * 12 - 6),
            y: this.y - 10 + (Math.random() * 8 - 4),
            text: Math.random() < 0.55 ? "💦" : "💧",
            color: "#38bdf8",
            age: 0,
            maxAge: 30
          });
        }
      }
      
      // Escape condition
      if (this.bankerTimer <= 0) {
        this.active = false;
        if (typeof triggerBankerEscape === "function") {
          triggerBankerEscape(this.x, this.y);
        }
      }
    }

    // Constrain normal enemies to the active playfield bounds
    if (this.type !== "ape" && !this.isDead) {
      this.x = Math.max(this.radius, Math.min(canvas.width - this.radius, this.x));
      this.y = Math.max(getPlayfieldMinY(this.radius), Math.min(canvas.height - this.radius, this.y));
    }
  }

  draw() {
    ctx.save();

    // Shadow 1.0 Stealth Detection Ring indicator
    if (player.stealthTimer > 0 && !this.isDead && !this.isBoss && this.type !== "banker") {
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.x, this.y, 105, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(239, 68, 68, 0.22)";
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    // Rare / Elite Monster golden aura & nameplate
    if (this.isElite && !this.isDead) {
      ctx.save();
      const pulse = 0.55 + Math.sin(Date.now() * 0.008) * 0.25;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius + 10, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(250, 204, 21, ${pulse})`;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.fillStyle = "#fde047";
      ctx.font = "bold 9px Cinzel";
      ctx.textAlign = "center";
      ctx.fillText(`★ ${this.eliteMod || "ELITE"}`, this.x, this.y - this.radius - 16);
      ctx.restore();
    }

    // Despair Curse visual ring
    if (!this.isDead && this.despairTimer > 0) {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius + 4, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(192, 132, 252, 0.75)";
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    
    // Draw super leap targeting decal under players/bosses
    if (this.type === "ape" && this.isSuperLeaping && this.superLeapTimer > 0) {
      ctx.save();
      const tx = this.superLeapTargetX || player.x;
      const ty = this.superLeapTargetY || player.y;
      
      const isLocked = this.superLeapTimer <= 45;
      const pulse = Math.sin(Date.now() / (isLocked ? 60 : 150)) * 0.25 + 0.75;
      
      ctx.beginPath();
      ctx.ellipse(tx, ty + 60, 100 * pulse, 30 * pulse, 0, 0, Math.PI * 2);
      ctx.strokeStyle = isLocked ? `rgba(239, 68, 68, ${pulse})` : `rgba(251, 191, 36, 0.7)`;
      ctx.lineWidth = isLocked ? 4 : 2;
      ctx.stroke();
      
      ctx.beginPath();
      ctx.ellipse(tx, ty + 60, 40, 12, 0, 0, Math.PI * 2);
      ctx.fillStyle = isLocked ? `rgba(239, 68, 68, ${0.35 * pulse})` : "rgba(251, 191, 36, 0.2)";
      ctx.fill();
      
      ctx.restore();
    }
    
    let drewSprite = false;
    const cfg25d = ENEMY_SPRITE_25D[this.type];
    if (cfg25d && window.Engine25D && Engine25D.hasActor(cfg25d.id)) {
      const hitAge = this.lastHitTime ? Date.now() - this.lastHitTime : 9999;
      let animName = "idle";
      if (this.isDead) animName = "death";
      else if (hitAge < 130) animName = "hit";
      else if (this.attackAnimTimer > 0 || this.slamCharging || this.beamCharging) animName = "attack";
      else if (Math.hypot(this.vx, this.vy) > 0.12) animName = "walk";

      const alphaVal = (this.isDead && this.deathTimer < 14) ? Math.max(0, Math.min(1, this.deathTimer / 14)) : 1;
      const drawY = this.y - (this.bounceY || 0) - (this.leapArcY || 0);
      const auraCol = this.isBoss
        ? (this.type === "geonor" ? "rgba(105, 212, 207, 0.35)" : "rgba(255, 210, 87, 0.35)")
        : (this.isElite ? "rgba(250, 204, 21, 0.25)" : null);

      drewSprite = Engine25D.drawActor(
        ctx,
        cfg25d.id,
        animName,
        this.dir4 || "S",
        this.isDead ? this.deathAnimTime : this.animTime,
        this.x,
        drawY,
        cfg25d.scale,
        {
          holdLastFrame: this.isDead,
          alpha: alphaVal,
          auraColor: auraCol,
          hitFlash: hitAge < 110 ? 0.85 : 0
        }
      );
    }

    let img = null;
    if (!drewSprite) {
      if (this.type === "spider" || this.type === "briar_stalker") img = EnemySprites.spider;
      else if (this.type === "ghost" || this.type === "sun_construct") img = EnemySprites.ghost;
      else if (this.type === "zombie" || this.type === "ogham_husk") img = EnemySprites.zombie;
    }
    
    const isStandardMob = !drewSprite && (this.type === "spider" || this.type === "ghost" || this.type === "zombie" || this.type === "briar_stalker" || this.type === "sun_construct" || this.type === "ogham_husk");
    
    if (isStandardMob && img && img.complete && img.naturalWidth > 0) {
      const cols = 8;
      const rows = 3;
      const frameW = img.naturalWidth / cols;
      const frameH = img.naturalHeight / rows;
      
      let activeRow = 0; // Default Row 1: Walk / Hover (index 0)
      
      if (this.isDead) {
        activeRow = 2; // Row 3: Death (index 2)
      } else {
        if (this.type === "ghost") {
          if (this.beamCharging) {
            activeRow = 1; // Row 2: Spell Cast (index 1)
          }
        } else {
          const dx = player.x - this.x;
          const dy = player.y - this.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < this.radius + player.radius + 8) {
            activeRow = 1; // Row 2: Attack (index 1)
          }
        }
      }
      
      let activeCol = this.animFrame;
      if (this.isDead) {
        // Death splat progression mapped to deathTimer at double-speed, then lingering on frame 7
        activeCol = Math.max(0, Math.min(7, Math.floor((45 - this.deathTimer) / 2)));
      }
      
      const srcX = activeCol * frameW;
      const srcY = activeRow * frameH;
      
      let alphaSaved = false;
      if (this.isDead && this.deathTimer < 14) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, this.deathTimer / 14));
        alphaSaved = true;
      }
      
      // Underfoot perspective shadow (Fainter and larger for floating ghosts!)
      ctx.beginPath();
      if (this.type === "ghost") {
        ctx.ellipse(this.x, this.y + 27.5, 22.5, 7.5, 0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
      } else {
        ctx.ellipse(this.x, this.y + 22.5, 17.5, 6.25, 0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
      }
      ctx.fill();
      
      // Render standard sprite frame (with bounce for zombie/spider, hover bob for ghosts!)
      const drawW = 80;
      const drawH = drawW * (frameH / frameW);
      
      let drawY = this.y;
      if (this.isDead) {
        drawY = this.y;
      } else if (this.type === "ghost") {
        // Slow natural hover float bobbing
        const bobY = Math.sin((Date.now() / 320) + this.x * 0.03) * 3.8;
        drawY = this.y - bobY;
      } else {
        drawY = this.y - (this.bounceY || 0);
      }
      
      ctx.save();
      // Apply horizontal flip for zombie based on velocity vx (moving left faces left)
      if (this.vx < -0.1) {
        ctx.translate(this.x, drawY);
        ctx.scale(-1, 1);
        ctx.drawImage(
          img,
          srcX, srcY,
          frameW, frameH,
          -drawW / 2, -drawH / 2,
          drawW, drawH
        );
      } else {
        ctx.drawImage(
          img,
          srcX, srcY,
          frameW, frameH,
          this.x - drawW / 2, drawY - drawH / 2,
          drawW, drawH
        );
      }
      ctx.restore();
      
      drewSprite = true;
      if (alphaSaved) {
        ctx.restore();
      }
    } 
    else if (this.type === "ape") {
      const apeImg = getProcessedApeImg();
      if (apeImg) {
        const cols = 8;
        const rows = 5;
        const frameW = apeImg.width / cols;
        const frameH = apeImg.height / rows;
        
        let activeRow = 0; // Row 1: Walk (index 0)
        
        if (this.isDead) {
          activeRow = 4; // Row 5: Death (index 4)
        } else if (this.isEnrageCasting) {
          activeRow = 3; // Row 4: Enrage Roar (index 3)
        } else if (this.slamCharging) {
          activeRow = 2; // Row 3: Pill Slam (index 2)
        } else if (this.isRolling) {
          activeRow = 1; // Row 2: Roll (index 1)
        }
        
        let activeCol = this.animFrame;
        if (this.isDead) {
          activeCol = Math.max(0, Math.min(7, Math.floor((60 - this.deathTimer) / 2)));
        } else if (this.isEnrageCasting) {
          const enrageElapsed = 90 - this.enrageTimer;
          activeCol = Math.min(7, Math.floor((enrageElapsed % 45) / 45 * 8));
        } else if (this.slamCharging) {
          activeCol = Math.min(7, Math.floor((this.slamChargeTimer / 40) * 8));
        } else if (this.isRolling) {
          const rollMax = this.rollMax || 45;
          const rollElapsed = Math.max(0, rollMax - this.rollTimer);
          activeCol = Math.min(7, Math.floor((rollElapsed / rollMax) * 8));
        }
        
        const srcX = activeCol * frameW;
        const srcY = activeRow * frameH;
        
        let alphaSaved = false;
        if (this.isDead && this.deathTimer < 14) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, this.deathTimer / 14));
          alphaSaved = true;
        }
        
        // Underfoot perspective radial glow shadow for the giant boss
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(this.x, this.y + 60, 75, 22, 0, 0, Math.PI * 2);
        const shadowGrad = ctx.createRadialGradient(this.x, this.y + 60, 0, this.x, this.y + 60, 75);
        shadowGrad.addColorStop(0, "rgba(0, 0, 0, 0.65)");
        shadowGrad.addColorStop(0.6, "rgba(0, 0, 0, 0.35)");
        shadowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = shadowGrad;
        ctx.fill();
        ctx.restore();
        
        // Render boss sprite frame using our offscreen scratch canvas to prevent destination color leaks
        const drawW = 270;
        const drawH = drawW * (frameH / frameW);
        const drawX = this.x - drawW / 2;
        let drawY = this.y - drawH / 2;
        if (this.isLeaping && this.leapArcY) {
          drawY -= this.leapArcY;
        }
        
        if (this.lastHitTime && Date.now() - this.lastHitTime < 150) {
          drawApeFlashRed(apeImg, srcX, srcY, frameW, frameH, drawX, drawY, drawW, drawH);
        } else {
          ctx.drawImage(
            apeImg,
            srcX, srcY,
            frameW, frameH,
            drawX, drawY,
            drawW, drawH
          );
        }
        
        drewSprite = true;
        if (alphaSaved) {
          ctx.restore();
        }
      }
    }
    
    if (!drewSprite) {
      // Standard vector circle fallback
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fillStyle = this.color;
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
    }
    
    // Draw charging indicator lines
    if ((this.type === "ghost" || this.type === "sun_construct") && this.beamCharging) {
      ctx.save();
      // Use a dashed line to make it look like a targeting guide, not a laser beam!
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(this.x, this.y);
      const targetX = this.x + Math.cos(this.beamTargetAngle) * 220;
      const targetY = this.y + Math.sin(this.beamTargetAngle) * 220;
      ctx.lineTo(targetX, targetY);
      ctx.strokeStyle = "rgba(6, 182, 212, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      
      // Draw a small charging energy ball at the ghost itself
      const chargeRadius = (this.beamChargeTimer / 45) * 12;
      const chargeGrad = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, chargeRadius + 4);
      chargeGrad.addColorStop(0, "#ffffff");
      chargeGrad.addColorStop(0.5, "#22d3ee");
      chargeGrad.addColorStop(1, "rgba(34, 211, 238, 0)");
      ctx.fillStyle = chargeGrad;
      ctx.beginPath();
      ctx.arc(this.x, this.y, chargeRadius + 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    
    if (this.type === "ape") {
      // Draw boss name above
      ctx.fillStyle = "#ef4444";
      ctx.font = "bold 8px Cinzel";
      ctx.textAlign = "center";
      ctx.fillText("OLE-APE PILLAR DEMON", this.x, this.y - this.radius - 8);
      
      // Draw health bar above boss
      const barW = 40;
      const barH = 3;
      const pct = this.hp / this.maxHp;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(this.x - barW/2, this.y - this.radius - 5, barW, barH);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(this.x - barW/2, this.y - this.radius - 5, barW * pct, barH);
      
      if (this.slamCharging) {
        // Red target reticle on player coordinates
        ctx.beginPath();
        ctx.arc(this.slamTargetX, this.slamTargetY, 120, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.1 + (this.slamChargeTimer/40)*0.5})`;
        ctx.fillStyle = `rgba(239, 68, 68, ${this.slamChargeTimer/160})`;
        ctx.lineWidth = 1.5;
        ctx.fill();
        ctx.stroke();
      }
    }
    else if (this.type === "banker") {
      const img = EnemySprites.banker;
      const drawY = this.y - (this.bounceY || 0);
      const faceDir = (this.vx || 0) >= 0 ? 1 : -1;
      
      if (!drewSprite && img && img.complete && img.naturalWidth > 0) {
        const cols = 8;
        const rows = 4;
        const frameW = img.naturalWidth / cols;
        const frameH = img.naturalHeight / rows;
        
        // Row selection logic based on state
        let activeRow = 0; // Default Row 1: Normal Run (index 0)
        
        if (this.bankerTimer <= 60) {
          activeRow = 3; // Row 4: Escape with TP Scroll (index 3)
        }
        else {
          const isDashing = (this.bankerTimer % 50) < 12;
          if (isDashing || this.hp < this.maxHp * 0.35) {
            activeRow = 2; // Row 3: Panicked Run (index 2)
          } else if (this.hp < this.maxHp * 0.75) {
            activeRow = 1; // Row 2: Stressed Hobble (index 1)
          }
        }
        
        const activeCol = this.animFrame;
        const srcX = activeCol * frameW;
        const srcY = activeRow * frameH;
        
        // Ambient perspective circle dropshadow under feet
        ctx.beginPath();
        ctx.ellipse(this.x, this.y + 32.5, 25, 8.75, 0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
        ctx.fill();
        
        // Render Creg the Banker sprite frame
        const drawW = 95;
        const drawH = drawW * (frameH / frameW);
        
        ctx.save();
        // Flip horizontally if facing left
        if (faceDir === -1) {
          ctx.translate(this.x, drawY);
          ctx.scale(-1, 1);
          ctx.drawImage(
            img,
            srcX, srcY,
            frameW, frameH,
            -drawW / 2, -drawH / 2 - 5,
            drawW, drawH
          );
        } else {
          ctx.translate(this.x, drawY);
          ctx.drawImage(
            img,
            srcX, srcY,
            frameW, frameH,
            -drawW / 2, -drawH / 2 - 5,
            drawW, drawH
          );
        }
        ctx.restore();
        
      } else if (!drewSprite) {
        // Comical Vector placeholder fallback (in case image is still loading)
        ctx.beginPath();
        ctx.rect(this.x - 10, drawY - 17, 20, 34);
        ctx.fillStyle = "#fbbf24";
        ctx.strokeStyle = "#451a03";
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
      }
      
      // Draw nameplate (anchored to actual position to stay steady and readable)
      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 8.5px Cinzel";
      ctx.textAlign = "center";
      ctx.fillText("CREG THE BANKER", this.x, this.y - this.radius - 16);
      
      // Draw escape timer
      const secondsLeft = (this.bankerTimer / 60).toFixed(1);
      ctx.fillStyle = "#f87171";
      ctx.font = "bold 7px Inter";
      ctx.textAlign = "center";
      ctx.fillText(`ESCAPE IN: ${secondsLeft}s`, this.x, this.y - this.radius - 6);
      
      // Draw health bar
      const barW = 32;
      const barH = 2.5;
      const pct = this.hp / this.maxHp;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(this.x - barW/2, this.y - this.radius - 12, barW, barH);
      ctx.fillStyle = "#10b981"; // Healthy reserves green
      ctx.fillRect(this.x - barW/2, this.y - this.radius - 12, barW * pct, barH);
    }
    else if (this.type === "zealot" || this.type === "vastiri_raider") {
      if (!drewSprite) {
        // Vaal Blood Zealot custom pixel-gothic silhouette
        ctx.beginPath();
        ctx.ellipse(this.x, this.y + 22, 16, 6, 0, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.fill();

        ctx.fillStyle = this.isDead ? "#450a0a" : "#7f1d1d";
        ctx.strokeStyle = "#f87171";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(this.x, this.y - 24);
        ctx.lineTo(this.x + 16, this.y + 16);
        ctx.lineTo(this.x - 16, this.y + 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(this.x, this.y - 16, 8, 0, Math.PI * 2);
        ctx.fillStyle = "#1c1917";
        ctx.fill();
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(this.x - 4, this.y - 18, 2.5, 2.5);
        ctx.fillRect(this.x + 1.5, this.y - 18, 2.5, 2.5);
      }
    } else if (this.isMiniBoss && !this.isDead) {
      ctx.fillStyle = "#ffe07d";
      ctx.font = "bold 9px Cinzel";
      ctx.textAlign = "center";
      ctx.fillText(this.bossTitle || "MINI-BOSS", this.x, this.y - this.radius - 14);
    }
    
    ctx.restore();
  }
}

// Loot Drop Engine Ground Item
class GroundLoot {
  constructor(x, y, key) {
    this.x = x;
    this.y = y;
    this.key = key;
    this.config = CURRENCY_CONFIG[key];
    this.active = true;
    this.pulseAge = 0;
    this.radius = 12;
  }

  update() {
    this.pulseAge++;
    
    // Check pickup proximity across alive players
    const alive = getAlivePlayers();
    for (let i = 0; i < alive.length; i++) {
      const p = alive[i];
      const dist = Math.hypot(p.x - this.x, p.y - this.y);
      if (dist < p.radius + this.radius) {
        this.pickup(p.id);
        return;
      }
    }
  }

  pickup(byId = "p1") {
    this.active = false;
    
    // Update player stash tab counts
    playerStash[this.key]++;
    lifetimeStash[this.key]++;
    saveLifetimeStash();
    updateStashTabUI();
    if (coopMode && coopRole === "host" && window.GLGCoop) {
      window.GLGCoop.sendEvent({ kind: "LOOT_PICKUP", key: this.key, x: Math.round(this.x), y: Math.round(this.y), by: byId });
    }
    
    // Particle effect feedback
    particleEffects.push({
      x: this.x,
      y: this.y,
      text: `+1 ${this.config.name}!`,
      color: this.config.color,
      age: 0,
      maxAge: 40
    });
    
    // Play Filterblade Audio Drop Sound with 150ms Rate-limiting clamp!
    if (!gameMuted) {
      const nowTime = Date.now();
      if (nowTime - lastPickupSoundTime >= PICKUP_SOUND_COOLDOWN) {
        lastPickupSoundTime = nowTime;
        if (this.config.sound) {
          if (typeof window.playSoundWithFallback === "function") {
            window.playSoundWithFallback(this.config.sound, () => {
              if (this.key === "chaos") playChaosAudioFallback();
              else playDivineAudioFallback();
            });
          } else {
            playDivineAudioFallback();
          }
        } else {
          playLootClickAudio();
        }
      }
    }
  }

  draw() {
    ctx.save();
    
    // Draw glowing back beam for high-tier loot (Divine/Mirror)
    if (this.key === "divine" || this.key === "mirror") {
      ctx.beginPath();
      ctx.moveTo(this.x, this.y);
      ctx.lineTo(this.x, this.y - 120);
      const grad = ctx.createLinearGradient(this.x, this.y, this.x, this.y - 120);
      grad.addColorStop(0, this.config.border);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = this.key === "mirror" ? 4 : 2;
      ctx.stroke();
    }
    
    // Render custom image sprite if loaded and ready
    const img = CurrencyImages[this.key];
    if (img && img.complete && img.naturalWidth > 0) {
      const scale = 1 + Math.sin(this.pulseAge * 0.08) * 0.08;
      const drawSize = this.key === "mirror" ? 22 : this.key === "divine" || this.key === "exalted" ? 18 : 16;
      ctx.drawImage(img, this.x - (drawSize * scale)/2, this.y - (drawSize * scale)/2, drawSize * scale, drawSize * scale);
    } else {
      // Pulsing circle highlight (fallback)
      const scale = 1 + Math.sin(this.pulseAge * 0.08) * 0.12;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius * scale, 0, Math.PI * 2);
      ctx.fillStyle = this.config.bg;
      ctx.strokeStyle = this.config.border;
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
      
      // Draw Icon text
      ctx.font = "9px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.config.char, this.x, this.y);
    }
    
    // Floating Text Nameplate styled like PoE ground filters!
    if (showItemLabels) {
      const paddingX = 4;
      const paddingY = 2;
      ctx.font = "bold 6.5px Inter";
      const textWidth = ctx.measureText(this.config.name.toUpperCase()).width;
      
      const rectW = textWidth + paddingX * 2;
      const rectH = 10 + paddingY * 2;
      const rectX = this.x - rectW / 2;
      const rectY = this.y + 11;
      
      // Loot filter backing
      ctx.fillStyle = this.config.bg;
      ctx.strokeStyle = this.config.border;
      ctx.lineWidth = 1;
      ctx.fillRect(rectX, rectY, rectW, rectH);
      ctx.strokeRect(rectX, rectY, rectW, rectH);
      
      // Text color
      ctx.fillStyle = this.config.color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.config.name.toUpperCase(), this.x, rectY + rectH/2);
    }
    
    ctx.restore();
  }
}


// ==========================================================================
// 4. ACTION ABILITIES & COMBAT LOGIC
// ==========================================================================

// Enemy Projectile Entity (Frost Orbs, Poison Darts, etc.)
class EnemyProjectile {
  constructor(x, y, vx, vy, color, damage, radius = 5) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.color = color;
    this.damage = damage;
    this.radius = radius;
    this.active = true;
  }

  update() {
    this.x += this.vx * dt60;
    this.y += this.vy * dt60;
    
    // Spawn custom frost trail particles! (increased rate and nicer look)
    if (Math.random() < 0.75) {
      particleEffects.push({
        x: this.x + (Math.random() * 6 - 3),
        y: this.y + (Math.random() * 6 - 3),
        vx: -this.vx * 0.3 + (Math.random() * 0.6 - 0.3),
        vy: -this.vy * 0.3 + (Math.random() * 0.6 - 0.3),
        color: Math.random() < 0.5 ? "#22d3ee" : "#e0f2fe", // glowing cyan and bright frosty white
        radius: Math.random() * 2.5 + 1,
        age: 0,
        maxAge: 20,
        isTrail: true
      });
    }
    
    // Boundary check
    if (this.x < 0 || this.x > canvas.width || this.y < 0 || this.y > canvas.height) {
      this.active = false;
    }
  }

  draw() {
    ctx.save();
    
    // Outer glowing ice halo
    const glowGrad = ctx.createRadialGradient(this.x, this.y, 2, this.x, this.y, this.radius + 8);
    glowGrad.addColorStop(0, "#ffffff");
    glowGrad.addColorStop(0.3, "#06b6d4"); // cyan
    glowGrad.addColorStop(0.6, "rgba(6, 182, 212, 0.4)");
    glowGrad.addColorStop(1, "rgba(6, 182, 212, 0)");
    
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius + 8, 0, Math.PI * 2);
    ctx.fill();
    
    // Inner frosty ice core
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = "#e0f2fe";
    ctx.strokeStyle = "#0891b2";
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
    
    // Draw 6-pointed star detailing inside to look like a snowflake/crystal core!
    ctx.strokeStyle = "#06b6d4";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      const x1 = this.x + Math.cos(angle) * (this.radius - 1.5);
      const y1 = this.y + Math.sin(angle) * (this.radius - 1.5);
      ctx.moveTo(this.x, this.y);
      ctx.lineTo(x1, y1);
    }
    ctx.stroke();
    
    ctx.restore();
  }
}

// Ghost cold freeze projectile launcher
function fireGhostProjectile(x, y, angle) {
  const speed = 2.4; // Slow chilling orb
  const vx = Math.cos(angle) * speed;
  const vy = Math.sin(angle) * speed;
  
  enemyProjectiles.push(new EnemyProjectile(x, y, vx, vy, "#a5f3fc", 10, 8));
  
  if (!gameMuted) {
    try {
      playSynthLaserSound();
    } catch (e) {}
  }
}

// Ape Pillar of Doom Slam
function executeApeSlam(tx, ty, radius = 120) {
  if (window.Engine25D) {
    Engine25D.spawnVfx("boss_slam", tx, ty, { scale: Math.max(1.6, radius / 42) });
  }
  // Shockwave particle - expands dynamically and is dodge-rollable!
  particleEffects.push({
    isSlamRing: true,
    x: tx,
    y: ty,
    radius: radius,
    age: 0,
    maxAge: 75, // Considerably longer delay to telegraphed danger warning indicator
    hasHitPlayer: false
  });
  
  if (!gameMuted) {
    playRipAudioFallback(); // Boom impact sound
    try {
      playSynthSlamSound(); // Seismic rumble sound
    } catch (e) {}
  }
}

// Helpers for math geometry
function getDistanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.sqrt((px - x1)*(px - x1) + (py - y1)*(py - y1));
  
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.sqrt((px - projX)*(px - projX) + (py - projY)*(py - projY));
}


// ==========================================================================
// 5. THE POE MINIGAME LOOT GENERATION TABLE
// ==========================================================================

// Magnetized XP Soul Shards
class XpGem {
  constructor(x, y, value = 1, isRare = false) {
    this.x = x;
    this.y = y;
    this.value = value;
    this.isRare = isRare;
    this.active = true;
    this.age = 0;
  }

  update() {
    this.age += dt60;
    const alive = getAlivePlayers();
    if (alive.length === 0) return;
    let nearest = alive[0];
    let bestDist = Math.hypot(nearest.x - this.x, nearest.y - this.y);
    for (let i = 1; i < alive.length; i++) {
      const d = Math.hypot(alive[i].x - this.x, alive[i].y - this.y);
      if (d < bestDist) {
        bestDist = d;
        nearest = alive[i];
      }
    }
    const dx = nearest.x - this.x;
    const dy = nearest.y - this.y;
    if (bestDist < nearest.pickupRadius) {
      const pullSpeed = Math.min(9.5, 4.5 + (nearest.pickupRadius - bestDist) * 0.06);
      if (bestDist > 2) {
        this.x += (dx / bestDist) * pullSpeed * dt60;
        this.y += (dy / bestDist) * pullSpeed * dt60;
      }
    }
    if (bestDist < nearest.radius + 12) {
      this.active = false;
      awardXp(this.value);
    }
  }

  draw() {
    const bob = Math.sin(this.age * 0.14) * 2;
    ctx.save();
    ctx.translate(this.x, this.y + bob);
    ctx.fillStyle = this.isRare ? "#fbbf24" : "#38bdf8";
    ctx.shadowColor = this.isRare ? "#f59e0b" : "#0ea5e9";
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(4, 0);
    ctx.lineTo(0, 5);
    ctx.lineTo(-4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function getEffectiveRarityBonus() {
  const aleStacks = typeof window.getGuildAleStacks === "function" ? window.getGuildAleStacks() : 0;
  runStats.maxAleStacks = Math.max(runStats.maxAleStacks, aleStacks);
  const rampageIIR = runStats.rampageKills >= 50 ? 12 : 0;
  return (player.rarityBonus || 0) + aleStacks * 15 + (selectedWaystoneTier - 1) * 25 + rampageIIR;
}

function dropWeaponFromKill(x, y, source) {
  if (!window.GuildCore || !window.GLG_ARMORY_BRIDGE) return;
  const chance = source === "boss" ? 1.0 : 0.35;
  if (Math.random() > chance) return;
  const weapon = GuildCore.armory.rollWeaponDrop(wave, source, getEffectiveRarityBonus());
  GLG_ARMORY_BRIDGE.grantDroppedWeapon(weapon);
  if (coopMode && coopRole === "host" && window.GLGCoop) {
    window.GLGCoop.sendEvent({ kind: "WEAPON_DROP", source, wave });
  }

  particleEffects.push({
    x,
    y: y - 24,
    text: `⚔️ LOOTED: ${weapon.rarity.toUpperCase()} ${weapon.name}!`,
    color: weapon.rarity === "Rare" ? "#fde047" : weapon.rarity === "Magic" ? "#93c5fd" : "#e2e8f0",
    age: 0,
    maxAge: 110
  });
  if (!gameMuted) playDivineAudioFallback();
}

function rollMobLoot(x, y, isBoss = false, isElite = false) {
  const aleStacks = typeof window.getGuildAleStacks === "function" ? window.getGuildAleStacks() : 0;
  const rollCount = isBoss ? 4 : isElite ? 2 : 1;
  const baseChance = isBoss || isElite ? 1.0 : Math.min(0.32, 0.08 + wave * 0.006 + aleStacks * 0.025 + (selectedWaystoneTier - 1) * 0.02);
  const rarityShift = Math.min(4.5, getEffectiveRarityBonus() / 35);

  for (let c = 0; c < rollCount; c++) {
    if (Math.random() > baseChance && !isBoss && !isElite) continue;

    const roll = Math.max(0, Math.random() * 100 - rarityShift * 1.4);
    let lootKey = "scroll";

    if (roll < 0.005 * (1 + rarityShift * 0.3)) {
      lootKey = "mirror";
    } else if (roll < 0.55) {
      lootKey = "divine";
    } else if (roll < 2.2) {
      lootKey = "exalted";
    } else if (roll < 4.8) {
      lootKey = "annulment";
    } else if (roll < 9.5) {
      lootKey = "vaal";
    } else if (roll < 22.5) {
      lootKey = "chaos";
    } else if (roll < 33.0) {
      lootKey = "regal";
    } else if (roll < 48.0) {
      lootKey = "alchemy";
    } else if (roll < 63.0) {
      lootKey = "transmute";
    } else if (roll < 78.0) {
      lootKey = "augmentation";
    } else {
      lootKey = "scroll";
    }

    const scatterX = x + (Math.random() * 20 - 10);
    const scatterY = y + (Math.random() * 20 - 10);
    groundLoot.push(new GroundLoot(scatterX, scatterY, lootKey));
  }
}


// ==========================================================================
// 6. SYNTHESIZED SOUND FALLBACKS (Muted safe)
// ==========================================================================

let gameAudioCtx = null;

function initGameAudio() {
  if (gameAudioCtx) return;
  gameAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
}

function playChaosAudioFallback() {
  initGameAudio();
  if (!gameAudioCtx || gameMuted) return;
  const now = gameAudioCtx.currentTime;
  const osc = gameAudioCtx.createOscillator();
  const gain = gameAudioCtx.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(110, now);
  osc.frequency.exponentialRampToValueAtTime(40, now + 0.25);
  gain.gain.setValueAtTime(0.25, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
  osc.connect(gain);
  gain.connect(gameAudioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.3);
}

function awardXp(amount) {
  if (currentGameState !== GameState.PLAY) return;
  player.xp += amount;
  if (player.xp >= player.maxXp) {
    player.level++;
    player.xp -= player.maxXp;
    player.maxXp = Math.floor(26 * Math.pow(1.26, player.level - 1));
    triggerLevelUp();
  }
}

const UPGRADE_POOL = [
  { type: "damage", title: "BRUTALITY GEM", desc: "+22% weapon & spell damage", icon: "⚔️", standard: "+22% DMG", exalted: "+44% DMG" },
  { type: "firerate", title: "FASTER ATTACKS", desc: "-12% attack/cast cooldown", icon: "⚡", standard: "-12% CD", exalted: "-24% CD" },
  { type: "speed", title: "FLEETFOOT HASTE", desc: "+10% speed & -15% dodge CD", icon: "🏃", standard: "+10% SPD", exalted: "+20% SPD" },
  { type: "maxhp", title: "VITALITY & LIFE", desc: "+25 Max HP & full heal", icon: "❤️", standard: "+25 HP", exalted: "+50 HP" },
  { type: "es", title: "DISCIPLINE AURA", desc: "+30 Max Energy Shield", icon: "🛡️", standard: "+30 ES", exalted: "+60 ES" },
  { type: "crit", title: "DEADLY CRITICALS", desc: "+8% Crit Chance & +35% Mult", icon: "💥", standard: "+8% CRIT", exalted: "+16% CRIT" },
  { type: "proj", title: "GREATER MULTIPROJ", desc: "+1 Projectile on attacks", icon: "🏹", standard: "+1 PROJ", exalted: "+2 PROJ" },
  { type: "pierce", title: "PIERCING SHOTS", desc: "+1 Pierce & +1 Chain", icon: "🎯", standard: "+1 PIERCE", exalted: "+2 PIERCE" },
  { type: "magnet", title: "ITEM RARITY & MAGNET", desc: "+45 Pickup Range & +18% IIR", icon: "🧲", standard: "+18% IIR", exalted: "+36% IIR" },
  { type: "leech", title: "VAMPIRIC LEECH", desc: "Heal HP on every kill", icon: "🩸", standard: "+2 HP/KILL", exalted: "+4 HP/KILL" },
  { type: "bladeVortex", title: "BLADE VORTEX", desc: "Orbiting spectral daggers", icon: "🌀", standard: "RANK +1", exalted: "RANK +2" },
  { type: "lightningConduit", title: "LIGHTNING CONDUIT", desc: "Periodic chain lightning", icon: "🌩️", standard: "RANK +1", exalted: "RANK +2" },
  { type: "frostNova", title: "FROST NOVA PULSE", desc: "Chilling shockwave ring", icon: "❄️", standard: "RANK +1", exalted: "RANK +2" },
  { type: "trapChain", title: "GAS & FIRE TRAPS", desc: "Auto-lay combo traps", icon: "💣", standard: "RANK +1", exalted: "RANK +2" },
  { type: "heraldOfPlague", title: "HERALD OF PLAGUE", desc: "Kills erupt in toxic AoE", icon: "☣️", standard: "RANK +1", exalted: "RANK +2" },
  { type: "shadowMastery", title: "DARKNESS MASTERY", desc: "+10 Max Darkness & +1 Shade", icon: "🌑", standard: "+1 SHADE", exalted: "+2 SHADES", onlyClass: "Shadow" }
];

const ASCENDANCY_CARDS = {
  Shadow: [
    { type: "asc_assassin", title: "ASCEND: ASSASSIN", desc: "+18% Crit, +50% Mult, Lethal Poison", icon: "🗡️", standard: "ASCEND NOW", exalted: "CORRUPT +15% DMG" },
    { type: "asc_infiltrator", title: "ASCEND: INFILTRATOR", desc: "+1 Shade, +2 Traps/Shroud, +35% Trap AoE", icon: "🕸️", standard: "ASCEND NOW", exalted: "CORRUPT +2 TRAPS" }
  ],
  Ranger: [
    { type: "asc_deadeye", title: "ASCEND: DEADEYE", desc: "+2 Projectiles, +2 Pierce, +12% Speed", icon: "🏹", standard: "ASCEND NOW", exalted: "CORRUPT +15% SPD" },
    { type: "asc_pathfinder", title: "ASCEND: PATHFINDER", desc: "Poison Arrows + 2x HP Regen", icon: "🧪", standard: "ASCEND NOW", exalted: "CORRUPT +30 HP" }
  ],
  Witch: [
    { type: "asc_infernalist", title: "ASCEND: INFERNALIST", desc: "Sparks ignite & +30% Spell Damage", icon: "🔥", standard: "ASCEND NOW", exalted: "CORRUPT +20% DMG" },
    { type: "asc_bloodmage", title: "ASCEND: BLOOD MAGE", desc: "+50 Max HP & Crits leach HP", icon: "🩸", standard: "ASCEND NOW", exalted: "CORRUPT +40 HP" }
  ]
};

function rollLevelUpCardsFor(targetPlayer) {
  if (targetPlayer.level === 5 && !targetPlayer.ascendancy) {
    return [...(ASCENDANCY_CARDS[targetPlayer.class] || ASCENDANCY_CARDS.Ranger)];
  }
  const eligible = UPGRADE_POOL.filter(c => !c.onlyClass || c.onlyClass === targetPlayer.class);
  const shuffled = [...eligible].sort(() => 0.5 - Math.random());
  return shuffled.slice(0, 3);
}

function rollLevelUpCards() {
  levelUpChoices = rollLevelUpCardsFor(player);
}

function triggerLevelUp() {
  currentGameState = GameState.LEVEL_UP;
  const hud = document.querySelector(".game-ui-overlay");
  if (hud) hud.classList.add("hidden");

  if (!gameMuted) {
    try { playLevelUpChime(); } catch (e) { playDivineAudioFallback(); }
  }

  particleEffects.push({
    x: player.x,
    y: player.y - 15,
    text: player.level === 5 && !player.ascendancy ? "👑 ASCENDANCY TRIAL UNLOCKED!" : `LEVEL UP! LEVEL ${player.level}!`,
    color: "#10b981",
    age: 0,
    maxAge: 70
  });

  rollLevelUpCards();

  if (isCoopActive() && coopRole === "host") {
    player2.level = player.level;
    const p2Cards = rollLevelUpCardsFor(player2);
    coopLevelUpState = {
      active: true,
      p1Picked: false,
      p2Picked: false,
      p1Choice: null,
      p2Choice: null,
      p2Choices: p2Cards,
      deadline: Date.now() + 15000
    };
    if (window.GLGCoop) {
      window.GLGCoop.sendEvent({
        kind: "LEVEL_UP_START",
        level: player.level,
        choices: p2Cards,
        isAsc: player.level === 5 && !player2.ascendancy,
        deadline: coopLevelUpState.deadline
      });
    }
  }
}

function playLevelUpChime() {
  initGameAudio();
  if (!gameAudioCtx || gameMuted) return;
  const now = gameAudioCtx.currentTime;
  
  const notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99, 1046.50];
  notes.forEach((freq, index) => {
    const time = now + index * 0.08;
    const osc = gameAudioCtx.createOscillator();
    const gain = gameAudioCtx.createGain();
    
    osc.type = index % 2 === 0 ? "triangle" : "sine";
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.5, time + 0.12);
    
    gain.gain.setValueAtTime(0.12, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.3);
    
    osc.connect(gain);
    gain.connect(gameAudioCtx.destination);
    
    osc.start(time);
    osc.stop(time + 0.35);
  });
}

function handleLevelUpClick(clickX, clickY) {
  if (coopMode && coopRole === "guest" && guestPickedUpgrade) return;
  if (isCoopActive() && coopRole === "host" && coopLevelUpState.active && coopLevelUpState.p1Picked) return;

  const cardW = 240;
  const cardH = 340;
  const y = 260;
  const spacing = 50;
  const count = levelUpChoices.length;
  const startX = (1600 - (count * cardW + (count - 1) * spacing)) / 2;

  const localP = getLocalPlayer();
  // Chaos Reroll button at bottom center (only for standard cards)
  if (!(localP.level === 5 && !localP.ascendancy)) {
    const rerollX = 680;
    const rerollY = 635;
    const rerollW = 240;
    const rerollH = 44;
    if (playerStash.chaos >= 1 && clickX >= rerollX && clickX <= rerollX + rerollW && clickY >= rerollY && clickY <= rerollY + rerollH) {
      playerStash.chaos -= 1;
      updateStashTabUI();
      if (coopMode && coopRole === "guest" && window.GLGCoop) {
        window.GLGCoop.sendUpgradePick({ reroll: true });
      } else {
        rollLevelUpCards();
      }
      if (!gameMuted) playChaosAudioFallback();
      return;
    }
  }

  for (let i = 0; i < count; i++) {
    const choice = levelUpChoices[i];
    const x = startX + i * (cardW + spacing);

    const btnStdX = x + 20;
    const btnStdY = y + 190;
    const btnStdW = cardW - 40;
    const btnStdH = 45;

    if (clickX >= btnStdX && clickX <= btnStdX + btnStdW && clickY >= btnStdY && clickY <= btnStdY + btnStdH) {
      if (coopMode && coopRole === "guest") {
        guestPickedUpgrade = true;
        if (window.GLGCoop) window.GLGCoop.sendUpgradePick({ type: choice.type, isExalted: false });
      } else if (isCoopActive() && coopRole === "host" && coopLevelUpState.active) {
        coopLevelUpState.p1Picked = true;
        coopLevelUpState.p1Choice = { type: choice.type, isExalted: false };
      } else {
        applyUpgrade(choice.type, false);
      }
      return;
    }

    const btnExX = x + 20;
    const btnExY = y + 255;
    const btnExW = cardW - 40;
    const btnExH = 50;

    if (playerStash.exalted >= 10 && clickX >= btnExX && clickX <= btnExX + btnExW && clickY >= btnExY && clickY <= btnExY + btnExH) {
      playerStash.exalted -= 10;
      updateStashTabUI();
      if (coopMode && coopRole === "guest") {
        guestPickedUpgrade = true;
        if (window.GLGCoop) window.GLGCoop.sendUpgradePick({ type: choice.type, isExalted: true });
      } else if (isCoopActive() && coopRole === "host" && coopLevelUpState.active) {
        coopLevelUpState.p1Picked = true;
        coopLevelUpState.p1Choice = { type: choice.type, isExalted: true };
      } else {
        applyUpgrade(choice.type, true);
      }
      return;
    }
  }
}

function applyUpgradeToPlayer(targetPlayer, type, isExalted) {
  const m = isExalted ? 2 : 1;
  let popup = "UPGRADED!";
  let color = "#fbbf24";

  if (type === "damage") {
    targetPlayer.damage = Math.round(targetPlayer.damage * (1 + 0.22 * m) * 10) / 10;
    popup = `+${22 * m}% DAMAGE!`; color = "#ef4444";
  } else if (type === "firerate") {
    targetPlayer.shotCooldown = Math.max(95, Math.round(targetPlayer.shotCooldown * (isExalted ? 0.76 : 0.88)));
    popup = `${isExalted ? "-24%" : "-12%"} COOLDOWN!`; color = "#3b82f6";
  } else if (type === "speed") {
    targetPlayer.speed = Math.round(targetPlayer.speed * (1 + 0.10 * m) * 100) / 100;
    targetPlayer.rollCooldown = Math.max(450, Math.round(targetPlayer.rollCooldown * (isExalted ? 0.72 : 0.85)));
    popup = `+${10 * m}% SPEED!`; color = "#fbbf24";
  } else if (type === "maxhp") {
    targetPlayer.maxHp += 25 * m;
    popup = `+${25 * m} MAX HP!`; color = "#10b981";
  } else if (type === "es") {
    targetPlayer.maxEs += 30 * m;
    targetPlayer.es = targetPlayer.maxEs;
    popup = `+${30 * m} ENERGY SHIELD!`; color = "#38bdf8";
  } else if (type === "crit") {
    targetPlayer.critChance = Math.min(0.85, targetPlayer.critChance + 0.08 * m);
    targetPlayer.critMult += 0.35 * m;
    popup = `+${8 * m}% CRIT!`; color = "#f472b6";
  } else if (type === "proj") {
    targetPlayer.extraProjectiles += 1 * m;
    popup = `+${m} PROJECTILE!`; color = "#38bdf8";
  } else if (type === "pierce") {
    targetPlayer.extraPierce += 1 * m;
    targetPlayer.extraChain += 1 * m;
    popup = `+${m} PIERCE & CHAIN!`; color = "#22d3ee";
  } else if (type === "magnet") {
    targetPlayer.pickupRadius += 45 * m;
    targetPlayer.rarityBonus += 18 * m;
    popup = `+${18 * m}% RARITY & MAGNET!`; color = "#fde047";
  } else if (type === "leech") {
    targetPlayer.skills.vampiricLeech += m;
    popup = `VAMPIRIC LEECH RK ${targetPlayer.skills.vampiricLeech}!`; color = "#f87171";
  } else if (type === "bladeVortex") {
    targetPlayer.skills.bladeVortex += m;
    popup = `BLADE VORTEX RK ${targetPlayer.skills.bladeVortex}!`; color = "#c084fc";
  } else if (type === "lightningConduit") {
    targetPlayer.skills.lightningConduit += m;
    popup = `CONDUIT RK ${targetPlayer.skills.lightningConduit}!`; color = "#38bdf8";
  } else if (type === "frostNova") {
    targetPlayer.skills.frostNova += m;
    popup = `FROST NOVA RK ${targetPlayer.skills.frostNova}!`; color = "#67e8f9";
  } else if (type === "trapChain") {
    targetPlayer.skills.trapChain += m;
    popup = `AUTO-TRAPS RK ${targetPlayer.skills.trapChain}!`; color = "#4ade80";
  } else if (type === "heraldOfPlague") {
    targetPlayer.skills.heraldOfPlague += m;
    popup = `PLAGUE HERALD RK ${targetPlayer.skills.heraldOfPlague}!`; color = "#84cc16";
  } else if (type === "shadowMastery") {
    targetPlayer.maxDarkness += 10 * m;
    targetPlayer.maxShades += 1 * m;
    popup = `+${m} SHADE & DARKNESS!`; color = "#e879f9";
  } else if (type === "asc_assassin") {
    targetPlayer.ascendancy = "Assassin";
    if (targetPlayer === player) runStats.ascendancy = "Assassin";
    targetPlayer.critChance = Math.min(0.85, targetPlayer.critChance + 0.18);
    targetPlayer.critMult += 0.5;
    targetPlayer.poisonBonusPct += 45;
    if (isExalted) targetPlayer.damage = Math.round(targetPlayer.damage * 1.15 * 10) / 10;
    popup = "👑 ASCENDED: ASSASSIN!"; color = "#e879f9";
  } else if (type === "asc_infiltrator") {
    targetPlayer.ascendancy = "Infiltrator";
    if (targetPlayer === player) runStats.ascendancy = "Infiltrator";
    targetPlayer.maxShades += 1;
    targetPlayer.extraTraps += isExalted ? 4 : 2;
    targetPlayer.aoeScale += 0.35;
    popup = "👑 ASCENDED: INFILTRATOR!"; color = "#34d399";
  } else if (type === "asc_deadeye") {
    targetPlayer.ascendancy = "Deadeye";
    if (targetPlayer === player) runStats.ascendancy = "Deadeye";
    targetPlayer.extraProjectiles += 2;
    targetPlayer.extraPierce += 2;
    targetPlayer.speed = Math.round(targetPlayer.speed * (isExalted ? 1.25 : 1.12) * 100) / 100;
    popup = "👑 ASCENDED: DEADEYE!"; color = "#38bdf8";
  } else if (type === "asc_pathfinder") {
    targetPlayer.ascendancy = "Pathfinder";
    if (targetPlayer === player) runStats.ascendancy = "Pathfinder";
    targetPlayer.poisonBonusPct += 60;
    targetPlayer.skills.heraldOfPlague = Math.max(1, targetPlayer.skills.heraldOfPlague + 1);
    if (isExalted) targetPlayer.maxHp += 30;
    popup = "👑 ASCENDED: PATHFINDER!"; color = "#84cc16";
  } else if (type === "asc_infernalist") {
    targetPlayer.ascendancy = "Infernalist";
    if (targetPlayer === player) runStats.ascendancy = "Infernalist";
    targetPlayer.damage = Math.round(targetPlayer.damage * (isExalted ? 1.5 : 1.3) * 10) / 10;
    targetPlayer.skills.heraldOfPlague = Math.max(1, targetPlayer.skills.heraldOfPlague + 1);
    popup = "👑 ASCENDED: INFERNALIST!"; color = "#fb923c";
  } else if (type === "asc_bloodmage") {
    targetPlayer.ascendancy = "Blood Mage";
    if (targetPlayer === player) runStats.ascendancy = "Blood Mage";
    targetPlayer.maxHp += isExalted ? 90 : 50;
    targetPlayer.skills.vampiricLeech += 2;
    popup = "👑 ASCENDED: BLOOD MAGE!"; color = "#ef4444";
  }

  particleEffects.push({ x: targetPlayer.x, y: targetPlayer.y - 25, text: popup, color, age: 0, maxAge: 65 });
  if (!targetPlayer.isDowned) {
    targetPlayer.hp = targetPlayer.maxHp;
    targetPlayer.es = targetPlayer.maxEs;
  }
}

function applyUpgrade(type, isExalted) {
  applyUpgradeToPlayer(player, type, isExalted);

  if (!gameMuted) {
    try {
      playLootClickAudio();
      setTimeout(() => playDivineAudioFallback(), 100);
    } catch (e) {}
  }

  currentGameState = GameState.PLAY;
  const hud = document.querySelector(".game-ui-overlay");
  if (hud) hud.classList.remove("hidden");
}

function playDivineAudioFallback() {
  initGameAudio();
  if (!gameAudioCtx || gameMuted) return;
  const now = gameAudioCtx.currentTime;
  const osc = gameAudioCtx.createOscillator();
  const gain = gameAudioCtx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(980, now);
  osc.frequency.exponentialRampToValueAtTime(650, now + 0.8);
  gain.gain.setValueAtTime(0.3, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
  osc.connect(gain);
  gain.connect(gameAudioCtx.destination);
  osc.start(now);
  osc.stop(now + 1.0);
}

function playLootClickAudio() {
  initGameAudio();
  if (!gameAudioCtx || gameMuted) return;
  const now = gameAudioCtx.currentTime;
  const osc = gameAudioCtx.createOscillator();
  const gain = gameAudioCtx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(1500, now);
  osc.frequency.exponentialRampToValueAtTime(300, now + 0.05);
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
  osc.connect(gain);
  gain.connect(gameAudioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.07);
}

// Bulletproof Dark Souls "You Died" sound effect player with synthesized sad funeral minor chord fallback!
function playDarkSoulsYouDiedAudio() {
  initGameAudio();
  if (gameMuted) return;
  
  const localPath = "sounds/dark-souls_you-died.mp3";
  const audio = new Audio(localPath);
  audio.volume = 0.75;
  
  let fallbackPlayed = false;
  
  const playSymphonyFallback = () => {
    if (fallbackPlayed || !gameAudioCtx) return;
    fallbackPlayed = true;
    
    // Sad funeral minor chord synthesiser
    const now = gameAudioCtx.currentTime;
    const notes = [220.00, 261.63, 329.63, 110.00]; // A3, C4, E4, A2
    
    notes.forEach((freq, idx) => {
      const osc = gameAudioCtx.createOscillator();
      const gain = gameAudioCtx.createGain();
      osc.type = idx === 3 ? "sawtooth" : "sine"; // deep bass drone
      osc.frequency.value = freq;
      
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.15, now + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.0);
      
      osc.connect(gain);
      gain.connect(gameAudioCtx.destination);
      osc.start(now);
      osc.stop(now + 3.2);
    });
  };
  
  audio.onerror = () => {
    playSymphonyFallback();
  };
  
  audio.play()
    .catch((err) => {
      // Missing file, play synth
      playSymphonyFallback();
    });
}

let lastHitSoundTime = 0;
function playRipAudioFallback() {
  initGameAudio();
  if (!gameAudioCtx || gameMuted) return;
  
  // Audio overlap throttle: minimum 150ms buffer between player hit sounds
  const nowMs = Date.now();
  if (nowMs - lastHitSoundTime < 150) return;
  lastHitSoundTime = nowMs;
  
  const now = gameAudioCtx.currentTime;
  const osc = gameAudioCtx.createOscillator();
  const gain = gameAudioCtx.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(150, now);
  osc.frequency.linearRampToValueAtTime(50, now + 0.18);
  gain.gain.setValueAtTime(0.2, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
  osc.connect(gain);
  gain.connect(gameAudioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.25);
}

// Low growl/roar sound for Ape Boss enrage
function playSynthRoarSound() {
  initGameAudio();
  if (!gameAudioCtx || gameMuted) return;
  const now = gameAudioCtx.currentTime;
  
  const osc = gameAudioCtx.createOscillator();
  const gain = gameAudioCtx.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(100, now);
  osc.frequency.linearRampToValueAtTime(160, now + 0.15);
  osc.frequency.linearRampToValueAtTime(80, now + 0.45);
  
  gain.gain.setValueAtTime(0.35, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
  
  osc.connect(gain);
  gain.connect(gameAudioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.55);
}

// Rapid sweeping swoosh for Ape Boss roll
function playSynthRollSound() {
  initGameAudio();
  if (!gameAudioCtx || gameMuted) return;
  const now = gameAudioCtx.currentTime;
  
  const osc = gameAudioCtx.createOscillator();
  const gain = gameAudioCtx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(60, now);
  osc.frequency.linearRampToValueAtTime(140, now + 0.35);
  osc.frequency.linearRampToValueAtTime(50, now + 0.7);
  
  gain.gain.setValueAtTime(0.3, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
  
  osc.connect(gain);
  gain.connect(gameAudioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.75);
}

// Deep seismic rumble slam sound for Pill Slam
function playSynthSlamSound() {
  initGameAudio();
  if (!gameAudioCtx || gameMuted) return;
  const now = gameAudioCtx.currentTime;
  
  const freqs = [90, 45]; // deep bass combination
  freqs.forEach((freq, idx) => {
    const osc = gameAudioCtx.createOscillator();
    const gain = gameAudioCtx.createGain();
    osc.type = idx === 0 ? "sawtooth" : "square";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.linearRampToValueAtTime(freq / 2.5, now + 0.45);
    
    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    
    osc.connect(gain);
    gain.connect(gameAudioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.55);
  });
}

// High-pitch laser chime for Ghost cold beam
function playSynthLaserSound() {
  initGameAudio();
  if (!gameAudioCtx || gameMuted) return;
  const now = gameAudioCtx.currentTime;
  const osc = gameAudioCtx.createOscillator();
  const gain = gameAudioCtx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(1100, now);
  osc.frequency.exponentialRampToValueAtTime(320, now + 0.14);
  gain.gain.setValueAtTime(0.14, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
  osc.connect(gain);
  gain.connect(gameAudioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.16);
}

// High-pitch chime sound for E key Special Skill
function playSynthSpreadshotSound() {
  initGameAudio();
  if (!gameAudioCtx || gameMuted) return;
  const now = gameAudioCtx.currentTime;
  const osc = gameAudioCtx.createOscillator();
  const gain = gameAudioCtx.createGain();
  
  osc.type = "sine";
  osc.frequency.setValueAtTime(440, now);
  osc.frequency.exponentialRampToValueAtTime(1200, now + 0.12);
  
  gain.gain.setValueAtTime(0.2, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  
  osc.connect(gain);
  gain.connect(gameAudioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.2);
}

// Synchronize and crossfade background, boss, banker, and lobby soundtracks (CORS-safe dynamic volume blending)
function syncGameMusic() {
  let activeMusicTrack = "none";
  
  if (!gameMuted && !musicMuted && !gamePaused) {
    if (currentGameState === GameState.PLAY || currentGameState === GameState.LEVEL_UP) {
      const hasBanker = enemies && enemies.some(e => e.type === "banker");
      if (hasBanker) {
        activeMusicTrack = bankerMusicMissing ? "boss" : "banker";
      } else if (activeApeBoss && activeApeBoss.hp > 0 && !activeApeBoss.isDead) {
        activeMusicTrack = "boss";
      } else {
        activeMusicTrack = "bg";
      }
    } else {
      activeMusicTrack = "tavern";
    }
  }

  // Define our Audio elements map
  const audioTracks = {
    tavern: tavernMusic,
    bg: bgMusic,
    boss: bossMusic,
    banker: bankerMusic
  };

  // Crossfade step: Gradually shift actual volumes toward their target volumes
  const fadeSpeed = 0.012; // approx 1.2 seconds transition
  
  Object.keys(audioTracks).forEach(trackKey => {
    const audio = audioTracks[trackKey];
    if (!audio) return;

    const targetVolume = (trackKey === activeMusicTrack) ? maxVolumes[trackKey] : 0.0;
    
    // Gradual volume shift
    if (currentVolumes[trackKey] < targetVolume) {
      currentVolumes[trackKey] = Math.min(targetVolume, currentVolumes[trackKey] + fadeSpeed);
    } else if (currentVolumes[trackKey] > targetVolume) {
      currentVolumes[trackKey] = Math.max(0.0, currentVolumes[trackKey] - fadeSpeed);
    }

    // Set Audio volume property
    audio.volume = currentVolumes[trackKey];

    // Manage play/pause states based on volume to save browser CPU resources
    if (currentVolumes[trackKey] > 0.0) {
      if (audio.paused) {
        audio.play().catch(err => {
          // Blocked by autoplay initially (this is normal until first click!)
        });
      }
    } else {
      if (!audio.paused) {
        audio.pause();
        audio.currentTime = 0; // reset track position
      }
    }
  });
}


// ==========================================================================
// 7. THE INTERACTIVE STASH TAB COMPONENT
// ==========================================================================

function updateStashTabUI() {
  const grid = document.getElementById("stashGrid");
  const summaryBox = document.getElementById("stashSummary");
  
  if (!grid || !summaryBox) return;
  
  grid.innerHTML = "";
  
  // 1. Determine active counts map based on tab state
  let activeCounts = {};
  let stashLabelText = "WORTH: 0c";
  let totalNetWorth = 0;
  
  const currencyKeys = Object.keys(CURRENCY_CONFIG);
  
  if (activeStashView === "run") {
    activeCounts = { ...playerStash };
    currencyKeys.forEach(key => {
      totalNetWorth += activeCounts[key] * CURRENCY_CONFIG[key].worth;
    });
    stashLabelText = `RUN WORTH: ${totalNetWorth.toFixed(1)}c`;
    document.getElementById("gameWorthText").textContent = `${totalNetWorth.toFixed(1)}c`;
  } 
  else if (activeStashView === "lifetime") {
    activeCounts = { ...lifetimeStash };
    currencyKeys.forEach(key => {
      totalNetWorth += activeCounts[key] * CURRENCY_CONFIG[key].worth;
    });
    stashLabelText = `LIFETIME LOOTING: ${totalNetWorth.toFixed(1)}c`;
  } 
  else {
    // Guild Vault - greedy decomposition of globalOverallGuildChaos (fixes 10x double-counting!)
    let rem = Math.max(0, globalOverallGuildChaos);
    const orderedKeys = ["mirror", "divine", "exalted", "annulment", "vaal", "chaos", "regal", "alchemy", "transmute", "augmentation", "scroll"];
    activeCounts = {};
    orderedKeys.forEach(k => {
      const w = CURRENCY_CONFIG[k].worth;
      const qty = Math.floor(rem / w);
      activeCounts[k] = qty;
      rem -= qty * w;
    });
    totalNetWorth = globalOverallGuildChaos;
    stashLabelText = `GUILD VAULT: ${totalNetWorth.toFixed(1)}c`;
  }
  
  document.getElementById("stashNetWorth").textContent = stashLabelText;
  
  // Dedicated PoE-style slot coordinate mapping for our 11 currencies (row, col in 12x12 grid)
  // Each printed gold box is represented by a 2x2 span centered symmetrically in the 12x12 grid.
  const CURRENCY_SLOTS = {
    // Top Row (5 boxes)
    scroll: { row: 3, col: 2, rSpan: 2, cSpan: 2 },
    transmute: { row: 3, col: 4, rSpan: 2, cSpan: 2 },
    augmentation: { row: 3, col: 6, rSpan: 2, cSpan: 2 },
    alchemy: { row: 3, col: 8, rSpan: 2, cSpan: 2 },
    regal: { row: 3, col: 10, rSpan: 2, cSpan: 2 },

    // Middle Row (5 boxes)
    chaos: { row: 7, col: 2, rSpan: 2, cSpan: 2 },
    vaal: { row: 7, col: 4, rSpan: 2, cSpan: 2 },
    annulment: { row: 7, col: 6, rSpan: 2, cSpan: 2 },
    exalted: { row: 7, col: 8, rSpan: 2, cSpan: 2 },
    divine: { row: 7, col: 10, rSpan: 2, cSpan: 2 },

    // Bottom Row (1 centered box)
    mirror: { row: 10, col: 6, rSpan: 2, cSpan: 2 }
  };

  // 2. Render all 11 active currency slots placed explicitly on 2x2 grid areas
  Object.keys(CURRENCY_SLOTS).forEach(keyForThisSlot => {
    const slotConf = CURRENCY_SLOTS[keyForThisSlot];
    const qty = activeCounts[keyForThisSlot] || 0;
    const conf = CURRENCY_CONFIG[keyForThisSlot];
    const img = CurrencyImages[keyForThisSlot];

    const cell = document.createElement("div");
    cell.className = "stash-grid-cell active-slot";
    cell.title = `${conf.name} ${qty > 0 ? `(Qty: ${qty})` : '(Empty Slot)'}`;
    
    // Explicit 2x2 placement in CSS Grid (using 1-based index)
    cell.style.gridColumn = `${slotConf.col} / span ${slotConf.cSpan}`;
    cell.style.gridRow = `${slotConf.row} / span ${slotConf.rSpan}`;

    // Create currency image element (active or ghosted)
    const iconImg = document.createElement("img");
    if (img && img.complete && img.naturalWidth > 0) {
      iconImg.src = img.src;
    } else {
      let fallbackFile = `item_${keyForThisSlot}.png`;
      if (keyForThisSlot === "alchemy") fallbackFile = "orb_alchemy.png";
      else if (keyForThisSlot === "transmute") fallbackFile = "item_transmutation.png";
      iconImg.src = `assets/images/currency/${fallbackFile}`;
    }
    iconImg.alt = conf.name;

    // Fine-tune asymmetrical icon alignment inside the slot frame grid windows
    if (keyForThisSlot === "chaos" || keyForThisSlot === "vaal" || keyForThisSlot === "annulment") {
      iconImg.style.marginTop = "-4px";
      iconImg.style.marginLeft = "3px";
    } else if (keyForThisSlot === "exalted" || keyForThisSlot === "divine") {
      iconImg.style.marginTop = "-4px";
    } else if (keyForThisSlot === "mirror") {
      iconImg.style.marginTop = "3px";
    }

    if (qty > 0) {
      iconImg.className = "stash-image-icon";
      cell.appendChild(iconImg);

      // Render quantity label
      const qtyLabel = document.createElement("span");
      qtyLabel.className = "stash-count";
      qtyLabel.textContent = formatStashQty(qty);
      cell.appendChild(qtyLabel);
    } else {
      // GHOSTED VERSION of the currency
      iconImg.className = "stash-image-icon ghosted-icon";
      cell.appendChild(iconImg);
    }

    grid.appendChild(cell);
  });
  
  // 3. Text Summary panel items
  summaryBox.innerHTML = "";
  currencyKeys.forEach(key => {
    const qty = activeCounts[key] || 0;
    if (qty > 0) {
      const conf = CURRENCY_CONFIG[key];
      const item = document.createElement("span");
      item.className = "summary-item";
      
      const img = CurrencyImages[key];
      if (img && img.complete && img.naturalWidth > 0) {
        item.innerHTML = `<img src="${img.src}" style="width: 22px; height: 22px; object-fit: contain; margin-right: 6px;" alt="${conf.name}"> <span class="summary-qty">${formatStashQty(qty)}x</span> <span class="summary-name">${conf.name}</span>`;
      } else {
        item.innerHTML = `<span style="font-size: 1.25rem; margin-right: 6px;">${conf.char}</span> <span class="summary-qty">${formatStashQty(qty)}x</span> <span class="summary-name">${conf.name}</span>`;
      }
      summaryBox.appendChild(item);
    }
  });
  
  if (summaryBox.children.length === 0) {
    summaryBox.innerHTML = "<span class='text-gold-faded'>Stash is currently empty. Go kill some mobs!</span>";
  }
}

// Calculate total score worth in Chaos
function calculateNetWorthScore() {
  let score = 0;
  Object.keys(CURRENCY_CONFIG).forEach(key => {
    score += playerStash[key] * CURRENCY_CONFIG[key].worth;
  });
  return Math.floor(score * 10); // multiplied for solid integer scoring
}


// ==========================================================================
// 8. SERVERLESS LEADERBOARD MODULE (dreamlo integration)
// ==========================================================================

let currentLeaderboardTab = "topRuns"; // "topRuns", "totalGrind", "shadowRuns", "guildHonors"
let leaderboardEntriesRaw = [];       // Cache raw records to prevent repeat API calls
let cachedProfilesMap = {};
let guildBankerUnlocked = false;       // Set globally base on collective tax reserves
let globalGuildTaxChaos = 0;

// Default premium local mock entries as offline fallback (Empty for V3.2 Hard Reset)
const defaultMockEntries = [];

// Read cached leaderboards or initialize with defaults
function getLeaderboardCache() {
  try {
    const cached = localStorage.getItem("poe_guild_leaderboard_cache");
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.error("Failed to read leaderboard cache:", e);
  }
  
  try {
    localStorage.setItem("poe_guild_leaderboard_cache", JSON.stringify(defaultMockEntries));
  } catch (e) {
    console.error("Failed to save default mock leaderboard:", e);
  }
  return defaultMockEntries;
}

async function loadDreamloLeaderboard() {
  const tbody = document.getElementById("leaderboardBody");
  if (!tbody) return;
  
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000); // 4 seconds timeout
  
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/poe2_guild_vault?select=*`, {
      headers: {
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": `Bearer ${SUPABASE_ANON_KEY}`
      },
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    
    if (!response.ok) throw new Error("Supabase returned status: " + response.status);
    
    const rows = await response.json();
    tbody.innerHTML = "";
    
    if (rows && Array.isArray(rows)) {
      if (window.GuildCore && GuildCore.profiles) {
        cachedProfilesMap = await GuildCore.profiles.loadAllProfiles(rows).catch(() => ({}));
      }

      // Filter strictly to leaderboard run & CREG_DEDUCTION rows (exclude __*__, ITEM_*, PROFILE_*)
      const entries = rows
        .filter(r => r && r.name && !r.name.startsWith("ITEM_") && !r.name.startsWith("__") && !r.name.startsWith("PROFILE_") && r.data)
        .map(r => ({
          name: r.data.name || r.name,
          score: (r.data.score !== undefined ? r.data.score : 0).toString(),
          seconds: r.data.seconds || "Witch",
          ascendancy: r.data.ascendancy || "",
          wave: r.data.wave || 1,
          weaponName: r.data.weaponName || "",
          waystoneTier: r.data.waystoneTier || 1,
          bossesSlain: r.data.bossesSlain || 0
        }));
      
      leaderboardEntriesRaw = entries;
      
      // Cache entries locally in localStorage
      try {
        localStorage.setItem("poe_guild_leaderboard_cache", JSON.stringify(entries));
      } catch (e) {
        console.error("Failed to update local leaderboard cache:", e);
      }
      
      // Process database records
      renderActiveLeaderboard();
      calculateCollectiveGuildTax();
      
    } else {
      tbody.innerHTML = "<tr><td colspan='4' class='center-text text-gold-faded'>NO SCORES RECORDED. BE THE FIRST!</td></tr>";
      updateGuildTaxReservesDisplay(0);
    }
  } catch (err) {
    clearTimeout(timeoutId);
    console.warn("Dreamlo online fetch failed or timed out. Falling back to local cache/mock data.", err);
    
    // Load fallback data from local storage
    const cachedEntries = getLeaderboardCache();
    leaderboardEntriesRaw = cachedEntries;
    
    tbody.innerHTML = "";
    renderActiveLeaderboard();
    calculateCollectiveGuildTax();
    
    // Append a subtle indicator that we're showing offline data
    const statusLabel = document.getElementById("guildGrindStatus");
    if (statusLabel && !statusLabel.textContent.includes("(OFFLINE)")) {
      statusLabel.textContent += " (OFFLINE)";
    }
  }
}

// Calculate collective guild wealth tax in real-time from ALL scores
function calculateCollectiveGuildTax() {
  let overallGuildScore = 0;
  let totalDeductionsScore = 0;
  
  leaderboardEntriesRaw.forEach(entry => {
    const score = parseInt(entry.score, 10);
    const rawName = entry.name;
    const name = rawName.includes("-") ? rawName.split("-")[0] : rawName;
    
    // Separate valid player runs from CREG_DEDUCTION entries (so guildmate "Creg" is NEVER banned!)
    if (name.toUpperCase().startsWith("CREG_DEDUCTION") || score < 0) {
      totalDeductionsScore += Math.abs(score);
    } else {
      overallGuildScore += score;
    }
  });
  
  // Convert scores back into Chaos: score = chaos * 10
  const overallGuildChaos = overallGuildScore / 10;
  const deductionsChaos = totalDeductionsScore / 10;
  
  // Set global for derived calculations in Guild Tab
  globalOverallGuildChaos = overallGuildChaos;
  updateStashTabUI();
  
  // Guild Tax is exactly 15% of player runs, minus exact banker deductions taken live!
  const reservesChaos = 1500 + (overallGuildChaos * 0.15) - deductionsChaos;
  
  // Update reserves progress bar (gold)
  updateGuildTaxReservesDisplay(reservesChaos);
  
  // Update cumulative grind goal progress bar (purple)
  updateGuildGrindTotalDisplay(overallGuildChaos);
}

function updateGuildTaxReservesDisplay(taxChaos) {
  // Convert Chaos to Exalted Orbs (at 15c = 1 Exalt)
  const taxExalted = taxChaos / 15;
  const progressPct = Math.min(100, (taxExalted / 100) * 100);
  
  const bar = document.getElementById("guildReservesBar");
  const text = document.getElementById("guildReservesText");
  const status = document.getElementById("guildReservesStatus");
  
  if (bar) bar.style.width = `${progressPct}%`;
  if (text) text.textContent = `${taxExalted.toFixed(1)} / 100.0 EX`;
  
  if (status) {
    if (taxExalted >= 100.0) {
      guildBankerUnlocked = true;
      status.textContent = "🔓 GUILD BANKER ACTIVE! (10% WAVE CHANCE)";
      status.className = "reserves-status-subtext text-gold";
    } else {
      guildBankerUnlocked = false;
      status.textContent = `🔒 GUILD BANKER LOCKED (NEED ${(100.0 - taxExalted).toFixed(1)} EX)`;
      status.className = "reserves-status-subtext text-gold-faded";
    }
  }
}

function updateGuildGrindTotalDisplay(grindChaos) {
  const text = document.getElementById("guildGrindTotalText");
  const bar = document.getElementById("guildGrindBar");
  const status = document.getElementById("guildGrindStatus");
  
  if (text) {
    text.textContent = `${grindChaos.toFixed(1)} Chaos`;
  }
  
  const targetGoal = 10000.0; // 10k Chaos guild goal
  const progressPct = Math.min(100, (grindChaos / targetGoal) * 100);
  
  if (bar) {
    bar.style.width = `${progressPct}%`;
  }
  
  if (status) {
    status.textContent = `GUILD GOAL: ${targetGoal.toLocaleString()}c (${progressPct.toFixed(1)}% hit)`;
  }
}

// Submit negative score to Supabase representing loot deducted from reserves
async function submitBankerDeduction(chaosValue) {
  const deductedScore = -Math.floor(chaosValue * 10);
  const dbName = `CREG_DEDUCTION-${Date.now()}`;
  
  console.log(`Submitting banker deduction of ${chaosValue}c (score: ${deductedScore}) to database...`);
  
  // Reset local variable immediately to prevent double submissions
  bankerDeductedChaosThisRun = 0;
  
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3000); // 3 seconds timeout
  
  try {
    const payload = {
      p_name: dbName,
      p_data: {
        name: dbName,
        score: deductedScore,
        seconds: "Banker"
      },
      p_write_key: GUILD_WRITE_KEY
    };
    
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/sync_vault_item`, {
      method: "POST",
      headers: {
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    
    if (!response.ok) throw new Error("Database returned error status: " + response.status);
    console.log("Banker deduction submitted successfully!");
    
    // Add locally to raw entries immediately
    const newEntry = { name: dbName, score: deductedScore.toString(), seconds: "Banker" };
    leaderboardEntriesRaw.push(newEntry);
    try {
      localStorage.setItem("poe_guild_leaderboard_cache", JSON.stringify(leaderboardEntriesRaw));
    } catch (e) {
      console.error(e);
    }
    
    // Reload leaderboard and calculate new reserves live!
    loadDreamloLeaderboard();
  } catch (err) {
    clearTimeout(timeoutId);
    console.warn("Failed to submit banker deduction online. Saving locally.", err);
    
    // Offline local storage update
    const dbName = `CREG_DEDUCTION-${Date.now()}`;
    const newEntry = { name: dbName, score: deductedScore.toString(), seconds: "Banker" };
    
    const cachedEntries = getLeaderboardCache();
    cachedEntries.push(newEntry);
    
    try {
      localStorage.setItem("poe_guild_leaderboard_cache", JSON.stringify(cachedEntries));
    } catch (e) {
      console.error(e);
    }
    
    leaderboardEntriesRaw = cachedEntries;
    renderActiveLeaderboard();
    calculateCollectiveGuildTax();
  }
}

// Banker escape portal animation, sound, and dialogue
function triggerBankerEscape(x, y) {
  // Portal blue shockwave ring
  particleEffects.push({
    isSlamRing: true, // Re-use slam ring expanding circle for portal blue ring
    x: x,
    y: y,
    radius: 30,
    age: 0,
    maxAge: 30
  });
  
  // Escape speech bubble text particle
  particleEffects.push({
    x: x,
    y: y - 20,
    text: "💬 Creg has logged out to save his pixels!",
    color: "#f87171", // light red bubble text
    age: 0,
    maxAge: 120
  });
  
  if (!gameMuted) playRipAudioFallback(); // escape portal warp beep
  
  // Submit negative score representing looted goods
  if (bankerDeductedChaosThisRun > 0) {
    submitBankerDeduction(bankerDeductedChaosThisRun);
  }
  
  // Sync music back
  setTimeout(() => {
    syncGameMusic();
  }, 100);
}

function renderActiveLeaderboard() {
  const tbody = document.getElementById("leaderboardBody");
  const thead = document.getElementById("leaderboardHead");
  const tableWrap = document.getElementById("leaderboardTableWrap");
  const honorsGrid = document.getElementById("guildHonorsGrid");
  if (!tbody) return;

  if (currentLeaderboardTab === "guildHonors") {
    if (tableWrap) tableWrap.classList.add("hidden");
    if (honorsGrid) {
      honorsGrid.classList.remove("hidden");
      const exiles = window.GuildCore ? GuildCore.auth.getExilesList() : [];
      honorsGrid.innerHTML = exiles.map(exileName => {
        const h = exileName.toLowerCase();
        const prof = cachedProfilesMap[h] || (window.GuildCore ? GuildCore.profiles.getCachedProfile(h) : null);
        const eqWpn = (prof && window.GuildCore) ? GuildCore.armory.getEquippedWeapon(prof) : null;
        const faction = (prof && window.GuildCore && GuildCore.FACTIONS[prof.faction]) ? GuildCore.FACTIONS[prof.faction] : { badge: "🛡️ EZOMYTE", color: "#fbbf24" };
        const stats = prof?.arcadeStats || {};
        const achCount = Array.isArray(prof?.achievements) ? prof.achievements.length : 0;
        return `
          <div class="honor-card">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <a href="room.html?user=${encodeURIComponent(h)}">👑 ${escapeHtml(exileName)}</a>
              <span style="font-size:0.65rem;color:${faction.color};font-weight:bold;">${faction.badge}</span>
            </div>
            <div style="font-size:0.72rem;color:#cbd5e1;">Total Grind: <strong class="text-gold">${Number(stats.totalGrindChaos || 0).toFixed(1)}c</strong> • Best Wave: <strong>${stats.highestWave || 1}</strong></div>
            <div style="font-size:0.7rem;color:#e9d5ff;">⚔️ ${escapeHtml(eqWpn ? eqWpn.name : "Starter Gear")}</div>
            <div style="font-size:0.68rem;color:#94a3b8;">Bosses: ${stats.bossesSlain || 0} • Honors: ${achCount}/8</div>
          </div>
        `;
      }).join("");
    }
    return;
  }

  if (tableWrap) tableWrap.classList.remove("hidden");
  if (honorsGrid) honorsGrid.classList.add("hidden");
  tbody.innerHTML = "";

  if (leaderboardEntriesRaw.length === 0) {
    tbody.innerHTML = "<tr><td colspan='6' class='center-text text-gold-faded'>NO SCORES RECORDED YET. BE THE FIRST EXILE!</td></tr>";
    return;
  }

  const filteredEntries = leaderboardEntriesRaw.filter(entry => {
    const rawName = entry.name || "";
    const name = rawName.includes("-") ? rawName.split("-")[0] : rawName;
    const score = parseInt(entry.score, 10);
    return !name.toUpperCase().startsWith("CREG_DEDUCTION") && score > 0;
  });

  if (currentLeaderboardTab === "topRuns" || currentLeaderboardTab === "shadowRuns") {
    if (thead) {
      thead.innerHTML = `<tr><th>RANK</th><th>EXILE</th><th>CLASS</th><th>WEAPON / TIER</th><th>WAVE</th><th>NET WORTH</th></tr>`;
    }
    let parsedRuns = filteredEntries.map(entry => {
      const rawName = entry.name || "Exile";
      const name = rawName.includes("-") ? rawName.split("-")[0] : rawName;
      const score = parseInt(entry.score, 10);
      const classType = entry.seconds || "Witch";
      const asc = entry.ascendancy ? ` (${entry.ascendancy})` : "";
      return {
        name,
        classLabel: `${classType}${asc}`,
        baseClass: classType,
        weapon: entry.weaponName || "Standard",
        tier: entry.waystoneTier || 1,
        wave: entry.wave || 1,
        score
      };
    });

    if (currentLeaderboardTab === "shadowRuns") {
      parsedRuns = parsedRuns.filter(r => r.baseClass.toLowerCase().includes("shadow"));
    }

    parsedRuns.sort((a, b) => b.score - a.score);
    if (parsedRuns.length === 0) {
      tbody.innerHTML = "<tr><td colspan='6' class='center-text text-gold-faded'>NO RUNS IN THIS CATEGORY YET!</td></tr>";
      return;
    }

    parsedRuns.slice(0, 12).forEach((run, idx) => {
      const tr = document.createElement("tr");
      const worthInChaos = (run.score / 10).toFixed(1);
      tr.innerHTML = `
        <td>#${idx + 1}</td>
        <td><a href="room.html?user=${encodeURIComponent(run.name.toLowerCase())}" style="color:#fde68a;text-decoration:none;font-weight:bold;">${escapeHtml(run.name)}</a></td>
        <td>${escapeHtml(run.classLabel)}</td>
        <td style="font-size:0.75rem;color:#cbd5e1;">${escapeHtml(run.weapon)} • T${run.tier}</td>
        <td>W${run.wave}</td>
        <td class="text-gold">${worthInChaos}c</td>
      `;
      tbody.appendChild(tr);
    });
  } else {
    if (thead) {
      thead.innerHTML = `<tr><th>RANK</th><th>EXILE</th><th>MAIN CLASS</th><th>RUNS</th><th>BEST WAVE</th><th>TOTAL GRIND</th></tr>`;
    }
    const cumulativeMap = {};
    filteredEntries.forEach(entry => {
      const rawName = entry.name || "Exile";
      const name = rawName.includes("-") ? rawName.split("-")[0] : rawName;
      const score = parseInt(entry.score, 10);
      const classType = entry.seconds || "Witch";
      if (!cumulativeMap[name]) {
        cumulativeMap[name] = { name, class: classType, score: 0, runs: 0, bestWave: 1 };
      }
      cumulativeMap[name].score += score;
      cumulativeMap[name].runs += 1;
      cumulativeMap[name].bestWave = Math.max(cumulativeMap[name].bestWave, entry.wave || 1);
    });

    const parsedGrinds = Object.values(cumulativeMap);
    parsedGrinds.sort((a, b) => b.score - a.score);
    parsedGrinds.slice(0, 12).forEach((grind, idx) => {
      const tr = document.createElement("tr");
      const worthInChaos = (grind.score / 10).toFixed(1);
      tr.innerHTML = `
        <td>#${idx + 1}</td>
        <td><a href="room.html?user=${encodeURIComponent(grind.name.toLowerCase())}" style="color:#fde68a;text-decoration:none;font-weight:bold;">${escapeHtml(grind.name)}</a></td>
        <td>${escapeHtml(grind.class)}</td>
        <td>${grind.runs}</td>
        <td>W${grind.bestWave}</td>
        <td class="text-gold">${worthInChaos}c</td>
      `;
      tbody.appendChild(tr);
    });
  }
}

async function submitScoreToLeaderboard() {
  if (gameScoreSubmitted) return;
  
  const nameInput = document.getElementById("playerNameInput");
  const submitBtn = document.getElementById("btnSubmitScore");
  const statusMsg = document.getElementById("submitStatusMsg");
  
  if (!nameInput || !submitBtn || !statusMsg) return;
  
  const rawName = nameInput.value.trim();
  const cleanName = rawName.replace(/[^a-zA-Z0-9]/g, "");
  
  if (!cleanName || cleanName.length < 2) {
    statusMsg.textContent = "❌ Name must be at least 2 alphanumeric chars!";
    statusMsg.className = "status-msg error-text";
    return;
  }
  
  submitBtn.disabled = true;
  nameInput.disabled = true;
  gameScoreSubmitted = true;
  
  const localP = getLocalPlayer();
  const score = calculateNetWorthScore();
  const playerClass = localP.class;
  const eqWeapon = window.GLG_ARMORY_BRIDGE ? window.GLG_ARMORY_BRIDGE.getEquippedWeapon() : null;
  const weaponName = eqWeapon ? eqWeapon.name : "Starter";
  const dbName = `${cleanName}-${Date.now()}`;
  const runData = {
    name: dbName,
    score: score,
    seconds: coopMode ? `${playerClass} [2P]` : playerClass,
    ascendancy: localP.ascendancy || "",
    wave: Math.max(1, wave - 1),
    weaponName,
    waystoneTier: selectedWaystoneTier,
    bossesSlain: runStats.bossesSlain || 0,
    kills: runStats.kills || 0,
    coop: Boolean(coopMode),
    partner: coopPartnerHandle || ""
  };
  
  statusMsg.textContent = "🛡️ RECORDING YOUR LOOT TO GUILD HALL...";
  statusMsg.className = "status-msg success-text";
  
  let timeoutId = null;
  try {
    const payload = {
      p_name: dbName,
      p_data: runData,
      p_write_key: GUILD_WRITE_KEY
    };
    
    const controller = new AbortController();
    timeoutId = setTimeout(() => controller.abort(), 3500);
    
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/sync_vault_item`, {
      method: "POST",
      headers: {
        "apikey": SUPABASE_ANON_KEY,
        "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    if (timeoutId) clearTimeout(timeoutId);
    
    if (!response.ok) throw new Error("Submitting score returned status: " + response.status);
    
    statusMsg.textContent = "🏆 SCORES & PROFILE HONORS UPLOADED!";
    statusMsg.className = "status-msg success-text";
    
    const newEntry = { ...runData, score: score.toString() };
    leaderboardEntriesRaw.push(newEntry);
    try {
      localStorage.setItem("poe_guild_leaderboard_cache", JSON.stringify(leaderboardEntriesRaw));
    } catch (e) {}

    if (window.GLG_ARMORY_BRIDGE) {
      await window.GLG_ARMORY_BRIDGE.recordCompletedRun({
        chaosWorth: score / 10,
        baseClass: playerClass,
        classLabel: player.ascendancy ? `${playerClass} (${player.ascendancy})` : playerClass,
        weaponName,
        waystoneTier: selectedWaystoneTier,
        wave: Math.max(1, wave - 1),
        bossesSlain: runStats.bossesSlain,
        cregsRobbed: runStats.cregsRobbed,
        kills: runStats.kills,
        maxAleStacks: runStats.maxAleStacks,
        lifetimeStash: { ...lifetimeStash }
      });
    }
    
    loadDreamloLeaderboard();
    if (typeof window.triggerClickExplosion === "function") window.triggerClickExplosion();
    
  } catch (err) {
    if (timeoutId) clearTimeout(timeoutId);
    console.warn("Online score submission failed/timed out. Saving to local cache.", err);
    
    const newEntry = { ...runData, score: score.toString() };
    const cachedEntries = getLeaderboardCache();
    cachedEntries.push(newEntry);
    try {
      localStorage.setItem("poe_guild_leaderboard_cache", JSON.stringify(cachedEntries));
    } catch (e) {}
    
    leaderboardEntriesRaw = cachedEntries;
    statusMsg.textContent = "🏆 OFFLINE HYPE: LOOT RECORDED LOCALLY!";
    statusMsg.className = "status-msg success-text";
    renderActiveLeaderboard();
    calculateCollectiveGuildTax();
    if (typeof window.triggerClickExplosion === "function") window.triggerClickExplosion();
  }
}

function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}


// ==========================================================================
// 9. CORE CANVAS GAME LOOP & PHYSICS ENGINE
// ==========================================================================

let cameraShake = { x: 0, y: 0, duration: 0 };

function triggerCameraShake(duration = 18, intensity = 8) {
  cameraShake.duration = duration;
  cameraShake.intensity = intensity;
}

function handleInput() {
  // Poll desktop / browser HTML5 gamepads
  const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
  let gp = null;
  for (let i = 0; i < gamepads.length; i++) {
    if (gamepads[i]) {
      gp = gamepads[i];
      break;
    }
  }

  if (gp) {
    const justPressed = (btnIndex) => {
      const isPressed = gp.buttons[btnIndex] ? gp.buttons[btnIndex].pressed : false;
      const wasPressed = prevGamepadButtons[btnIndex] || false;
      return isPressed && !wasPressed;
    };

    // Global Pause button check: Start button (button 9)
    if (justPressed(9)) {
      if (currentGameState === GameState.PLAY) {
        toggleGamePause();
      }
    }

    // Lobby Selection: select character
    if (currentGameState === GameState.SELECT) {
      if (justPressed(14)) { // D-pad Left
        setRangerClass();
      }
      if (justPressed(15)) { // D-pad Right
        setWitchClass();
      }
      if (justPressed(0) || justPressed(9)) { // A button or Start to play
        resetGame();
      }
    }

    // Gameplay active actions
    if (currentGameState === GameState.PLAY && !gamePaused) {
      // A button (button 0): Dodge Roll
      if (justPressed(0)) {
        triggerPlayerDodgeRoll();
      }
      // X button (button 2): Special Attack (Spreadshot)
      if (justPressed(2)) {
        triggerPlayerSpreadshot();
      }
    }

    // Store button states for next tick
    for (let i = 0; i < gp.buttons.length; i++) {
      prevGamepadButtons[i] = gp.buttons[i].pressed;
    }
  } else {
    prevGamepadButtons = {};
  }

  // Early return if not active playing or frozen
  if (currentGameState !== GameState.PLAY || player.frozen) {
    player.vx = 0;
    player.vy = 0;
    return;
  }

  let moveX = 0;
  let moveY = 0;

  // Gamepad analog stick & D-pad movement vector
  let gpMoveX = 0;
  let gpMoveY = 0;
  if (gp && !gamePaused) {
    const deadzone = 0.15;
    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;
    if (Math.abs(ax) > deadzone) gpMoveX = ax;
    if (Math.abs(ay) > deadzone) gpMoveY = ay;

    // D-pad movement overrides
    if (gp.buttons[12] && gp.buttons[12].pressed) gpMoveY = -1; // D-pad Up
    if (gp.buttons[13] && gp.buttons[13].pressed) gpMoveY = 1;  // D-pad Down
    if (gp.buttons[14] && gp.buttons[14].pressed) gpMoveX = -1; // D-pad Left
    if (gp.buttons[15] && gp.buttons[15].pressed) gpMoveX = 1;  // D-pad Right
  }

  if (gp && !gamePaused && (Math.abs(gpMoveX) > 0 || Math.abs(gpMoveY) > 0)) {
    moveX = gpMoveX;
    moveY = gpMoveY;
  } else if (typeof joystickActive !== "undefined" && joystickActive) {
    moveX = joystickMoveX;
    moveY = joystickMoveY;
  } else {
    if (keys.w || keys.ArrowUp) { moveY = -1; lastPlayerDirectionRow = 1; }
    if (keys.s || keys.ArrowDown) { moveY = 1; lastPlayerDirectionRow = 0; }
    if (keys.a || keys.ArrowLeft) { moveX = -1; lastPlayerDirectionRow = 2; }
    if (keys.d || keys.ArrowRight) { moveX = 1; lastPlayerDirectionRow = 3; }
  }

  // Normalize movements vector
  const len = Math.sqrt(moveX * moveX + moveY * moveY);
  if (len > 0) {
    const slowMultiplier = 1.0 - ((player.slowStacks || 0) * 0.03);
    player.vx = (moveX / len) * player.speed * slowMultiplier;
    player.vy = (moveY / len) * player.speed * slowMultiplier;
    
    // Auto-update face direction from dominant stick/joystick vector
    if ((gp && !gamePaused && (Math.abs(gpMoveX) > 0 || Math.abs(gpMoveY) > 0)) || (typeof joystickActive !== "undefined" && joystickActive)) {
      if (Math.abs(moveX) > Math.abs(moveY)) {
        lastPlayerDirectionRow = moveX > 0 ? 3 : 2;
      } else {
        lastPlayerDirectionRow = moveY > 0 ? 0 : 1;
      }
    }
  } else {
    player.vx = 0;
    player.vy = 0;
  }
}

function findNearestAliveEnemy(fromX = player.x, fromY = player.y) {
  let closestEnemy = null;
  let closestDist = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.isDead || !e.active) continue;
    const dist = Math.hypot(e.x - fromX, e.y - fromY);
    if (dist < closestDist) {
      closestDist = dist;
      closestEnemy = e;
    }
  }
  return { enemy: closestEnemy, dist: closestDist };
}

function getAimAngle(fromX = player.x, fromY = player.y) {
  if (aimMode === "cursor") {
    return { angle: Math.atan2(mousePos.y - fromY, mousePos.x - fromX), hasTarget: true };
  }
  const { enemy } = findNearestAliveEnemy(fromX, fromY);
  if (enemy) {
    return { angle: Math.atan2(enemy.y - fromY, enemy.x - fromX), hasTarget: true, enemy };
  }
  return { angle: 0, hasTarget: false };
}

function rollDamageWithCrit(baseDmg, forceCrit = false) {
  const isCrit = forceCrit || Math.random() < player.critChance;
  return {
    amount: Math.round((isCrit ? baseDmg * player.critMult : baseDmg) * 10) / 10,
    isCrit
  };
}

// Auto-Attack across all 3 PoE 2 Classes (Shadow, Witch, Ranger)
function executePlayerAutoShooting() {
  const now = Date.now();
  if (now - player.lastShotTime < player.shotCooldown) return;

  const { angle, hasTarget } = getAimAngle(player.x, player.y);
  if (!hasTarget && aimMode !== "cursor") return;

  if (player.class === "Shadow") {
    player.lastShotTime = now;
    const count = 2 + (player.extraProjectiles || 0);
    const speed = 7.4;
    const spread = 0.14;
    const startAng = angle - (spread * (count - 1)) / 2;

    for (let i = 0; i < count; i++) {
      const ang = startAng + i * spread;
      const dmgRoll = rollDamageWithCrit(player.damage);
      projectiles.push(
        new GameProjectile(
          player.x,
          player.y,
          Math.cos(ang) * speed,
          Math.sin(ang) * speed,
          dmgRoll.isCrit ? "#e879f9" : "#34d399",
          dmgRoll.amount,
          false,
          {
            isDagger: true,
            isCrit: dmgRoll.isCrit,
            appliesPoison: true,
            pierceCount: 1 + (player.extraPierce || 0),
            chainCount: player.extraChain || 0
          }
        )
      );
    }

    // Close-quarters Venom Dagger Slash Arc cleave (95px)
    const slashRadius = 95 * player.aoeScale;
    let hitMelee = false;
    enemies.forEach(e => {
      if (e.isDead || !e.active) return;
      if (Math.hypot(e.x - player.x, e.y - player.y) <= slashRadius + e.radius) {
        const dmgRoll = rollDamageWithCrit(player.damage * 0.85);
        applyDamageToEnemy(e, dmgRoll.amount, { isCrit: dmgRoll.isCrit, appliesPoison: true, sourceLabel: "slash" });
        hitMelee = true;
      }
    });
    if (hitMelee) {
      if (window.Engine25D) {
        Engine25D.spawnVfx("dagger_slash", player.x + Math.cos(angle) * 28, player.y + Math.sin(angle) * 28, {
          scale: 2.0 * (player.aoeScale || 1),
          rotation: angle
        });
      } else {
        particleEffects.push({
          isSlashArc: true,
          x: player.x,
          y: player.y,
          angle,
          radius: slashRadius * 0.72,
          color: "#34d399",
          age: 0,
          maxAge: 10
        });
      }
    }
    if (!gameMuted) playLootClickAudio();
  } else if (player.class === "Witch") {
    player.lastShotTime = now;
    const speed = 3.2;
    const count = 3 + (player.extraProjectiles || 0);
    for (let i = 0; i < count; i++) {
      const jitter = (i - (count - 1) / 2) * 0.25;
      const dmgRoll = rollDamageWithCrit(player.damage);
      projectiles.push(
        new GameProjectile(
          player.x,
          player.y,
          Math.cos(angle + jitter) * speed,
          Math.sin(angle + jitter) * speed,
          dmgRoll.isCrit ? "#e879f9" : "#22d3ee",
          dmgRoll.amount,
          true,
          {
            isCrit: dmgRoll.isCrit,
            pierceCount: player.extraPierce || 0,
            chainCount: 1 + (player.extraChain || 0)
          }
        )
      );
    }
    if (!gameMuted) playLootClickAudio();
  } else if (player.class === "Ranger") {
    player.lastShotTime = now;
    const speed = 6.8;
    const count = 3 + (player.extraProjectiles || 0);
    const step = 0.16;
    const startAng = angle - (step * (count - 1)) / 2;

    for (let i = 0; i < count; i++) {
      const ang = startAng + i * step;
      const dmgRoll = rollDamageWithCrit(player.damage);
      projectiles.push(
        new GameProjectile(
          player.x,
          player.y,
          Math.cos(ang) * speed,
          Math.sin(ang) * speed,
          dmgRoll.isCrit ? "#fde047" : "#38bdf8",
          dmgRoll.amount,
          false,
          {
            isCrit: dmgRoll.isCrit,
            appliesPoison: player.ascendancy === "Pathfinder",
            pierceCount: 2 + (player.extraPierce || 0),
            chainCount: player.extraChain || 0
          }
        )
      );
    }
    if (!gameMuted) playLootClickAudio();
  }
}

// Spawner rules
function getEnemyTypesForWave(w) {
  if (w <= 1) return ["ogham_husk"];
  if (w === 2) return ["ogham_husk", "briar_stalker"];
  if (w <= 5) return ["ogham_husk", "briar_stalker", "ghost"];
  if (w === 6) return ["vastiri_raider", "ogham_husk"];
  if (w <= 10) return ["vastiri_raider", "sun_construct", "zealot"];
  // Endless Atlas W11+ mixes Act 1 & Act 2 rosters!
  return ["ogham_husk", "briar_stalker", "vastiri_raider", "sun_construct", "zealot"];
}

function spawnCampaignBossEntity(type) {
  const spawnX = canvas.width / 2;
  const spawnY = Math.max(getPlayfieldMinY(60), 265);
  const boss = new Enemy(spawnX, type === "ape" ? -350 : spawnY, type);
  enemies.push(boss);
  activeBossEntity = boss;
  activeApeBoss = boss;
  return boss;
}

function handleEnemySpawning() {
  const now = Date.now();

  if (activeBossEntity && (!activeBossEntity.active || activeBossEntity.isDead)) {
    activeBossEntity = null;
  }
  if (activeBossEntity || activeApeBoss) {
    lastWaveSpawnTime = now;
    return;
  }

  if (now - lastWaveSpawnTime > 14000) {
    lastWaveSpawnTime = now;

    if (wave <= 5) currentAct = 1;
    else if (wave <= 10) currentAct = 2;
    else currentAct = ((Math.floor((wave - 1) / 5) % 2) === 0) ? 1 : 2;

    const rawCount = baseEnemyCount + Math.floor(wave * 1.35 + Math.pow(wave, 1.25) * 0.55);
    const count = isCoopActive() ? Math.round(rawCount * 1.45) : rawCount;
    const minBorderY = getPlayfieldMinY(24);
    const allowedTypes = getEnemyTypesForWave(wave);

    let elitesSpawned = 0;
    const maxElitesThisWave = (wave >= 3 ? Math.min(3, 1 + Math.floor(wave / 5)) : 0) + (isCoopActive() ? 1 : 0);

    for (let i = 0; i < count; i++) {
      let sx, sy;
      const border = Math.floor(Math.random() * 4);
      if (border === 0) {
        sx = 60 + Math.random() * (canvas.width - 120);
        sy = minBorderY;
      } else if (border === 1) {
        sx = canvas.width + 20;
        sy = minBorderY + Math.random() * (canvas.height - minBorderY - 50);
      } else if (border === 2) {
        sx = 60 + Math.random() * (canvas.width - 120);
        sy = canvas.height + 20;
      } else {
        sx = -20;
        sy = minBorderY + Math.random() * (canvas.height - minBorderY - 50);
      }

      const type = allowedTypes[Math.floor(Math.random() * allowedTypes.length)];
      const makeElite = elitesSpawned < maxElitesThisWave && Math.random() < 0.16;
      if (makeElite) elitesSpawned++;
      enemies.push(new Enemy(sx, sy, type, makeElite));
    }

    // Spawn Conqueror's Faction Shrine every 3 waves
    if (wave >= 3 && wave % 3 === 0 && shrines.length < 2) {
      const factions = ["Karui", "Ezomyte", "Maraketh"];
      const f = factions[Math.floor(Math.random() * factions.length)];
      shrines.push({
        x: 240 + Math.random() * 1120,
        y: Math.max(minBorderY + 40, 260) + Math.random() * 420,
        faction: f,
        radius: 26,
        age: 0
      });
    }

    // Campaign Boss & Mini-Boss progression (Act 1 -> Act 2 -> Endless Atlas)
    if (wave === 3) {
      spawnCampaignBossEntity("miller");
      particleEffects.push({ x: canvas.width / 2, y: 120, text: "MINI-BOSS: THE BLOATED TAX-MILLER!", color: "#ffe07d", age: 0, maxAge: 110 });
    } else if (wave === 5) {
      spawnCampaignBossEntity("geonor");
      particleEffects.push({ x: canvas.width / 2, y: 120, text: "ACT I BOSS: COUNT GEONOR, THE PUTRID WOLF!", color: "#69d4cf", age: 0, maxAge: 120 });
      playCampaignCutscene("act1_boss_geonor");
    } else if (wave === 8) {
      spawnCampaignBossEntity("rathbreaker");
      particleEffects.push({ x: canvas.width / 2, y: 120, text: "MINI-BOSS: HYENA-LORD RATHBREAKER!", color: "#f78c59", age: 0, maxAge: 110 });
    } else if (wave === 10) {
      spawnCampaignBossEntity("jamanra");
      const pylonHp = Math.round((220 + selectedWaystoneTier * 70) * (isCoopActive() ? 1.6 : 1.0));
      lightningPylons = [
        { x: 460, y: 340, hp: pylonHp, maxHp: pylonHp, radius: 28 },
        { x: 1140, y: 340, hp: pylonHp, maxHp: pylonHp, radius: 28 }
      ];
      particleEffects.push({ x: canvas.width / 2, y: 120, text: "ACT II BOSS: JAMANRA! SHATTER THE LIGHTNING PYLONS!", color: "#ffe07d", age: 0, maxAge: 130 });
      playCampaignCutscene("act2_boss_jamanra");
    } else if (wave >= 15 && wave % 5 === 0) {
      const cycle = (Math.floor((wave - 15) / 5)) % 3;
      const bossType = cycle === 0 ? "ape" : cycle === 1 ? "geonor" : "jamanra";
      spawnCampaignBossEntity(bossType);
      particleEffects.push({
        x: canvas.width / 2,
        y: 120,
        text: `ENDLESS PINNACLE BOSS WAVE ${wave}!`,
        color: "#dc2626",
        age: 0,
        maxAge: 100
      });
    }

    // Spawn Guild Banker Creg!
    const hasBanker = enemies.some(e => e.type === "banker");
    if (guildBankerUnlocked && !hasBanker && Math.random() < 0.14 && wave >= 2) {
      const border = Math.floor(Math.random() * 4);
      let sx = border === 1 ? canvas.width + 20 : border === 3 ? -20 : Math.random() * canvas.width;
      let sy = border === 0 ? minBorderY : border === 2 ? canvas.height + 20 : (minBorderY + Math.random() * (canvas.height - minBorderY - 50));
      enemies.push(new Enemy(sx, sy, "banker"));
      particleEffects.push({
        x: canvas.width / 2,
        y: 100,
        text: "CREG THE GUILD BANKER HAS SPAWNED! CHASE HIM!",
        color: "#fbbf24",
        age: 0,
        maxAge: 130
      });
      bankerDeductedChaosThisRun = 0;
      setTimeout(() => syncGameMusic(), 50);
    }

    wave++;
    const waveEl = document.getElementById("gameWaveText");
    if (waveEl) waveEl.textContent = wave - 1;
    syncBossHudBanner();
  }
}

function detonateShadowTrap(trap) {
  const radius = (trap.radius || 85) * player.aoeScale;
  const dmgRoll = rollDamageWithCrit(player.damage * (trap.dmgMult || 2.1), trap.forceCrit);
  particleEffects.push({
    isSlamRing: true,
    x: trap.x,
    y: trap.y,
    radius,
    color: trap.color || "rgba(192, 132, 252, 0.85)",
    age: 0,
    maxAge: 18,
    hasHitPlayer: true
  });
  enemies.forEach(e => {
    if (!e.active || e.isDead) return;
    if (Math.hypot(e.x - trap.x, e.y - trap.y) <= radius + e.radius) {
      applyDamageToEnemy(e, dmgRoll.amount, { isCrit: dmgRoll.isCrit, appliesPoison: true });
    }
  });
  if (!gameMuted) playChaosAudioFallback();
}

function applyDamageToEnemy(e, rawAmount, opts = {}) {
  if (!e || !e.active || e.isDead) return;
  let dmg = rawAmount;
  if (e.despairTimer > 0) dmg *= 1.25;
  if (e.type === "jamanra" && lightningPylons.length > 0) dmg *= 0.55;
  if (opts.appliesDespair) e.despairTimer = 4.0;
  dmg = Math.round(dmg * 10) / 10;

  if (opts.isCrit && window.Engine25D) {
    Engine25D.spawnVfx("hit_spark", e.x, e.y - 16, { scale: 1.35 });
    hitStopTimer = Math.max(hitStopTimer, 0.022);
  }

  if (e.type === "ape") {
    if (e.isEnrageCasting) return;
    if (!e.enraged) {
      const threshold = e.maxHp / 3;
      if (e.hp - dmg < threshold) {
        e.hp = threshold;
        e.isEnrageCasting = true;
        e.enrageTimer = 90;
        e.vx = 0;
        e.vy = 0;
        particleEffects.push({ x: e.x, y: e.y - 45, text: "🚨 BOSS ENRAGING! SHIELD UP!", color: "#dc2626", age: 0, maxAge: 90 });
        if (!gameMuted) try { playSynthRoarSound(); } catch (_) {}
        return;
      }
    }
  }

  e.hp -= dmg;
  e.lastHitTime = Date.now();
  if (e.isBoss && e.aggro) {
    const ownerId = opts.ownerId || "p1";
    e.aggro[ownerId] = (e.aggro[ownerId] || 0) + dmg;
    if (e.lastDamageTimeBy) e.lastDamageTimeBy[ownerId] = Date.now();
  }

  if (opts.appliesPoison) {
    const pMult = 1 + (player.poisonBonusPct || 0) / 100;
    e.poisonDmg = Math.max(e.poisonDmg, player.damage * 0.45 * pMult);
    e.poisonTimer = 2.5;
  }

  if (e.type === "banker") {
    const roll = Math.random();
    let dropKey = "scroll";
    if (roll < 0.005) dropKey = "mirror";
    else if (roll < 0.015) dropKey = "divine";
    else if (roll < 0.055) dropKey = "exalted";
    else if (roll < 0.095) dropKey = "annulment";
    else if (roll < 0.175) dropKey = "vaal";
    else if (roll < 0.425) dropKey = "chaos";
    else if (roll < 0.575) dropKey = "regal";
    else if (roll < 0.725) dropKey = "alchemy";
    else if (roll < 0.825) dropKey = "transmute";
    else if (roll < 0.925) dropKey = "augmentation";
    bankerDeductedChaosThisRun += CURRENCY_CONFIG[dropKey].worth;
    groundLoot.push(new GroundLoot(e.x + (Math.random() * 20 - 10), e.y + (Math.random() * 20 - 10), dropKey));
  }

  particleEffects.push({
    x: e.x + (Math.random() * 12 - 6),
    y: e.y - 8,
    text: opts.isCrit ? `💥${dmg}` : `${dmg}`,
    color: opts.isCrit ? "#fde047" : opts.appliesPoison ? "#4ade80" : "#e2e8f0",
    age: 0,
    maxAge: 24
  });

  if (e.hp <= 0) {
    handleEnemyKilled(e);
  }
}

function handleEnemyKilled(e) {
  if (!e || e.isDead) return;
  runStats.kills++;
  runStats.rampageKills++;
  runStats.rampageTimer = 4.5;

  // Vampiric Leech heal
  if (player.skills.vampiricLeech > 0 && player.hp > 0) {
    player.hp = Math.min(player.maxHp, player.hp + player.skills.vampiricLeech * 2);
  }

  // Shadow kill resets Shroud cooldown!
  if (player.class === "Shadow") {
    if (e.isElite || e.isBoss) {
      player.lastShroudTime = 0;
    } else {
      player.lastShroudTime = Math.max(0, player.lastShroudTime - 600);
    }
  }

  // Herald of Plague / Infernalist death explosion
  if (player.skills.heraldOfPlague > 0) {
    const rad = (70 + player.skills.heraldOfPlague * 15) * player.aoeScale;
    const expDmg = Math.round(player.damage * (0.9 + player.skills.heraldOfPlague * 0.35));
    particleEffects.push({
      isSlamRing: true,
      x: e.x,
      y: e.y,
      radius: rad,
      color: "rgba(132, 204, 22, 0.55)",
      age: 0,
      maxAge: 14,
      hasHitPlayer: true
    });
    enemies.forEach(other => {
      if (other !== e && other.active && !other.isDead && Math.hypot(other.x - e.x, other.y - e.y) <= rad + other.radius) {
        other.hp -= expDmg;
        if (other.hp <= 0) handleEnemyKilled(other);
      }
    });
  }

  if (e.type === "banker") {
    e.active = false;
    runStats.cregsRobbed++;
    const jackpot = ["divine", "exalted", "exalted", "annulment", "vaal", "vaal", "chaos", "chaos", "chaos", "chaos", "regal", "regal", "alchemy", "alchemy", "transmute", "augmentation"];
    if (Math.random() < 0.025) jackpot.push("mirror");
    jackpot.forEach(k => {
      groundLoot.push(new GroundLoot(e.x + (Math.random() * 34 - 17), e.y + (Math.random() * 34 - 17), k));
      bankerDeductedChaosThisRun += CURRENCY_CONFIG[k].worth;
    });
    particleEffects.push({ x: e.x, y: e.y - 20, text: "💥 CREG DEFEATED! RESERVES LOOTED!", color: "#fbbf24", age: 0, maxAge: 110 });
    if (bankerDeductedChaosThisRun > 0) submitBankerDeduction(bankerDeductedChaosThisRun);
    xpGems.push(new XpGem(e.x, e.y, 24, true));
    setTimeout(() => syncGameMusic(), 100);
    return;
  }

  e.isDead = true;
  e.deathTimer = e.isBoss ? 65 : (e.type === "spider" || e.type === "briar_stalker") ? 42 : 30;
  e.vx = 0;
  e.vy = 0;

  if (e === activeBossEntity || e === activeApeBoss || e.isBoss) {
    if (e === activeBossEntity) activeBossEntity = null;
    if (e === activeApeBoss) activeApeBoss = null;
    runStats.bossesSlain++;
    dropWeaponFromKill(e.x, e.y, "boss");
    hitStopTimer = 0.05;

    if (e.type === "geonor") {
      currentAct = 2;
      if (!runRelics.frostSignet) {
        runRelics.frostSignet = true;
        player.critChance = Math.min(0.85, player.critChance + 0.12);
        player.speed = Math.round(player.speed * 1.1 * 100) / 100;
      }
      particleEffects.push({ x: e.x, y: e.y - 36, text: "RELIC: GEONOR'S FROST-SIGNET (+12% CRIT, +10% SPD)", color: "#69d4cf", age: 0, maxAge: 140 });
      recordCampaignUnlock({ act1Cleared: true, bossId: "count_geonor", relic: "frost_signet" });
      playCampaignCutscene("act2_intro");
    } else if (e.type === "jamanra") {
      sandstormActive = false;
      wardBeacon = null;
      lightningPylons = [];
      if (!runRelics.stormCore) {
        runRelics.stormCore = true;
        player.damage = Math.round(player.damage * 1.2 * 10) / 10;
        player.extraChain = (player.extraChain || 0) + 1;
      }
      particleEffects.push({ x: e.x, y: e.y - 36, text: "RELIC: JAMANRA'S STORM-CORE (+20% DMG, +1 CHAIN)", color: "#ffe07d", age: 0, maxAge: 150 });
      recordCampaignUnlock({ act2Cleared: true, bossId: "jamanra", relic: "storm_core" });
      playCampaignCutscene("act2_victory");
    } else if (e.type === "miller") {
      recordCampaignUnlock({ bossId: "bloated_miller" });
    } else if (e.type === "rathbreaker") {
      recordCampaignUnlock({ bossId: "rathbreaker" });
    }
    syncBossHudBanner();
  } else if (e.isElite) {
    dropWeaponFromKill(e.x, e.y, "elite");
  }

  rollMobLoot(e.x, e.y, e.isBoss, e.isElite);
  const baseXp = e.isBoss ? 55 : e.isElite ? 10 : e.type === "ghost" || e.type === "zealot" ? 3 : 1;
  const scaledXp = Math.ceil(baseXp * (1 + wave * 0.12));
  xpGems.push(new XpGem(e.x, e.y, scaledXp, e.isBoss || e.isElite));
}

// Collisions and hits calculations
function processGamePhysics() {
  const nowMs = Date.now();

  // Tick delayed slams queue with dt60 and pass exact slam radius!
  for (let i = delayedSlams.length - 1; i >= 0; i--) {
    delayedSlams[i].delay -= dt60;
    if (delayedSlams[i].delay <= 0) {
      executeApeSlam(delayedSlams[i].x, delayedSlams[i].y, delayedSlams[i].radius || 120);
      delayedSlams.splice(i, 1);
    }
  }

  // Sequential Shadow Trap Detonation Cascade
  for (let i = trapDetonateQueue.length - 1; i >= 0; i--) {
    trapDetonateQueue[i].delay -= dtSeconds;
    if (trapDetonateQueue[i].delay <= 0) {
      detonateShadowTrap(trapDetonateQueue[i].trap);
      trapDetonateQueue.splice(i, 1);
    }
  }

  // Rampage Kill-Streak Decay
  if (runStats.rampageTimer > 0) {
    runStats.rampageTimer -= dtSeconds;
    if (runStats.rampageTimer <= 0) runStats.rampageKills = 0;
  }

  // Player contact i-frames & Shadow Stealth / Darkness tick
  if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - dtSeconds);
  if (player.stealthTimer > 0) {
    player.stealthTimer = Math.max(0, player.stealthTimer - dtSeconds);
    player.darkness = Math.min(player.maxDarkness, player.darkness + 14 * dtSeconds);
    if (player.stealthTimer <= 0 && player.class === "Shadow") {
      // Auto-trigger Ambush Trap cascade on stealth fade
      triggerSequentialTrapCascade();
    }
  } else if (player.darkness > 0) {
    player.darkness = Math.max(0, player.darkness - 2.5 * dtSeconds);
  }

  // Update Spectral Shades (taunt & mirror daggers)
  for (let i = shades.length - 1; i >= 0; i--) {
    const sh = shades[i];
    sh.life -= dtSeconds;
    sh.fireTimer -= dtSeconds;
    if (sh.fireTimer <= 0) {
      sh.fireTimer = 0.55;
      const { enemy } = findNearestAliveEnemy(sh.x, sh.y);
      if (enemy) {
        const ang = Math.atan2(enemy.y - sh.y, enemy.x - sh.x);
        projectiles.push(
          new GameProjectile(sh.x, sh.y, Math.cos(ang) * 7.0, Math.sin(ang) * 7.0, "#c084fc", Math.round(player.damage * 0.65 * 10) / 10, false, {
            isDagger: true,
            appliesPoison: true,
            pierceCount: 1
          })
        );
      }
    }
    if (sh.life <= 0) shades.splice(i, 1);
  }

  // Active Skill Gem Procs: Blade Vortex, Lightning Conduit, Frost Nova, Auto Traps
  if (player.skills.bladeVortex > 0) {
    player.bladeVortexAngle += 3.6 * dtSeconds;
    const bladeCount = Math.min(6, 1 + player.skills.bladeVortex);
    const orbitR = 54 * player.aoeScale;
    for (let b = 0; b < bladeCount; b++) {
      const a = player.bladeVortexAngle + (b * Math.PI * 2) / bladeCount;
      const bx = player.x + Math.cos(a) * orbitR;
      const by = player.y + Math.sin(a) * orbitR;
      enemies.forEach(e => {
        if (!e.active || e.isDead || (e._bvHitCd || 0) > nowMs) return;
        if (Math.hypot(e.x - bx, e.y - by) < e.radius + 14) {
          e._bvHitCd = nowMs + 280;
          applyDamageToEnemy(e, Math.round(player.damage * (0.55 + player.skills.bladeVortex * 0.2)), { appliesPoison: player.class === "Shadow" });
        }
      });
    }
  }

  if (player.skills.lightningConduit > 0 && nowMs - player.lastConduitTime > 2600) {
    const { enemy } = findNearestAliveEnemy(player.x, player.y);
    if (enemy) {
      player.lastConduitTime = nowMs;
      const targets = [enemy];
      enemies.forEach(e => {
        if (targets.length < 2 + player.skills.lightningConduit && e !== enemy && e.active && !e.isDead && Math.hypot(e.x - enemy.x, e.y - enemy.y) < 190) {
          targets.push(e);
        }
      });
      targets.forEach((t, idx) => {
        const prev = idx === 0 ? player : targets[idx - 1];
        particleEffects.push({ isBeam: true, startX: prev.x, startY: prev.y, endX: t.x, endY: t.y, color: "#38bdf8", age: 0, maxAge: 14 });
        applyDamageToEnemy(t, Math.round(player.damage * (1.2 + player.skills.lightningConduit * 0.45)), {});
      });
    }
  }

  if (player.skills.frostNova > 0 && nowMs - player.lastFrostNovaTime > 3800) {
    player.lastFrostNovaTime = nowMs;
    const rad = (115 + player.skills.frostNova * 22) * player.aoeScale;
    particleEffects.push({ isSlamRing: true, x: player.x, y: player.y, radius: rad, color: "rgba(56, 189, 248, 0.7)", age: 0, maxAge: 20, hasHitPlayer: true });
    enemies.forEach(e => {
      if (e.active && !e.isDead && Math.hypot(e.x - player.x, e.y - player.y) <= rad + e.radius) {
        e.chillTimer = 3.0;
        applyDamageToEnemy(e, Math.round(player.damage * (0.8 + player.skills.frostNova * 0.3)), {});
      }
    });
  }

  if (player.skills.trapChain > 0 && nowMs - player.lastAutoTrapTime > 3200) {
    player.lastAutoTrapTime = nowMs;
    dormantTraps.push({
      x: player.x,
      y: player.y,
      radius: 80 + player.skills.trapChain * 12,
      dmgMult: 1.6 + player.skills.trapChain * 0.35,
      color: "rgba(74, 222, 128, 0.85)",
      armDelay: 0.45,
      autoTrigger: true
    });
  }

  // Update dormant traps (auto traps arm and detonate on enemy proximity)
  for (let i = dormantTraps.length - 1; i >= 0; i--) {
    const t = dormantTraps[i];
    if (t.armDelay > 0) t.armDelay -= dtSeconds;
    if (t.autoTrigger && t.armDelay <= 0) {
      const hit = enemies.some(e => e.active && !e.isDead && Math.hypot(e.x - t.x, e.y - t.y) < t.radius * 0.65 + e.radius);
      if (hit) {
        detonateShadowTrap(t);
        dormantTraps.splice(i, 1);
      }
    }
  }

  // Conqueror Shrines pickup
  for (let i = shrines.length - 1; i >= 0; i--) {
    const s = shrines[i];
    s.age += dt60;
    if (Math.hypot(player.x - s.x, player.y - s.y) < player.radius + s.radius) {
      if (s.faction === "Karui") {
        player.damage = Math.round(player.damage * 1.15 * 10) / 10;
        particleEffects.push({ x: s.x, y: s.y - 20, text: "🔥 KARUI SHRINE: +15% DMG + LOOT!", color: "#ef4444", age: 0, maxAge: 80 });
      } else if (s.faction === "Ezomyte") {
        player.es = player.maxEs;
        player.hp = player.maxHp;
        player.invulnTimer = 2.5;
        particleEffects.push({ x: s.x, y: s.y - 20, text: "🛡️ EZOMYTE SHRINE: FULL HEAL + AEGIS!", color: "#fbbf24", age: 0, maxAge: 80 });
      } else {
        player.speed = Math.round(player.speed * 1.10 * 100) / 100;
        player.shotCooldown = Math.max(95, Math.round(player.shotCooldown * 0.9));
        particleEffects.push({ x: s.x, y: s.y - 20, text: "🌪️ MARAKETH SHRINE: +10% SPEED & HASTE!", color: "#10b981", age: 0, maxAge: 80 });
      }
      rollMobLoot(s.x, s.y, false, true);
      if (!gameMuted) playDivineAudioFallback();
      shrines.splice(i, 1);
    }
  }

  // Vaal Blood Runes telegraph & detonation
  for (let i = bloodRunes.length - 1; i >= 0; i--) {
    const r = bloodRunes[i];
    r.timer -= dtSeconds;
    if (r.timer <= 0) {
      if (!player.isRolling && player.invulnTimer <= 0 && Math.hypot(player.x - r.x, player.y - r.y) <= r.radius + player.radius) {
        applyPlayerDamage(r.damage, "🩸 BLOOD RUNE!");
      }
      particleEffects.push({ isSlamRing: true, x: r.x, y: r.y, radius: r.radius, color: "rgba(220, 38, 38, 0.8)", age: 0, maxAge: 14, hasHitPlayer: true });
      bloodRunes.splice(i, 1);
    }
  }

  updateProceduralForestEffects();

  // Move player (Dodge roll overrides standard steering)
  if (player.isRolling) {
    player.x += player.rollVx * dt60;
    player.y += player.rollVy * dt60;
    particleEffects.push({
      x: player.x,
      y: player.y,
      isTrail: true,
      color: player.class === "Shadow" ? "rgba(168, 85, 247, 0.45)" : player.class === "Ranger" ? "rgba(15, 118, 110, 0.42)" : "rgba(88, 28, 135, 0.42)",
      age: 0,
      maxAge: 12
    });
    player.rollTimer -= dt60;
    if (player.rollTimer <= 0) {
      player.isRolling = false;
    }
  } else {
    const stealthBoost = player.stealthTimer > 0 ? 1.2 : 1.0;
    player.x += player.vx * stealthBoost * dt60;
    player.y += player.vy * stealthBoost * dt60;
  }

  if (player.frozen) {
    player.freezeTimer -= dt60;
    if (player.freezeTimer <= 0) player.frozen = false;
  }

  player.x = Math.max(player.radius, Math.min(canvas.width - player.radius, player.x));
  player.y = Math.max(getPlayfieldMinY(player.radius), Math.min(canvas.height - player.radius, player.y));

  // Soft 2.5D Environment Prop collision push-out (trees, braziers, pillars)
  if (window.Engine25D) {
    Engine25D.updateVfx(dtSeconds);
    const props = Engine25D.getPropsForAct(currentAct);
    for (let i = 0; i < props.length; i++) {
      const pr = props[i];
      const pdx = player.x - pr.x;
      const pdy = player.y - pr.y;
      const pdist = Math.hypot(pdx, pdy);
      const minD = player.radius + 18;
      if (pdist > 0.1 && pdist < minD) {
        player.x += (pdx / pdist) * (minD - pdist);
        player.y += (pdy / pdist) * (minD - pdist);
      }
    }
  }

  // Jamanra Act 2 Phase 2: Moving Hooded One's Ward Beacon & Sandstorm Damage
  if (sandstormActive && wardBeacon) {
    wardBeacon.moveTimer -= dtSeconds;
    if (wardBeacon.moveTimer <= 0) {
      wardBeacon.moveTimer = 8.5;
      wardBeacon.x = 260 + Math.random() * (canvas.width - 520);
      wardBeacon.y = 220 + Math.random() * (canvas.height - 380);
      particleEffects.push({ x: wardBeacon.x, y: wardBeacon.y - 30, text: "WARD BEACON SHIFTED!", color: "#a8f5e8", age: 0, maxAge: 70 });
    }
    const distToWard = Math.hypot(player.x - wardBeacon.x, player.y - wardBeacon.y);
    if (distToWard > wardBeacon.radius && !player.isRolling && player.invulnTimer <= 0 && player.hp > 0) {
      sandstormTickTimer -= dtSeconds;
      if (sandstormTickTimer <= 0) {
        sandstormTickTimer = 0.95;
        applyPlayerDamage(4, "SANDSTORM -4");
      }
    }
  }

  // Poison damage over time ticking
  if (player.poisonRemaining > 0 && player.hp > 0) {
    const tickAmt = Math.min(player.poisonRemaining, 0.08 * dt60);
    player.hp = Math.max(0, player.hp - tickAmt);
    player.poisonRemaining -= tickAmt;
    if (player.hp <= 0) handlePlayerDeath();
  }

  // Energy Shield Recharge (after 3.5s without taking a hit)
  const secondsSinceDamage = (nowMs - (player.lastDamageTime || 0)) / 1000;
  if (player.maxEs > 0 && player.es < player.maxEs && secondsSinceDamage >= 3.5) {
    player.es = Math.min(player.maxEs, player.es + (6 + player.maxEs * 0.25) * dtSeconds);
  }

  // Scaling Health Regeneration
  if (player.hp > 0 && player.hp < player.maxHp && secondsSinceDamage >= 4.5) {
    const baseRegen = 0.015 * (player.ascendancy === "Pathfinder" ? 2.0 : 1.0);
    const rampMultiplier = 1.0 + Math.min(3.0, (secondsSinceDamage - 4.5) * 0.12);
    player.hp = Math.min(player.maxHp, player.hp + baseRegen * rampMultiplier * dt60);
  }

  if (player.slowStacks > 0) {
    player.slowTimer = (player.slowTimer || 0) + dt60;
    if (player.slowTimer >= 120) {
      player.slowStacks--;
      player.slowTimer = 0;
    }
  } else {
    player.slowTimer = 0;
  }

  projectiles.forEach(p => p.update());
  projectiles = projectiles.filter(p => p.active);

  enemyProjectiles.forEach(ep => ep.update());
  enemyProjectiles = enemyProjectiles.filter(ep => ep.active);

  enemies.forEach(e => e.update());
  enemies = enemies.filter(e => e.active);

  xpGems.forEach(g => g.update());
  xpGems = xpGems.filter(g => g.active);

  groundLoot.forEach(l => l.update());
  groundLoot = groundLoot.filter(l => l.active);

  // Update particles
  particleEffects.forEach(p => {
    p.age += dt60;
    if (p.isBeam || p.isSlashArc) return;
    if (p.isProjectileTrail) {
      if (p.vx) p.x += p.vx * dt60;
      if (p.vy) p.y += p.vy * dt60;
      return;
    }
    if (p.isAmbientLeaf) {
      if (p.vx) p.x += p.vx * dt60;
      if (p.vy) p.y += p.vy * dt60;
      if (p.va) p.angle += p.va * dt60;
      if (p.x < -50 || p.y > 950) p.age = p.maxAge;
      return;
    }
    if (p.isSlamRing) {
      const pct = p.age / p.maxAge;
      if (pct >= 0.75 && !p.hasHitPlayer && player.hp > 0 && currentGameState === GameState.PLAY) {
        const dist = Math.hypot(player.x - p.x, player.y - p.y);
        if (dist <= p.radius + player.radius) {
          if (player.isRolling || player.invulnTimer > 0) {
            p.hasHitPlayer = true;
            particleEffects.push({ x: player.x, y: player.y - 15, text: "DODGED!", color: "#a7f3d0", age: 0, maxAge: 35 });
          } else {
            p.hasHitPlayer = true;
            applyPlayerDamage(12, "-12 HP");
          }
        }
      }
      return;
    }
    p.y -= 0.6 * dt60;
  });
  particleEffects = particleEffects.filter(p => p.age < p.maxAge);

  // 1. PROJECTILE VS ENEMY & PYLON COLLISIONS
  projectiles.forEach(p => {
    for (let k = lightningPylons.length - 1; k >= 0; k--) {
      const py = lightningPylons[k];
      if (!p.active || p.hitEnemyIds.has(py)) continue;
      if (Math.hypot(p.x - py.x, p.y - py.y) < p.radius + py.radius) {
        p.hitEnemyIds.add(py);
        py.hp -= p.damage;
        if (window.Engine25D) Engine25D.spawnVfx("hit_spark", py.x, py.y - 12, { scale: 1.4 });
        if (py.hp <= 0) {
          lightningPylons.splice(k, 1);
          particleEffects.push({ x: py.x, y: py.y - 25, text: "PYLON SHATTERED! SHIELD BROKEN!", color: "#ffe07d", age: 0, maxAge: 85 });
        }
        if (p.pierceCount > 0) p.pierceCount--;
        else p.active = false;
      }
    }
    enemies.forEach(e => {
      if (!p.active || !e.active || e.isDead || p.hitEnemyIds.has(e)) return;
      if (Math.hypot(p.x - e.x, p.y - e.y) < p.radius + e.radius) {
        p.hitEnemyIds.add(e);
        applyDamageToEnemy(e, p.damage, { isCrit: p.isCrit, appliesPoison: p.appliesPoison, appliesDespair: p.appliesDespair, ownerId: p.ownerId });

        if (p.chainCount > 0) {
          let nextTarget = null;
          let bestDist = 200;
          for (let j = 0; j < enemies.length; j++) {
            const cand = enemies[j];
            if (!cand.active || cand.isDead || p.hitEnemyIds.has(cand)) continue;
            const cd = Math.hypot(cand.x - p.x, cand.y - p.y);
            if (cd < bestDist) {
              bestDist = cd;
              nextTarget = cand;
            }
          }
          if (nextTarget) {
            p.chainCount--;
            const spd = Math.hypot(p.vx, p.vy) || 5.0;
            const ang = Math.atan2(nextTarget.y - p.y, nextTarget.x - p.x);
            p.vx = Math.cos(ang) * spd;
            p.vy = Math.sin(ang) * spd;
            return;
          }
        }

        if (p.pierceCount > 0) {
          p.pierceCount--;
        } else {
          p.active = false;
        }
      }
    });
  });

  // 2. ENEMY VS PLAYER COLLISIONS (All alive players; respect invulnTimer & Energy Shield)
  const aliveForContact = getAlivePlayers();
  enemies.forEach(e => {
    if (e.isDead || !e.active || e.type === "banker" || currentGameState === GameState.GAMEOVER) return;
    for (let pi = 0; pi < aliveForContact.length; pi++) {
      const tp = aliveForContact[pi];
      if (tp.frozen || tp.hp <= 0 || tp.isDowned || tp.isRolling || tp.invulnTimer > 0) continue;
      const dx = e.x - tp.x;
      const dy = e.y - tp.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < e.radius + tp.radius) {
        if (dist > 0.1) {
          tp.x -= (dx / dist) * 14;
          tp.y -= (dy / dist) * 14;
        }
        if (e.type === "spider") {
          tp.poisonRemaining = (tp.poisonRemaining || 0) + e.damage;
          tp.invulnTimer = 0.45;
          tp.lastDamageTime = Date.now();
          if (tp === player) triggerPlayerHitEffect();
          else if (coopMode && coopRole === "host" && window.GLGCoop) window.GLGCoop.sendEvent({ kind: "P2_HIT", dmg: e.damage });
          particleEffects.push({ x: tp.x, y: tp.y - 12, text: "🤢 POISONED!", color: "#84cc16", age: 0, maxAge: 35 });
          if (!gameMuted) playRipAudioFallback();
        } else {
          applyPlayerDamageFor(tp, e.damage, `-${e.damage}`);
        }
      }
    }
  });

  // 3. ENEMY PROJECTILES VS PLAYER COLLISIONS
  enemyProjectiles.forEach(ep => {
    if (!ep.active) return;
    for (let pi = 0; pi < aliveForContact.length; pi++) {
      const tp = aliveForContact[pi];
      if (tp.hp <= 0 || tp.isDowned || tp.isRolling || tp.invulnTimer > 0) continue;
      if (Math.hypot(ep.x - tp.x, ep.y - tp.y) < ep.radius + tp.radius) {
        ep.active = false;
        tp.slowStacks = Math.min(5, (tp.slowStacks || 0) + 1);
        tp.slowTimer = 0;
        particleEffects.push({ x: tp.x, y: tp.y - 12, text: `❄️ CHILLED (${tp.slowStacks}x)`, color: "#a5f3fc", age: 0, maxAge: 35 });
        applyPlayerDamageFor(tp, ep.damage, `-${ep.damage}`);
        break;
      }
    }
  });

  // 4. BOSS ANTI-SNIPE TELEGRAPH TICK & DETONATION
  for (let i = sniperTelegraphs.length - 1; i >= 0; i--) {
    const st = sniperTelegraphs[i];
    st.timer -= dtSeconds;
    if (st.timer <= 0) {
      sniperTelegraphs.splice(i, 1);
      particleEffects.push({ isSlamRing: true, x: st.x, y: st.y, radius: st.radius, color: "rgba(244, 63, 94, 0.9)", age: 0, maxAge: 18, hasHitPlayer: true });
      if (window.Engine25D) {
        const vfxId = st.bossType === "jamanra" ? "sandstorm_vortex" : "boss_slam";
        Engine25D.spawnVfx(vfxId, st.x, st.y, { scale: 2.3 });
      }
      if (st.bossType === "geonor" || st.bossType === "jamanra" || st.bossType === "rathbreaker") {
        const col = st.bossType === "geonor" ? "#69d4cf" : st.bossType === "jamanra" ? "#ffe07d" : "#f78c59";
        for (let b = 0; b < 4; b++) {
          const ang = (b / 4) * Math.PI * 2 + 0.4;
          enemyProjectiles.push(new EnemyProjectile(st.x, st.y, Math.cos(ang) * 3.5, Math.sin(ang) * 3.5, col, 12, 7));
        }
      }
      getAlivePlayers().forEach(tp => {
        if (Math.hypot(tp.x - st.x, tp.y - st.y) <= st.radius + tp.radius) {
          if (tp.isRolling || tp.invulnTimer > 0) {
            particleEffects.push({ x: tp.x, y: tp.y - 18, text: "SNIPE DODGED!", color: "#a7f3d0", age: 0, maxAge: 38 });
          } else {
            applyPlayerDamageFor(tp, st.damage, `SNIPED -${st.damage}`);
          }
        }
      });
      if (!gameMuted) try { playSynthSlamSound(); } catch (_) {}
    }
  }

  // 5. 2P CO-OP DOWNED & REVIVE RING TICK
  if (isCoopActive() && coopRole === "host") {
    const pairs = [[player, player2], [player2, player]];
    pairs.forEach(([downedP, aliveP]) => {
      if (downedP && downedP.isDowned && aliveP && !aliveP.isDowned && aliveP.hp > 0) {
        if (Math.hypot(aliveP.x - downedP.x, aliveP.y - downedP.y) <= 78) {
          downedP.reviveProgress = (downedP.reviveProgress || 0) + dtSeconds;
          if (downedP.reviveProgress >= 2.5) {
            downedP.isDowned = false;
            downedP.reviveProgress = 0;
            downedP.hp = Math.round(downedP.maxHp * 0.55);
            downedP.es = downedP.maxEs;
            downedP.invulnTimer = 2.0;
            particleEffects.push({ x: downedP.x, y: downedP.y - 24, text: "EXILE REVIVED!", color: "#34d399", age: 0, maxAge: 75 });
            if (window.Engine25D) Engine25D.spawnVfx("chaos_nova", downedP.x, downedP.y, { scale: 2.0 });
            if (window.GLGCoop) window.GLGCoop.sendEvent({ kind: "PLAYER_REVIVED", targetId: downedP.id });
          }
        } else {
          downedP.reviveProgress = Math.max(0, (downedP.reviveProgress || 0) - 0.35 * dtSeconds);
        }
      }
    });
  }

  if (cameraShake.duration > 0) {
    cameraShake.duration -= dt60;
    const intensity = cameraShake.intensity || 8;
    cameraShake.x = Math.random() * intensity - intensity / 2;
    cameraShake.y = Math.random() * intensity - intensity / 2;
  } else {
    cameraShake.x = 0;
    cameraShake.y = 0;
  }

  if (damageFlashIntensity > 0) {
    damageFlashIntensity = Math.max(0, damageFlashIntensity - 0.04 * dt60);
  }

  if (!isCoopActive() && player.hp <= 0 && currentGameState === GameState.PLAY) {
    handlePlayerDeath();
  }
}

function applyPlayerDamageFor(targetPlayer, dmg, labelText) {
  if (!targetPlayer || targetPlayer.invulnTimer > 0 || targetPlayer.hp <= 0 || targetPlayer.isDowned) return;
  targetPlayer.invulnTimer = 0.45;
  targetPlayer.lastDamageTime = Date.now();
  let remaining = dmg;
  if (targetPlayer.es > 0) {
    const absorbed = Math.min(targetPlayer.es, remaining);
    targetPlayer.es -= absorbed;
    remaining -= absorbed;
  }
  if (remaining > 0) {
    targetPlayer.hp = Math.max(0, targetPlayer.hp - remaining);
  }
  particleEffects.push({ x: targetPlayer.x, y: targetPlayer.y - 12, text: labelText, color: remaining > 0 ? "#dc2626" : "#38bdf8", age: 0, maxAge: 30 });
  if (targetPlayer === player) {
    triggerPlayerHitEffect();
    if (!gameMuted) playRipAudioFallback();
  } else if (coopMode && coopRole === "host" && window.GLGCoop) {
    window.GLGCoop.sendEvent({ kind: "P2_HIT", dmg });
  }
  if (targetPlayer.hp <= 0) {
    if (isCoopActive()) {
      const other = targetPlayer === player ? player2 : player;
      if (other && !other.isDowned && other.hp > 0) {
        targetPlayer.isDowned = true;
        targetPlayer.hp = 0;
        targetPlayer.vx = 0;
        targetPlayer.vy = 0;
        targetPlayer.reviveProgress = 0;
        particleEffects.push({ x: targetPlayer.x, y: targetPlayer.y - 28, text: "DOWNED! STAND IN RING TO REVIVE!", color: "#f43f5e", age: 0, maxAge: 95 });
        if (window.GLGCoop) window.GLGCoop.sendEvent({ kind: "PLAYER_DOWNED", targetId: targetPlayer.id });
        return;
      }
      if (window.GLGCoop) {
        window.GLGCoop.sendEvent({ kind: "GAME_OVER", wave: Math.max(1, wave - 1) });
      }
    }
    handlePlayerDeath();
  }
}

function applyPlayerDamage(dmg, labelText) {
  applyPlayerDamageFor(player, dmg, labelText);
}

function applyDeathTax() {
  let hasTaxedAny = false;
  let taxedDetails = [];

  Object.keys(CURRENCY_CONFIG).forEach(key => {
    const qty = playerStash[key] || 0;
    if (qty > 0) {
      let tax = 0;
      if (key === "divine" || key === "mirror") {
        tax = qty < 5 ? 0 : 1;
      } else {
        tax = Math.floor(qty * 0.15);
      }
      
      if (tax > 0) {
        playerStash[key] -= tax;
        lifetimeStash[key] = Math.max(0, lifetimeStash[key] - tax);
        hasTaxedAny = true;
        const conf = CURRENCY_CONFIG[key];
        // Use clean style colors from our currency configuration for standard display
        const dispColor = (key === "scroll" || key === "transmute" || key === "augmentation") ? "#cbd5e1" : (conf.color || "#fff");
        taxedDetails.push(`<span style="color: ${dispColor}; font-weight: bold;">${tax}x ${conf.name}</span>`);
      }
    }
  });

  if (hasTaxedAny) {
    saveLifetimeStash();
    updateStashTabUI();
  }
  
  return taxedDetails;
}

function renderDeathSubmissionForm() {
  const loggedInUser = window.GuildCore ? GuildCore.auth.getLoggedInUser() : localStorage.getItem("loggedInUser");
  const submissionForm = document.querySelector(".score-submission-form");
  if (!submissionForm) return;
  if (loggedInUser) {
    submissionForm.innerHTML = `
      <div id="leaderboardLoginPrompt" class="text-gold" style="font-size: 0.85rem; font-weight: bold; margin-bottom: 10px; text-transform: uppercase;">
        🛡️ LOGGED IN AS: <span id="lblSubmitPlayerName" style="color: #ffd700;">${escapeHtml(loggedInUser)}</span>
      </div>
      <div class="input-group-row">
        <input type="hidden" id="playerNameInput" value="${escapeHtml(loggedInUser)}">
        <button class="gothic-btn border-gold" id="btnSubmitScore" style="width: 100%;">SUBMIT LOOT</button>
      </div>
      <div id="submitStatusMsg" class="status-msg"></div>
    `;
    const newSubmitBtn = document.getElementById("btnSubmitScore");
    if (newSubmitBtn) newSubmitBtn.addEventListener("click", submitScoreToLeaderboard);
  } else {
    submissionForm.innerHTML = `
      <div class="text-red" style="font-size: 0.85rem; font-weight: bold; margin-bottom: 10px;">
        ⚠️ SIGN IN TO SUBMIT LOOT &amp; SAVE TO YOUR PROFILE!
      </div>
      <button onclick="if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});toggleLoginDrawer(true);document.getElementById('loginDrawer')?.scrollIntoView({behavior:'smooth'});" class="gothic-btn border-gold" style="width: 100%;">
        👤 GUILDMATE LOGIN (NO RUN LOST)
      </button>
    `;
  }
}

window.onGuildProfileAuthenticated = function () {
  if (window.GLG_ARMORY_BRIDGE) {
    window.GLG_ARMORY_BRIDGE.refreshActiveProfile().then(p => {
      if (p && p.lifetimeStash) window.syncArmoryStashIntoGame(p.lifetimeStash);
    });
  }
  if (currentGameState === GameState.GAMEOVER) {
    renderDeathSubmissionForm();
  }
};

function handlePlayerDeath() {
  currentGameState = GameState.GAMEOVER;
  syncBossHudBanner();
  
  // Calculate and apply death tax immediately
  const taxedDetails = applyDeathTax();
  const breakdownEl = document.getElementById("deathTaxBreakdown");
  if (breakdownEl) {
    if (taxedDetails.length > 0) {
      breakdownEl.innerHTML = `<span class="tax-breakdown-title">⚖️ CREG'S REVENUE COLLECTION (15% TAX):</span><br>` + taxedDetails.join(" | ");
      breakdownEl.classList.remove("hidden");
    } else {
      breakdownEl.innerHTML = `<span class="tax-breakdown-title">🛡️ NO LOOT TO TAX... THIS TIME.</span>`;
      breakdownEl.classList.remove("hidden");
    }
  }

  try { bgMusic.pause(); } catch(e){}
  try { bossMusic.pause(); } catch(e){}
  try { if (typeof bankerMusic !== "undefined") bankerMusic.pause(); } catch(e){}

  const deathMessages = [
    "FUCK YOU, CREG",
    "STILL SANE, EXILE?",
    "YOU HAVE DIED TO A PILLAR!",
    "CONQUERORS CLAIMED YOUR SOUL!",
    "HARDCORE CHALLENGE COMPLETED... NOT.",
    "SHADOW STEPPED INTO A SLAM!"
  ];
  
  const msgIdx = Math.floor(Math.random() * deathMessages.length);
  document.getElementById("deathMessage").textContent = deathMessages[msgIdx];
  document.getElementById("deathScreen").classList.remove("hidden");
  
  const joystickContainer = document.getElementById("virtualJoystickContainer");
  const mobileActionButtons = document.getElementById("mobileActionButtons");
  if (joystickContainer) {
    joystickContainer.style.display = "none";
    joystickContainer.classList.add("hidden");
  }
  if (mobileActionButtons) {
    mobileActionButtons.style.display = "none";
    mobileActionButtons.classList.add("hidden");
  }
  
  renderDeathSubmissionForm();
  gameScoreSubmitted = false;
  playDarkSoulsYouDiedAudio();
}


// ===================================================
function drawGamePlayScreen() {
  ctx.save();
  ctx.translate(cameraShake.x, cameraShake.y);

  // Parallax Coordinates calculations (scaled to 1600x900 center: 800 and 450)
  const bgOffsetX = -(player.x - 800) * 0.06;
  const bgOffsetY = -(player.y - 450) * 0.06;

  if (window.Engine25D) {
    Engine25D.drawArenaFloor(ctx, canvas, currentAct, performance.now() / 1000);
  } else {
  let forestBgActive = false;

  // 1. Far Background Matte Painting (Animated sequence of 8 frames)
  const bgImg = forestBgFrames[forestBgCurrentFrame];
  if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
    forestBgActive = true;
  }

  if (forestBgActive) {
    // Draw the forest sequence backdrop at 90% opacity, y from 0 to 360 (split)
    ctx.save();
    ctx.globalAlpha = 0.90;
    const targetW = 1800; // Expanded to cover 1600 width with panning space
    const bgDrawX = 800 - targetW / 2 + bgOffsetX;
    ctx.drawImage(bgImg, bgDrawX, 0, targetW, 360);
    ctx.restore();

    // 1a. Procedural Glowing Red Eyes (strictly within woods zone y: [0, 360])
    forestEyes.forEach(eye => {
      if (eye.opacity > 0) {
        // Map 1600x900 space onto the top 360px with parallax
        const ex = bgDrawX + (eye.x / 1600) * targetW;
        const ey = (eye.y / 900) * 360; // Constrained strictly within [0, 360]!
        
        ctx.save();
        const pulseAmt = Math.sin(eye.pulse) * 0.15 + 0.85;
        const alpha = eye.opacity * pulseAmt;
        
        // Soft red glow bloom backdrop
        const bloomGrad1 = ctx.createRadialGradient(ex - 4, ey, 0, ex - 4, ey, 5);
        bloomGrad1.addColorStop(0, `rgba(239, 68, 68, ${alpha * 0.35})`);
        bloomGrad1.addColorStop(1, "rgba(239, 68, 68, 0)");
        ctx.fillStyle = bloomGrad1;
        ctx.beginPath();
        ctx.arc(ex - 4, ey, 5, 0, Math.PI * 2);
        ctx.fill();
        
        const bloomGrad2 = ctx.createRadialGradient(ex + 4, ey, 0, ex + 4, ey, 5);
        bloomGrad2.addColorStop(0, `rgba(239, 68, 68, ${alpha * 0.35})`);
        bloomGrad2.addColorStop(1, "rgba(239, 68, 68, 0)");
        ctx.fillStyle = bloomGrad2;
        ctx.beginPath();
        ctx.arc(ex + 4, ey, 5, 0, Math.PI * 2);
        ctx.fill();
        
        // Retro pupil cores (glowing red)
        ctx.fillStyle = `rgba(239, 68, 68, ${eye.opacity})`;
        ctx.beginPath();
        ctx.arc(ex - 4, ey, 1.2, 0, Math.PI * 2);
        ctx.arc(ex + 4, ey, 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    });

    // 1b. Procedural Drifting Volumetric Fog (strictly within woods zone y: [0, 360])
    forestFogParticles.forEach(f => {
      ctx.save();
      const fx = bgDrawX + (f.x / 1600) * targetW;
      const fy = (f.y / 900) * 360; // Constrained strictly within [0, 360]!
      
      const grad = ctx.createRadialGradient(fx, fy, 0, fx, fy, f.radius);
      grad.addColorStop(0, `rgba(30, 64, 175, ${f.opacity})`); // Gorgeous electric blue fog
      grad.addColorStop(0.5, `rgba(30, 58, 138, ${f.opacity * 0.45})`); // Deep night-sky indigo
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(fx, fy, f.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Draw the tiled grass/dirt floor ONLY in rows 4 to 11 (y from 320 to 960), clipped to y >= 360
    const tileSize = 80;
    let allTerrainLoaded = true;
    Object.values(TerrainTiles).forEach(img => {
      if (!img.complete || img.naturalWidth === 0) allTerrainLoaded = false;
    });

    if (allTerrainLoaded && terrainMap.length > 0) {
      ctx.save();
      // Clip to gameplay area below horizon split
      ctx.beginPath();
      ctx.rect(0, 360, canvas.width, canvas.height - 360);
      ctx.clip();

      for (let r = 4; r < mapRows; r++) {
        for (let c = 0; c < mapCols; c++) {
          const tileKey = terrainMap[r][c];
          const img = TerrainTiles[tileKey];
          ctx.drawImage(img, c * tileSize, r * tileSize, tileSize, tileSize);
        }
      }
      
      // Soft shadow transition at the top of the playfield (shading it to deep dark blue/black as it meets the forest)
      const shadowGrad = ctx.createLinearGradient(0, 360, 0, 480);
      shadowGrad.addColorStop(0, "rgba(5, 7, 10, 0.98)"); // solid dark forest shadow
      shadowGrad.addColorStop(0.3, "rgba(5, 7, 10, 0.82)");
      shadowGrad.addColorStop(1, "rgba(5, 7, 10, 0)");     // fades out onto the grass
      ctx.fillStyle = shadowGrad;
      ctx.fillRect(0, 360, canvas.width, 120);
      
      // Volumetric Slate-Blue Drifting Mist overlay (Moody Gothic Atmosphere matching the Pitch Frame)
      const mistGrad = ctx.createRadialGradient(
        canvas.width / 2, canvas.height / 2, canvas.width / 4,
        canvas.width / 2, canvas.height / 2, canvas.width
      );
      mistGrad.addColorStop(0, "rgba(30, 58, 138, 0)");       // clear center
      mistGrad.addColorStop(0.7, "rgba(30, 58, 138, 0.12)");   // soft indigo mist
      mistGrad.addColorStop(1, "rgba(15, 23, 42, 0.48)");     // deep night-sky vignette border
      ctx.fillStyle = mistGrad;
      ctx.fillRect(0, 360, canvas.width, canvas.height - 360);
      
      // Grid lines for bottom - toned down to 0.03 opacity to be organic and seamless!
      ctx.strokeStyle = "rgba(22, 17, 13, 0.03)";
      ctx.lineWidth = 0.5;
      for (let x = 0; x < canvas.width; x += tileSize) {
        ctx.beginPath();
        ctx.moveTo(x, 360);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let y = 360; y < canvas.height; y += tileSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      // Vector fallback grid for bottom 60%
      ctx.fillStyle = "#2d3c34"; // Dark forest green floor
      ctx.fillRect(0, 360, canvas.width, canvas.height - 360);
      ctx.strokeStyle = "rgba(22, 17, 13, 0.3)";
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += tileSize) {
        ctx.beginPath();
        ctx.moveTo(x, 360);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let y = 360; y < canvas.height; y += tileSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
    }
  } else {
    // DEFAULT FULL TILE FLOOR (if forest background is not active)
    const tileSize = 80;
    let allTerrainLoaded = true;
    Object.values(TerrainTiles).forEach(img => {
      if (!img.complete || img.naturalWidth === 0) allTerrainLoaded = false;
    });

    if (allTerrainLoaded && terrainMap.length > 0) {
      for (let r = 0; r < mapRows; r++) {
        for (let c = 0; c < mapCols; c++) {
          const tileKey = terrainMap[r][c];
          const img = TerrainTiles[tileKey];
          ctx.drawImage(img, c * tileSize, r * tileSize, tileSize, tileSize);
        }
      }
      ctx.strokeStyle = "rgba(22, 17, 13, 0.18)";
      ctx.lineWidth = 0.5;
      for (let x = 0; x < canvas.width; x += tileSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += tileSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
    } else {
      // Vector fallback full screen
      ctx.strokeStyle = "#16110d";
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += tileSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += tileSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }
    }
  }
  }

  // 1.7 Render Act 2 Jamanra Boss Mechanics (Hooded One's Ward Beacon & Lightning Pylon Tethers)
  if (sandstormActive && wardBeacon) {
    ctx.save();
    const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.05;
    ctx.beginPath();
    ctx.arc(wardBeacon.x, wardBeacon.y, wardBeacon.radius * pulse, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(105, 212, 207, 0.16)";
    ctx.strokeStyle = "#a8f5e8";
    ctx.lineWidth = 3;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#a8f5e8";
    ctx.font = "bold 10px Cinzel";
    ctx.textAlign = "center";
    ctx.fillText("HOODED ONE'S WARD (SAFE)", wardBeacon.x, wardBeacon.y - wardBeacon.radius - 8);
    ctx.restore();
  }
  if (lightningPylons.length > 0 && activeBossEntity && activeBossEntity.type === "jamanra") {
    ctx.save();
    lightningPylons.forEach(py => {
      ctx.beginPath();
      ctx.moveTo(py.x, py.y - 16);
      ctx.lineTo(activeBossEntity.x, activeBossEntity.y - 24);
      ctx.strokeStyle = "rgba(255, 224, 125, 0.65)";
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
    });
    ctx.restore();
  }

  // 1.8 Render Conqueror Shrines, Vaal Blood Runes, Dormant Traps & XP Soul Shards
  shrines.forEach(s => {
    const col = s.faction === "Karui" ? "#ef4444" : s.faction === "Ezomyte" ? "#fbbf24" : "#10b981";
    const pulse = 1 + Math.sin(s.age * 0.1) * 0.12;
    ctx.save();
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius * pulse, 0, Math.PI * 2);
    ctx.fillStyle = `${col}22`;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.font = "bold 9px Cinzel";
    ctx.textAlign = "center";
    ctx.fillText(`⛩️ ${s.faction.toUpperCase()} SHRINE`, s.x, s.y - s.radius - 6);
    ctx.restore();
  });

  bloodRunes.forEach(r => {
    const pct = 1 - Math.max(0, r.timer / r.maxTimer);
    ctx.save();
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(220, 38, 38, ${0.12 + pct * 0.25})`;
    ctx.strokeStyle = pct > 0.7 ? "#fca5a5" : "#ef4444";
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius * pct, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(254, 202, 202, 0.75)";
    ctx.stroke();
    ctx.restore();
  });

  // 1.85 Render Boss Anti-Snipe Secondary Telegraphs (2P Co-Op)
  sniperTelegraphs.forEach(st => {
    const pct = 1 - Math.max(0, st.timer / (st.maxTimer || 1.05));
    const pulse = 0.75 + Math.sin(performance.now() * 0.025) * 0.25;
    ctx.save();
    // Dashed lock-on tether from boss
    ctx.beginPath();
    ctx.setLineDash([7, 6]);
    ctx.moveTo(st.bx, st.by);
    ctx.lineTo(st.x, st.y);
    ctx.strokeStyle = `rgba(244, 63, 94, ${0.45 + pct * 0.4})`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);

    // Outer danger ring
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(244, 63, 94, ${0.12 + pct * 0.22})`;
    ctx.strokeStyle = pct > 0.7 ? `rgba(255, 228, 230, ${pulse})` : "#f43f5e";
    ctx.lineWidth = 3;
    ctx.fill();
    ctx.stroke();

    // Converging inner detonation ring
    ctx.beginPath();
    ctx.arc(st.x, st.y, Math.max(6, st.radius * (1 - pct)), 0, Math.PI * 2);
    ctx.strokeStyle = "#e879f9";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Crosshair ticks
    ctx.beginPath();
    ctx.moveTo(st.x - 16, st.y); ctx.lineTo(st.x + 16, st.y);
    ctx.moveTo(st.x, st.y - 16); ctx.lineTo(st.x, st.y + 16);
    ctx.strokeStyle = "#fda4af";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#fda4af";
    ctx.font = "bold 10px Cinzel";
    ctx.textAlign = "center";
    ctx.fillText(st.label || "SNIPER LOCK!", st.x, st.y - st.radius - 8);
    ctx.restore();
  });

  // 1.86 Render 2P Co-Op Downed Revive Sigil Rings
  if (isCoopActive()) {
    getActivePlayers().forEach(tp => {
      if (!tp.isDowned) return;
      const revPct = Math.min(1, Math.max(0, (tp.reviveProgress || 0) / 2.5));
      ctx.save();
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, 78, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(250, 204, 21, 0.12)";
      ctx.strokeStyle = "rgba(250, 204, 21, 0.65)";
      ctx.lineWidth = 2.5;
      ctx.fill();
      ctx.stroke();

      if (revPct > 0) {
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 78, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * revPct);
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 5;
        ctx.stroke();
      }

      ctx.fillStyle = revPct > 0 ? "#34d399" : "#fde047";
      ctx.font = "bold 10px Cinzel";
      ctx.textAlign = "center";
      ctx.fillText(revPct > 0 ? `REVIVING ${Math.round(revPct * 100)}%` : "STAND IN RING TO REVIVE", tp.x, tp.y - 84);
      ctx.restore();
    });
  }

  dormantTraps.forEach((t, idx) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(t.x, t.y, 10, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(20, 83, 45, 0.85)";
    ctx.strokeStyle = "#4ade80";
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#bbf7d0";
    ctx.font = "bold 8px Inter";
    ctx.textAlign = "center";
    ctx.fillText(`#${idx + 1}`, t.x, t.y + 3);
    ctx.restore();
  });

  xpGems.forEach(g => g.draw());

  // 2. Render Ground loot items
  groundLoot.forEach(l => l.draw());

  // 2.5 Y-Sorted Painter's Depth Pass: 2.5D Props, Lightning Pylons, Enemies, Shades & Player
  const drawQueue = [];
  if (window.Engine25D) {
    Engine25D.getPropsForAct(currentAct).forEach(pr => {
      drawQueue.push({ sortY: pr.y, draw: () => Engine25D.drawProp(ctx, pr) });
    });
  }
  lightningPylons.forEach(py => {
    drawQueue.push({
      sortY: py.y,
      draw: () => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(py.x, py.y, py.radius, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 210, 87, 0.25)";
        ctx.strokeStyle = "#ffe07d";
        ctx.lineWidth = 3;
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffe07d";
        ctx.font = "bold 9px Cinzel";
        ctx.textAlign = "center";
        ctx.fillText(`LIGHTNING PYLON (${Math.max(0, Math.ceil(py.hp))})`, py.x, py.y - py.radius - 8);
        ctx.restore();
      }
    });
  });
  shades.forEach(sh => {
    drawQueue.push({
      sortY: sh.y,
      draw: () => {
        if (window.Engine25D && Engine25D.hasActor("hero_shadow")) {
          Engine25D.drawActor(ctx, "hero_shadow", "attack", player.dir4 || "S", performance.now() / 1000, sh.x, sh.y, 1.85, {
            alpha: Math.min(0.65, sh.life),
            auraColor: "rgba(179, 134, 242, 0.35)"
          });
        } else {
          ctx.save();
          ctx.globalAlpha = Math.min(0.65, sh.life);
          ctx.beginPath();
          ctx.arc(sh.x, sh.y, 20, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(168, 85, 247, 0.55)";
          ctx.fill();
          ctx.restore();
        }
        ctx.save();
        ctx.fillStyle = "#e879f9";
        ctx.font = "bold 8px Cinzel";
        ctx.textAlign = "center";
        ctx.fillText("SHADE", sh.x, sh.y - 44);
        ctx.restore();
      }
    });
  });
  enemies.forEach(e => {
    drawQueue.push({ sortY: e.y, draw: () => e.draw() });
  });
  drawQueue.push({ sortY: player.y, draw: () => drawPlayerCharacterFor(player, isCoopActive() ? `P1 • ${player.handle || "Host"}` : null) });
  if (isCoopActive() && player2) {
    drawQueue.push({ sortY: player2.y, draw: () => drawPlayerCharacterFor(player2, `P2 • ${player2.handle || "Ally"}`) });
  }
  drawQueue.sort((a, b) => a.sortY - b.sortY);
  for (let i = 0; i < drawQueue.length; i++) {
    drawQueue[i].draw();
  }

  // 4. Render projectiles
  projectiles.forEach(p => p.draw());
  enemyProjectiles.forEach(ep => ep.draw());

  // 4.5 Render Blade Vortex orbiting daggers
  if (player.skills.bladeVortex > 0) {
    const bladeCount = Math.min(6, 1 + player.skills.bladeVortex);
    const orbitR = 54 * player.aoeScale;
    for (let b = 0; b < bladeCount; b++) {
      const a = player.bladeVortexAngle + (b * Math.PI * 2) / bladeCount;
      const bx = player.x + Math.cos(a) * orbitR;
      const by = player.y + Math.sin(a) * orbitR;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = "#e879f9";
      ctx.shadowColor = "#c084fc";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(4, 5);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // 5. Render Particle animations & 2.5D VFX Sheets & Weather Atmosphere
  drawParticles();
  if (window.Engine25D) {
    Engine25D.drawVfx(ctx);
    Engine25D.drawAtmosphereWeather(ctx, canvas, currentAct, dtSeconds, sandstormActive);
  }

  // 6.5 Render Foreground Canopy Parallax Layer only when legacy forest background is active
  if (!window.Engine25D && canopyImg.complete && canopyImg.naturalWidth > 0) {
    const targetCanopyW = 2000;
    const canopyOffsetX = -(player.x - 800) * 0.20;
    const canopyDrawX = 800 - targetCanopyW / 2 + canopyOffsetX;
    
    ctx.save();
    ctx.globalAlpha = 0.90; // Solid 90% opacity!
    ctx.drawImage(canopyImg, canopyDrawX, 0, targetCanopyW, 250);
    ctx.restore();
  }

  // 7. Render fallback Boss Health Bar only if #bossHudBanner DOM element is missing
  const bossBannerEl = document.getElementById("bossHudBanner");
  if (!bossBannerEl && activeApeBoss && activeApeBoss.hp > 0 && !activeApeBoss.isDead) {
    ctx.save();
    ctx.globalAlpha = 0.45; // Sleek 45% translucent alpha overlay
    
    const barW = 800;
    const barH = 20;
    const barX = (canvas.width - barW) / 2;
    const barY = canvas.height - 60; // Placed at the very bottom center
    
    // Draw background panel
    ctx.fillStyle = "rgba(10, 8, 5, 0.75)";
    ctx.strokeStyle = "rgba(217, 119, 6, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.fillRect(barX, barY, barW, barH);
    ctx.strokeRect(barX, barY, barW, barH);
    
    // Draw HP Fill (Red/Gold glow)
    const ratio = activeApeBoss.introActive ? activeApeBoss.introHPProgress : (activeApeBoss.hp / activeApeBoss.maxHp);
    const fillW = barW * Math.min(1.0, Math.max(0.0, ratio));
    
    const grad = ctx.createLinearGradient(barX, barY, barX, barY + barH);
    grad.addColorStop(0, "#ef4444");
    grad.addColorStop(0.5, "#b91c1c");
    grad.addColorStop(1, "#7f1d1d");
    
    ctx.fillStyle = grad;
    ctx.fillRect(barX, barY, fillW, barH);
    
    // Draw segmented grid markers (for PoE boss look!)
    ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 10; i++) {
      const segX = barX + (barW / 10) * i;
      ctx.beginPath();
      ctx.moveTo(segX, barY);
      ctx.lineTo(segX, barY + barH);
      ctx.stroke();
    }
    
    // Draw name and subtitle
    ctx.fillStyle = "#fbbf24";
    ctx.font = "bold 15px Cinzel";
    ctx.textAlign = "center";
    
    const subtitle = activeApeBoss.introActive ? "🚨 PREPARING DESTRUCTION..." : (activeApeBoss.enraged ? "🔥 ENRAGED BOSS COMBOS ACTIVE! 🔥" : "Wielder of Seismic Slams");
    ctx.fillText(`OLE-APE PILLAR DEMON - ${subtitle}`, canvas.width / 2, barY - 8);
    
    ctx.restore();
  }

  // 8. Render full-screen red damage vignette if damageFlashIntensity > 0
  if (damageFlashIntensity > 0) {
    ctx.save();
    ctx.resetTransform();
    
    // Draw full-screen vignette
    const grad = ctx.createRadialGradient(
      canvas.width / 2, canvas.height / 2, canvas.height / 3,
      canvas.width / 2, canvas.height / 2, canvas.width / 2
    );
    grad.addColorStop(0, "rgba(239, 68, 68, 0)");
    grad.addColorStop(1, `rgba(185, 28, 28, ${damageFlashIntensity})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Also draw a subtle full screen solid flash
    ctx.fillStyle = `rgba(239, 68, 68, ${damageFlashIntensity * 0.25})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    ctx.restore();
  }

  // 9. Compact On-Canvas Combat Status Strip (Weapon, Darkness/E-CD, Rampage, Waystone, Ale IIR)
  ctx.save();
  const eqWpn = window.GLG_ARMORY_BRIDGE ? window.GLG_ARMORY_BRIDGE.getEquippedWeapon() : null;
  const specCd = player.class === "Shadow" ? player.shroudCooldown : player.class === "Witch" ? player.novaCooldown : player.spreadshotCooldown;
  const specLast = player.class === "Shadow" ? player.lastShroudTime : player.class === "Witch" ? player.lastNovaTime : player.lastSpreadshotTime;
  const specRem = Math.max(0, (specCd - (Date.now() - specLast)) / 1000);
  const specLabel = player.class === "Shadow"
    ? (player.stealthTimer > 0 ? `E: AMBUSH READY! (Darkness ${Math.floor(player.darkness)}/${player.maxDarkness})` : specRem > 0 ? `E Shroud: ${specRem.toFixed(1)}s` : `E Shroud: READY (Darkness ${Math.floor(player.darkness)})`)
    : player.class === "Witch"
      ? (specRem > 0 ? `E Bone Nova: ${specRem.toFixed(1)}s` : "E Bone Nova: READY")
      : (specRem > 0 ? `E Spreadshot: ${specRem.toFixed(1)}s` : "E Spreadshot: READY");

  const aleStacks = typeof window.getGuildAleStacks === "function" ? window.getGuildAleStacks() : 0;
  ctx.fillStyle = "rgba(10, 8, 6, 0.72)";
  ctx.strokeStyle = "rgba(212, 175, 55, 0.35)";
  ctx.lineWidth = 1;
  ctx.fillRect(16, canvas.height - 44, 690, 28);
  ctx.strokeRect(16, canvas.height - 44, 690, 28);
  ctx.fillStyle = "#fde68a";
  ctx.font = "bold 11px Inter";
  ctx.textAlign = "left";
  ctx.fillText(
    `⚔️ ${eqWpn ? eqWpn.name : "Starter"}  |  ${specLabel}  |  T${selectedWaystoneTier} Waystone${aleStacks > 0 ? `  |  🍺 +${aleStacks * 15}% IIR` : ""}${runStats.rampageKills >= 10 ? `  |  🔥 ${runStats.rampageKills} RAMPAGE` : ""}`,
    26,
    canvas.height - 26
  );
  ctx.restore();

  ctx.restore();
}

function drawPlayerCharacterFor(p, coopTag = null) {
  const { enemy } = findNearestAliveEnemy(p.x, p.y);
  let aimDx = p.vx;
  let aimDy = p.vy;
  if (Date.now() - (p.lastShotTime || 0) < 180) {
    if (p === player && aimMode === "cursor") {
      aimDx = mousePos.x - p.x;
      aimDy = mousePos.y - p.y;
      p.facingRight = mousePos.x >= p.x;
    } else if (enemy) {
      aimDx = enemy.x - p.x;
      aimDy = enemy.y - p.y;
      p.facingRight = enemy.x > p.x;
    } else if (p.vx !== 0) {
      p.facingRight = p.vx > 0;
    }
  } else if (p.vx !== 0) {
    p.facingRight = p.vx > 0;
  }

  if (window.Engine25D) {
    p.dir4 = Engine25D.vecToDir4(aimDx, aimDy, p.dir4 || "S");
  }

  const hero25dId = p.class === "Shadow" ? "hero_shadow" : p.class === "Witch" ? "hero_witch" : "hero_ranger";
  let alphaMult = 1.0;
  if (p.isDowned) alphaMult = 0.5;
  else if (p.stealthTimer > 0) alphaMult = 0.55;
  else if (p.invulnTimer > 0 && Math.floor(Date.now() / 55) % 2 === 0) alphaMult = 0.6;

  if (window.Engine25D && Engine25D.hasActor(hero25dId)) {
    let animName = "idle";
    if (p.hp <= 0 || p.isDowned) animName = "death";
    else if (Date.now() - (p.lastShotTime || 0) < 180) animName = "attack";
    else if (Math.abs(p.vx) > 0.1 || Math.abs(p.vy) > 0.1 || p.isRolling) animName = "walk";

    const auraCol = p.isDowned
      ? "rgba(239, 68, 68, 0.45)"
      : p.stealthTimer > 0
        ? "rgba(179, 134, 242, 0.42)"
        : p.frozen
          ? "rgba(105, 212, 207, 0.45)"
          : p.id === "p2"
            ? "rgba(52, 211, 153, 0.25)"
            : null;

    Engine25D.drawActor(
      ctx,
      hero25dId,
      animName,
      p.dir4 || "S",
      performance.now() / 1000,
      p.x,
      p.y,
      1.95,
      {
        alpha: alphaMult,
        auraColor: auraCol,
        holdLastFrame: p.hp <= 0 || p.isDowned,
        hitFlash: p.invulnTimer > 0.35 ? 0.75 : 0
      }
    );

    if (coopTag) {
      ctx.save();
      ctx.font = "bold 10px Cinzel";
      ctx.textAlign = "center";
      ctx.fillStyle = p.isDowned ? "#fca5a5" : (p.id === "p2" ? "#6ee7b7" : "#fde68a");
      ctx.fillText(p.isDowned ? `${coopTag} [DOWNED]` : coopTag, p.x, p.y - 48);
      ctx.restore();
    }
    return;
  }

  if (p === player) {
    drawPlayerCharacterFallback();
  } else {
    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fillStyle = p.class === "Shadow" ? "#3b0764" : p.class === "Witch" ? "#581c87" : "#0f766e";
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawPlayerCharacterFallback() {

  ctx.save();

  if (player.stealthTimer > 0) {
    ctx.globalAlpha = 0.52;
  } else if (player.invulnTimer > 0 && Math.floor(Date.now() / 55) % 2 === 0) {
    ctx.globalAlpha = 0.6;
  }

  // Apply horizontal flip for all sprite-backed classes when facing left!
  if (!player.facingRight) {
    ctx.translate(player.x, player.y);
    ctx.scale(-1, 1);
    ctx.translate(-player.x, -player.y);
  }

  if (player.frozen) {
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius + 4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(6, 182, 212, 0.4)";
    ctx.strokeStyle = "#22d3ee";
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
  }

  if (player.stealthTimer > 0) {
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius + 10, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(192, 132, 252, 0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const spriteKey = player.class === "Shadow" ? "shadow" : player.class === "Witch" ? "witch" : "ranger";
  const img = PlayerSprites[spriteKey];
  if (img && img.complete && img.naturalWidth > 0) {
    const cols = 8;
    const rows = 7;
    const frameW = img.naturalWidth / cols;
    const frameH = img.naturalHeight / rows;

    let activeRow = player.lastWalkRow !== undefined ? player.lastWalkRow : 0;
    if (player.hp <= 0) {
      activeRow = 1;
    } else if (player.isRolling) {
      activeRow = 6;
    } else if (Date.now() - player.lastShotTime < 150) {
      activeRow = 5;
    } else if (Math.abs(player.vx) > 0.1 || Math.abs(player.vy) > 0.1) {
      if (Math.abs(player.vy) > Math.abs(player.vx)) {
        activeRow = player.vy > 0 ? 0 : 2;
        player.lastWalkRow = activeRow;
      } else {
        activeRow = 4;
        player.lastWalkRow = activeRow;
      }
    }

    let activeCol = playerAnimFrame;
    if (player.hp <= 0) {
      activeCol = 7;
    } else if (player.isRolling) {
      const ratio = (player.rollDuration - player.rollTimer) / player.rollDuration;
      activeCol = Math.max(0, Math.min(7, Math.floor(ratio * 8)));
    } else if (Math.abs(player.vx) <= 0.1 && Math.abs(player.vy) <= 0.1 && Date.now() - player.lastShotTime >= 150) {
      activeCol = 0;
    }

    const srcX = activeCol * frameW;
    const srcY = activeRow * frameH;

    ctx.beginPath();
    ctx.ellipse(player.x, player.y + 27.5, 20, 7.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fill();

    const drawW = 95;
    const drawH = drawW * (frameH / frameW);
    ctx.drawImage(img, srcX, srcY, frameW, frameH, player.x - drawW / 2, player.y - drawH / 2 - 5, drawW, drawH);
  } else {
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
    ctx.fillStyle = player.class === "Shadow" ? "#3b0764" : player.class === "Witch" ? "#581c87" : "#0f766e";
    ctx.strokeStyle = "#ffd700";
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawParticles() {
  // Only pay the full-canvas blit cost when an active Slam Ring needs glass-lensing refraction!
  const hasSlamRing = particleEffects.some(p => p.isSlamRing);
  if (hasSlamRing) {
    if (!distortionCanvas) {
      distortionCanvas = document.createElement("canvas");
      distortionCtx = distortionCanvas.getContext("2d");
    }
    if (distortionCanvas.width !== canvas.width || distortionCanvas.height !== canvas.height) {
      distortionCanvas.width = canvas.width;
      distortionCanvas.height = canvas.height;
    }
    distortionCtx.clearRect(0, 0, canvas.width, canvas.height);
    distortionCtx.drawImage(canvas, 0, 0);
  }

  ctx.save();
  
  particleEffects.forEach(p => {
    if (p.isSlashArc) {
      const pct = 1 - p.age / p.maxAge;
      ctx.save();
      ctx.strokeStyle = p.color || "#34d399";
      ctx.globalAlpha = Math.max(0, pct);
      ctx.lineWidth = 4.5 * pct;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, p.angle - 0.85, p.angle + 0.85);
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (p.isBeam) {
      // Draw flashing laser beam line
      ctx.beginPath();
      ctx.moveTo(p.startX, p.startY);
      ctx.lineTo(p.endX, p.endY);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 4 * (1 - p.age / p.maxAge);
      ctx.stroke();
    } 
    else if (p.isSlamRing) {
      // Draw expanding shockwave circles with premium glass lensing refraction
      const pct = p.age / p.maxAge;
      const r = p.radius * pct;
      const ringWidth = 24 * (1 - pct); // gets narrower as it expands
      
      if (r > ringWidth && distortionCanvas && distortionCtx) {
        ctx.save();
        // Create a circular hollow ring clip path
        ctx.beginPath();
        // Outer circle (clockwise)
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2, false);
        // Inner circle (counter-clockwise)
        ctx.arc(p.x, p.y, r - ringWidth, 0, Math.PI * 2, true);
        ctx.clip();
        
        // Zoom and blit captured gameplay screen
        const scale = 1.08; // premium glass refraction zoom factor
        ctx.translate(p.x, p.y);
        ctx.scale(scale, scale);
        ctx.translate(-p.x, -p.y);
        ctx.drawImage(distortionCanvas, 0, 0);
        ctx.restore();
      }
      
      // Calculate smooth telegraphed HSL danger warning states (Yellow -> Orange -> Red flashing)
      let strokeColor;
      let shadowColor = "#eab308";
      
      if (pct < 0.4) {
        // Warning stage: soft yellow
        strokeColor = `rgba(253, 224, 71, ${0.85 * (1 - pct)})`;
      } else if (pct < 0.75) {
        // Transition stage: yellow smoothly interpolates to orange
        const ratio = (pct - 0.4) / 0.35;
        const rVal = Math.floor(253 + (249 - 253) * ratio);
        const gVal = Math.floor(224 + (115 - 224) * ratio);
        const bVal = Math.floor(71 + (22 - 71) * ratio);
        strokeColor = `rgba(${rVal}, ${gVal}, ${bVal}, ${0.85 * (1 - pct)})`;
        shadowColor = `rgb(${rVal}, ${gVal}, ${bVal})`;
      } else {
        // Critical danger stage: rapid red and white flashing
        const flash = Math.floor(Date.now() / 45) % 2 === 0;
        strokeColor = flash ? `rgba(239, 68, 68, ${0.95 * (1 - pct)})` : `rgba(254, 226, 226, ${0.85 * (1 - pct)})`;
        shadowColor = "#ef4444";
      }
      
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = (pct >= 0.75 ? 6 : 4) * (1 - pct);
      
      // Add glowing energy bloom
      ctx.shadowColor = shadowColor;
      ctx.shadowBlur = 15 * (1 - pct);
      ctx.stroke();
      ctx.shadowBlur = 0; // reset
    } 
    else if (p.isAmbientLeaf) {
      // Draw simple organic pointed leaves drifting with wind
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.radius * 1.8, p.radius * 0.8, 0, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = 0.55; // semi-translucent for depth
      ctx.fill();
      ctx.restore();
    }
    else if (p.isProjectileTrail) {
      // Draw small glowing particle trails
      const pct = p.age / p.maxAge;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * (1 - pct), 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 5 * (1 - pct);
      ctx.fill();
      ctx.shadowBlur = 0; // reset
    }
    else if (p.isTrail) {
      const opacity = 1 - (p.age / p.maxAge);
      ctx.beginPath();
      ctx.arc(p.x, p.y, player.radius * 0.95, 0, Math.PI * 2);
      ctx.fillStyle = p.color.replace("0.42", (0.42 * opacity).toFixed(2)).replace("0.45", (0.45 * opacity).toFixed(2));
      ctx.fill();
    }
    else {
      // Standard floating texts
      ctx.font = "bold 8.5px Inter";
      ctx.fillStyle = p.color;
      ctx.textAlign = "center";
      ctx.fillText(p.text, p.x, p.y);
    }
  });

  ctx.restore();
}

function drawHUD() {
  const localP = getLocalPlayer();
  const hpPct = Math.min(100, Math.max(0, (localP.hp / Math.max(1, localP.maxHp)) * 100));
  const xpPct = Math.min(100, Math.max(0, (player.xp / Math.max(1, player.maxXp)) * 100));
  
  const healthBar = document.getElementById("gameHealthBar");
  if (healthBar) {
    healthBar.style.width = `${hpPct}%`;
    if (localP.poisonRemaining > 0) {
      healthBar.style.background = "linear-gradient(90deg, #3f6212 0%, #84cc16 100%)";
      healthBar.style.boxShadow = "0 0 10px rgba(132, 204, 22, 0.4)";
    } else {
      healthBar.style.background = "";
      healthBar.style.boxShadow = "";
    }
  }
  const esSuffix = localP.maxEs > 0 ? ` | ES: ${Math.ceil(localP.es)}/${localP.maxEs}` : "";
  const hpLabel = localP.isDowned ? "DOWNED — WAIT FOR REVIVE" : `HP: ${Math.ceil(localP.hp)}/${localP.maxHp}${esSuffix}`;
  document.getElementById("gameHealthText").textContent = hpLabel;
  
  document.getElementById("gameXpBar").style.width = `${xpPct}%`;
  document.getElementById("gameXpText").textContent = `XP: Level ${player.level} (${Math.floor(xpPct)}%)`;

  // Update 2P Co-Op Ally HUD Card
  const allyCard = document.getElementById("coopAllyHud");
  if (allyCard) {
    const ally = getAllyPlayer();
    if (isCoopActive() && ally) {
      allyCard.classList.remove("hidden");
      allyCard.classList.toggle("is-downed", Boolean(ally.isDowned));
      const aName = document.getElementById("coopAllyName");
      const aBadge = document.getElementById("coopAllyStatusBadge");
      const aBar = document.getElementById("coopAllyHealthBar");
      const aText = document.getElementById("coopAllyHealthText");
      if (aName) aName.textContent = `${ally.handle || "ALLY"} • ${ally.class}`;
      if (aBadge) aBadge.textContent = ally.isDowned ? "DOWNED!" : "ONLINE";
      const aPct = Math.min(100, Math.max(0, (ally.hp / Math.max(1, ally.maxHp)) * 100));
      if (aBar) aBar.style.width = `${aPct}%`;
      if (aText) aText.textContent = ally.isDowned ? "REVIVE RING" : `${Math.ceil(ally.hp)}/${ally.maxHp}`;
    } else {
      allyCard.classList.add("hidden");
    }
  }
  syncBossHudBanner();
}

function drawLevelUpScreen() {
  ctx.save();
  
  ctx.fillStyle = "rgba(10, 8, 5, 0.88)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(217, 119, 6, 0.35)";
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  
  const isAsc = player.level === 5 && !player.ascendancy;
  ctx.fillStyle = isAsc ? "#e879f9" : "#ffd700";
  ctx.font = "bold 24px Cinzel";
  ctx.textAlign = "center";
  ctx.fillText(isAsc ? "CHOOSE YOUR ASCENDANCY TRIAL" : "CHOOSE YOUR REWARD EXILE", canvas.width / 2, 55);
  
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "12px Inter";
  ctx.fillText(isAsc ? "Permanent class specialization unlocked at Level 5!" : "Select a skill/support gem, spend 10 Exalted for a 2x Corrupted roll, or Reroll for 1 Chaos!", canvas.width / 2, 82);
  
  const cardW = 240;
  const cardH = 340;
  const y = 260;
  const spacing = 50;
  const count = levelUpChoices.length;
  const startX = (1600 - (count * cardW + (count - 1) * spacing)) / 2;
  
  for (let i = 0; i < count; i++) {
    const choice = levelUpChoices[i];
    const x = startX + i * (cardW + spacing);
    choice.x = x; choice.y = y; choice.w = cardW; choice.h = cardH;
    
    const isHovered = (mousePos.x >= x && mousePos.x <= x + cardW && mousePos.y >= y && mousePos.y <= y + cardH);
    ctx.fillStyle = isHovered ? "rgba(45, 26, 8, 0.95)" : "rgba(21, 13, 4, 0.9)";
    ctx.strokeStyle = isAsc ? "#c084fc" : isHovered ? "#fbbf24" : "#d97706";
    ctx.lineWidth = isHovered ? 2.5 : 1.5;
    ctx.fillRect(x, y, cardW, cardH);
    ctx.strokeRect(x, y, cardW, cardH);
    
    ctx.font = "40px Arial";
    ctx.fillText(choice.icon, x + cardW / 2, y + 60);
    ctx.fillStyle = isHovered ? "#fff" : "#fbbf24";
    ctx.font = "bold 16px Cinzel";
    ctx.fillText(choice.title, x + cardW / 2, y + 115);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "12px Inter";
    ctx.fillText(choice.desc, x + cardW / 2, y + 150);
    
    const btnStdX = x + 20, btnStdY = y + 190, btnStdW = cardW - 40, btnStdH = 45;
    const isHoveredStd = (mousePos.x >= btnStdX && mousePos.x <= btnStdX + btnStdW && mousePos.y >= btnStdY && mousePos.y <= btnStdY + btnStdH);
    ctx.fillStyle = isHoveredStd ? "rgba(16, 185, 129, 0.25)" : "rgba(0,0,0,0.5)";
    ctx.strokeStyle = isHoveredStd ? "#10b981" : "#059669";
    ctx.fillRect(btnStdX, btnStdY, btnStdW, btnStdH);
    ctx.strokeRect(btnStdX, btnStdY, btnStdW, btnStdH);
    ctx.fillStyle = isHoveredStd ? "#34d399" : "#a7f3d0";
    ctx.font = "bold 13px Cinzel";
    ctx.fillText(choice.standard, btnStdX + btnStdW / 2, btnStdY + 28);
    
    const btnExX = x + 20, btnExY = y + 255, btnExW = cardW - 40, btnExH = 50;
    const hasExalts = (playerStash.exalted >= 10);
    const isHoveredEx = (hasExalts && mousePos.x >= btnExX && mousePos.x <= btnExX + btnExW && mousePos.y >= btnExY && mousePos.y <= btnExY + btnExH);
    ctx.fillStyle = hasExalts ? (isHoveredEx ? "rgba(245, 158, 11, 0.35)" : "rgba(67, 20, 7, 0.65)") : "rgba(40, 40, 40, 0.4)";
    ctx.strokeStyle = hasExalts ? (isHoveredEx ? "#fbbf24" : "#f97316") : "#4b5563";
    ctx.fillRect(btnExX, btnExY, btnExW, btnExH);
    ctx.strokeRect(btnExX, btnExY, btnExW, btnExH);
    if (hasExalts) {
      ctx.fillStyle = isHoveredEx ? "#fff" : "#fdba74";
      ctx.font = "bold 13px Cinzel";
      ctx.fillText(choice.exalted, btnExX + btnExW / 2, btnExY + 22);
      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 11px Inter";
      ctx.fillText("COSTS 10 👑 EXALTED", btnExX + btnExW / 2, btnExY + 38);
    } else {
      ctx.fillStyle = "#6b7280";
      ctx.font = "bold 13px Cinzel";
      ctx.fillText("EXALTED LOCKED", btnExX + btnExW / 2, btnExY + 22);
      ctx.font = "11px Inter";
      ctx.fillText(`NEEDS 10 👑 (HAVE ${playerStash.exalted})`, btnExX + btnExW / 2, btnExY + 37);
    }
  }

  // Chaos Reroll button (1 Chaos Orb)
  if (!isAsc) {
    const rx = 680, ry = 635, rw = 240, rh = 44;
    const canChaos = playerStash.chaos >= 1;
    const hovChaos = canChaos && mousePos.x >= rx && mousePos.x <= rx + rw && mousePos.y >= ry && mousePos.y <= ry + rh;
    ctx.fillStyle = canChaos ? (hovChaos ? "rgba(168, 85, 247, 0.35)" : "rgba(38, 18, 58, 0.75)") : "rgba(30, 30, 30, 0.45)";
    ctx.strokeStyle = canChaos ? "#c084fc" : "#4b5563";
    ctx.lineWidth = 1.5;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.fillStyle = canChaos ? "#f3e8ff" : "#6b7280";
    ctx.font = "bold 13px Cinzel";
    ctx.fillText(`🌀 CHAOS REROLL (1c • HAVE ${playerStash.chaos})`, rx + rw / 2, ry + 27);
  }

  // 2P Co-Op waiting banner when local player already locked in their pick
  const waitingForAlly = (coopMode && coopRole === "guest" && guestPickedUpgrade) ||
    (isCoopActive() && coopRole === "host" && coopLevelUpState.active && coopLevelUpState.p1Picked && !coopLevelUpState.p2Picked);
  if (waitingForAlly) {
    const secs = Math.max(0, Math.ceil(((coopLevelUpState.deadline || Date.now()) - Date.now()) / 1000));
    ctx.fillStyle = "rgba(8, 12, 18, 0.86)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#34d399";
    ctx.font = "bold 26px Cinzel";
    ctx.textAlign = "center";
    ctx.fillText("UPGRADE LOCKED IN", canvas.width / 2, canvas.height / 2 - 18);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "15px Inter";
    ctx.fillText(`Waiting for ally's pick... (${secs}s)`, canvas.width / 2, canvas.height / 2 + 18);
  }
  
  ctx.restore();
}


// ==========================================================================
// 11. GAME LOOPS MANAGERS & RESETS
// ==========================================================================

// Gothic glassmorphic pause screen overlay drawing
function drawPauseOverlay() {
  ctx.save();
  // Semi-transparent overlay to darken play area
  ctx.fillStyle = "rgba(10, 8, 6, 0.75)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  
  // Imposing Red/Gold Pause Header
  ctx.fillStyle = "#fbbf24";
  ctx.font = "bold 44px Cinzel";
  ctx.textAlign = "center";
  ctx.fillText("GRIND TEMPORARILY SUSPENDED", canvas.width / 2, canvas.height / 2 - 40);
  
  // Retro secondary message
  ctx.fillStyle = "#cbd5e1";
  ctx.font = "bold 22px Cinzel";
  ctx.fillText("PRESS 'P' OR CLICK RESUME TO AWAKEN", canvas.width / 2, canvas.height / 2 + 20);
  ctx.restore();
}

// ==========================================================================
// 10.5 2-PLAYER CO-OP HOST SIMULATION, SNAPSHOT & GUEST PREDICTION
// ==========================================================================

function updatePlayer2OnHost() {
  if (!isCoopActive() || coopRole !== "host" || !player2) return;
  const p2 = player2;
  const now = Date.now();

  if (p2.invulnTimer > 0) p2.invulnTimer = Math.max(0, p2.invulnTimer - dtSeconds);
  if (p2.stealthTimer > 0) {
    p2.stealthTimer = Math.max(0, p2.stealthTimer - dtSeconds);
    p2.darkness = Math.min(p2.maxDarkness, (p2.darkness || 0) + 14 * dtSeconds);
  } else if (p2.darkness > 0) {
    p2.darkness = Math.max(0, p2.darkness - 2.5 * dtSeconds);
  }

  if (p2.isDowned || p2.hp <= 0) {
    p2.vx = 0;
    p2.vy = 0;
    return;
  }

  const inp = p2.input || { mx: 0, my: 0, aimX: 800, aimY: 450, aimMode: "auto" };

  // Handle queued Dodge Roll for P2
  if (inp.rollQueued && !p2.isRolling && !p2.frozen && now - p2.lastRollTime >= p2.rollCooldown) {
    inp.rollQueued = false;
    let rdx = inp.mx || 0;
    let rdy = inp.my || 0;
    if (rdx === 0 && rdy === 0) rdy = 1;
    const rlen = Math.hypot(rdx, rdy) || 1;
    p2.isRolling = true;
    p2.rollTimer = p2.rollDuration;
    p2.rollVx = (rdx / rlen) * p2.speed * p2.rollSpeedMultiplier;
    p2.rollVy = (rdy / rlen) * p2.speed * p2.rollSpeedMultiplier;
    p2.lastRollTime = now;
  } else {
    inp.rollQueued = false;
  }

  // Handle queued Signature Skill (E) for P2
  if (inp.skillQueued && !p2.frozen) {
    inp.skillQueued = false;
    if (p2.class === "Shadow" && now - p2.lastShroudTime >= p2.shroudCooldown * p2.cdrMult) {
      p2.lastShroudTime = now;
      p2.stealthTimer = 2.4;
      p2.darkness = Math.min(p2.maxDarkness, (p2.darkness || 0) + 12);
      if (shades.length < (player.maxShades + p2.maxShades)) {
        shades.push({ x: p2.x, y: p2.y, life: 4.5, fireTimer: 0.2, ownerId: "p2" });
      }
      particleEffects.push({ x: p2.x, y: p2.y - 20, text: "🌑 P2 SHROUD!", color: "#c084fc", age: 0, maxAge: 45 });
    } else if (p2.class === "Witch" && now - p2.lastNovaTime >= p2.novaCooldown * p2.cdrMult) {
      p2.lastNovaTime = now;
      p2.lastShotTime = now;
      const bolts = 10 + (p2.extraProjectiles || 0) * 2;
      for (let i = 0; i < bolts; i++) {
        const ang = (i / bolts) * Math.PI * 2;
        projectiles.push(new GameProjectile(p2.x, p2.y, Math.cos(ang) * 5.2, Math.sin(ang) * 5.2, "#c084fc", Math.round(p2.damage * 1.45 * 10) / 10, true, { appliesDespair: true, chainCount: 1 + (p2.extraChain || 0), ownerId: "p2" }));
      }
      if (window.Engine25D) Engine25D.spawnVfx("chaos_nova", p2.x, p2.y, { scale: 2.3 });
    } else if (p2.class === "Ranger" && now - p2.lastSpreadshotTime >= p2.spreadshotCooldown * p2.cdrMult) {
      p2.lastSpreadshotTime = now;
      p2.lastShotTime = now;
      const { enemy } = findNearestAliveEnemy(p2.x, p2.y);
      const shotAng = inp.aimMode === "cursor" ? Math.atan2(inp.aimY - p2.y, inp.aimX - p2.x) : (enemy ? Math.atan2(enemy.y - p2.y, enemy.x - p2.x) : 0);
      const numArrows = 8 + (p2.extraProjectiles || 0);
      for (let i = 0; i < numArrows; i++) {
        const ang = shotAng - 0.7 + (i / Math.max(1, numArrows - 1)) * 1.4;
        projectiles.push(new GameProjectile(p2.x, p2.y, Math.cos(ang) * 7.4, Math.sin(ang) * 7.4, "#38bdf8", Math.round(p2.damage * 1.3 * 10) / 10, false, { pierceCount: 3 + (p2.extraPierce || 0), ownerId: "p2" }));
      }
    }
  } else {
    inp.skillQueued = false;
  }

  // Movement
  if (p2.isRolling) {
    p2.x += p2.rollVx * dt60;
    p2.y += p2.rollVy * dt60;
    p2.rollTimer -= dt60;
    if (p2.rollTimer <= 0) p2.isRolling = false;
  } else if (!p2.frozen) {
    const slowMult = Math.max(0.45, 1 - (p2.slowStacks || 0) * 0.12);
    const stealthBoost = p2.stealthTimer > 0 ? 1.2 : 1.0;
    const len = Math.hypot(inp.mx || 0, inp.my || 0);
    if (len > 0.05) {
      p2.vx = ((inp.mx || 0) / len) * p2.speed * slowMult;
      p2.vy = ((inp.my || 0) / len) * p2.speed * slowMult;
    } else {
      p2.vx = 0;
      p2.vy = 0;
    }
    p2.x += p2.vx * stealthBoost * dt60;
    p2.y += p2.vy * stealthBoost * dt60;
  }

  p2.x = Math.max(p2.radius, Math.min(canvas.width - p2.radius, p2.x));
  p2.y = Math.max(getPlayfieldMinY(p2.radius), Math.min(canvas.height - p2.radius, p2.y));

  // Auto-shooting for P2 (tags ownerId: "p2" for Boss Aggro!)
  if (now - p2.lastShotTime >= p2.shotCooldown) {
    const { enemy } = findNearestAliveEnemy(p2.x, p2.y);
    const hasTarget = inp.aimMode === "cursor" || Boolean(enemy);
    if (hasTarget) {
      const ang = inp.aimMode === "cursor"
        ? Math.atan2(inp.aimY - p2.y, inp.aimX - p2.x)
        : Math.atan2(enemy.y - p2.y, enemy.x - p2.x);
      p2.lastShotTime = now;
      const isCrit = Math.random() < p2.critChance;
      const dmg = Math.round((isCrit ? p2.damage * p2.critMult : p2.damage) * 10) / 10;

      if (p2.class === "Shadow") {
        const count = 2 + (p2.extraProjectiles || 0);
        const startAng = ang - (0.14 * (count - 1)) / 2;
        for (let i = 0; i < count; i++) {
          const a = startAng + i * 0.14;
          projectiles.push(new GameProjectile(p2.x, p2.y, Math.cos(a) * 7.4, Math.sin(a) * 7.4, isCrit ? "#e879f9" : "#34d399", dmg, false, { isDagger: true, isCrit, appliesPoison: true, pierceCount: 1 + (p2.extraPierce || 0), chainCount: p2.extraChain || 0, ownerId: "p2" }));
        }
      } else if (p2.class === "Witch") {
        const count = 3 + (p2.extraProjectiles || 0);
        for (let i = 0; i < count; i++) {
          const jitter = (i - (count - 1) / 2) * 0.25;
          projectiles.push(new GameProjectile(p2.x, p2.y, Math.cos(ang + jitter) * 3.2, Math.sin(ang + jitter) * 3.2, isCrit ? "#e879f9" : "#22d3ee", dmg, true, { isCrit, pierceCount: p2.extraPierce || 0, chainCount: 1 + (p2.extraChain || 0), ownerId: "p2" }));
        }
      } else {
        const count = 3 + (p2.extraProjectiles || 0);
        const startAng = ang - (0.16 * (count - 1)) / 2;
        for (let i = 0; i < count; i++) {
          const a = startAng + i * 0.16;
          projectiles.push(new GameProjectile(p2.x, p2.y, Math.cos(a) * 6.8, Math.sin(a) * 6.8, isCrit ? "#fde047" : "#38bdf8", dmg, false, { isCrit, appliesPoison: p2.ascendancy === "Pathfinder", pierceCount: 2 + (p2.extraPierce || 0), chainCount: p2.extraChain || 0, ownerId: "p2" }));
        }
      }
    }
  }

  // ES recharge & HP regen for P2
  const secSinceDmg = (now - (p2.lastDamageTime || 0)) / 1000;
  if (p2.maxEs > 0 && p2.es < p2.maxEs && secSinceDmg >= 3.5) {
    p2.es = Math.min(p2.maxEs, p2.es + (6 + p2.maxEs * 0.25) * dtSeconds);
  }
  if (p2.hp > 0 && p2.hp < p2.maxHp && secSinceDmg >= 4.5) {
    p2.hp = Math.min(p2.maxHp, p2.hp + 0.02 * dt60);
  }
  if (p2.poisonRemaining > 0 && p2.hp > 0) {
    const tickAmt = Math.min(p2.poisonRemaining, 0.08 * dt60);
    p2.hp = Math.max(0, p2.hp - tickAmt);
    p2.poisonRemaining -= tickAmt;
    if (p2.hp <= 0) applyPlayerDamageFor(p2, 1, "POISON");
  }
  if (sandstormActive && wardBeacon && !p2.isRolling && p2.invulnTimer <= 0) {
    if (Math.hypot(p2.x - wardBeacon.x, p2.y - wardBeacon.y) > wardBeacon.radius) {
      p2._sandTick = (p2._sandTick || 0.95) - dtSeconds;
      if (p2._sandTick <= 0) {
        p2._sandTick = 0.95;
        applyPlayerDamageFor(p2, 4, "SANDSTORM -4");
      }
    }
  }
}

function packPlayerState(p) {
  return {
    x: Math.round(p.x),
    y: Math.round(p.y),
    vx: Math.round(p.vx * 10) / 10,
    vy: Math.round(p.vy * 10) / 10,
    hp: Math.round(p.hp),
    mhp: Math.round(p.maxHp),
    es: Math.round(p.es),
    mes: Math.round(p.maxEs),
    cls: p.class,
    dir: p.dir4 || "S",
    rol: p.isRolling ? 1 : 0,
    sth: p.stealthTimer > 0 ? 1 : 0,
    dwn: p.isDowned ? 1 : 0,
    rev: Math.round((p.reviveProgress || 0) * 100) / 100,
    inv: p.invulnTimer > 0 ? 1 : 0,
    lvl: player.level,
    xp: Math.round(player.xp),
    mxp: Math.round(player.maxXp),
    hdl: p.handle || "Exile"
  };
}

function buildCoopSnapshot() {
  const boss = activeBossEntity || activeApeBoss;
  let bossHud = null;
  if (boss && boss.active && !boss.isDead && boss.hp > 0) {
    const tName = boss.primaryTargetId === "p2" ? (player2?.handle || "P2") : (player.handle || "P1");
    bossHud = {
      name: boss.bossTitle || "WRAECLAST BOSS",
      phase: `${boss.bossPhaseLabel || "PHASE 1"} • AGGRO: ${tName.toUpperCase()}`,
      ratio: boss.introActive ? (boss.introHPProgress || 0) : (boss.hp / Math.max(1, boss.maxHp))
    };
  }
  return {
    act: currentAct,
    w: Math.max(1, wave - (lastWaveSpawnTime > 0 ? 1 : 0)),
    ss: sandstormActive ? 1 : 0,
    wb: wardBeacon ? [Math.round(wardBeacon.x), Math.round(wardBeacon.y), Math.round(wardBeacon.radius)] : null,
    bh: bossHud,
    p1: packPlayerState(player),
    p2: player2 ? packPlayerState(player2) : null,
    en: enemies.slice(0, 90).map(e => [
      e.netId, e.type, Math.round(e.x), Math.round(e.y), Math.round(e.hp), Math.round(e.maxHp),
      e.dir4 || "S", e.isDead ? 1 : 0, e.isElite ? (e.eliteMod || "ELITE") : "", e.attackAnimTimer > 0 ? 1 : 0
    ]),
    pr: projectiles.slice(0, 90).map(p => [Math.round(p.x), Math.round(p.y), Math.round(p.vx * 10) / 10, Math.round(p.vy * 10) / 10, p.color, p.isSpark ? 1 : 0, p.isDagger ? 1 : 0]),
    ep: enemyProjectiles.slice(0, 60).map(ep => [Math.round(ep.x), Math.round(ep.y), ep.color, ep.radius]),
    gl: groundLoot.slice(0, 50).map(l => [Math.round(l.x), Math.round(l.y), l.key]),
    xg: xpGems.slice(0, 60).map(g => [Math.round(g.x), Math.round(g.y), g.isRare ? 1 : 0]),
    sh: shades.map(s => [Math.round(s.x), Math.round(s.y), Math.round(s.life * 10) / 10]),
    tr: dormantTraps.map(t => [Math.round(t.x), Math.round(t.y)]),
    sr: shrines.map(s => [Math.round(s.x), Math.round(s.y), s.faction, s.radius]),
    br: bloodRunes.map(r => [Math.round(r.x), Math.round(r.y), r.radius, Math.round(r.timer * 100) / 100, r.maxTimer]),
    py: lightningPylons.map(py => [Math.round(py.x), Math.round(py.y), Math.round(py.hp), py.maxHp, py.radius]),
    st: sniperTelegraphs.map(s => [Math.round(s.x), Math.round(s.y), Math.round(s.bx), Math.round(s.by), s.radius, Math.round(s.timer * 100) / 100, s.maxTimer, s.label])
  };
}

function applyPackedPlayer(target, pkt, isLocalPredicted) {
  if (!target || !pkt) return;
  if (isLocalPredicted) {
    target.x += (pkt.x - target.x) * 0.38;
    target.y += (pkt.y - target.y) * 0.38;
  } else {
    target.x += (pkt.x - target.x) * 0.45;
    target.y += (pkt.y - target.y) * 0.45;
  }
  target.vx = pkt.vx;
  target.vy = pkt.vy;
  target.hp = pkt.hp;
  target.maxHp = pkt.mhp;
  target.es = pkt.es;
  target.maxEs = pkt.mes;
  target.class = pkt.cls;
  target.dir4 = pkt.dir;
  target.isRolling = Boolean(pkt.rol);
  target.stealthTimer = pkt.sth ? 1 : 0;
  target.isDowned = Boolean(pkt.dwn);
  target.reviveProgress = pkt.rev || 0;
  target.invulnTimer = pkt.inv ? 0.3 : 0;
  target.handle = pkt.hdl || target.handle;
}

function applyCoopSnapshotOnGuest(snap) {
  if (!snap || coopRole !== "guest") return;
  currentAct = snap.act || 1;
  wave = (snap.w || 1) + 1;
  const waveEl = document.getElementById("gameWaveText");
  if (waveEl) waveEl.textContent = snap.w || 1;
  sandstormActive = Boolean(snap.ss);
  wardBeacon = snap.wb ? { x: snap.wb[0], y: snap.wb[1], radius: snap.wb[2] } : null;
  guestBossHud = snap.bh || null;

  if (snap.p1) {
    player.level = snap.p1.lvl || player.level;
    player.xp = snap.p1.xp || 0;
    player.maxXp = snap.p1.mxp || 28;
    applyPackedPlayer(player, snap.p1, false);
  }
  if (snap.p2 && player2) {
    player2.level = snap.p2.lvl || player2.level;
    applyPackedPlayer(player2, snap.p2, true);
  }

  // Reconcile enemies by netId for smooth rendering
  const byId = new Map();
  enemies.forEach(e => byId.set(e.netId, e));
  const nextEnemies = [];
  (snap.en || []).forEach(row => {
    const [id, type, x, y, hp, mhp, dir, dead, elMod, atk] = row;
    let e = byId.get(id);
    if (!e) {
      e = new Enemy(x, y, type, Boolean(elMod));
      e.netId = id;
    }
    e.x += (x - e.x) * 0.45;
    e.y += (y - e.y) * 0.45;
    e.hp = hp;
    e.maxHp = mhp;
    e.dir4 = dir;
    e.isDead = Boolean(dead);
    e.eliteMod = elMod || null;
    e.isElite = Boolean(elMod);
    e.attackAnimTimer = atk ? 0.2 : 0;
    e.animTime += dtSeconds;
    nextEnemies.push(e);
  });
  enemies = nextEnemies;

  projectiles = (snap.pr || []).map(r => new GameProjectile(r[0], r[1], r[2], r[3], r[4], 1, Boolean(r[5]), { isDagger: Boolean(r[6]) }));
  enemyProjectiles = (snap.ep || []).map(r => new EnemyProjectile(r[0], r[1], 0, 0, r[2], 1, r[3]));
  groundLoot = (snap.gl || []).map(r => new GroundLoot(r[0], r[1], r[2]));
  xpGems = (snap.xg || []).map(r => new XpGem(r[0], r[1], 1, Boolean(r[2])));
  shades = (snap.sh || []).map(r => ({ x: r[0], y: r[1], life: r[2] }));
  dormantTraps = (snap.tr || []).map(r => ({ x: r[0], y: r[1] }));
  shrines = (snap.sr || []).map(r => ({ x: r[0], y: r[1], faction: r[2], radius: r[3], age: 10 }));
  bloodRunes = (snap.br || []).map(r => ({ x: r[0], y: r[1], radius: r[2], timer: r[3], maxTimer: r[4] }));
  lightningPylons = (snap.py || []).map(r => ({ x: r[0], y: r[1], hp: r[2], maxHp: r[3], radius: r[4] }));
  sniperTelegraphs = (snap.st || []).map(r => ({ x: r[0], y: r[1], bx: r[2], by: r[3], radius: r[4], timer: r[5], maxTimer: r[6], label: r[7] }));
}

function sendGuestInputIfDue(forceRoll = false, forceSkill = false) {
  if (!coopMode || coopRole !== "guest" || !window.GLGCoop) return;
  const now = performance.now();
  if (!forceRoll && !forceSkill && now - lastInputSendTime < 33) return;
  lastInputSendTime = now;

  let mx = 0, my = 0;
  if (keys.w || keys.ArrowUp) my -= 1;
  if (keys.s || keys.ArrowDown) my += 1;
  if (keys.a || keys.ArrowLeft) mx -= 1;
  if (keys.d || keys.ArrowRight) mx += 1;
  if (joystickActive) { mx = joystickMoveX; my = joystickMoveY; }

  window.GLGCoop.sendInput({
    mx: Math.round(mx * 100) / 100,
    my: Math.round(my * 100) / 100,
    aimX: Math.round(mousePos.x),
    aimY: Math.round(mousePos.y),
    aimMode,
    roll: Boolean(forceRoll),
    skill: Boolean(forceSkill)
  });
}

function wireCoopNetworkEvents() {
  if (!window.GLGCoop) return;

  window.GLGCoop.on("p2Input", (pkt) => {
    if (!player2 || coopRole !== "host") return;
    player2.input.mx = Number(pkt.mx) || 0;
    player2.input.my = Number(pkt.my) || 0;
    player2.input.aimX = Number(pkt.aimX) || 800;
    player2.input.aimY = Number(pkt.aimY) || 450;
    player2.input.aimMode = pkt.aimMode === "cursor" ? "cursor" : "auto";
    if (pkt.roll) player2.input.rollQueued = true;
    if (pkt.skill) player2.input.skillQueued = true;
  });

  window.GLGCoop.on("p2UpgradePick", (pkt) => {
    if (!player2 || coopRole !== "host" || !coopLevelUpState.active) return;
    if (pkt.reroll) {
      const fresh = rollLevelUpCardsFor(player2);
      coopLevelUpState.p2Choices = fresh;
      window.GLGCoop.sendEvent({ kind: "LEVEL_UP_REROLL", choices: fresh });
      return;
    }
    coopLevelUpState.p2Picked = true;
    coopLevelUpState.p2Choice = { type: pkt.type, isExalted: Boolean(pkt.isExalted) };
  });

  window.GLGCoop.on("stateSnap", (snap) => {
    if (coopMode && coopRole === "guest") {
      applyCoopSnapshotOnGuest(snap);
    }
  });

  window.GLGCoop.on("event", (ev) => {
    if (!ev || coopRole !== "guest") return;
    if (ev.kind === "LOOT_PICKUP" && ev.key && CURRENCY_CONFIG[ev.key]) {
      playerStash[ev.key]++;
      lifetimeStash[ev.key]++;
      saveLifetimeStash();
      updateStashTabUI();
      particleEffects.push({ x: ev.x || 800, y: ev.y || 450, text: `+1 ${CURRENCY_CONFIG[ev.key].name}!`, color: CURRENCY_CONFIG[ev.key].color, age: 0, maxAge: 38 });
    } else if (ev.kind === "WEAPON_DROP" && window.GuildCore && window.GLG_ARMORY_BRIDGE) {
      const wpn = GuildCore.armory.rollWeaponDrop(ev.wave || wave, ev.source || "boss", getEffectiveRarityBonus());
      GLG_ARMORY_BRIDGE.grantDroppedWeapon(wpn);
      particleEffects.push({ x: player2 ? player2.x : 800, y: (player2 ? player2.y : 450) - 24, text: `⚔️ LOOTED: ${wpn.rarity.toUpperCase()} ${wpn.name}!`, color: "#fde047", age: 0, maxAge: 75 });
    } else if (ev.kind === "P2_HIT") {
      damageFlashIntensity = 0.45;
      triggerCameraShake(14, 6);
      if (!gameMuted) playRipAudioFallback();
    } else if (ev.kind === "LEVEL_UP_START") {
      currentGameState = GameState.LEVEL_UP;
      levelUpChoices = ev.choices || [];
      guestPickedUpgrade = false;
      coopLevelUpState.deadline = ev.deadline || (Date.now() + 15000);
      const hud = document.querySelector(".game-ui-overlay");
      if (hud) hud.classList.add("hidden");
      if (!gameMuted) try { playLevelUpChime(); } catch (_) {}
    } else if (ev.kind === "LEVEL_UP_REROLL") {
      levelUpChoices = ev.choices || levelUpChoices;
    } else if (ev.kind === "LEVEL_UP_DONE") {
      guestPickedUpgrade = false;
      currentGameState = GameState.PLAY;
      const hud = document.querySelector(".game-ui-overlay");
      if (hud) hud.classList.remove("hidden");
    } else if (ev.kind === "CUTSCENE_START" && ev.sceneId) {
      cutscenePlaying = true;
      if (window.GLGCutscene && typeof window.GLGCutscene.play === "function") {
        window.GLGCutscene.play(ev.sceneId, { heroClass: player2 ? player2.class : "Ranger" }).then(() => {
          cutscenePlaying = false;
        });
      }
    } else if (ev.kind === "CUTSCENE_END") {
      cutscenePlaying = false;
      if (window.GLGCutscene && typeof window.GLGCutscene.forceClose === "function") {
        window.GLGCutscene.forceClose();
      }
    } else if (ev.kind === "GAME_OVER") {
      handlePlayerDeath();
    }
  });

  window.GLGCoop.on("peerLeft", ({ role }) => {
    if (!coopMode) return;
    if (coopRole === "host" && role === "guest") {
      if (player2) player2.connected = false;
      particleEffects.push({ x: canvas.width / 2, y: 140, text: "ALLY DISCONNECTED — CONTINUING SOLO!", color: "#fbbf24", age: 0, maxAge: 140 });
    } else if (coopRole === "guest" && role === "host") {
      coopMode = false;
      coopRole = null;
      if (currentGameState === GameState.PLAY || currentGameState === GameState.LEVEL_UP) {
        handlePlayerDeath();
        const dm = document.getElementById("deathMessage");
        if (dm) dm.textContent = "HOST DISCONNECTED — LOOT PRESERVED";
      }
    }
  });
}

window.GLG_START_COOP_RUN = function (payload) {
  if (!payload || !window.GLGCoop) return;
  coopMode = true;
  coopRole = window.GLGCoop.role || "host";
  const cfg = payload.config || {};
  selectedStartingAct = cfg.act === 2 ? 2 : 1;
  selectedWaystoneTier = Math.max(1, Math.min(5, Number(cfg.waystoneTier) || 1));
  cutscenesEnabled = cfg.cutscenesEnabled !== false;

  const hostMeta = payload.hostMeta || { handle: "Host", heroClass: player.class };
  const guestMeta = payload.guestMeta || { handle: "Ally", heroClass: "Ranger" };

  player.handle = hostMeta.handle || "Host";
  configurePlayerClassStats(player, hostMeta.heroClass || "Shadow", hostMeta.weaponBonuses || {}, hostMeta.faction || "Ezomyte");
  player2 = createPlayer2Entity(guestMeta);
  coopPartnerHandle = coopRole === "host" ? (guestMeta.handle || "Ally") : (hostMeta.handle || "Host");

  resetGame({ keepCoop: true });
};

function updateGame() {
  const nowPerf = performance.now();
  dtSeconds = Math.min(0.05, Math.max(0.004, (nowPerf - lastFrameTime) / 1000));
  lastFrameTime = nowPerf;
  dt60 = dtSeconds * 60;

  syncGameMusic();
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (currentGameState === GameState.SELECT) {
    ctx.fillStyle = "rgba(0,0,0,0.85)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else if (currentGameState === GameState.PLAY) {
    if (cutscenePlaying) {
      drawGamePlayScreen();
      drawHUD();
    } else if (coopMode && coopRole === "guest") {
      // Guest client-side prediction + 30Hz input send + snapshot render
      sendGuestInputIfDue(false, false);
      if (player2 && !player2.isDowned && !player2.isRolling) {
        let gmx = 0, gmy = 0;
        if (keys.w || keys.ArrowUp) gmy -= 1;
        if (keys.s || keys.ArrowDown) gmy += 1;
        if (keys.a || keys.ArrowLeft) gmx -= 1;
        if (keys.d || keys.ArrowRight) gmx += 1;
        const glen = Math.hypot(gmx, gmy);
        if (glen > 0.05) {
          player2.x = Math.max(player2.radius, Math.min(canvas.width - player2.radius, player2.x + (gmx / glen) * player2.speed * dt60));
          player2.y = Math.max(getPlayfieldMinY(player2.radius), Math.min(canvas.height - player2.radius, player2.y + (gmy / glen) * player2.speed * dt60));
        }
      }
      if (window.Engine25D) Engine25D.updateVfx(dtSeconds);
      particleEffects.forEach(p => { p.age += dt60; if (!p.isSlamRing && !p.isBeam && !p.isSlashArc) p.y -= 0.6 * dt60; });
      particleEffects = particleEffects.filter(p => p.age < p.maxAge);
      if (damageFlashIntensity > 0) damageFlashIntensity = Math.max(0, damageFlashIntensity - 0.04 * dt60);
      drawGamePlayScreen();
      drawHUD();
    } else if (hitStopTimer > 0) {
      hitStopTimer -= dtSeconds;
      drawGamePlayScreen();
      drawHUD();
    } else if (gamePaused) {
      drawGamePlayScreen();
      drawHUD();
      drawPauseOverlay();
    } else {
      handleInput();
      if (!player.isDowned) executePlayerAutoShooting();
      if (isCoopActive() && coopRole === "host") updatePlayer2OnHost();
      handleEnemySpawning();
      processGamePhysics();

      playerAnimTick += dt60;
      if (playerAnimTick >= 6) {
        playerAnimTick = 0;
        playerAnimFrame = (playerAnimFrame + 1) % 8;
      }

      if (isCoopActive() && coopRole === "host" && window.GLGCoop && nowPerf - lastSnapSendTime >= 50) {
        lastSnapSendTime = nowPerf;
        window.GLGCoop.sendSnapshot(buildCoopSnapshot());
      }

      drawGamePlayScreen();
      drawHUD();
    }
  } else if (currentGameState === GameState.LEVEL_UP) {
    if (isCoopActive() && coopRole === "host" && coopLevelUpState.active) {
      const timedOut = Date.now() >= coopLevelUpState.deadline;
      if ((coopLevelUpState.p1Picked && coopLevelUpState.p2Picked) || timedOut) {
        const c1 = coopLevelUpState.p1Choice || { type: (levelUpChoices[0] && levelUpChoices[0].type) || "damage", isExalted: false };
        const c2 = coopLevelUpState.p2Choice || { type: (coopLevelUpState.p2Choices[0] && coopLevelUpState.p2Choices[0].type) || "damage", isExalted: false };
        applyUpgradeToPlayer(player, c1.type, c1.isExalted);
        if (player2) applyUpgradeToPlayer(player2, c2.type, c2.isExalted);
        coopLevelUpState.active = false;
        currentGameState = GameState.PLAY;
        const hud = document.querySelector(".game-ui-overlay");
        if (hud) hud.classList.remove("hidden");
        if (window.GLGCoop) window.GLGCoop.sendEvent({ kind: "LEVEL_UP_DONE" });
      }
    }
    drawGamePlayScreen();
    drawHUD();
    drawLevelUpScreen();
  } else if (currentGameState === GameState.GAMEOVER) {
    drawGamePlayScreen();
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  requestAnimationFrame(updateGame);
}

function varColorText(cssVar, fallback) {
  try {
    const val = getComputedStyle(document.documentElement).getPropertyValue(cssVar);
    return (val && val.trim()) ? val.trim() : fallback;
  } catch (e) {
    return fallback;
  }
}

function resetGame(opts = {}) {
  if (!opts || !opts.keepCoop) {
    coopMode = false;
    coopRole = null;
    player2 = null;
    coopPartnerHandle = "";
  }
  sniperTelegraphs = [];
  guestBossHud = null;
  guestPickedUpgrade = false;
  coopLevelUpState.active = false;
  player.isDowned = false;
  player.reviveProgress = 0;
  if (player2) {
    player2.isDowned = false;
    player2.reviveProgress = 0;
    player2.x = canvas.width / 2 + 72;
    player2.y = 600;
  }
  gamePaused = false;
  const btnPause = document.getElementById("btnPauseGame");
  if (btnPause) {
    btnPause.innerHTML = "⏸️ PAUSE";
    btnPause.classList.remove("active-pause");
  }

  // Reset and pause music tracks safely
  try { bgMusic.pause(); } catch(e){}
  try { bossMusic.pause(); } catch(e){}
  try {
    if (typeof bankerMusic !== "undefined") {
      bankerMusic.pause();
      bankerMusic.currentTime = 0;
    }
  } catch(e){}
  try { bgMusic.currentTime = 0; } catch(e){}
  try { bossMusic.currentTime = 0; } catch(e){}

  // Clear live banker deduction tally
  bankerDeductedChaosThisRun = 0;

  // Hide the death tax breakdown on reset
  const breakdownEl = document.getElementById("deathTaxBreakdown");
  if (breakdownEl) {
    breakdownEl.classList.add("hidden");
    breakdownEl.innerHTML = "";
  }

  // Clear entities & new 1.0 queues
  projectiles = [];
  enemyProjectiles = [];
  enemies = [];
  groundLoot = [];
  xpGems = [];
  shades = [];
  dormantTraps = [];
  trapDetonateQueue = [];
  shrines = [];
  bloodRunes = [];
  delayedSlams = [];
  particleEffects = [];
  activeApeBoss = null;
  activeBossEntity = null;
  sandstormActive = false;
  sandstormTickTimer = 0;
  wardBeacon = null;
  lightningPylons = [];
  runRelics = { frostSignet: false, stormCore: false };
  hitStopTimer = 0;
  cutscenePlaying = false;

  runStats = {
    kills: 0,
    bossesSlain: 0,
    cregsRobbed: 0,
    maxAleStacks: 0,
    rampageKills: 0,
    rampageTimer: 0,
    ascendancy: null
  };
  
  // Wave & Act state
  currentAct = selectedStartingAct;
  wave = selectedStartingAct === 2 ? 6 : 1;
  lastWaveSpawnTime = 0;
  document.getElementById("gameWaveText").textContent = wave;
  syncBossHudBanner();

  // Stash clear
  playerStash = {
    scroll: 0,
    transmute: 0,
    augmentation: 0,
    alchemy: 0,
    regal: 0,
    chaos: 0,
    vaal: 0,
    annulment: 0,
    exalted: 0,
    divine: 0,
    mirror: 0
  };
  updateStashTabUI();

  playerAnimFrame = 0;
  playerAnimTick = 0;
  lastPlayerDirectionRow = 0;

  player.x = canvas.width / 2;
  player.y = 600;
  player.vx = 0;
  player.vy = 0;
  player.level = 1;
  player.xp = 0;
  player.maxXp = 28;
  player.radius = 22;
  player.ascendancy = null;
  player.invulnTimer = 0;
  player.stealthTimer = 0;
  player.darkness = 0;
  player.maxDarkness = 30;
  player.maxShades = 1;
  player.lastShroudTime = 0;
  player.lastNovaTime = 0;
  player.lastSpreadshotTime = 0;
  player.pickupRadius = 135;
  player.skills = {
    bladeVortex: 0,
    lightningConduit: 0,
    frostNova: 0,
    trapChain: 0,
    heraldOfPlague: 0,
    vampiricLeech: 0
  };
  player.frozen = false;
  player.freezeTimer = 0;
  player.slowStacks = 0;
  player.slowTimer = 0;
  player.poisonRemaining = 0;
  
  if (player.class === "Shadow") {
    setShadowClass();
  } else if (player.class === "Witch") {
    setWitchClass();
  } else {
    setRangerClass();
  }

  if (selectedStartingAct === 2) {
    player.level = 4;
    player.damage = Math.round(player.damage * 1.35 * 10) / 10;
    player.maxHp += 35;
    player.hp = player.maxHp;
    player.extraProjectiles = (player.extraProjectiles || 0) + 1;
  }
  
  // Hide panels, start screen & instructions overlays
  document.getElementById("deathScreen").classList.add("hidden");
  const startScr = document.getElementById("startScreen");
  if (startScr) startScr.classList.add("hidden");
  const instScr = document.getElementById("instructionsScreen");
  if (instScr) instScr.classList.add("hidden");
  
  // Show active game HUD overlay
  const hud = document.querySelector(".game-ui-overlay");
  if (hud) hud.classList.remove("hidden");
  
  // Show mobile touch virtual controls when gameplay starts on mobile
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || (window.innerWidth <= 1024);
  if (isMobile) {
    const joystickContainer = document.getElementById("virtualJoystickContainer");
    const mobileActionButtons = document.getElementById("mobileActionButtons");
    if (joystickContainer) {
      joystickContainer.style.display = "flex";
      joystickContainer.classList.remove("hidden");
    }
    if (mobileActionButtons) {
      mobileActionButtons.style.display = "flex";
      mobileActionButtons.classList.remove("hidden");
    }
  }
  
  // Re-initialize procedural forest effects
  initProceduralFog();
  initProceduralEyes();
  
  currentGameState = GameState.PLAY;
  syncBossHudBanner();
  
  // Automatically collapse simulated server stock ticker on gameplay start
  try {
    collapseStockTickerOnStart();
  } catch (err) {
    console.log("Collapse stock ticker error:", err);
  }

  const qaWaveParam = parseInt(new URLSearchParams(window.location.search).get("qaWave") || "0", 10);
  if (qaWaveParam > 0 && window.GLG_GAME_DEBUG) {
    window.GLG_GAME_DEBUG.jumpToWave(qaWaveParam);
  } else if (!(coopMode && coopRole === "guest")) {
    playCampaignCutscene(currentAct === 2 ? "act2_intro" : "act1_intro");
  }
}

function playDodgeRollAudioFeedback() {
  try {
    initGameAudio();
    if (!gameAudioCtx || gameMuted) return;
    const osc = gameAudioCtx.createOscillator();
    const gain = gameAudioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(140, gameAudioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(750, gameAudioCtx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.18, gameAudioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.001, gameAudioCtx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(gameAudioCtx.destination);
    osc.start();
    osc.stop(gameAudioCtx.currentTime + 0.16);
  } catch (err) {}
}

function triggerPlayerDodgeRoll() {
  if (coopMode && coopRole === "guest") {
    if (currentGameState === GameState.PLAY) sendGuestInputIfDue(true, false);
    return;
  }
  if (currentGameState !== GameState.PLAY || player.frozen || player.hp <= 0 || player.isDowned || player.isRolling) return;
  
  const now = Date.now();
  if (now - player.lastRollTime < player.rollCooldown) return;
  
  let rollDx = 0;
  let rollDy = 0;
  if (keys.w || keys.ArrowUp) rollDy = -1;
  if (keys.s || keys.ArrowDown) rollDy = 1;
  if (keys.a || keys.ArrowLeft) rollDx = -1;
  if (keys.d || keys.ArrowRight) rollDx = 1;
  if (rollDx === 0 && rollDy === 0) {
    if (lastPlayerDirectionRow === 1) rollDy = -1;
    else if (lastPlayerDirectionRow === 2) rollDx = -1;
    else if (lastPlayerDirectionRow === 3) rollDx = 1;
    else rollDy = 1;
  }
  
  const len = Math.sqrt(rollDx * rollDx + rollDy * rollDy);
  player.isRolling = true;
  player.rollTimer = player.rollDuration;
  player.rollVx = (rollDx / len) * player.speed * player.rollSpeedMultiplier;
  player.rollVy = (rollDy / len) * player.speed * player.rollSpeedMultiplier;
  player.lastRollTime = now;

  // Shadow Step drops a Gas Caltrop Trap
  if (player.class === "Shadow") {
    dormantTraps.push({
      x: player.x,
      y: player.y,
      radius: 72,
      dmgMult: 1.5,
      color: "rgba(52, 211, 153, 0.85)",
      armDelay: 0.25,
      autoTrigger: true
    });
  }
  
  for (let i = 0; i < 3; i++) {
    particleEffects.push({
      x: player.x + (Math.random() * 8 - 4),
      y: player.y + (Math.random() * 8 - 4),
      isTrail: true,
      color: player.class === "Shadow" ? "rgba(168, 85, 247, 0.45)" : player.class === "Ranger" ? "rgba(15, 118, 110, 0.45)" : "rgba(88, 28, 135, 0.45)",
      age: 0,
      maxAge: 14
    });
  }
  
  if (!gameMuted) playDodgeRollAudioFeedback();
}

function triggerSequentialTrapCascade() {
  if (dormantTraps.length === 0) return;
  const toDetonate = dormantTraps.filter(t => !t.autoTrigger);
  dormantTraps = dormantTraps.filter(t => t.autoTrigger);
  toDetonate.forEach((trap, idx) => {
    trapDetonateQueue.push({ delay: idx * 0.18, trap });
  });
}

function triggerShadowShroudOrAmbush() {
  const now = Date.now();
  // Second press during Stealth -> AMBUSH STRIKE!
  if (player.stealthTimer > 0) {
    player.stealthTimer = 0;
    const { enemy } = findNearestAliveEnemy(player.x, player.y);
    const darknessMult = 1 + player.darkness * 0.04;
    const ambushDmg = Math.round(player.damage * 2.6 * darknessMult);
    player.darkness = 0;

    if (enemy) {
      const ang = Math.atan2(enemy.y - player.y, enemy.x - player.x);
      player.x = Math.max(player.radius, Math.min(canvas.width - player.radius, enemy.x - Math.cos(ang) * 28));
      player.y = Math.max(getPlayfieldMinY(player.radius), Math.min(canvas.height - player.radius, enemy.y - Math.sin(ang) * 28));
      player.invulnTimer = 0.5;
      const critRoll = rollDamageWithCrit(ambushDmg, true);
      applyDamageToEnemy(enemy, critRoll.amount, { isCrit: true, appliesPoison: true });
      if (window.Engine25D) {
        Engine25D.spawnVfx("dagger_slash", enemy.x, enemy.y, { scale: 2.3, rotation: ang });
      } else {
        particleEffects.push({ isSlashArc: true, x: enemy.x, y: enemy.y, angle: ang, radius: 75, color: "#e879f9", age: 0, maxAge: 14 });
      }
    }
    particleEffects.push({ x: player.x, y: player.y - 22, text: "🗡️ AMBUSH STRIKE!", color: "#e879f9", age: 0, maxAge: 45 });
    triggerSequentialTrapCascade();
    if (!gameMuted) playSynthSpreadshotSound();
    return;
  }

  if (now - player.lastShroudTime < player.shroudCooldown * player.cdrMult) return;
  player.lastShroudTime = now;
  player.stealthTimer = 2.4;
  player.darkness = Math.min(player.maxDarkness, player.darkness + 12);

  // Spawn Spectral Shade(s)
  if (shades.length < player.maxShades) {
    shades.push({ x: player.x, y: player.y, life: 4.5, fireTimer: 0.2 });
  }
  // Lay Dormant Traps in sequence
  const trapCount = 2 + (player.extraTraps || 0);
  for (let i = 0; i < trapCount; i++) {
    dormantTraps.push({
      x: player.x + (i - (trapCount - 1) / 2) * 34,
      y: player.y + (Math.random() * 18 - 9),
      radius: 90,
      dmgMult: 2.3,
      forceCrit: true,
      color: "rgba(192, 132, 252, 0.9)",
      armDelay: 0,
      autoTrigger: false
    });
  }
  particleEffects.push({ x: player.x, y: player.y - 20, text: "🌑 SHROUD ACTIVE! PRESS E TO AMBUSH!", color: "#c084fc", age: 0, maxAge: 55 });
  if (!gameMuted) playSynthSpreadshotSound();
}

function triggerWitchBoneNova() {
  const now = Date.now();
  if (now - player.lastNovaTime < player.novaCooldown * player.cdrMult) return;
  player.lastNovaTime = now;
  player.lastShotTime = now;

  const bolts = 10 + (player.extraProjectiles || 0) * 2;
  for (let i = 0; i < bolts; i++) {
    const ang = (i / bolts) * Math.PI * 2;
    const dmgRoll = rollDamageWithCrit(player.damage * 1.45);
    projectiles.push(
      new GameProjectile(player.x, player.y, Math.cos(ang) * 5.2, Math.sin(ang) * 5.2, "#c084fc", dmgRoll.amount, true, {
        isCrit: dmgRoll.isCrit,
        appliesDespair: true,
        chainCount: 1 + (player.extraChain || 0)
      })
    );
  }
  if (window.Engine25D) {
    Engine25D.spawnVfx("chaos_nova", player.x, player.y, { scale: 2.6 * (player.aoeScale || 1) });
  }
  particleEffects.push({ x: player.x, y: player.y - 20, text: "💀 BONE-CHAOS NOVA!", color: "#e879f9", age: 0, maxAge: 45 });
  if (!gameMuted) playSynthSpreadshotSound();
}

// Unified E-Key Signature Class Skill Dispatcher
function triggerPlayerSpreadshot() {
  if (coopMode && coopRole === "guest") {
    if (currentGameState === GameState.PLAY) sendGuestInputIfDue(false, true);
    return;
  }
  if (currentGameState !== GameState.PLAY || player.frozen || player.hp <= 0 || player.isDowned) return;

  if (player.class === "Shadow") {
    triggerShadowShroudOrAmbush();
    return;
  }
  if (player.class === "Witch") {
    triggerWitchBoneNova();
    return;
  }

  // Ranger Spreadshot
  const now = Date.now();
  if (now - player.lastSpreadshotTime < player.spreadshotCooldown * player.cdrMult) return;

  const { angle, hasTarget } = getAimAngle(player.x, player.y);
  let shotAngle = hasTarget ? angle : Math.atan2(player.vy, player.vx);
  if (!hasTarget && player.vx === 0 && player.vy === 0) shotAngle = -Math.PI / 2;

  player.lastSpreadshotTime = now;
  player.lastShotTime = now;

  const speed = 7.4;
  const numArrows = 8 + (player.extraProjectiles || 0);
  for (let i = 0; i < numArrows; i++) {
    const ang = shotAngle - 0.7 + (i / (numArrows - 1)) * 1.4;
    const dmgRoll = rollDamageWithCrit(player.damage * 1.3);
    projectiles.push(
      new GameProjectile(player.x, player.y, Math.cos(ang) * speed, Math.sin(ang) * speed, "#38bdf8", dmgRoll.amount, false, {
        isCrit: dmgRoll.isCrit,
        appliesPoison: player.ascendancy === "Pathfinder",
        pierceCount: 3 + (player.extraPierce || 0)
      })
    );
  }

  if (window.Engine25D) {
    Engine25D.spawnVfx("arrow_volley", player.x + Math.cos(shotAngle) * 32, player.y + Math.sin(shotAngle) * 32, { scale: 2.2, rotation: shotAngle });
  }
  particleEffects.push({ x: player.x, y: player.y - 18, text: "🏹 SPREADSHOT!", color: "#f59e0b", age: 0, maxAge: 40 });
  if (!gameMuted) try { playSynthSpreadshotSound(); } catch (_) {}
}

// Bind keyboard
window.addEventListener("keydown", (e) => {
  if (document.activeElement && (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "TEXTAREA")) {
    return;
  }

  if (e.key === "p" || e.key === "P") {
    e.preventDefault();
    toggleGamePause();
    return;
  }

  if (e.key === "t" || e.key === "T") {
    e.preventDefault();
    toggleTheatreMode();
    return;
  }

  if (e.key === "f" || e.key === "F") {
    e.preventDefault();
    toggleFullscreenMode();
    return;
  }

  if (e.key === " " || e.key === "Spacebar") {
    e.preventDefault();
    if (gamePaused) return;
    triggerPlayerDodgeRoll();
    return;
  }
  
  if (e.key === "e" || e.key === "E") {
    e.preventDefault();
    if (gamePaused) return;
    triggerPlayerSpreadshot();
    return;
  }

  if (e.key === "v" || e.key === "V") {
    e.preventDefault();
    toggleItemLabels();
    return;
  }

  if (e.key === "Tab" && currentGameState === GameState.PLAY) {
    e.preventDefault();
    aimMode = aimMode === "auto" ? "cursor" : "auto";
    const aimBtn = document.getElementById("btnToggleAimMode");
    if (aimBtn) aimBtn.textContent = aimMode === "auto" ? "🎯 AIM: AUTO" : "🎯 AIM: CURSOR";
    return;
  }
  
  if (["w", "a", "s", "d", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
    keys[e.key] = true;
    if (currentGameState === GameState.PLAY) e.preventDefault();
  }
});

window.addEventListener("keyup", (e) => {
  if (document.activeElement && (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "TEXTAREA")) {
    return;
  }

  if (["w", "a", "s", "d", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
    keys[e.key] = false;
  }
});

// Canvas click also starts game or selects level-up options
canvas.addEventListener("click", (e) => {
  if (currentGameState === GameState.SELECT) {
    resetGame();
    return;
  }
  
  if (currentGameState === GameState.LEVEL_UP) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    
    const clickX = (e.clientX - rect.left) * scaleX;
    const clickY = (e.clientY - rect.top) * scaleY;
    
    handleLevelUpClick(clickX, clickY);
  }
});

// Canvas mousemove tracks hover states inside level-up UI
canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  
  mousePos.x = (e.clientX - rect.left) * scaleX;
  mousePos.y = (e.clientY - rect.top) * scaleY;
});


// Looping High-Resolution Ranger Keybind Previews
function animateKeybindPreviews() {
  const moveCanvas = document.getElementById("kbMoveCanvas");
  const rollCanvas = document.getElementById("kbRollCanvas");
  const shootCanvas = document.getElementById("kbShootCanvas");
  
  const moveCtx = moveCanvas ? moveCanvas.getContext("2d") : null;
  const rollCtx = rollCanvas ? rollCanvas.getContext("2d") : null;
  const shootCtx = shootCanvas ? shootCanvas.getContext("2d") : null;
  
  if (moveCtx) {
    moveCtx.imageSmoothingEnabled = false;
    moveCtx.mozImageSmoothingEnabled = false;
    moveCtx.webkitImageSmoothingEnabled = false;
  }
  if (rollCtx) {
    rollCtx.imageSmoothingEnabled = false;
    rollCtx.mozImageSmoothingEnabled = false;
    rollCtx.webkitImageSmoothingEnabled = false;
  }
  if (shootCtx) {
    shootCtx.imageSmoothingEnabled = false;
    shootCtx.mozImageSmoothingEnabled = false;
    shootCtx.webkitImageSmoothingEnabled = false;
  }
  
  let kbFrame = 0;
  
  function tick() {
    const img = PlayerSprites.ranger;
    if (!img || !img.complete || img.naturalWidth === 0) return;
    
    const cols = 8;
    const rows = 7;
    const frameW = img.naturalWidth / cols;
    const frameH = img.naturalHeight / rows;
    
    const drawW = 34;
    const drawH = drawW * (frameH / frameW);
    
    // Move/Walk: row index 2
    if (moveCtx && moveCanvas) {
      moveCtx.clearRect(0, 0, moveCanvas.width, moveCanvas.height);
      moveCtx.drawImage(
        img,
        kbFrame * frameW, 2 * frameH,
        frameW, frameH,
        (moveCanvas.width - drawW) / 2, (moveCanvas.height - drawH) / 2 + 1,
        drawW, drawH
      );
    }
    
    // Roll: row index 6
    if (rollCtx && rollCanvas) {
      rollCtx.clearRect(0, 0, rollCanvas.width, rollCanvas.height);
      rollCtx.drawImage(
        img,
        kbFrame * frameW, 6 * frameH,
        frameW, frameH,
        (rollCanvas.width - drawW) / 2, (rollCanvas.height - drawH) / 2 + 1,
        drawW, drawH
      );
    }
    
    // Spreadshot / Shoot: row index 5
    if (shootCtx && shootCanvas) {
      shootCtx.clearRect(0, 0, shootCanvas.width, shootCanvas.height);
      shootCtx.drawImage(
        img,
        kbFrame * frameW, 5 * frameH,
        frameW, frameH,
        (shootCanvas.width - drawW) / 2, (shootCanvas.height - drawH) / 2 + 1,
        drawW, drawH
      );
    }
    
    kbFrame = (kbFrame + 1) % 8;
  }
  
  setInterval(tick, 100);
}


// ==========================================================================
// 12a. GLOBAL PAGE VIDEO ANIMATIONS TOGGLE ENGINE
// ==========================================================================

let animationsEnabled = true;

function loadAnimationsPreference() {
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || (window.innerWidth <= 1024);
  if (isMobile) {
    animationsEnabled = false; // Disable heavy loops on mobile by default!
  } else {
    try {
      const saved = localStorage.getItem("GLG_ANIMATIONS_ENABLED");
      if (saved !== null) {
        animationsEnabled = saved === "true";
      }
    } catch (e) {
      console.error(e);
    }
  }
  updateAnimationsState();
}

function saveAnimationsPreference() {
  try {
    localStorage.setItem("GLG_ANIMATIONS_ENABLED", animationsEnabled.toString());
  } catch (e) {
    console.error(e);
  }
}

function updateAnimationsState() {
  const btn = document.getElementById("btnFloatingAnimToggle");
  const bgVideo = document.getElementById("bgVideoLoop");
  const headerVideo = document.getElementById("headerLogoVideo");
  const wrapper = document.getElementById("backgroundOverlayWrapper");
  
  if (animationsEnabled) {
    if (bgVideo) {
      bgVideo.play().catch(err => console.log("Video play pending interaction:", err));
      bgVideo.classList.remove("hidden");
    }
    if (headerVideo) {
      headerVideo.play().catch(err => console.log("Header video play pending interaction:", err));
    }
    if (wrapper) {
      wrapper.style.backgroundImage = "none";
    }
    if (btn) {
      btn.classList.remove("disabled");
      btn.innerHTML = "🎬"; // Play symbol clapper board
      btn.title = "Pause Background & Sign Animations";
    }
  } else {
    if (bgVideo) {
      bgVideo.pause();
      bgVideo.classList.add("hidden");
    }
    if (headerVideo) {
      headerVideo.pause();
      headerVideo.currentTime = 0;
    }
    if (wrapper) {
      wrapper.style.backgroundImage = "url('assets/images/backgrounds/GLG_guild-hall_background-image.png')";
    }
    if (btn) {
      btn.classList.add("disabled");
      btn.innerHTML = "⏸️"; // Paused matching emoji indicator
      btn.title = "Play Background & Sign Animations";
    }
  }
}

function toggleAnimations() {
  animationsEnabled = !animationsEnabled;
  saveAnimationsPreference();
  updateAnimationsState();
}

function toggleTheatreMode() {
  const isTheatre = document.body.classList.toggle("theatre-mode-active");
  const btn = document.getElementById("btnToggleTheatre");
  if (btn) {
    btn.textContent = isTheatre ? "🎬 THEATRE: ON" : "🎬 THEATRE: OFF";
    btn.classList.toggle("active-theatre", isTheatre);
  }
}

function toggleFullscreenMode() {
  const container = document.querySelector(".game-viewport-container");
  if (!container) return;
  
  if (!document.fullscreenElement) {
    container.requestFullscreen().catch(err => {
      console.error(`Error attempting to enable fullscreen: ${err.message}`);
    });
  } else {
    document.exitFullscreen().catch(err => {
      console.error(`Error attempting to exit fullscreen: ${err.message}`);
    });
  }
}

// Pause game engine state toggler
function toggleGamePause() {
  if (currentGameState !== GameState.PLAY) return;
  gamePaused = !gamePaused;
  const btnPause = document.getElementById("btnPauseGame");
  if (btnPause) {
    btnPause.innerHTML = gamePaused ? "▶️ RESUME" : "⏸️ PAUSE";
    btnPause.classList.toggle("active-pause", gamePaused);
  }
  
  // Pause/Resume music tracks via global crossfader
  syncGameMusic();
}

// Mobile touch joystick setup
function initVirtualJoystick() {
  const joystickContainer = document.getElementById("virtualJoystickContainer");
  const joystickKnob = document.getElementById("joystickKnob");
  const mobileActionButtons = document.getElementById("mobileActionButtons");
  
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || (window.innerWidth <= 1024);
  
  if (!isMobile) {
    if (joystickContainer) joystickContainer.style.display = "none";
    if (mobileActionButtons) mobileActionButtons.style.display = "none";
    return;
  }
  
  // By default, keep touch controls hidden inside character select lobby screen!
  if (joystickContainer) {
    joystickContainer.style.display = "none";
    joystickContainer.classList.add("hidden");
  }
  if (mobileActionButtons) {
    mobileActionButtons.style.display = "none";
    mobileActionButtons.classList.add("hidden");
  }
  
  if (!joystickContainer || !joystickKnob) return;
  
  let rect = joystickContainer.getBoundingClientRect();
  let centerX = rect.left + rect.width / 2;
  let centerY = rect.top + rect.height / 2;
  const maxRadius = 40; // Clamping pixel limit
  
  window.addEventListener("resize", () => {
    rect = joystickContainer.getBoundingClientRect();
    centerX = rect.left + rect.width / 2;
    centerY = rect.top + rect.height / 2;
  });
  
  function handleTouchStart(e) {
    e.preventDefault();
    rect = joystickContainer.getBoundingClientRect();
    centerX = rect.left + rect.width / 2;
    centerY = rect.top + rect.height / 2;
    joystickActive = true;
    
    if (currentGameState === GameState.SELECT) {
      resetGame();
    }
  }
  
  function handleTouchMove(e) {
    if (!joystickActive) return;
    e.preventDefault();
    
    const touch = e.touches[0];
    const dx = touch.clientX - centerX;
    const dy = touch.clientY - centerY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    
    if (dist === 0) {
      joystickMoveX = 0;
      joystickMoveY = 0;
      joystickKnob.style.transform = "translate(0px, 0px)";
      return;
    }
    
    const clampedDist = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clampedDist;
    const ky = Math.sin(angle) * clampedDist;
    
    joystickKnob.style.transform = `translate(${kx}px, ${ky}px)`;
    
    // Normalize to [-1, 1] bounds
    joystickMoveX = dx / dist;
    joystickMoveY = dy / dist;
  }
  
  function handleTouchEnd(e) {
    e.preventDefault();
    joystickActive = false;
    joystickMoveX = 0;
    joystickMoveY = 0;
    joystickKnob.style.transform = "translate(0px, 0px)";
  }
  
  joystickContainer.addEventListener("touchstart", handleTouchStart, { passive: false });
  joystickContainer.addEventListener("touchmove", handleTouchMove, { passive: false });
  joystickContainer.addEventListener("touchend", handleTouchEnd, { passive: false });
}


// ==========================================================================
// 12. INITIALIZATION EVENT CONTROLLERS
// ==========================================================================

function initGameEngine() {
  loadAnimationsPreference();
  wireCoopNetworkEvents();
  
  // 1. Selector bindings (Shadow 1.0, Ranger, Witch + Waystones)
  const btnShadow = document.getElementById("btnSelectShadow");
  const btnWitch = document.getElementById("btnSelectWitch");
  const btnRanger = document.getElementById("btnSelectRanger");
  
  if (btnShadow) {
    btnShadow.addEventListener("click", () => {
      if (currentGameState === GameState.SELECT) setShadowClass();
    });
  }
  if (btnWitch) {
    btnWitch.addEventListener("click", () => {
      if (currentGameState === GameState.SELECT) setWitchClass();
    });
  }
  if (btnRanger) {
    btnRanger.addEventListener("click", () => {
      if (currentGameState === GameState.SELECT) setRangerClass();
    });
  }
  setShadowClass(); // Highlight brand-new 1.0 Shadow class by default!

  const waystoneBtns = document.querySelectorAll("#waystoneSelectorBar .waystone-pill");
  waystoneBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      waystoneBtns.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      selectedWaystoneTier = Math.max(1, Math.min(5, parseInt(btn.getAttribute("data-tier") || "1", 10)));
    });
  });

  const actBtns = document.querySelectorAll("#actSelectorBar .waystone-pill");
  actBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      actBtns.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      selectedStartingAct = parseInt(btn.getAttribute("data-act") || "1", 10) === 2 ? 2 : 1;
    });
  });

  const chkCut = document.getElementById("chkEnableCutscenes");
  if (chkCut) {
    cutscenesEnabled = chkCut.checked;
    chkCut.addEventListener("change", () => {
      cutscenesEnabled = chkCut.checked;
    });
  }

  window.GLG_GAME_DEBUG = {
    triggerCutscene: (id) => playCampaignCutscene(id),
    jumpToWave: (targetWave) => {
      const w = Math.max(1, parseInt(targetWave || "1", 10));
      enemies = [];
      enemyProjectiles = [];
      activeBossEntity = null;
      activeApeBoss = null;
      sandstormActive = false;
      wardBeacon = null;
      lightningPylons = [];
      currentAct = w >= 6 ? 2 : 1;
      wave = w;
      lastWaveSpawnTime = 0;
      handleEnemySpawning();
      syncBossHudBanner();
      return { act: currentAct, wave: wave - 1, boss: activeBossEntity ? activeBossEntity.type : null };
    },
    getState: () => ({
      state: currentGameState,
      act: currentAct,
      wave,
      hp: player.hp,
      class: player.class,
      boss: activeBossEntity ? activeBossEntity.type : null,
      enemies: enemies.length,
      sandstormActive,
      pylons: lightningPylons.length,
      cutscenePlaying,
      relics: { ...runRelics }
    })
  };

  const btnAimMode = document.getElementById("btnToggleAimMode");
  if (btnAimMode) {
    btnAimMode.addEventListener("click", (e) => {
      e.stopPropagation();
      aimMode = aimMode === "auto" ? "cursor" : "auto";
      btnAimMode.textContent = aimMode === "auto" ? "🎯 AIM: AUTO" : "🎯 AIM: CURSOR";
    });
  }
  
  // 2. Restart and Leaderboard Submission Bindings
  const btnRestart = document.getElementById("btnRestartGame");
  if (btnRestart) {
    btnRestart.addEventListener("click", resetGame);
  }
  
  const btnSubmit = document.getElementById("btnSubmitScore");
  if (btnSubmit) {
    btnSubmit.addEventListener("click", submitScoreToLeaderboard);
  }
  
  // Allow Enter key to submit scores
  const nameInput = document.getElementById("playerNameInput");
  if (nameInput) {
    nameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        submitScoreToLeaderboard();
      }
    });
  }

  // 3. Mute Toggles button
  const muteBtn = document.getElementById("btnToggleMute");
  if (muteBtn) {
    muteBtn.addEventListener("click", () => {
      gameMuted = !gameMuted;
      if (gameMuted) {
        muteBtn.textContent = "SOUND: OFF";
        muteBtn.classList.add("muted");
      } else {
        muteBtn.textContent = "SOUND: ON";
        muteBtn.classList.remove("muted");
        playLootClickAudio();
      }
    });
  }

  // 3c. Item Labels Toggle button
  const labelsBtn = document.getElementById("btnToggleLabels");
  if (labelsBtn) {
    labelsBtn.addEventListener("click", () => {
      toggleItemLabels();
    });
  }

  // 3b. Floating Music Mute Button
  const floatMute = document.getElementById("btnFloatingMute");
  if (floatMute) {
    floatMute.addEventListener("click", () => {
      musicMuted = !musicMuted;
      if (musicMuted) {
        floatMute.classList.add("muted");
        floatMute.innerHTML = "🔇";
      } else {
        floatMute.classList.remove("muted");
        floatMute.innerHTML = "🎵";
      }
    });
  }

  // 3d. Floating Animations Toggle Button
  const floatAnim = document.getElementById("btnFloatingAnimToggle");
  if (floatAnim) {
    floatAnim.addEventListener("click", () => {
      toggleAnimations();
    });
  }

  // 4. Start Game & Instructions Button Bindings
  const btnShowInstructions = document.getElementById("btnShowInstructions");
  if (btnShowInstructions) {
    btnShowInstructions.addEventListener("click", () => {
      document.getElementById("startScreen").classList.add("hidden");
      document.getElementById("instructionsScreen").classList.remove("hidden");
    });
  }

  const btnPlayDirect = document.getElementById("btnPlayCampaignDirect");
  if (btnPlayDirect) {
    btnPlayDirect.addEventListener("click", () => {
      if (currentGameState === GameState.SELECT) {
        resetGame();
      }
    });
  }

  const btnStartArcade = document.getElementById("btnStartArcadeGame");
  if (btnStartArcade) {
    btnStartArcade.addEventListener("click", () => {
      if (currentGameState === GameState.SELECT) {
        resetGame();
      }
    });
  }

  // 5. Stash Tab Selector Button Bindings
  const btnRun = document.getElementById("btnStashViewRun");
  const btnLifetime = document.getElementById("btnStashViewLifetime");
  const btnGuild = document.getElementById("btnStashViewGuild");
  
  if (btnRun) {
    btnRun.addEventListener("click", () => {
      activeStashView = "run";
      updateActiveStashTabHighlight();
      updateStashTabUI();
    });
  }
  if (btnLifetime) {
    btnLifetime.addEventListener("click", () => {
      activeStashView = "lifetime";
      updateActiveStashTabHighlight();
      updateStashTabUI();
    });
  }
  if (btnGuild) {
    btnGuild.addEventListener("click", () => {
      activeStashView = "guild";
      updateActiveStashTabHighlight();
      updateStashTabUI();
    });
  }

  // 6. Pause Button Click Handler
  const btnPause = document.getElementById("btnPauseGame");
  if (btnPause) {
    btnPause.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleGamePause();
    });
  }

  // 6a. Theatre Mode Toggle button Click Handler
  const btnTheatre = document.getElementById("btnToggleTheatre");
  if (btnTheatre) {
    btnTheatre.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleTheatreMode();
    });
  }

  // 6b. Fullscreen Mode Toggle button Click Handler
  const btnFullscreen = document.getElementById("btnToggleFullscreen");
  if (btnFullscreen) {
    btnFullscreen.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleFullscreenMode();
    });
  }
  const btnLobbyFullscreen = document.getElementById("btnLobbyFullscreen");
  if (btnLobbyFullscreen) {
    btnLobbyFullscreen.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleFullscreenMode();
    });
  }

  // 6c. Fullscreen state change listener to update HUD styling dynamically
  document.addEventListener("fullscreenchange", () => {
    const btnFs = document.getElementById("btnToggleFullscreen");
    const btnLobbyFs = document.getElementById("btnLobbyFullscreen");
    const isFs = !!document.fullscreenElement;
    
    if (btnFs) {
      if (isFs) {
        btnFs.textContent = "🖥️ EXIT FULLSCREEN";
        btnFs.classList.add("active-fullscreen");
      } else {
        btnFs.textContent = "🖥️ FULLSCREEN";
        btnFs.classList.remove("active-fullscreen");
      }
    }
    if (btnLobbyFs) {
      if (isFs) {
        btnLobbyFs.textContent = "🖥️ EXIT FULLSCREEN";
        btnLobbyFs.classList.add("active-fullscreen");
      } else {
        btnLobbyFs.textContent = "🖥️ FULLSCREEN MODE";
        btnLobbyFs.classList.remove("active-fullscreen");
      }
    }
  });

  // 7. Mobile Action Buttons Click Handlers
  const btnMobileDodge = document.getElementById("btnMobileDodge");
  if (btnMobileDodge) {
    btnMobileDodge.addEventListener("click", (e) => {
      e.stopPropagation();
      triggerPlayerDodgeRoll();
    });
  }
  const btnMobileSpread = document.getElementById("btnMobileSpread");
  if (btnMobileSpread) {
    btnMobileSpread.addEventListener("click", (e) => {
      e.stopPropagation();
      triggerPlayerSpreadshot();
    });
  }

  // 8. Pop-out Leaderboard Modal Toggle Bindings
  const modalLeaderboard = document.getElementById("leaderboardOverlayModal");
  const btnToggleLboard = document.getElementById("btnToggleLeaderboard");
  const btnCloseLboard = document.getElementById("btnCloseLeaderboard");

  if (modalLeaderboard) {
    if (btnToggleLboard) {
      btnToggleLboard.addEventListener("click", () => {
        modalLeaderboard.classList.add("modal-active");
        loadDreamloLeaderboard(); // refresh scores live when opening!
      });
    }
    if (btnCloseLboard) {
      btnCloseLboard.addEventListener("click", () => {
        modalLeaderboard.classList.remove("modal-active");
      });
    }
    // Close when clicking dimming backdrop (outside modal-content card)
    modalLeaderboard.addEventListener("click", (e) => {
      if (e.target === modalLeaderboard) {
        modalLeaderboard.classList.remove("modal-active");
      }
    });
  }

  // 9. 4-Mode Leaderboard Tabs Bindings
  const tabTopRuns = document.getElementById("btnTabTopRuns");
  const tabTotalGrind = document.getElementById("btnTabTotalGrind");
  const tabShadowRuns = document.getElementById("btnTabShadowRuns");
  const tabGuildHonors = document.getElementById("btnTabGuildHonors");
  const allLboardTabs = [tabTopRuns, tabTotalGrind, tabShadowRuns, tabGuildHonors];

  function activateLeaderboardTab(mode, activeBtn) {
    currentLeaderboardTab = mode;
    allLboardTabs.forEach(b => b && b.classList.toggle("active-tab", b === activeBtn));
    renderActiveLeaderboard();
  }

  if (tabTopRuns) tabTopRuns.addEventListener("click", (e) => { e.stopPropagation(); activateLeaderboardTab("topRuns", tabTopRuns); });
  if (tabTotalGrind) tabTotalGrind.addEventListener("click", (e) => { e.stopPropagation(); activateLeaderboardTab("totalGrind", tabTotalGrind); });
  if (tabShadowRuns) tabShadowRuns.addEventListener("click", (e) => { e.stopPropagation(); activateLeaderboardTab("shadowRuns", tabShadowRuns); });
  if (tabGuildHonors) tabGuildHonors.addEventListener("click", (e) => { e.stopPropagation(); activateLeaderboardTab("guildHonors", tabGuildHonors); });

  // 10. Mobile Touch Virtual Joystick Initialization
  initVirtualJoystick();

  // Generate static grass/dirt terrain floor mapping
  generateTerrainMap();
  
  // Initialize procedural forest effects
  initProceduralFog();
  initProceduralEyes();

  // Load persistent stats
  loadLifetimeStash();
  updateActiveStashTabHighlight();

  // Load Stash visualizer initially
  updateStashTabUI();
  
  // Fetch high scores from server
  loadDreamloLeaderboard();
  
  // Start keybind canvas looping animations only if canvases exist
  if (document.getElementById("kbMoveCanvas")) {
    animateKeybindPreviews();
  }
  
  // Initialize simulated server stock economy and pop-out financial charts
  initMarketTrendsControls();
  
  // Start drawing canvas engine loop
  requestAnimationFrame(updateGame);
}

  // Simulated Economy prices baseline and dynamic tracking trends
  let leagueEconomy = {
    mirror: { name: "Mirror of Kalandra", char: "🪞", base: 40000, trend: [39600, 39800, 39950, 40100, 39900, 40200, 40500], curPrice: 40500 },
    divine: { name: "Divine Orb", char: "🪙", base: 160, trend: [152, 155, 158, 156, 160, 163, 162], curPrice: 162 },
    exalted: { name: "Exalted Orb", char: "👑", base: 15, trend: [14.2, 14.5, 14.8, 14.6, 15.0, 15.3, 15.2], curPrice: 15.2 },
    chaos: { name: "Chaos Orb", char: "🌀", base: 1.0, trend: [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0], curPrice: 1.0 },
    mageblood: { name: "Mageblood Heavy Belt", char: "🩸", base: 34000, trend: [32500, 33000, 33400, 33100, 33900, 34200, 34650], curPrice: 34650 },
    headhunter: { name: "Headhunter Leather Belt", char: "💀", base: 9200, trend: [9500, 9300, 9150, 8900, 9200, 9100, 9410], curPrice: 9410 }
  };

  const ACTIVE_LEAGUE_NAME = "Conquerors%20of%20Wraeclast";
  let apiFetchActive = false;

  let activeTrendItemId = "mirror";
  let mouseOnTrendsChartX = -1;
  let baseCurrency = "chaos";

  async function fetchLiveLeaguePrices() {
    try {
      // 1. Fetch currency pricing details from poe.ninja via allorigins proxy
      const currencyUrl = `https://poe.ninja/api/data/currencyoverview?league=${ACTIVE_LEAGUE_NAME}&type=Currency`;
      const curResponse = await fetch("https://api.allorigins.win/get?url=" + encodeURIComponent(currencyUrl));
      if (!curResponse.ok) throw new Error("CORS Proxy Currency query failed");
      const curJson = await curResponse.json();
      const curData = JSON.parse(curJson.contents);
      
      // 2. Fetch unique belt pricing details (for Mageblood and Headhunter)
      const beltUrl = `https://poe.ninja/api/data/itemoverview?league=${ACTIVE_LEAGUE_NAME}&type=UniqueBelt`;
      const beltResponse = await fetch("https://api.allorigins.win/get?url=" + encodeURIComponent(beltUrl));
      if (!beltResponse.ok) throw new Error("CORS Proxy UniqueBelt query failed");
      const beltJson = await beltResponse.json();
      const beltData = JSON.parse(beltJson.contents);
      
      if (!curData || !curData.lines || !beltData || !beltData.lines) {
        throw new Error("Invalid pricing payload structure returned");
      }
      
      // 3. Map currency prices to leagueEconomy structure safely
      const mapCurrency = (key, name) => {
        if (!leagueEconomy[key]) return;
        const row = curData.lines.find(l => l.currencyTypeName === name);
        if (row && row.chaosEquivalent) {
          const val = row.chaosEquivalent;
          leagueEconomy[key].curPrice = Math.round(val * 100) / 100;
        }
      };
      
      mapCurrency("mirror", "Mirror of Kalandra");
      mapCurrency("divine", "Divine Orb");
      mapCurrency("exalted", "Exalted Orb");
      mapCurrency("annulment", "Orb of Annulment");
      mapCurrency("vaal", "Vaal Orb");
      mapCurrency("regal", "Regal Orb");
      mapCurrency("alchemy", "Orb of Alchemy");
      mapCurrency("augmentation", "Orb of Augmentation");
      mapCurrency("transmute", "Orb of Transmutation");
      mapCurrency("scroll", "Scroll of Wisdom");
      
      // 4. Map unique belt prices
      const mapUnique = (key, name) => {
        const row = beltData.lines.find(l => l.name === name);
        if (row && row.chaosValue) {
          const val = row.chaosValue;
          leagueEconomy[key].curPrice = Math.round(val * 100) / 100;
        }
      };
      
      mapUnique("mageblood", "Mageblood");
      mapUnique("headhunter", "Headhunter");
      
      // Update price trends data
      Object.keys(leagueEconomy).forEach(key => {
        const item = leagueEconomy[key];
        item.trend.push(item.curPrice);
        if (item.trend.length > 7) {
          item.trend.shift();
        }
      });
      
      apiFetchActive = true;
      console.log(`Live prices successfully fetched from ${ACTIVE_LEAGUE_NAME} league API!`);
      
      // Re-draw ticker and graph modal
      syncStockTickerUI();
      const modal = document.getElementById("marketTrendsModal");
      if (modal && !modal.classList.contains("hidden")) {
        drawMarketTrendsChart(activeTrendItemId);
      }
    } catch (err) {
      apiFetchActive = false;
      console.warn("Live API blocked or league not active yet. Falling back to local economy simulator.", err);
    }
  }

  function updateLeagueEconomyPrices() {
    // If the live API is actively running and updating, skip local fluctuations to maintain exact accuracy
    if (apiFetchActive) return;
    
    // Otherwise, execute Brownian motion random walk local simulator!
    Object.keys(leagueEconomy).forEach(key => {
      if (key === "chaos") return; // Pegged to base
      const item = leagueEconomy[key];
      // Brownian motion with a slight positive bias representing league inflation
      const change = (Math.random() - 0.485) * 0.016; 
      item.curPrice = Math.max(0.1, item.curPrice * (1 + change));
      
      // Shift old trends and push new price
      item.trend.push(Math.round(item.curPrice * 100) / 100);
      if (item.trend.length > 7) {
        item.trend.shift();
      }
    });
    
    // Sync Ticker DOM elements
    syncStockTickerUI();
    
    // If trends modal is visible, re-draw the active chart!
    const modal = document.getElementById("marketTrendsModal");
    if (modal && !modal.classList.contains("hidden")) {
      drawMarketTrendsChart(activeTrendItemId);
    }
  }

  function formatPrice(val) {
    if (val >= 1000) {
      return Math.round(val).toLocaleString();
    }
    return val.toFixed(1);
  }

  function syncStockTickerUI() {
    const track = document.getElementById("stockTickerTrack");
    if (!track) return;
    
    let html = "";
    const itemKeys = Object.keys(leagueEconomy);
    
    const generateList = () => {
      itemKeys.forEach(key => {
        const item = leagueEconomy[key];
        const diff = item.curPrice - item.base;
        const pct = (diff / item.base) * 100;
        const isUp = diff >= 0;
        const arrow = isUp ? "▲" : "▼";
        const pctClass = isUp ? "ticker-pct-up" : "ticker-pct-down";
        
        let priceStr = "";
        if (baseCurrency === "exalted") {
          const exPrice = leagueEconomy.exalted ? leagueEconomy.exalted.curPrice : 15.2;
          const priceInEx = item.curPrice / exPrice;
          priceStr = `${priceInEx.toFixed(2)} ex`;
        } else {
          priceStr = key === "chaos" ? "1.00 chaos" : `${formatPrice(item.curPrice)}c`;
        }
        
        const hasIcon = CurrencyImages[key] && CurrencyImages[key].src;
        const iconHTML = hasIcon 
          ? `<img src="${CurrencyImages[key].src}" class="ticker-currency-icon" alt="${item.name}">`
          : `<span>${item.char}</span>`;
        
        html += `
          <span class="ticker-item" data-item="${key}">
            ${iconHTML}
            <span>${item.name}:</span>
            <span class="text-white font-bold">${priceStr}</span>
            <span class="${pctClass}">${arrow} ${Math.abs(pct).toFixed(1)}%</span>
          </span>
        `;
      });
    };
    
    generateList();
    generateList(); // Duplicate list for seamless infinite loop width mapping
    track.innerHTML = html;

    // Attach click events on nodes dynamically
    const items = track.querySelectorAll(".ticker-item");
    items.forEach(node => {
      node.addEventListener("click", () => {
        const k = node.getAttribute("data-item");
        openPriceTrendsFromTicker(k);
      });
    });
  }

  function openPriceTrendsFromTicker(itemId) {
    if (leagueEconomy[itemId]) {
      activeTrendItemId = itemId;
      
      const tabBtns = document.querySelectorAll(".trends-tab-btn");
      tabBtns.forEach(btn => {
        if (btn.getAttribute("data-item") === itemId) {
          btn.classList.add("active");
        } else {
          btn.classList.remove("active");
        }
      });
      
      const modal = document.getElementById("marketTrendsModal");
      if (modal) {
        modal.classList.remove("hidden");
        drawMarketTrendsChart(itemId);
      }
    }
  }

  function drawMarketTrendsChart(itemId) {
    const item = leagueEconomy[itemId];
    if (!item) return;
    
    const canvas = document.getElementById("marketChart");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    
    const width = canvas.width;
    const height = canvas.height;
    
    ctx.clearRect(0, 0, width, height);
    
    const trend = item.trend;
    const minVal = Math.min(...trend);
    const maxVal = Math.max(...trend);
    const range = maxVal - minVal || 1.0;
    
    const isUp = item.curPrice >= item.base;
    const color = isUp ? "#10b981" : "#ef4444";
    
    // Render Stats Row inside the Modal dynamically
    const nameEl = document.getElementById("chartItemName");
    const priceEl = document.getElementById("chartItemPrice");
    const changeEl = document.getElementById("chartItemChange");
    
    if (nameEl) nameEl.textContent = item.name;
    if (priceEl) {
      if (baseCurrency === "exalted") {
        const exPrice = leagueEconomy.exalted ? leagueEconomy.exalted.curPrice : 15.2;
        const priceInEx = item.curPrice / exPrice;
        priceEl.textContent = `${priceInEx.toFixed(2)} ex`;
      } else {
        priceEl.textContent = itemId === "chaos" ? "1.00 chaos" : `${formatPrice(item.curPrice)}c`;
      }
    }
    
    const diff = item.curPrice - item.base;
    const pct = (diff / item.base) * 100;
    if (changeEl) {
      changeEl.textContent = `${diff >= 0 ? "▲" : "▼"} ${Math.abs(pct).toFixed(1)}%`;
      changeEl.className = `chart-item-change ${diff >= 0 ? "trend-up" : "trend-down"}`;
    }
    
    // Draw horizontal dashed grids
    ctx.strokeStyle = "rgba(255, 215, 0, 0.05)";
    ctx.lineWidth = 1.0;
    ctx.setLineDash([4, 4]);
    for (let i = 0; i < 4; i++) {
      const yGrid = 20 + i * 40;
      ctx.beginPath();
      ctx.moveTo(25, yGrid);
      ctx.lineTo(365, yGrid);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    
    // Compute points coordinates
    const points = [];
    const startX = 35;
    const spacingX = 52;
    const startY = 150;
    const graphH = 120;
    
    trend.forEach((val, idx) => {
      const x = startX + idx * spacingX;
      const ratio = range === 0 ? 0.5 : (val - minVal) / range;
      const y = startY - ratio * graphH;
      points.push({ x, y, val });
    });
    
    // Draw area gradient under curve
    ctx.beginPath();
    ctx.moveTo(points[0].x, startY + 15);
    points.forEach(pt => ctx.lineTo(pt.x, pt.y));
    ctx.lineTo(points[points.length - 1].x, startY + 15);
    ctx.closePath();
    
    const areaGrad = ctx.createLinearGradient(0, 0, 0, height);
    areaGrad.addColorStop(0, isUp ? "rgba(16, 185, 129, 0.18)" : "rgba(239, 68, 68, 0.18)");
    areaGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = areaGrad;
    ctx.fill();
    
    // Draw Glowing pricing trend vector line
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.0;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.restore();
    
    // Draw coordinate dots
    points.forEach(pt => {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = "#ffd700";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
    });
    
    // Tooltip hover detection
    if (mouseOnTrendsChartX >= 0) {
      let closestNode = null;
      let closestDist = Infinity;
      points.forEach(pt => {
        const d = Math.abs(pt.x - mouseOnTrendsChartX);
        if (d < closestDist) {
          closestDist = d;
          closestNode = pt;
        }
      });
      
      if (closestNode && closestDist < 25) {
        // Vertical indicator line
        ctx.beginPath();
        ctx.moveTo(closestNode.x, 20);
        ctx.lineTo(closestNode.x, startY + 10);
        ctx.strokeStyle = "rgba(255, 215, 0, 0.25)";
        ctx.lineWidth = 1.0;
        ctx.stroke();
        
        // Circular highlight ring
        ctx.beginPath();
        ctx.arc(closestNode.x, closestNode.y, 8, 0, Math.PI * 2);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        
        // Tooltip card box
        ctx.save();
        let txt = "";
        if (baseCurrency === "exalted") {
          const exPrice = leagueEconomy.exalted ? leagueEconomy.exalted.curPrice : 15.2;
          const priceInEx = closestNode.val / exPrice;
          txt = `${priceInEx.toFixed(2)} ex`;
        } else {
          txt = itemId === "chaos" ? "1.00 chaos" : `${closestNode.val.toLocaleString()}c`;
        }
        ctx.font = "bold 9px Inter";
        const txtW = ctx.measureText(txt).width;
        
        const tooltipX = Math.max(30, Math.min(width - 30 - txtW, closestNode.x));
        const tooltipY = Math.max(25, closestNode.y - 18);
        
        ctx.fillStyle = "rgba(9, 7, 5, 0.94)";
        ctx.strokeStyle = "#ffd700";
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.roundRect(tooltipX - txtW / 2 - 6, tooltipY - 11, txtW + 12, 16, 4);
        ctx.fill();
        ctx.stroke();
        
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.fillText(txt, tooltipX, tooltipY);
        ctx.restore();
      }
    }
  }

  function initMarketChartEvents() {
    const canvas = document.getElementById("marketChart");
    if (!canvas) return;
    
    canvas.addEventListener("mousemove", (e) => {
      const rect = canvas.getBoundingClientRect();
      mouseOnTrendsChartX = ((e.clientX - rect.left) / rect.width) * canvas.width;
      drawMarketTrendsChart(activeTrendItemId);
    });
    
    canvas.addEventListener("mouseleave", () => {
      mouseOnTrendsChartX = -1;
      drawMarketTrendsChart(activeTrendItemId);
    });
  }

  function initMarketTrendsControls() {
    // Render initial UI marquee track
    syncStockTickerUI();
    
    // Attempt to pull live prices from poe.ninja initially
    fetchLiveLeaguePrices();
    
    // Simulated local price updates tick every 20 seconds
    setInterval(updateLeagueEconomyPrices, 20000);
    
    // Poll the live poe.ninja API every 60 seconds (safe rate-limit)
    setInterval(fetchLiveLeaguePrices, 60000);
    
    // Toggle stock ticker marquee bar
    const btnToggleStock = document.getElementById("btnToggleStockTicker");
    const stockWrapper = document.getElementById("stockTickerWrapper");
    if (btnToggleStock && stockWrapper) {
      btnToggleStock.addEventListener("click", () => {
        const isCollapsed = stockWrapper.classList.toggle("collapsed");
        btnToggleStock.textContent = isCollapsed ? "▼" : "▲";
        document.body.classList.toggle("ticker-hidden", isCollapsed);
      });
    }
    
    // Base Currency Controls
    const btnBaseChaos = document.getElementById("btnBaseChaos");
    const btnBaseExalted = document.getElementById("btnBaseExalted");
    if (btnBaseChaos && btnBaseExalted) {
      btnBaseChaos.addEventListener("click", () => {
        baseCurrency = "chaos";
        btnBaseChaos.classList.add("active");
        btnBaseExalted.classList.remove("active");
        syncStockTickerUI();
        const modalTrends = document.getElementById("marketTrendsModal");
        if (modalTrends && !modalTrends.classList.contains("hidden")) {
          drawMarketTrendsChart(activeTrendItemId);
        }
      });
      btnBaseExalted.addEventListener("click", () => {
        baseCurrency = "exalted";
        btnBaseExalted.classList.add("active");
        btnBaseChaos.classList.remove("active");
        syncStockTickerUI();
        const modalTrends = document.getElementById("marketTrendsModal");
        if (modalTrends && !modalTrends.classList.contains("hidden")) {
          drawMarketTrendsChart(activeTrendItemId);
        }
      });
    }
    
    // Left sidebar column trends toggle button click to launch Modal popup
    const btnOpenTrends = document.getElementById("btnSidebarTrends");
    const modalTrends = document.getElementById("marketTrendsModal");
    if (btnOpenTrends && modalTrends) {
      btnOpenTrends.addEventListener("click", (e) => {
        e.stopPropagation();
        const isHidden = modalTrends.classList.toggle("hidden");
        if (!isHidden) {
          drawMarketTrendsChart(activeTrendItemId);
        }
      });
    }
    
    // Close trends popup trigger
    const btnCloseTrends = document.getElementById("btnCloseMarketTrends");
    if (btnCloseTrends && modalTrends) {
      btnCloseTrends.addEventListener("click", () => {
        modalTrends.classList.add("hidden");
      });
    }
    
    // Item Tabs click selectors
    const tabBtns = document.querySelectorAll(".trends-tab-btn");
    tabBtns.forEach(btn => {
      btn.addEventListener("click", () => {
        tabBtns.forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        activeTrendItemId = btn.getAttribute("data-item");
        drawMarketTrendsChart(activeTrendItemId);
      });
    });
    
    // Initialize chart mousemove triggers
    initMarketChartEvents();
  }

  function collapseStockTickerOnStart() {
    const stockWrapper = document.getElementById("stockTickerWrapper");
    const btnToggleStock = document.getElementById("btnToggleStockTicker");
    if (stockWrapper) {
      stockWrapper.classList.add("collapsed");
      document.body.classList.add("ticker-hidden");
    }
    if (btnToggleStock) {
      btnToggleStock.textContent = "▼";
    }
    // Dismiss trends modal during active gaming
    const modalTrends = document.getElementById("marketTrendsModal");
    if (modalTrends) {
      modalTrends.classList.add("hidden");
    }
  }

// Bulletproof execution trigger to prevent DOMContentLoaded race conditions on fast/local page loads
if (document.readyState !== "loading") {
  initGameEngine();
} else {
  document.addEventListener("DOMContentLoaded", initGameEngine);
}
})();
