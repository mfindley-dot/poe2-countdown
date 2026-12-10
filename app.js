/**
 * PATH OF EXILE 2 INTERACTIVE COUNTDOWN APP
 * Core Frontend JavaScript Logic
 */

// ==========================================================================
// 1. MILESTONE CONFIGURATION & ROLLOVER SYSTEM
// ==========================================================================

const MILESTONES = [
  {
    id: "release-10",
    name: 'Path of Exile 2: 1.0 "Conquerors of Wraeclast"',
    // Friday, December 11, 2026 at 11:00 AM PST (UTC-8 = 19:00 UTC)
    targetDate: new Date("2026-12-11T19:00:00Z"),
    description: "Official Path of Exile 2 1.0 Full Release! Acts 5 & 6, Shadow & Duelist classes, Daggers, Swords, Traps, and Conqueror Faction Sieges!"
  },
  {
    id: "patch-050",
    name: 'Archive: Patch 0.5.0 "Return of the Ancients"',
    targetDate: new Date("2026-05-29T20:00:00Z"),
    description: "Major Early Access endgame rework prior to the full 1.0 release."
  },
  {
    id: "league-1",
    name: 'Archive: EA League "Wrath of the Karui"',
    targetDate: new Date("2026-09-18T20:00:00Z"),
    description: "Pre-1.0 seasonal transition milestone."
  }
];

// Funny state messages depending on time remaining
const STATUS_MESSAGES = [
  "Conquerors of Wraeclast servers warming up for Acts 5 & 6...",
  "Shadow players practicing Stealth without triggering Creg's tax radar...",
  "Queueing 47 layers of Dormant Traps outside the Oriath gates...",
  "Commanders currently running maps while you stare at this countdown...",
  "Negotiating Karui, Ezomyte, and Maraketh faction tariffs...",
  "Still sane, exiles? 1.0 full release is nearly here!",
  "Sharpening Cinquedea daggers and polishing Dualstring Bows...",
  "The Mirror of Kalandra awaits... theoretically.",
  "Preparing coffee pots for 72-hour 1.0 launch streams..."
];

let activeMilestoneId = "";
let countdownInterval = null;
let visitorGeoState = {
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  city: "",
  countryCode: "",
  tzAbbr: "",
  source: "browser",
  showOfficialPst: false
};

// Core Dopamine clicker currencies list and active cycle index
const dopamineCurrencies = [
  "divine", "scroll", "transmute", "augmentation", "alchemy", 
  "regal", "chaos", "vaal", "annulment", "exalted", "mirror"
];
let currentDopamineCurrencyIndex = 0;

// Determine target date and auto-rollover
function initializeMilestone() {
  const now = new Date();
  
  // Find the first milestone that is in the future
  let nextFutureMilestone = MILESTONES.find(m => m.targetDate > now);
  
  // If all are in the past, fallback to the last one
  if (!nextFutureMilestone) {
    nextFutureMilestone = MILESTONES[MILESTONES.length - 1];
  }
  
  activeMilestoneId = nextFutureMilestone.id;
  
  // Set select element
  const selector = document.getElementById("milestoneSelect");
  if (selector) {
    selector.value = activeMilestoneId;
  }
  
  updateMilestoneInfo();
}

function updateMilestoneInfo() {
  const select = document.getElementById("milestoneSelect");
  const targetId = select ? select.value : "release-10";
  const milestone = MILESTONES.find(m => m.id === targetId) || MILESTONES[0];
  
  if (milestone) {
    activeMilestoneId = milestone.id;
    const nameEl = document.getElementById("milestoneName");
    if (nameEl) nameEl.textContent = milestone.name;
    
    // Clear and restart timer
    if (countdownInterval) clearInterval(countdownInterval);
    runCountdown(milestone.targetDate);
    renderLocalLaunchBadge(milestone);
    
    // Periodically change the funny status message
    updateStatusMessage();
  }
}

function renderLocalLaunchBadge(milestoneOptional) {
  const milestone = milestoneOptional || MILESTONES.find(m => m.id === activeMilestoneId) || MILESTONES[0];
  const badge = document.getElementById("localLaunchBadge");
  const meta = document.getElementById("visitorLocationMeta");
  const toggleBtn = document.getElementById("btnToggleTimeZone");
  if (!milestone || !badge || !meta) return;

  const targetTz = visitorGeoState.showOfficialPst ? "America/Los_Angeles" : visitorGeoState.timezone;
  let formatted = "";
  try {
    formatted = new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: targetTz,
      timeZoneName: "short"
    }).format(milestone.targetDate);
  } catch (_) {
    formatted = milestone.targetDate.toUTCString();
  }

  if (visitorGeoState.showOfficialPst) {
    badge.textContent = `OFFICIAL LAUNCH: ${formatted.toUpperCase()} (PST)`;
    if (toggleBtn) toggleBtn.textContent = "SHOW LOCAL";
  } else {
    badge.textContent = `LAUNCHES IN YOUR TIME: ${formatted.toUpperCase()}`;
    if (toggleBtn) toggleBtn.textContent = "SHOW PST";
  }

  const locLabel = visitorGeoState.city
    ? `${visitorGeoState.city}${visitorGeoState.countryCode ? ", " + visitorGeoState.countryCode : ""}`
    : visitorGeoState.timezone;
  const sourceLabel = visitorGeoState.source === "ip" ? "📍 IP Detected" : "🕒 Local Clock";
  meta.textContent = `${sourceLabel}: ${locLabel} (${visitorGeoState.timezone}) • Official: Fri Dec 11, 11:00 AM PST`;
}

async function initVisitorGeoTimezone() {
  renderLocalLaunchBadge();

  const tryFetchJson = async (url) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  let data = await tryFetchJson("https://ipwho.is/");
  if (data && data.success !== false && data.timezone && data.timezone.id) {
    visitorGeoState.timezone = data.timezone.id;
    visitorGeoState.city = data.city || data.region || "";
    visitorGeoState.countryCode = data.country_code || "";
    visitorGeoState.tzAbbr = data.timezone.abbr || "";
    visitorGeoState.source = "ip";
    renderLocalLaunchBadge();
    return;
  }

  data = await tryFetchJson("https://ipapi.co/json/");
  if (data && !data.error && data.timezone) {
    visitorGeoState.timezone = data.timezone;
    visitorGeoState.city = data.city || data.region || "";
    visitorGeoState.countryCode = data.country_code || "";
    visitorGeoState.source = "ip";
    renderLocalLaunchBadge();
  }
}

function runCountdown(targetDate) {
  const nowTime = new Date().getTime();
  const targetTime = targetDate.getTime();
  
  updateClock(targetTime - nowTime);
  
  countdownInterval = setInterval(() => {
    const current = new Date().getTime();
    const diff = targetTime - current;
    
    if (diff <= 0) {
      clearInterval(countdownInterval);
      handleMilestonePassed();
    } else {
      updateClock(diff);
    }
  }, 1000);
}

function updateClock(diff) {
  // Calculations
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diff % (1000 * 60)) / 1000);
  
  // Pad zeros
  const pad = (num) => String(num).padStart(2, '0');
  
  // Update Displays
  document.getElementById("daysValue").textContent = pad(hours);
  document.getElementById("minsValue").textContent = pad(minutes);
  
  document.getElementById("displayDays").textContent = `${days}d`;
  document.getElementById("displayHours").textContent = `${pad(hours)}h`;
  document.getElementById("displayMinutes").textContent = `${pad(minutes)}m`;
  const secEl = document.getElementById("displaySeconds");
  if (secEl) {
    secEl.textContent = `${pad(seconds)}s`;
    secEl.classList.remove("pulse-tick");
    void secEl.offsetWidth;
    secEl.classList.add("pulse-tick");
  }
  
  document.getElementById("hoursSubtext").textContent = `${days} Days Left`;
  document.getElementById("secsSubtext").textContent = `${seconds} Seconds Left`;
  
  if (typeof window.notifyPortalSecondTick === "function") {
    window.notifyPortalSecondTick(diff);
  }
  
  // Dynamically slosh Life and Mana fluid based on percentage of completion
  // For aesthetics: Life globe ticks with Hours, Mana globe ticks with Minutes
  // Let's map 0-24 hours to life globe (0% to 90% fluid height)
  // And 0-60 minutes to mana globe (0% to 90% fluid height)
  
  const lifePercentage = Math.min(95, Math.max(5, (hours / 24) * 90 + 5));
  const manaPercentage = Math.min(95, Math.max(5, (minutes / 60) * 90 + 5));
  
  updateFluidGlobe("lifeGlobe", lifePercentage);
  updateFluidGlobe("manaGlobe", manaPercentage);
}
 
function updateFluidGlobe(globeId, percentage) {
  const globe = document.getElementById(globeId);
  if (!globe) return;
  
  // The waves are animated using rotate/translate in CSS.
  // We want the solid liquid at the bottom and empty space (air/wave) at the top of the globe.
  // 100% full is translateY(-3.8%), 0% full is translateY(77%)
  const yValue = 77 - (percentage * 0.808); // maps 0-100% to 77% to -3.8%
  
  const mainWave = globe.querySelector(".fluid-wave:not(.wave-back)");
  const backWave = globe.querySelector(".fluid-wave.wave-back");
  
  if (mainWave) mainWave.style.setProperty("--wave-level", `${yValue}%`);
  if (backWave) backWave.style.setProperty("--wave-level-back", `${yValue - 2}%`);
}

function handleMilestonePassed() {
  document.getElementById("daysValue").textContent = "00";
  document.getElementById("minsValue").textContent = "00";
  document.getElementById("displayDays").textContent = "00d";
  document.getElementById("displayHours").textContent = "00h";
  document.getElementById("displayMinutes").textContent = "00m";
  document.getElementById("displaySeconds").textContent = "00s";
  
  document.getElementById("timeStatusMessage").textContent = "🛡️ THE GATES OF WRAECLAST HAVE OPENED! HYPE DISCHARGED! 🛡️";
  
  // Trigger massive currency explosion & portal supernova!
  playMirrorSound();
  triggerMirrorExplosion();
  if (typeof window.triggerPortalShockwave === "function") {
    window.triggerPortalShockwave(2.4);
  }
  
  // Auto rollover: Wait 15 seconds, then check if there is a next milestone to auto-transition to
  setTimeout(() => {
    initializeMilestone();
  }, 15000);
}

function updateStatusMessage() {
  const index = Math.floor(Math.random() * STATUS_MESSAGES.length);
  document.getElementById("timeStatusMessage").textContent = STATUS_MESSAGES[index].toUpperCase();
}

// Rotate status messages every 15 seconds
setInterval(updateStatusMessage, 15000);


// ==========================================================================
// 2. HIGH-FIDELITY WEB AUDIO SYNTHESIZER & LOCAL SOUND FALLBACK SYSTEM
// ==========================================================================

let audioCtx = null;

function initAudio() {
  if (audioCtx) return;
  // Initialize standard web audio context safely
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const banner = document.getElementById("audioBanner");
  if (banner) banner.classList.add("hidden");
}

// Authentic PoE 2 FilterBlade Audio Pool (zero 404s, zero laggy re-instantiation)
const POE2_AUDIO_POOL = {};
function playSoundWithFallback(filename, synthesizerFn) {
  initAudio();
  const safeFile = (!filename || filename === "AlertSoundDouble.mp3") ? "AlertSound4.mp3" : filename;
  const localPath = `sounds/filterblade/${safeFile}`;
  let pool = POE2_AUDIO_POOL[safeFile];
  if (!pool) {
    pool = [new Audio(localPath), new Audio(localPath)];
    pool.forEach((a) => { a.volume = 0.62; a.preload = "auto"; });
    POE2_AUDIO_POOL[safeFile] = pool;
  }
  const audio = pool.find((a) => a.paused || a.ended) || pool[0];
  let fallbackTriggered = false;
  const triggerFallback = () => {
    if (fallbackTriggered) return;
    fallbackTriggered = true;
    if (typeof synthesizerFn === "function") synthesizerFn();
  };
  try {
    audio.currentTime = 0;
    const p = audio.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => triggerFallback());
    }
  } catch (_) {
    triggerFallback();
  }
}

function playCurrencyClinkSound() {
  playSoundWithFallback("AlertSound4.mp3", () => {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(659.25, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.5);
  });
}

// Synthesize: Divine Orb sound (Hollow metallic clang / cymbal crash)
function playDivineSound() {
  playSoundWithFallback("AlertSound6.mp3", () => {
    if (!audioCtx) return;
    
    const now = audioCtx.currentTime;
    
    const osc = audioCtx.createOscillator();
    const subOsc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    
    osc.type = "triangle";
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(450, now + 0.1); // pitch bend up
    
    subOsc.type = "sawtooth";
    subOsc.frequency.setValueAtTime(160, now);
    
    gainNode.gain.setValueAtTime(0.001, now);
    gainNode.gain.linearRampToValueAtTime(0.28, now + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
    
    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(380, now);
    filter.frequency.exponentialRampToValueAtTime(500, now + 0.5);
    filter.Q.value = 3;
    
    osc.connect(filter);
    subOsc.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    
    osc.start(now);
    subOsc.start(now);
    osc.stop(now + 1.0);
    subOsc.stop(now + 1.0);
  });
}

// Synthesize: Exalted Orb sound (Clean glass bell + metallic echo)
function playExaltedSound() {
  playSoundWithFallback("AlertSound16.mp3", () => {
    if (!audioCtx) return;
    
    const now = audioCtx.currentTime;
    
    // 1. High chime bell tone
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(1150, now);
    osc1.frequency.exponentialRampToValueAtTime(800, now + 1.2);
    
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(1730, now); // Metallic disharmony
    
    gainNode.gain.setValueAtTime(0.001, now);
    gainNode.gain.linearRampToValueAtTime(0.25, now + 0.02);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
    
    // Filter for metallic ring
    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1200;
    filter.Q.value = 4.0;
    
    // Connections
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 1.6);
    osc2.stop(now + 1.6);
    
    // 2. Add high transient strike (click)
    const transientOsc = audioCtx.createOscillator();
    const transientGain = audioCtx.createGain();
    transientOsc.type = "triangle";
    transientOsc.frequency.setValueAtTime(2500, now);
    transientOsc.frequency.exponentialRampToValueAtTime(150, now + 0.05);
    
    transientGain.gain.setValueAtTime(0.18, now);
    transientGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    
    transientOsc.connect(transientGain);
    transientGain.connect(audioCtx.destination);
    transientOsc.start(now);
    transientOsc.stop(now + 0.1);
  });
}

// Synthesize: Chaos Orb sound (Dull chaotic impact + rustle)
function playChaosSound() {
  playSoundWithFallback("AlertSound2.mp3", () => {
    if (!audioCtx) return;
    
    const now = audioCtx.currentTime;
    
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(50, now + 0.3);
    
    gainNode.gain.setValueAtTime(0.35, now);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    
    // Noise transient (rustle)
    const bufferSize = audioCtx.sampleRate * 0.15;
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;
    
    const noiseFilter = audioCtx.createBiquadFilter();
    noiseFilter.type = "lowpass";
    noiseFilter.frequency.value = 800;
    
    const noiseGain = audioCtx.createGain();
    noiseGain.gain.setValueAtTime(0.18, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(audioCtx.destination);
    
    osc.start(now);
    noise.start(now);
    osc.stop(now + 0.4);
    noise.stop(now + 0.4);
  });
}

// Synthesize: Mirror of Kalandra sound (Ultra-premium epic bell chord chime!)
function playMirrorSound() {
  playSoundWithFallback("AlertSound16.mp3", () => {
    if (!audioCtx) return;
    
    const now = audioCtx.currentTime;
    const frequencies = [261.63, 329.63, 392.00, 523.25, 783.99, 1046.50]; // Beautiful C Major chime chord
    
    frequencies.forEach((freq, index) => {
      const osc = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      
      // alternate chime shapes for harmonic riches
      osc.type = index % 2 === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(freq, now + (index * 0.04)); // Arpeggiated strike
      
      gainNode.gain.setValueAtTime(0.001, now);
      gainNode.gain.linearRampToValueAtTime(0.2, now + (index * 0.04) + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 3.0);
      
      // Add pulsing tremolo to the main chime chord
      const tremolo = audioCtx.createGain();
      const lfo = audioCtx.createOscillator();
      lfo.frequency.value = 6; // 6Hz hum
      const lfoGain = audioCtx.createGain();
      lfoGain.gain.value = 0.4;
      
      lfo.connect(lfoGain);
      lfoGain.connect(tremolo.gain);
      
      osc.connect(gainNode);
      gainNode.connect(tremolo);
      tremolo.connect(audioCtx.destination);
      
      lfo.start(now);
      osc.start(now);
      lfo.stop(now + 3.2);
      osc.stop(now + 3.2);
    });
  });
}

// Synthesize: Hype Guild RIP (Sad gothic minor synth roll)
function playRipSound() {
  playSoundWithFallback("AlertSound7.mp3", () => {
    if (!audioCtx) return;
    
    const now = audioCtx.currentTime;
    // A Minor chord notes arpeggiated downwards
    const notes = [440.00, 349.23, 293.66, 220.00]; // A4 -> F4 -> D4 -> A3
    
    notes.forEach((freq, index) => {
      const osc = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, now + (index * 0.15));
      
      gainNode.gain.setValueAtTime(0.001, now);
      gainNode.gain.linearRampToValueAtTime(0.15, now + (index * 0.15) + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
      
      const filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(400, now);
      
      osc.connect(filter);
      filter.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      
      osc.start(now);
      osc.stop(now + 1.5);
    });
  });
}

// Voice synthesis: "Still Sane, Exile?" using browser Speech Synthesis API with custom deep pitch filters
function speakStillSane() {
  initAudio();
  
  if ('speechSynthesis' in window) {
    // Stop any ongoing speech
    window.speechSynthesis.cancel();
    
    const utterance = new SpeechSynthesisUtterance("Still Sane, Exile?");
    
    // Attempt to make it sound like Zana or a creepy entity
    utterance.pitch = 0.5; // low pitch
    utterance.rate = 0.85;  // slightly slower
    utterance.volume = 1.0;
    
    // Choose a British English voice if available for high fantasy feel
    const voices = window.speechSynthesis.getVoices();
    const ukVoice = voices.find(voice => voice.lang.includes('GB') || voice.lang.includes('EN-GB'));
    if (ukVoice) {
      utterance.voice = ukVoice;
    }
    
    window.speechSynthesis.speak(utterance);
    
    // Play a background dark chime
    if (audioCtx) {
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(100, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + 0.8);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 1.1);
    }
  } else {
    // Fallback simple sound if Speech Synthesis doesn't work
    playRipSound();
  }
}


// ==========================================================================
// 3. GPU-LIGHT POE 2 LOOT-BEAM & RUNIC SHOCKWAVE CANVAS (AUTO-SLEEPING)
// ==========================================================================

const canvas = document.getElementById("particleCanvas");
const ctx = canvas ? canvas.getContext("2d") : null;

let lootBeams = [];
let runicRings = [];
let emberSparks = [];
let vfxRafId = null;

function resizeCanvas() {
  if (!canvas) return;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener("resize", resizeCanvas, { passive: true });
resizeCanvas();

const TIER_PALETTE = {
  mirror: { core: "#fff7e6", beam: "rgba(239, 68, 68, 0.55)", glow: "rgba(255, 215, 110, 0.45)", spark: "#fde68a" },
  divine: { core: "#fff7d6", beam: "rgba(218, 174, 72, 0.52)", glow: "rgba(255, 224, 130, 0.38)", spark: "#ffd700" },
  exalted: { core: "#ffedd5", beam: "rgba(234, 138, 48, 0.48)", glow: "rgba(251, 191, 36, 0.34)", spark: "#fbbf24" },
  annulment: { core: "#ffedd5", beam: "rgba(234, 138, 48, 0.45)", glow: "rgba(251, 191, 36, 0.30)", spark: "#f59e0b" },
  chaos: { core: "#f3e8ff", beam: "rgba(168, 85, 247, 0.44)", glow: "rgba(212, 175, 55, 0.28)", spark: "#d8b4fe" },
  vaal: { core: "#fee2e2", beam: "rgba(185, 28, 28, 0.48)", glow: "rgba(248, 113, 113, 0.30)", spark: "#f87171" },
  default: { core: "#fef3c7", beam: "rgba(197, 168, 128, 0.36)", glow: "rgba(212, 175, 55, 0.22)", spark: "#e2cfa6" }
};

function wakeVfxLoop() {
  if (!vfxRafId && ctx) {
    vfxRafId = requestAnimationFrame(animateLootVfx);
  }
}

function triggerClickExplosion(e, currencyKey) {
  if (!canvas || !ctx) return;
  const x = e && typeof e.clientX === "number" ? e.clientX : canvas.width / 2;
  const y = e && typeof e.clientY === "number" ? e.clientY : canvas.height / 2;
  const tier = TIER_PALETTE[currencyKey] || TIER_PALETTE.divine;

  lootBeams.push({
    x,
    y,
    width: currencyKey === "mirror" ? 72 : 44,
    alpha: 1,
    decay: currencyKey === "mirror" ? 0.022 : 0.034,
    tier
  });

  runicRings.push({
    x,
    y,
    radius: 18,
    maxRadius: currencyKey === "mirror" ? 240 : 155,
    alpha: 0.92,
    tier
  });

  const sparkCount = currencyKey === "mirror" ? 30 : 16;
  for (let i = 0; i < sparkCount; i++) {
    const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.35;
    const speed = 2.4 + Math.random() * 5.2;
    emberSparks.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.6,
      size: 2.2 + Math.random() * 3.0,
      alpha: 1,
      decay: 0.026 + Math.random() * 0.02,
      color: tier.spark
    });
  }

  wakeVfxLoop();
}

function triggerMirrorExplosion() {
  triggerClickExplosion(null, "mirror");
}

function animateLootVfx() {
  if (!ctx || !canvas) {
    vfxRafId = null;
    return;
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (lootBeams.length === 0 && runicRings.length === 0 && emberSparks.length === 0) {
    vfxRafId = null;
    return;
  }

  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  for (let i = lootBeams.length - 1; i >= 0; i--) {
    const b = lootBeams[i];
    b.alpha -= b.decay;
    if (b.alpha <= 0) {
      lootBeams.splice(i, 1);
      continue;
    }
    const w = b.width * (0.65 + (1 - b.alpha) * 0.55);
    const grad = ctx.createLinearGradient(b.x - w, 0, b.x + w, 0);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(0.35, b.tier.beam);
    grad.addColorStop(0.5, b.tier.core);
    grad.addColorStop(0.65, b.tier.beam);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = b.alpha * 0.72;
    ctx.fillStyle = grad;
    ctx.fillRect(b.x - w, 0, w * 2, Math.min(canvas.height, b.y + 90));
  }

  for (let i = runicRings.length - 1; i >= 0; i--) {
    const r = runicRings[i];
    r.radius += (r.maxRadius - r.radius) * 0.14 + 1.8;
    r.alpha -= 0.036;
    if (r.alpha <= 0) {
      runicRings.splice(i, 1);
      continue;
    }
    ctx.globalAlpha = r.alpha;
    ctx.strokeStyle = r.tier.spark;
    ctx.lineWidth = Math.max(1, 2.5 * r.alpha);
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let i = emberSparks.length - 1; i >= 0; i--) {
    const s = emberSparks[i];
    s.x += s.vx;
    s.y += s.vy;
    s.vx *= 0.96;
    s.vy = s.vy * 0.96 + 0.08;
    s.alpha -= s.decay;
    if (s.alpha <= 0) {
      emberSparks.splice(i, 1);
      continue;
    }
    ctx.globalAlpha = s.alpha;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - s.size);
    ctx.lineTo(s.x + s.size * 0.65, s.y);
    ctx.lineTo(s.x, s.y + s.size);
    ctx.lineTo(s.x - s.size * 0.65, s.y);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
  vfxRafId = requestAnimationFrame(animateLootVfx);
}


// ==========================================================================
// 4. MOCK POE 2 PATCH NOTES GENERATOR
// ==========================================================================

const MOCK_PATCH_NOTES = [
  "Conquerors of Wraeclast 1.0: Shadow enters Stealth with zero movement penalty. Guildmates in voice chat still ask 'wait where are you?'",
  "Added sequential Trap chains: throwing Gas Trap followed by Fire Trap now detonates in exact throw order, just like your IRL sleep schedule.",
  "Offline Commanders can now run maps while you sleep. They still refuse to pick up Scrolls of Wisdom.",
  "Over 120 new weapon bases added in 1.0, including 20 Daggers, 20 Traps, and 40 Swords. Stash tab anxiety increased by 340%.",
  "Creg the Guild Banker has filed a formal complaint with the Karui, Ezomyte, and Maraketh factions regarding Barcade tax evasion.",
  "Forgemarks and Bloodvials now drop from Conquerors sieges. Accidentally bricking your best sword remains a rite of passage.",
  "Shadow's Spectral Shades now mimic your Ambush attacks, doubling both your burst DPS and the number of people blaming lag.",
  "Acts 5 and 6 officially complete the campaign! New players still spend 4 hours admiring their hideout decorations.",
  "Duelist Swords now feature dynamic stance swapping. Witch players still prefer standing still and flooding the screen with Spark.",
  "The drop rate of Mirror of Kalandra has been increased from 0.00001% to 0.000011%. Enjoy the abundance, exiles.",
  "Wrangling with Path of Building-PoE2 is now officially recognized as an endgame pinnacle boss.",
  "Introduced a new Guild Vault rule: clicking the Divine Orb 500 times before launch mathematically guarantees a Mirror drop (citation needed)."
];

function rollNewPatchNote() {
  const noteBox = document.getElementById("patchNotesBox");
  if (!noteBox) return;
  
  // Fade out
  noteBox.style.opacity = 0;
  
  setTimeout(() => {
    const randomIndex = Math.floor(Math.random() * MOCK_PATCH_NOTES.length);
    const selectedNote = MOCK_PATCH_NOTES[randomIndex];
    
    noteBox.innerHTML = `
      <div class="patch-note-card">
        <span class="patch-note-version">PATCH 1.0 "CONQUERORS OF WRAECLAST":</span>
        <p class="patch-note-text">"${selectedNote}"</p>
      </div>
    `;
    
    // Fade in
    noteBox.style.opacity = 1;
  }, 250);
}


// ==========================================================================
// 5. SECURE DISCORD WEBHOOK INTEGRATION
// ==========================================================================

const WEBHOOK_STORAGE_KEY = "poe_guild_webhook_url";
const TOTAL_CLICKS_KEY = "poe_guild_dopamine_clicks";

let currentClicks = parseInt(localStorage.getItem(TOTAL_CLICKS_KEY) || "0", 10);

function initializeDopamineCount() {
  const display = document.getElementById("clickCountDisplay");
  if (display) {
    display.textContent = currentClicks;
  }
}

function incrementClicks() {
  currentClicks++;
  localStorage.setItem(TOTAL_CLICKS_KEY, currentClicks);
  const display = document.getElementById("clickCountDisplay");
  if (display) {
    display.textContent = currentClicks;
  }
  if (window.GuildCore && GuildCore.auth.getLoggedInUser() && currentClicks % 5 === 0) {
    const handle = GuildCore.auth.getLoggedInUser().toLowerCase();
    GuildCore.profiles.saveProfile(handle, (p) => {
      p.dopamineClicks = Math.max(p.dopamineClicks || 0, currentClicks);
      return p;
    }).catch(() => {});
  }
}

// Discord Webhook Logic
function initWebhookFields() {
  const webhookInput = document.getElementById("webhookUrl");
  const storedUrl = localStorage.getItem(WEBHOOK_STORAGE_KEY);
  
  if (webhookInput && storedUrl) {
    webhookInput.value = storedUrl;
  }
}

async function sendDiscordWebhook() {
  const webhookInput = document.getElementById("webhookUrl");
  const statusMsg = document.getElementById("webhookStatusMessage");
  
  if (!webhookInput || !statusMsg) return;
  
  const webhookUrl = webhookInput.value.trim();
  
  if (!webhookUrl) {
    showWebhookStatus("⚠️ Please input a valid Discord Webhook URL first!", "error-text");
    return;
  }
  
  // Basic URL structure validation
  if (!webhookUrl.startsWith("https://discord.com/api/webhooks/") && !webhookUrl.startsWith("https://canary.discord.com/api/webhooks/")) {
    showWebhookStatus("❌ Invalid Webhook URL. It must begin with 'https://discord.com/api/webhooks/'", "error-text");
    return;
  }
  
  // Save to local storage for future convenience
  localStorage.setItem(WEBHOOK_STORAGE_KEY, webhookUrl);
  
  // Compile payload data
  const targetId = document.getElementById("milestoneSelect").value;
  const milestone = MILESTONES.find(m => m.id === targetId);
  const now = new Date();
  
  // Compute remaining time string
  const diff = milestone.targetDate - now;
  let remainingString = "";
  if (diff <= 0) {
    remainingString = "🎉 ALREADY LAUNCHED! Hype has peaked!";
  } else {
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);
    remainingString = `${days}d : ${String(hours).padStart(2,'0')}h : ${String(minutes).padStart(2,'0')}m : ${String(seconds).padStart(2,'0')}s`;
  }
  
  // Grab a random patch note for extra humor
  const randomNote = MOCK_PATCH_NOTES[Math.floor(Math.random() * MOCK_PATCH_NOTES.length)];
  
  // Setup Rich Embed Payload
  const payload = {
    embeds: [
      {
        title: `🔥 WRAECLAST HYPE BROADCASTER 🔥`,
        description: `Your guild mates have sent a patch countdown updates alert!`,
        url: window.location.href.includes("file://") ? "https://github.com/pages" : window.location.href,
        color: 13934391, // Gold color #d4af37
        fields: [
          {
            name: `🛡️ TARGET MILESTONE`,
            value: `**${milestone.name}**\n*${milestone.description}*`,
            inline: false
          },
          {
            name: `⏳ TIME REMAINING`,
            value: `\`\`\`css\n${remainingString}\n\`\`\``,
            inline: false
          },
          {
            name: `🪙 DIVINE CLICK COUNTER`,
            value: `Guild has clicked the Divine Orb \`${currentClicks}\` times!`,
            inline: true
          },
          {
            name: `📜 CURRENT COPING MECHANISM`,
            value: `*"${randomNote}"*`,
            inline: false
          }
        ],
        footer: {
          text: `PoE 2 Hype Meter • Made by Exiles, for Exiles`,
          icon_url: `https://mfindley-dot.github.io/poe2-countdown/assets/images/logos/GLG_github_banner.png`
        },
        timestamp: new Date().toISOString()
      }
    ]
  };
  
  showWebhookStatus("⚡ Sending broadcast to Discord...", "success-text");
  
  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    
    if (response.ok) {
      showWebhookStatus("✅ Broadcast Successfully posted to Discord Guild Channel!", "success-text");
      // Trigger a clean sound effect
      playDivineSound();
      triggerClickExplosion();
    } else {
      const errorMsg = await response.text();
      showWebhookStatus(`❌ Discord Webhook Error: ${response.status} (${response.statusText})`, "error-text");
    }
  } catch (err) {
    showWebhookStatus(`❌ Network Failure: Unable to contact Discord. Check your connection!`, "error-text");
    console.error(err);
  }
}

function clearWebhook() {
  const webhookInput = document.getElementById("webhookUrl");
  if (webhookInput) {
    webhookInput.value = "";
  }
  localStorage.removeItem(WEBHOOK_STORAGE_KEY);
  showWebhookStatus("🗑️ Webhook URL has been cleared from local browser memory.", "success-text");
}

function showWebhookStatus(text, className) {
  const statusMsg = document.getElementById("webhookStatusMessage");
  if (!statusMsg) return;
  
  statusMsg.textContent = text;
  statusMsg.className = "status-msg " + className;
}


// ==========================================================================
// 6. EVENT BINDINGS & CONTROLLERS
// ==========================================================================

document.addEventListener("DOMContentLoaded", () => {
  
  // 1. Setup Active countdowns, IP Local Timezone, & 1.0 Portal Astrolabe Animation
  initializeMilestone();
  initVisitorGeoTimezone();
  initCountdownPortalAnimation();

  const milestoneSelectEl = document.getElementById("milestoneSelect");
  if (milestoneSelectEl) milestoneSelectEl.addEventListener("change", updateMilestoneInfo);

  const tzToggleBtn = document.getElementById("btnToggleTimeZone");
  if (tzToggleBtn) {
    tzToggleBtn.addEventListener("click", () => {
      visitorGeoState.showOfficialPst = !visitorGeoState.showOfficialPst;
      renderLocalLaunchBadge();
    });
  }
  
  // 2. Click Divine Orb Clicker Dopamine Injector
  const clickerBtn = document.getElementById("divineClickerButton");
  if (clickerBtn) {
    clickerBtn.addEventListener("click", (e) => {
      // Shakes the orb
      clickerBtn.classList.remove("shake-element");
      void clickerBtn.offsetWidth; // Trigger reflow to restart CSS animation
      clickerBtn.classList.add("shake-element");
      
      // Update counters
      incrementClicks();
      
      // Cycle currency image
      currentDopamineCurrencyIndex = (currentDopamineCurrencyIndex + 1) % dopamineCurrencies.length;
      const nextCurrency = dopamineCurrencies[currentDopamineCurrencyIndex];
      
      const orbImg = document.getElementById("dopamineOrbImg");
      if (orbImg) {
        let fileName = `item_${nextCurrency}.png`;
        if (nextCurrency === "alchemy") fileName = "orb_alchemy.png";
        else if (nextCurrency === "transmute") fileName = "item_transmutation.png";
        
        orbImg.src = `assets/images/currency/${fileName}`;
      }
      
      // Play authentic PoE 2 FilterBlade drop chime for the current currency!
      if (nextCurrency === "mirror") {
        playMirrorSound();
      } else if (nextCurrency === "divine") {
        playDivineSound();
      } else if (nextCurrency === "exalted" || nextCurrency === "annulment") {
        playExaltedSound();
      } else if (nextCurrency === "chaos" || nextCurrency === "vaal" || nextCurrency === "regal") {
        playChaosSound();
      } else {
        playCurrencyClinkSound();
      }
      
      // GPU-Light PoE 2 Loot-Beam & Conqueror Astrolabe Shockwave
      triggerClickExplosion(e, nextCurrency);
      if (typeof window.triggerPortalShockwave === "function") {
        window.triggerPortalShockwave(1.1);
      }
      
      // Roll a mock patch note
      rollNewPatchNote();
    });
  }
  
  // 3. Soundboard Triggers
  const soundboardButtons = document.querySelectorAll(".sound-btn");
  soundboardButtons.forEach(btn => {
    btn.addEventListener("click", (e) => {
      const soundType = btn.getAttribute("data-sound");
      
      // Play Audio Context Synthesizer
      if (soundType === "mirror") playMirrorSound();
      else if (soundType === "divine") playDivineSound();
      else if (soundType === "exalted") playExaltedSound();
      else if (soundType === "chaos") playChaosSound();
      else if (soundType === "rip") playRipSound();
      else if (soundType === "sane") speakStillSane();
      
      // Spawn particles matching click coordinate or randomly inside buttons
      triggerClickExplosion(e);
      
      // Shake
      btn.style.transform = "scale(0.95)";
      setTimeout(() => btn.style.transform = "", 100);
    });
  });
  
  // 4. Next Patch Note Button
  const nextNoteBtn = document.getElementById("nextPatchNoteBtn");
  if (nextNoteBtn) {
    nextNoteBtn.addEventListener("click", rollNewPatchNote);
  }
  
  // 5. Drawer Triggers
  const toggleDiscordBtn = document.getElementById("toggleDiscordBtn");
  const discordDrawer = document.getElementById("discordDrawer");
  const closeDiscordBtn = document.getElementById("closeDiscordBtn");
  
  if (toggleDiscordBtn && discordDrawer && closeDiscordBtn) {
    toggleDiscordBtn.addEventListener("click", () => {
      discordDrawer.classList.toggle("hidden");
      // Scroll to drawer for smooth view on smaller screens
      if (!discordDrawer.classList.contains("hidden")) {
        discordDrawer.scrollIntoView({ behavior: 'smooth' });
      }
    });
    
    closeDiscordBtn.addEventListener("click", () => {
      discordDrawer.classList.add("hidden");
    });
  }
  
  // Webhook action bindings
  const webhookSendBtn = document.getElementById("btnSendTestWebhook");
  const webhookClearBtn = document.getElementById("btnClearWebhook");
  
  if (webhookSendBtn) {
    webhookSendBtn.addEventListener("click", sendDiscordWebhook);
  }
  if (webhookClearBtn) {
    webhookClearBtn.addEventListener("click", clearWebhook);
  }
  
  // Webhook Password Mask Toggle
  const toggleVisBtn = document.getElementById("btnToggleWebhookVisibility");
  const webhookInput = document.getElementById("webhookUrl");
  if (toggleVisBtn && webhookInput) {
    toggleVisBtn.addEventListener("click", () => {
      if (webhookInput.type === "password") {
        webhookInput.type = "text";
        toggleVisBtn.textContent = "HIDE";
      } else {
        webhookInput.type = "password";
        toggleVisBtn.textContent = "SHOW";
      }
    });
  }
  
  // Initialize counts and stored webhook inputs
  initializeDopamineCount();
  initWebhookFields();
  
  // 6. User Engagement Banner - Synchronize AudioContext on click
  const audioBanner = document.getElementById("audioBanner");
  if (audioBanner) {
    // Show banner initially if AudioContext is suspended or hasn't started
    audioBanner.classList.remove("hidden");
    
    const dismissAudioBanner = () => {
      initAudio();
      audioBanner.classList.add("hidden");
      document.removeEventListener("click", dismissAudioBanner);
      document.removeEventListener("keydown", dismissAudioBanner);
    };
    
    document.addEventListener("click", dismissAudioBanner);
    document.addEventListener("keydown", dismissAudioBanner);
  }

  // ==========================================================================
  // STACKING BLUR CHALLENGE & REFILLING MUG RENDERER (5-Row Spritesheet System)
  // ==========================================================================
  let blurStacks = 0;
  const MAX_BLUR_STACKS = 3;
  const BLUR_PIXELS_PER_STACK = 1.8; // Tuned down considerably for a subtle, fun challenge
  const STACK_DURATION = 5000; // 5 seconds
  
  // Mug Animation State
  let steinState = "FULL"; // "FULL", "DRINKING", "EMPTY", "REFILLING"
  let steinFrame = 0;
  let steinTick = 0;
  let lastClickTime = 0;
  
  // Load spritesheet asset
  const mugSpritesheet = new Image();
  mugSpritesheet.src = "assets/images/interactive/barcade-mug_spritesheet.png";
  
  function initSteinAleChallenge() {
    const btnStein = document.getElementById("btnSteinAle");
    const steinCanvas = document.getElementById("steinCanvas");
    if (!btnStein || !steinCanvas) return;
    
    const steinCtx = steinCanvas.getContext("2d");
    
    // Mouse Event: Click to drink beer and stack blur
    btnStein.addEventListener("click", () => {
      if (blurStacks < MAX_BLUR_STACKS) {
        blurStacks++;
        lastClickTime = Date.now();
        
        // Enter DRINKING animation sequence (but don't restart frame if already drinking to avoid stutter!)
        if (steinState !== "DRINKING") {
          steinState = "DRINKING";
          steinFrame = 0;
          steinTick = 0;
        }
        
        // Update styling
        btnStein.classList.add("drinking-active");
        updateSiteBlur();
        
        // Synthesize dynamic glug sound
        playSynthAleGlugChime();
        
        // Schedule decay after 5 seconds
        setTimeout(() => {
          if (blurStacks > 0) {
            blurStacks--;
            updateSiteBlur();
          }
        }, STACK_DURATION);
      }
    });
    
    // Start Mug Canvas draw tick (12 FPS animation frame rate)
    function animateMugCanvas() {
      steinCtx.clearRect(0, 0, steinCanvas.width, steinCanvas.height);
      
      // Prevent division by zero and default to spritesheet size 512x286
      const frameW = mugSpritesheet.naturalWidth > 0 ? mugSpritesheet.naturalWidth / 4 : 128;
      const frameH = mugSpritesheet.naturalHeight > 0 ? mugSpritesheet.naturalHeight / 4 : 71.5;
      
      let activeRow = 0; // Row 1: Full Mug (index 0)
      let activeCol = 0;
      
      const now = Date.now();
      
      if (steinState === "FULL") {
        activeRow = 0; // Row 1: Full Mug
        activeCol = 0; // Static full frame (column 1)
      } 
      else if (steinState === "DRINKING") {
        activeRow = 1; // Row 2: Drinking sequence
        steinTick++;
        if (steinTick >= 60) { // Play slow stop-motion chug (exactly 1 frame per second at 60 FPS!)
          steinTick = 0;
          steinFrame++;
          if (steinFrame >= 4) { // 4 columns!
            // Drink completed! Start refilling sequence immediately
            steinFrame = 0;
            steinState = "REFILLING";
            lastClickTime = now; // Anchor the refilling timer exactly now!
          }
        }
        activeCol = Math.min(3, steinFrame);
      } 
      else if (steinState === "EMPTY") {
        activeRow = 2; // Row 3: Empty Mug
        activeCol = 0; // Static empty frame (column 1)
      } 
      else if (steinState === "REFILLING") {
        activeRow = 3; // Row 4: Refilling sequence
        const elapsed = now - lastClickTime;
        const ratio = Math.min(1.0, elapsed / STACK_DURATION);
        
        // Map 0.0-1.0 refilling progress to 0-3 frame indices (4 columns!)
        activeCol = Math.min(3, Math.floor(ratio * 4));
        
        if (ratio >= 1.0) {
          // Glass is fully refilled!
          steinState = "FULL";
          steinFrame = 0;
          steinTick = 0;
          btnStein.classList.remove("drinking-active");
        }
      }
      
      // Floor the values to prevent horizontal subpixel lines or tearing
      const srcX = Math.floor(activeCol * frameW);
      const srcY = Math.floor(activeRow * frameH);
      const drawW = Math.floor(frameW);
      const drawH = Math.floor(frameH);
      
      // Draw slice accurately
      if (mugSpritesheet.complete && mugSpritesheet.naturalWidth > 0) {
        steinCtx.imageSmoothingEnabled = false;
        steinCtx.drawImage(
          mugSpritesheet,
          srcX, srcY,
          drawW, drawH,
          0, 0,
          steinCanvas.width, steinCanvas.height
        );
      } else {
        // Fallback: draw text emoji inside canvas until loaded
        steinCtx.fillStyle = "#fbbf24";
        steinCtx.font = "24px Arial";
        steinCtx.textAlign = "center";
        steinCtx.textBaseline = "middle";
        steinCtx.fillText(steinState === "FULL" ? "🍺" : "🍻", steinCanvas.width / 2, steinCanvas.height / 2);
      }
      
      requestAnimationFrame(animateMugCanvas);
    }
    
    // Start loops
    requestAnimationFrame(animateMugCanvas);
  }
  
  function updateSiteBlur() {
    const appContainer = document.querySelector(".app-container");
    if (!appContainer) return;
    
    const blurVal = blurStacks * BLUR_PIXELS_PER_STACK;
    appContainer.style.setProperty("--site-blur", `${blurVal}px`);
    
    const btnStein = document.getElementById("btnSteinAle");
    if (btnStein) {
      if (blurStacks > 0) {
        btnStein.classList.add("drinking-active");
        btnStein.title = `Drink Guild Ale: ALE DRUNK - ${blurStacks}x STACKS! Blurring active! Refill in progress...`;
      } else {
        btnStein.classList.remove("drinking-active");
        btnStein.title = "Drink Guild Ale: Click to add Blur Challenge! Stacks up to 3x";
      }
    }
  }
  
  window.getGuildAleStacks = () => blurStacks;

  function playSynthAleGlugChime() {
    try {
      initAudio();
      const ctx = audioCtx;
      if (!ctx) return;
      const now = ctx.currentTime;
      
      // 1. Dynamic pop bubble-glug sound!
      for (let i = 0; i < 4; i++) {
        const bubbleTime = now + i * 0.12;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        
        osc.type = "sine";
        osc.frequency.setValueAtTime(150 + i * 40, bubbleTime);
        osc.frequency.exponentialRampToValueAtTime(450 + i * 80, bubbleTime + 0.08);
        
        gain.gain.setValueAtTime(0.08, bubbleTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, bubbleTime + 0.09);
        
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(bubbleTime);
        osc.stop(bubbleTime + 0.1);
      }
      
      // 2. High-pitched clinking glass bell ding!
      const clinkTime = now + 0.48;
      const oscClink = ctx.createOscillator();
      const gainClink = ctx.createGain();
      oscClink.type = "triangle";
      oscClink.frequency.setValueAtTime(1600, clinkTime);
      oscClink.frequency.exponentialRampToValueAtTime(800, clinkTime + 0.15);
      
      gainClink.gain.setValueAtTime(0.12, clinkTime);
      gainClink.gain.exponentialRampToValueAtTime(0.0001, clinkTime + 0.2);
      
      oscClink.connect(gainClink);
      gainClink.connect(ctx.destination);
      oscClink.start(clinkTime);
      oscClink.stop(clinkTime + 0.25);
    } catch (e) {
      console.warn("Ale synth audio fail:", e);
    }
  }

  // ==========================================================================
  // SUNPRISM SPACE CAT COMPANION SYSTEM
  // ==========================================================================
  let lastCatTrickIndex = -1;

  function playSynthCatCelestialChime() {
    try {
      initAudio();
      const ctx = audioCtx;
      if (!ctx) return;
      const now = ctx.currentTime;
      
      // Celestial swell (space cat sweep)
      const oscSwell = ctx.createOscillator();
      const gainSwell = ctx.createGain();
      oscSwell.type = "sine";
      oscSwell.frequency.setValueAtTime(300, now);
      oscSwell.frequency.exponentialRampToValueAtTime(1200, now + 0.55);
      
      gainSwell.gain.setValueAtTime(0.01, now);
      gainSwell.gain.linearRampToValueAtTime(0.06, now + 0.15);
      gainSwell.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      
      oscSwell.connect(gainSwell);
      gainSwell.connect(ctx.destination);
      oscSwell.start(now);
      oscSwell.stop(now + 0.55);
      
      // Starry high twinkle arpeggio
      for (let i = 0; i < 3; i++) {
        const starTime = now + 0.18 + i * 0.08;
        const oscStar = ctx.createOscillator();
        const gainStar = ctx.createGain();
        oscStar.type = "triangle";
        oscStar.frequency.setValueAtTime(2000 + i * 350, starTime);
        
        gainStar.gain.setValueAtTime(0.04, starTime);
        gainStar.gain.exponentialRampToValueAtTime(0.0001, starTime + 0.15);
        
        oscStar.connect(gainStar);
        gainStar.connect(ctx.destination);
        oscStar.start(starTime);
        oscStar.stop(starTime + 0.16);
      }
    } catch (e) {
      console.warn("Cat synth chime failed:", e);
    }
  }

  function initSunprismCatFeature() {
    const btnCat = document.getElementById("btnSunprismCat");
    if (!btnCat) return;
    
    btnCat.addEventListener("click", () => {
      const container = document.body;
      
      // Determine random trick index between 1 and 6 with NO repeats in a row!
      let trickIndex;
      do {
        trickIndex = Math.floor(Math.random() * 6) + 1; // 1 to 6
      } while (trickIndex === lastCatTrickIndex);
      lastCatTrickIndex = trickIndex;
      
      // Play high-fidelity synthesized celestial chime!
      playSynthCatCelestialChime();
      
      // Create space cat HTML video element dynamically
      const video = document.createElement("video");
      video.className = "sunprism-cat-video";
      video.src = `assets/animations/sunprism-cat/sunprism-cat_trick_${trickIndex}.webm`;
      video.autoplay = true;
      video.loop = false;
      video.muted = true; // Required by browsers for dynamic autoplay
      video.playsInline = true;
      
      video.style.position = "fixed";
      video.style.zIndex = "9999";
      video.style.width = "550px"; /* Scaled 250% larger for visual prominence */
      video.style.height = "auto";
      video.style.pointerEvents = "none";
      
      // Trigger the 8-second Zero-G float keyframes across the screen!
      video.style.animation = "floatCatAcross 8s cubic-bezier(0.25, 1, 0.5, 1) forwards";
      
      // Remove any existing active cat elements globally to avoid overlapping clutter on double click
      const activeCats = document.querySelectorAll(".sunprism-cat-video");
      activeCats.forEach(c => c.remove());
      
      // Clean up the node immediately when animation ends to save RAM
      video.addEventListener("animationend", () => {
        video.remove();
      });
      
      container.appendChild(video);
    });
  }

  // Trigger init on DOM load
  initSteinAleChallenge();
  initSunprismCatFeature();
});

// ==========================================================================
// 7. CONQUERORS OF WRAECLAST 1.0 ASTROLABE & PORTAL ANIMATION ENGINE
// ==========================================================================
function initCountdownPortalAnimation() {
  const portalCanvas = document.getElementById("countdownPortalCanvas");
  if (!portalCanvas) return;
  const pCtx = portalCanvas.getContext("2d");

  let portalPaused = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let remainingMsCache = 48 * 3600 * 1000;
  let shockwaves = [];
  let embers = [];

  function resizePortalCanvas() {
    const rect = portalCanvas.getBoundingClientRect();
    portalCanvas.width = Math.max(400, Math.floor(rect.width || 1100));
    portalCanvas.height = Math.max(300, Math.floor(rect.height || 520));
  }
  window.addEventListener("resize", resizePortalCanvas);
  resizePortalCanvas();

  for (let i = 0; i < 42; i++) {
    embers.push({
      angle: Math.random() * Math.PI * 2,
      radius: 90 + Math.random() * 240,
      speed: (0.002 + Math.random() * 0.006) * (Math.random() < 0.5 ? 1 : -1),
      size: 1.2 + Math.random() * 2.4,
      hue: Math.random() < 0.35 ? "rgba(192,132,252," : Math.random() < 0.7 ? "rgba(251,191,36," : "rgba(16,185,129,",
      alpha: 0.25 + Math.random() * 0.55
    });
  }

  window.triggerPortalShockwave = (strength = 1.0) => {
    shockwaves.push({
      radius: 78,
      maxRadius: 270 * Math.min(1.6, strength),
      alpha: 0.75,
      color: strength > 1.5 ? "#c084fc" : "#fbbf24",
      lineWidth: 2.5 * Math.min(1.8, strength)
    });
  };

  window.notifyPortalSecondTick = (diffMs) => {
    remainingMsCache = Math.max(0, diffMs || 0);
    if (!portalPaused && shockwaves.length < 4) {
      shockwaves.push({
        radius: 82,
        maxRadius: 215,
        alpha: 0.32,
        color: remainingMsCache < 3600000 ? "#f43f5e" : "#d4af37",
        lineWidth: 1.3
      });
    }
  };

  const animToggleBtn = document.getElementById("btnFloatingAnimToggle");
  if (animToggleBtn) {
    animToggleBtn.addEventListener("click", () => {
      portalPaused = !portalPaused;
    });
  }

  let tick = 0;
  function renderPortalFrame() {
    requestAnimationFrame(renderPortalFrame);
    if (portalPaused) return;
    tick += 0.016;

    const w = portalCanvas.width;
    const h = portalCanvas.height;
    const cx = w / 2;
    const cy = h * 0.36;
    pCtx.clearRect(0, 0, w, h);

    // Proximity glow intensity (14-day ramp)
    const fourteenDays = 14 * 24 * 60 * 60 * 1000;
    const urgency = Math.max(0.15, Math.min(1.0, 1 - remainingMsCache / fourteenDays));

    // Soft Conqueror Portal Halo
    const halo = pCtx.createRadialGradient(cx, cy, 45, cx, cy, 265);
    halo.addColorStop(0, `rgba(168, 85, 247, ${0.12 + urgency * 0.14})`);
    halo.addColorStop(0.55, `rgba(212, 175, 55, ${0.08 + urgency * 0.08})`);
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    pCtx.fillStyle = halo;
    pCtx.beginPath();
    pCtx.arc(cx, cy, 265, 0, Math.PI * 2);
    pCtx.fill();

    // 3 Counter-Rotating Conqueror Astrolabe Rings
    const rings = [
      { r: 158, speed: 0.14, color: "rgba(251, 191, 36, 0.36)", dash: [18, 10], notches: 12 },
      { r: 196, speed: -0.09, color: "rgba(192, 132, 252, 0.30)", dash: [8, 14], notches: 24 },
      { r: 234, speed: 0.05, color: "rgba(239, 68, 68, 0.22)", dash: [28, 16], notches: 8 }
    ];

    rings.forEach((ring, idx) => {
      pCtx.save();
      pCtx.translate(cx, cy);
      pCtx.rotate(tick * ring.speed * (1 + urgency * 0.5));
      pCtx.strokeStyle = ring.color;
      pCtx.lineWidth = idx === 0 ? 1.8 : 1.2;
      pCtx.setLineDash(ring.dash);
      pCtx.beginPath();
      pCtx.arc(0, 0, ring.r, 0, Math.PI * 2);
      pCtx.stroke();

      pCtx.setLineDash([]);
      for (let i = 0; i < ring.notches; i++) {
        const a = (i / ring.notches) * Math.PI * 2;
        pCtx.beginPath();
        pCtx.moveTo(Math.cos(a) * (ring.r - 5), Math.sin(a) * (ring.r - 5));
        pCtx.lineTo(Math.cos(a) * (ring.r + 5), Math.sin(a) * (ring.r + 5));
        pCtx.stroke();
      }
      pCtx.restore();
    });

    // Faction Arcs (Karui Crimson, Ezomyte Gold, Maraketh Emerald)
    const factionColors = ["#ef4444", "#fbbf24", "#10b981"];
    for (let f = 0; f < 3; f++) {
      const startA = tick * 0.18 + (f * Math.PI * 2) / 3;
      pCtx.save();
      pCtx.strokeStyle = factionColors[f];
      pCtx.globalAlpha = 0.28 + urgency * 0.25;
      pCtx.lineWidth = 2.5;
      pCtx.beginPath();
      pCtx.arc(cx, cy, 142, startA, startA + 0.72);
      pCtx.stroke();
      pCtx.restore();
    }

    // Orbiting Forge Embers & Shadow Wisps
    embers.forEach((em) => {
      em.angle += em.speed * (1 + urgency * 0.6);
      const ex = cx + Math.cos(em.angle) * em.radius;
      const ey = cy + Math.sin(em.angle) * (em.radius * 0.68);
      pCtx.fillStyle = `${em.hue}${em.alpha})`;
      pCtx.beginPath();
      pCtx.arc(ex, ey, em.size, 0, Math.PI * 2);
      pCtx.fill();
    });

    // Per-second & Click Shockwave Rings
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.radius += 2.6;
      sw.alpha *= 0.94;
      pCtx.save();
      pCtx.strokeStyle = sw.color;
      pCtx.globalAlpha = Math.max(0, sw.alpha);
      pCtx.lineWidth = sw.lineWidth;
      pCtx.beginPath();
      pCtx.arc(cx, cy, sw.radius, 0, Math.PI * 2);
      pCtx.stroke();
      pCtx.restore();
      if (sw.radius >= sw.maxRadius || sw.alpha <= 0.02) {
        shockwaves.splice(i, 1);
      }
    }
  }
  requestAnimationFrame(renderPortalFrame);
}
