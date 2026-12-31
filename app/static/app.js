(() => {
  const $ = (id) => document.getElementById(id);

  const state = {
    roomId: null,
    isHost: false,
    nickname: "",
    clientId: "",
    inviteToken: null,
    cinemaMode: false,
    room: null,
    ws: null,
    wsRetryTimer: null,
    pingTimer: null,
    syncTimer: null,
    clockOffsetMs: 0, // server_now - client_now
    rttMs: 0,
    bestRttMs: Infinity,
    lastHardSeekAt: 0,
    quality: localStorage.getItem("nj_quality") || "flac",
    loadedTrackId: null,
    loadedQuality: null,
    isSeeking: false,
    playlistsLoaded: false,
    genresLoaded: false,
    albumsKind: "newest",
    discoverSongs: [],
    lyricsOpen: false,
    lyricsTrackId: null,
    lyricsData: null,
    lyricsActiveIdx: -1,
    lyricsCache: new Map(),
    lyricsUserScrolledUntil: 0,
    lyricsProgrammaticScrollUntil: 0,
    showRemainingTime: localStorage.getItem("nj_time_rem") === "1",
    ambientActiveLayer: 0,
    lastAmbientUrl: "",
    lastNpCoverUrl: "",
    vizEnabled: localStorage.getItem("nj_viz") !== "0",
    vizMode: ["bars", "mirror", "area", "wave", "halo", "pulse"].includes(localStorage.getItem("nj_viz_mode"))
      ? localStorage.getItem("nj_viz_mode")
      : "bars",
    vizSens: ["subtle", "normal", "bold"].includes(localStorage.getItem("nj_viz_sens"))
      ? localStorage.getItem("nj_viz_sens")
      : "normal",
    vizCinemaPos: localStorage.getItem("nj_viz_cinema_pos") === "bottom" ? "bottom" : "cover",
    gaplessSwappedQid: null,
    mainTab: "stage",
    railOpen: true,
    cinemaQueueOpen: false,
    accentRgb: [203, 166, 247],
    accentCache: new Map(),
    lastAccentCover: null,
  };

  // ---------- Clean Inline SVG Icons (Zero Emojis) ----------
  const ICONS = {
    play: `<polygon points="7 4 20 12 7 20 7 4" fill="currentColor" stroke="none"/>`,
    pause: `<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>`,
    skipForward: `<polygon points="5 5 15 12 5 19 5 5" fill="currentColor" stroke="none"/><rect x="17.6" y="5" width="2.4" height="14" rx="1" fill="currentColor" stroke="none"/>`,
    plus: `<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>`,
    close: `<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>`,
    chevronUp: `<polyline points="18 15 12 9 6 15"/>`,
    chevronDown: `<polyline points="6 9 12 15 18 9"/>`,
    grip: `<circle cx="9" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.2" fill="currentColor" stroke="none"/>`,
    link: `<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>`,
    shuffle: `<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/>`,
    repeat: `<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>`,
    repeatOne: `<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/><path d="M11 10h1v5" stroke-width="2"/>`,
    radio: `<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/>`,
    user: `<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>`,
    disc: `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>`,
    list: `<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>`,
    volMute: `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/>`,
    volLow: `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>`,
    volHigh: `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>`,
    heart: `<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>`,
    flame: `<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>`,
    sparkle: `<path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/>`,
    thumb: `<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2h0a3.13 3.13 0 0 1 3 3.88Z"/>`,
  };

  function ic(name, cls = "") {
    return `<svg class="ic${cls ? " " + cls : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
  }

  function eqBarsHtml(isPlaying) {
    return `<span class="eq-bars${isPlaying ? "" : " paused"}" aria-hidden="true"><span></span><span></span><span></span></span>`;
  }

  function userInitials(name) {
    const clean = String(name || "?").replace(/\s*\(radio\)$/i, "").trim();
    const parts = clean.split(/[\s._-]+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return clean.slice(0, 2).toUpperCase() || "?";
  }

  // ---------- Dynamic Album Cover Accent Palette (#1) ----------
  const DEFAULT_ACCENT = {
    accent: "#cba6f7",
    strong: "#b48ef0",
    rgb: [203, 166, 247],
  };

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        case b: h = (r - g) / d + 4; break;
      }
      h /= 6;
    }
    return [h * 360, s * 100, l * 100];
  }

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    s /= 100; l /= 100;
    if (s === 0) {
      const v = Math.round(l * 255);
      return [v, v, v];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [
      Math.round(hue2rgb(h + 1 / 3) * 255),
      Math.round(hue2rgb(h) * 255),
      Math.round(hue2rgb(h - 1 / 3) * 255),
    ];
  }

  function applyAccent(palette) {
    const p = palette || DEFAULT_ACCENT;
    state.accentRgb = p.rgb;
    const root = document.documentElement.style;
    root.setProperty("--accent", p.accent);
    root.setProperty("--accent-strong", p.strong);
    root.setProperty("--accent-rgb", p.rgb.join(", "));
  }

  function extractAccentFromCover(url) {
    if (!url) {
      state.lastAccentCover = null;
      applyAccent(DEFAULT_ACCENT);
      return;
    }
    if (state.lastAccentCover === url) return;
    state.lastAccentCover = url;
    if (state.accentCache.has(url)) {
      applyAccent(state.accentCache.get(url));
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 24;
        c.height = 24;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        // Bucket hues into 18 bins (20 deg each), weighted by vibrancy
        const bins = Array.from({ length: 18 }, () => ({ w: 0, hSin: 0, hCos: 0, s: 0, l: 0 }));
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const [h, s, l] = rgbToHsl(r, g, b);
          if (l < 14 || l > 88 || s < 18) continue;
          const lumWeight = 1 - Math.abs(l - 50) / 50;
          const w = (s / 100) * (s / 100) * (0.35 + lumWeight);
          const idx = Math.floor(h / 20) % 18;
          const rad = (h * Math.PI) / 180;
          bins[idx].w += w;
          bins[idx].hSin += Math.sin(rad) * w;
          bins[idx].hCos += Math.cos(rad) * w;
          bins[idx].s += s * w;
          bins[idx].l += l * w;
        }
        bins.sort((a, b) => b.w - a.w);
        let palette = DEFAULT_ACCENT;
        if (bins[0].w > 0.25) {
          const top = bins[0];
          const hue = ((Math.atan2(top.hSin, top.hCos) * 180) / Math.PI + 360) % 360;
          let sat = Math.max(52, Math.min(78, top.s / top.w));
          if (hue >= 45 && hue <= 95) {
            sat = Math.min(sat, 58);
          }
          const lig = Math.max(67, Math.min(76, top.l / top.w * 0.35 + 52));
          const rgb = hslToRgb(hue, sat, lig);
          const strongRgb = hslToRgb(hue, Math.min(82, sat + 5), Math.max(60, lig - 6));
          palette = {
            accent: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`,
            strong: `rgb(${strongRgb[0]}, ${strongRgb[1]}, ${strongRgb[2]})`,
            rgb,
          };
        }
        state.accentCache.set(url, palette);
        if (state.lastAccentCover === url) applyAccent(palette);
      } catch {
        applyAccent(DEFAULT_ACCENT);
      }
    };
    img.onerror = () => applyAccent(DEFAULT_ACCENT);
    img.src = url;
  }

  function setAmbientCover(url) {
    const next = url || "";
    if (state.lastAmbientUrl === next) return;
    state.lastAmbientUrl = next;
    const layers = [$("ambient-layer-a"), $("ambient-layer-b")];
    if (!layers[0] || !layers[1]) return;
    if (!next) {
      layers.forEach((l) => {
        l.classList.remove("active");
        l.style.backgroundImage = "";
      });
      return;
    }
    const nextIdx = 1 - state.ambientActiveLayer;
    const incoming = layers[nextIdx];
    const outgoing = layers[state.ambientActiveLayer];
    incoming.style.backgroundImage = `url("${next}")`;
    // Force layout only via rAF so Firefox & Chromium reliably crossfade opacity
    requestAnimationFrame(() => {
      incoming.classList.add("active");
      outgoing.classList.remove("active");
    });
    state.ambientActiveLayer = nextIdx;
  }

  let coverSwapToken = 0;
  function setNpCover(url, thumbUrl) {
    const key = url || "";
    if (state.lastNpCoverUrl === key) return;
    state.lastNpCoverUrl = key;
    const myToken = ++coverSwapToken;
    const npImg = $("np-cover");
    const npPh = $("np-cover-placeholder");
    const dockImg = $("dock-cover");
    const dockPh = $("dock-cover-placeholder");

    if (!key) {
      npImg.classList.add("hidden");
      npImg.classList.remove("is-swapping");
      npPh.classList.remove("hidden");
      dockImg.classList.add("hidden");
      dockPh.classList.remove("hidden");
      setAmbientCover("");
      extractAccentFromCover(null);
      return;
    }

    const bgUrl = thumbUrl || key;
    setAmbientCover(bgUrl);
    extractAccentFromCover(bgUrl);
    dockImg.src = bgUrl;
    dockImg.classList.remove("hidden");
    dockPh.classList.add("hidden");

    const pre = new Image();
    const hadVisible = !npImg.classList.contains("hidden") && npImg.getAttribute("src");
    if (hadVisible) npImg.classList.add("is-swapping");
    pre.onload = () => {
      if (myToken !== coverSwapToken) return;
      npImg.src = key;
      npImg.classList.remove("hidden");
      npPh.classList.add("hidden");
      requestAnimationFrame(() => npImg.classList.remove("is-swapping"));
    };
    pre.onerror = () => {
      if (myToken !== coverSwapToken) return;
      npImg.classList.add("hidden");
      npImg.classList.remove("is-swapping");
      npPh.classList.remove("hidden");
    };
    pre.src = key;
  }

  function renderDurationLabel(curPos, dur) {
    const el = $("time-dur");
    if (!el) return;
    if (state.showRemainingTime && dur > 0) {
      el.textContent = `-${fmtTime(Math.max(0, dur - curPos))}`;
    } else {
      el.textContent = fmtTime(dur);
    }
  }

  function setMobileProgressPct(pct) {
    const fill = $("dock-mobile-progress-fill");
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, pct)).toFixed(2)}%`;
  }

  const decks = [$("audio-player-a"), $("audio-player-b")];
  let activeDeckIdx = 0;
  let fadeTimer = null;
  let fadingOutDeck = null;
  let crossfadeDragging = false;
  let dragLibraryTrackId = null;

  // WebAudio Visualizer state (initialized lazily on user gesture / play)
  let audioCtx = null;
  let analyser = null;
  let vizFreqData = null;
  let vizTimeData = null;
  let vizPeaks = [];
  let vizRafId = null;
  const deckSourceConnected = new WeakSet();
  const VIZ_MODE_LABELS = {
    bars: "Bars",
    mirror: "Mirror",
    area: "Area",
    wave: "Waveform",
    halo: "Halo",
    pulse: "Pulse",
  };
  const VIZ_SENS_MULT = { subtle: 0.72, normal: 1.0, bold: 1.38 };
  const VIZ_CANVAS_MODES = new Set(["bars", "mirror", "area", "wave"]);

  const activeDeck = () => decks[activeDeckIdx];
  const standbyDeck = () => decks[1 - activeDeckIdx];

  function getInitialVolumePct() {
    const savedPct = localStorage.getItem("nj_volume_pct");
    if (savedPct !== null && !Number.isNaN(Number(savedPct))) {
      return Math.max(0, Math.min(100, Math.round(Number(savedPct))));
    }
    const legacy = localStorage.getItem("nj_volume");
    if (legacy !== null && !Number.isNaN(Number(legacy))) {
      return Math.max(0, Math.min(100, Math.round(Number(legacy) * 100)));
    }
    return 80;
  }

  let currentVolPct = getInitialVolumePct();
  let lastNonZeroVolPct = currentVolPct > 0 ? currentVolPct : 50;

  function masterVolume() {
    return currentVolPct === 0 ? 0 : Math.pow(currentVolPct / 100, 1.6);
  }

  function applyVolumePct(pct, { updateInput = true } = {}) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    currentVolPct = clamped;
    if (clamped > 0) lastNonZeroVolPct = clamped;
    const mv = masterVolume();
    for (const d of decks) d.muted = clamped === 0;
    if (!fadeTimer) {
      activeDeck().volume = mv;
      standbyDeck().volume = 0;
    }
    localStorage.setItem("nj_volume_pct", String(clamped));
    const bar = $("volume-bar");
    bar.value = String(clamped);
    bar.style.setProperty("--pct", `${clamped}%`);
    if (updateInput) $("volume-pct").value = String(clamped);
    $("btn-mute").innerHTML = ic(clamped === 0 ? "volMute" : clamped < 50 ? "volLow" : "volHigh");
  }

  function renderCrossfadeSlider(sec) {
    const v = Math.max(0, Math.min(10, Math.round(Number(sec) || 0)));
    const label = v === 0 ? "Off" : `${v} s`;
    const bar = $("crossfade-bar");
    bar.value = String(v);
    bar.style.setProperty("--pct", `${v * 10}%`);
    $("crossfade-val").textContent = label;
    if ($("crossfade-popover-val")) $("crossfade-popover-val").textContent = label;
    if ($("btn-crossfade-toggle")) $("btn-crossfade-toggle").classList.toggle("active", v > 0);
  }

  function stopFade({ clearStandby = false } = {}) {
    if (fadeTimer) {
      clearInterval(fadeTimer);
      fadeTimer = null;
    }
    if (fadingOutDeck) {
      fadingOutDeck.pause();
      fadingOutDeck.volume = 0;
      if (clearStandby) {
        fadingOutDeck.removeAttribute("src");
        fadingOutDeck.load();
        delete fadingOutDeck.dataset.trackId;
        delete fadingOutDeck.dataset.quality;
      }
      fadingOutDeck = null;
    }
    activeDeck().volume = masterVolume();
  }

  applyVolumePct(currentVolPct);
  renderCrossfadeSlider(0);

  function showView(name) {
    for (const id of ["view-loading", "view-denied", "view-home", "view-join", "view-room"]) {
      $(id).classList.toggle("hidden", id !== name);
    }
  }

  function toast(msg) {
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    $("toast-container").appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  }

  function fmtTotalDuration(totalSec) {
    totalSec = Math.max(0, Math.floor(totalSec || 0));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m`;
    return `${totalSec}s`;
  }

  function userHue(name) {
    let h = 0;
    const s = String(name || "?").replace(/\s*\(radio\)$/i, "").trim().toLowerCase() || "?";
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return h;
  }

  function userPillHtml(name) {
    const label = String(name || "?");
    if (label === "Auto-DJ") {
      return `<span class="user-pill autodj">Auto-DJ</span>`;
    }
    const hue = userHue(label);
    return `<span class="user-pill" style="color:hsl(${hue},80%,80%);background:hsla(${hue},75%,65%,0.14);border-color:hsla(${hue},75%,65%,0.3)">${esc(label)}</span>`;
  }

  // ---------- Browser Tab Title & Dynamic Favicon (#16) ----------
  const FAVICON_IDLE =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='13' fill='%23cba6f7'/%3E%3C/svg%3E";
  const FAVICON_PLAY =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='14' fill='%23cba6f7'/%3E%3Cpolygon points='13,10 24,16 13,22' fill='%2311111b'/%3E%3C/svg%3E";
  const FAVICON_PAUSE =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='14' fill='%23f9e2af'/%3E%3Crect x='11' y='10' width='3.5' height='12' rx='1' fill='%2311111b'/%3E%3Crect x='17.5' y='10' width='3.5' height='12' rx='1' fill='%2311111b'/%3E%3C/svg%3E";

  function updateTabAndFavicon(room) {
    const fav = $("dynamic-favicon");
    if (!room || !room.current_track) {
      document.title = "Unison";
      if (fav) fav.href = FAVICON_IDLE;
      return;
    }
    const tr = room.current_track;
    document.title = `${room.is_playing ? "" : "Paused · "}${tr.artist} – ${tr.title} · Unison`;
    if (fav) fav.href = room.is_playing ? FAVICON_PLAY : FAVICON_PAUSE;
  }

  // ---------- MediaSession API (#25) ----------
  let lastMediaTrackId = null;

  function setupMediaSessionHandlers() {
    if (!("mediaSession" in navigator)) return;
    const canCtl = () => state.isHost || (state.room && state.room.guests_can_control);
    const safeSet = (action, fn) => {
      try { navigator.mediaSession.setActionHandler(action, fn); } catch {}
    };
    safeSet("play", () => { if (canCtl()) sendControl({ action: "play" }); });
    safeSet("pause", () => { if (canCtl()) sendControl({ action: "pause" }); });
    safeSet("previoustrack", () => { if (canCtl()) sendControl({ action: "prev" }); });
    safeSet("nexttrack", () => { if (canCtl()) sendControl({ action: "next" }); });
    safeSet("seekto", (details) => {
      if (canCtl() && details && typeof details.seekTime === "number") {
        sendControl({ action: "seek", position_ms: Math.round(details.seekTime * 1000) });
      }
    });
  }

  function updateMediaSession(room) {
    if (!("mediaSession" in navigator)) return;
    if (!room || !room.current_track) {
      navigator.mediaSession.playbackState = "none";
      lastMediaTrackId = null;
      return;
    }
    const tr = room.current_track;
    navigator.mediaSession.playbackState = room.is_playing ? "playing" : "paused";
    if (lastMediaTrackId !== tr.id) {
      lastMediaTrackId = tr.id;
      const artUrl = coverUrl(tr.coverArt, 512);
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: tr.title || "",
          artist: tr.artist || "",
          album: tr.album || "",
          artwork: artUrl
            ? [{ src: new URL(artUrl, location.origin).href, sizes: "512x512", type: "image/jpeg" }]
            : [],
        });
      } catch {}
    }
  }

  function updateMediaPosition(curSec, durSec) {
    if (!("mediaSession" in navigator) || typeof navigator.mediaSession.setPositionState !== "function") return;
    if (!durSec || durSec <= 0 || Number.isNaN(curSec)) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: durSec,
        playbackRate: 1.0,
        position: Math.max(0, Math.min(durSec, curSec)),
      });
    } catch {}
  }

  // ---------- WebAudio Visualizer Modes & Cover Glow ----------
  function ensureVisualizerAudio() {
    if (!state.vizEnabled) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) {
        audioCtx = new AC();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.82;
        analyser.connect(audioCtx.destination);
        vizFreqData = new Uint8Array(analyser.frequencyBinCount);
        vizTimeData = new Uint8Array(analyser.fftSize);
      } else if (!vizTimeData) {
        vizTimeData = new Uint8Array(analyser.fftSize);
      }
      for (const d of decks) {
        if (!deckSourceConnected.has(d)) {
          const src = audioCtx.createMediaElementSource(d);
          src.connect(analyser);
          deckSourceConnected.add(d);
        }
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
    } catch {}
  }

  function clearVizCanvas(canvas) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function syncCanvasSize(canvas) {
    if (!canvas || canvas.classList.contains("hidden")) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: rect.width, h: rect.height };
  }

  function sampleVizBin(freq, idx, total) {
    const maxBin = Math.max(8, Math.floor(freq.length * 0.78));
    const frac = total <= 1 ? 0 : idx / (total - 1);
    const pos = Math.pow(frac, 1.32) * (maxBin - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(maxBin - 1, i0 + 1);
    const t = pos - i0;
    return ((freq[i0] * (1 - t) + freq[i1] * t) / 255);
  }

  function drawVizBars(ctx, w, h, freq, rgb, sens) {
    const [ar, ag, ab] = rgb;
    const bars = Math.max(24, Math.min(64, Math.floor(w / 10)));
    const gap = w >= 600 ? 4 : 3;
    const barW = Math.max(2, (w - gap * (bars - 1)) / bars);
    if (vizPeaks.length !== bars) vizPeaks = new Array(bars).fill(0);

    const grad = ctx.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, 0.24)`);
    grad.addColorStop(0.65, `rgba(${ar}, ${ag}, ${ab}, 0.78)`);
    grad.addColorStop(1, `rgba(${ar}, ${ag}, ${ab}, 0.96)`);
    const peakCapH = h >= 80 ? 3 : 2;
    const usableH = h - peakCapH - 4;

    for (let i = 0; i < bars; i++) {
      const raw = Math.min(1, sampleVizBin(freq, i, bars) * sens);
      const val = Math.pow(raw, 1.1);
      const barH = Math.max(2, val * usableH);
      const x = i * (barW + gap);
      const y = h - barH;
      ctx.fillStyle = grad;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, barW, barH, Math.min(4, barW / 2));
      else ctx.rect(x, y, barW, barH);
      ctx.fill();

      // Falling peak-hold cap
      if (val >= vizPeaks[i]) {
        vizPeaks[i] = val;
      } else {
        vizPeaks[i] = Math.max(val, vizPeaks[i] - 0.013);
      }
      if (vizPeaks[i] > 0.04) {
        const py = Math.max(0, h - vizPeaks[i] * usableH - peakCapH - 2);
        ctx.fillStyle = `rgba(${ar}, ${ag}, ${ab}, 0.92)`;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, py, barW, peakCapH, 1.5);
        else ctx.rect(x, py, barW, peakCapH);
        ctx.fill();
      }
    }
  }

  function drawVizMirror(ctx, w, h, freq, rgb, sens) {
    const [ar, ag, ab] = rgb;
    const midY = h / 2;
    const halfCount = Math.max(16, Math.min(36, Math.floor(w / 18)));
    const totalBars = halfCount * 2;
    const gap = w >= 600 ? 4 : 3;
    const barW = Math.max(2, (w - gap * (totalBars - 1)) / totalBars);

    // Subtle center baseline
    ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, 0.16)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, 0.92)`);
    grad.addColorStop(0.5, `rgba(${ar}, ${ag}, ${ab}, 0.42)`);
    grad.addColorStop(1, `rgba(${ar}, ${ag}, ${ab}, 0.92)`);
    ctx.fillStyle = grad;

    const maxHalfH = midY - 2;
    for (let i = 0; i < halfCount; i++) {
      const raw = Math.min(1, sampleVizBin(freq, i, halfCount) * sens);
      const halfH = Math.max(1.5, Math.pow(raw, 1.12) * maxHalfH);
      const rIdx = halfCount + i;
      const lIdx = halfCount - 1 - i;
      const radius = Math.min(4, barW / 2);
      for (const bi of [lIdx, rIdx]) {
        const x = bi * (barW + gap);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, midY - halfH, barW, halfH * 2, radius);
        else ctx.rect(x, midY - halfH, barW, halfH * 2);
        ctx.fill();
      }
    }
  }

  function drawVizArea(ctx, w, h, freq, rgb, sens) {
    const [ar, ag, ab] = rgb;
    const count = Math.max(28, Math.min(64, Math.floor(w / 11)));
    const pts = [];
    for (let i = 0; i < count; i++) {
      const raw = Math.min(1, sampleVizBin(freq, i, count) * sens);
      const val = Math.pow(raw, 1.12);
      const x = (i / (count - 1)) * w;
      const y = h - Math.max(2, val * (h - 6)) - 1;
      pts.push({ x, y });
    }

    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(pts[0].x, pts[0].y);
    for (let i = 0; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.lineTo(w, h);
    ctx.closePath();

    const fill = ctx.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, `rgba(${ar}, ${ag}, ${ab}, 0.5)`);
    fill.addColorStop(0.7, `rgba(${ar}, ${ag}, ${ab}, 0.14)`);
    fill.addColorStop(1, `rgba(${ar}, ${ag}, ${ab}, 0.02)`);
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 0; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    ctx.lineTo(last.x, last.y);
    ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, 0.94)`;
    ctx.lineWidth = h >= 80 ? 2.4 : 1.8;
    ctx.shadowColor = `rgba(${ar}, ${ag}, ${ab}, 0.45)`;
    ctx.shadowBlur = h >= 80 ? 10 : 6;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  function drawVizWave(ctx, w, h, timeData, rgb, sens) {
    const [ar, ag, ab] = rgb;
    const midY = h / 2;
    ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, 0.14)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    const len = timeData.length;
    ctx.beginPath();
    for (let i = 0; i < len; i++) {
      const x = (i / (len - 1)) * w;
      const env = Math.sin((i / (len - 1)) * Math.PI);
      const sample = ((timeData[i] - 128) / 128) * sens * (0.35 + 0.65 * env);
      const y = midY + Math.max(-0.96, Math.min(0.96, sample)) * (midY - 3);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, 0.95)`;
    ctx.lineWidth = h >= 80 ? 2.4 : 1.9;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.shadowColor = `rgba(${ar}, ${ag}, ${ab}, 0.55)`;
    ctx.shadowBlur = h >= 80 ? 12 : 7;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  function drawVizHalo(ctx, w, h, freq, rgb, sens, haloCanvas, wrap, energy) {
    const [ar, ag, ab] = rgb;
    const cx = w / 2;
    const cy = h / 2;
    let baseR = Math.min(w, h) * 0.30;
    if (wrap && haloCanvas) {
      const wr = wrap.getBoundingClientRect();
      if (wr.width > 10) {
        baseR = (Math.min(wr.width, wr.height) / 2) + 8;
      }
    }
    const maxRay = Math.max(12, Math.min(cx, cy) - baseR - 6);
    const rays = 72;
    const half = rays / 2;

    // Soft glowing inner ring
    ctx.beginPath();
    ctx.arc(cx, cy, baseR - 2, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, ${(0.18 + energy * 0.28).toFixed(3)})`;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.lineCap = "round";
    ctx.lineWidth = baseR >= 150 ? 3.4 : 2.6;
    for (let i = 0; i < rays; i++) {
      // Mirror frequency spectrum smoothly around left/right halves
      const mirrorIdx = i < half ? i : rays - 1 - i;
      const raw = Math.min(1, sampleVizBin(freq, mirrorIdx, half) * sens);
      const len = 3 + Math.pow(raw, 1.15) * maxRay;
      const angle = (i / rays) * Math.PI * 2 - Math.PI / 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const x1 = cx + cos * baseR;
      const y1 = cy + sin * baseR;
      const x2 = cx + cos * (baseR + len);
      const y2 = cy + sin * (baseR + len);
      ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, ${(0.34 + raw * 0.62).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }

  function stopVisualizerLoop() {
    if (vizRafId) {
      cancelAnimationFrame(vizRafId);
      vizRafId = null;
    }
    vizPeaks = [];
    const wrap = $("cover-wrap");
    if (wrap) {
      wrap.classList.remove("viz-glow");
      wrap.style.setProperty("--viz-energy", "0");
    }
    const ambient = $("ambient-bg");
    if (ambient) ambient.style.setProperty("--ambient-pulse", "0");
    clearVizCanvas($("viz-canvas"));
    clearVizCanvas($("viz-halo-canvas"));
    clearVizCanvas($("viz-cinema-canvas"));
  }

  function startVisualizerLoop() {
    if (!state.vizEnabled || !state.room || !state.room.is_playing || !state.room.current_track) {
      stopVisualizerLoop();
      return;
    }
    ensureVisualizerAudio();
    if (!analyser || !vizFreqData) return;
    if (vizRafId) return;

    const wrap = $("cover-wrap");
    if (wrap) wrap.classList.add("viz-glow");

    const draw = () => {
      if (!state.vizEnabled || !state.room || !state.room.is_playing || !state.room.current_track) {
        stopVisualizerLoop();
        return;
      }
      analyser.getByteFrequencyData(vizFreqData);

      const mode = state.vizMode || "bars";
      const sens = VIZ_SENS_MULT[state.vizSens] || 1.0;
      const rgb = state.accentRgb || [203, 166, 247];

      // Compute soft bass/low-mid energy for cover glow & ambient pulse
      let bassSum = 0;
      const bassBins = 10;
      for (let i = 0; i < bassBins; i++) bassSum += vizFreqData[i];
      const energy = Math.min(1, (bassSum / (bassBins * 255)) * 1.25 * sens);

      const curWrap = $("cover-wrap");
      const ambient = $("ambient-bg");
      if (curWrap) {
        curWrap.style.setProperty("--viz-energy", (mode === "pulse" ? Math.min(1, energy * 1.35) : energy).toFixed(3));
      }
      if (ambient) {
        ambient.style.setProperty("--ambient-pulse", (mode === "pulse" ? Math.min(1, energy * 1.25) : 0).toFixed(3));
      }

      if (mode === "halo") {
        const haloCanvas = $("viz-halo-canvas");
        const sz = syncCanvasSize(haloCanvas);
        if (sz) {
          sz.ctx.clearRect(0, 0, sz.w, sz.h);
          drawVizHalo(sz.ctx, sz.w, sz.h, vizFreqData, rgb, sens, haloCanvas, curWrap, energy);
        }
      } else if (VIZ_CANVAS_MODES.has(mode)) {
        const useBottom = state.cinemaMode && state.vizCinemaPos === "bottom";
        const target = $(useBottom ? "viz-cinema-canvas" : "viz-canvas");
        const sz = syncCanvasSize(target);
        if (sz) {
          sz.ctx.clearRect(0, 0, sz.w, sz.h);
          if (mode === "bars") {
            drawVizBars(sz.ctx, sz.w, sz.h, vizFreqData, rgb, sens);
          } else if (mode === "mirror") {
            drawVizMirror(sz.ctx, sz.w, sz.h, vizFreqData, rgb, sens);
          } else if (mode === "area") {
            drawVizArea(sz.ctx, sz.w, sz.h, vizFreqData, rgb, sens);
          } else if (mode === "wave" && vizTimeData) {
            analyser.getByteTimeDomainData(vizTimeData);
            drawVizWave(sz.ctx, sz.w, sz.h, vizTimeData, rgb, sens);
          }
        }
      }

      vizRafId = requestAnimationFrame(draw);
    };
    vizRafId = requestAnimationFrame(draw);
  }

  function applyVisualizerUI() {
    const enabled = state.vizEnabled;
    const mode = state.vizMode || "bars";
    const useHalo = enabled && mode === "halo";
    const usePulse = enabled && mode === "pulse";
    const useBottom = enabled && state.cinemaMode && state.vizCinemaPos === "bottom" && VIZ_CANVAS_MODES.has(mode);

    $("btn-viz").classList.toggle("active", enabled);
    if ($("btn-stage-viz")) $("btn-stage-viz").classList.toggle("active", enabled);
    if ($("stage-viz-label")) {
      $("stage-viz-label").textContent = enabled ? (VIZ_MODE_LABELS[mode] || "Bars") : "Viz: Off";
    }
    const enableChip = $("btn-viz-enable");
    if (enableChip) {
      enableChip.textContent = enabled ? "On" : "Off";
      enableChip.classList.toggle("active", enabled);
    }
    document.querySelectorAll(".viz-mode-btn").forEach((b) => {
      b.classList.toggle("active", enabled && b.dataset.vizMode === mode);
    });
    document.querySelectorAll(".viz-sens-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.vizSens === state.vizSens);
    });
    document.querySelectorAll(".viz-pos-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.vizPos === state.vizCinemaPos);
    });

    const mainCanvas = $("viz-canvas");
    const haloCanvas = $("viz-halo-canvas");
    const cinemaCanvas = $("viz-cinema-canvas");
    if (mainCanvas) mainCanvas.classList.toggle("viz-off", !enabled || useHalo || usePulse || useBottom);
    if (haloCanvas) haloCanvas.classList.toggle("hidden", !useHalo);
    if (cinemaCanvas) cinemaCanvas.classList.toggle("hidden", !useBottom);
    const shell = $("view-room");
    if (shell) shell.classList.toggle("cinema-viz-bottom", useBottom);

    if (!useHalo) clearVizCanvas(haloCanvas);
    if (!useBottom) clearVizCanvas(cinemaCanvas);
    if (!enabled || useHalo || usePulse || useBottom) clearVizCanvas(mainCanvas);
    if (!usePulse) {
      const ambient = $("ambient-bg");
      if (ambient) ambient.style.setProperty("--ambient-pulse", "0");
    }
    vizPeaks = [];

    if (enabled) {
      startVisualizerLoop();
    } else {
      stopVisualizerLoop();
    }
  }

  let vizPopoverAnchor = null;

  function closeVizPopover() {
    const pop = $("viz-popover");
    if (pop) pop.classList.add("hidden");
    vizPopoverAnchor = null;
    if ($("btn-viz")) $("btn-viz").setAttribute("aria-expanded", "false");
    if ($("btn-stage-viz")) $("btn-stage-viz").setAttribute("aria-expanded", "false");
  }

  function toggleVizPopover(anchorEl) {
    const pop = $("viz-popover");
    if (!pop || !anchorEl) return;
    if (!pop.classList.contains("hidden") && vizPopoverAnchor === anchorEl) {
      closeVizPopover();
      return;
    }
    closeTechPopover();
    closeContextMenu();
    const cfPop = $("crossfade-popover");
    if (cfPop) cfPop.classList.add("hidden");
    if ($("btn-crossfade-toggle")) $("btn-crossfade-toggle").setAttribute("aria-expanded", "false");

    vizPopoverAnchor = anchorEl;
    if ($("btn-viz")) $("btn-viz").setAttribute("aria-expanded", String(anchorEl === $("btn-viz")));
    if ($("btn-stage-viz")) $("btn-stage-viz").setAttribute("aria-expanded", String(anchorEl === $("btn-stage-viz")));
    pop.classList.remove("hidden");

    const rect = anchorEl.getBoundingClientRect();
    const pw = pop.offsetWidth || 266;
    const ph = pop.offsetHeight || 250;
    let left = rect.left + rect.width / 2 - pw / 2;
    left = Math.max(10, Math.min(window.innerWidth - pw - 10, left));
    let top = rect.top - ph - 10;
    if (top < 10) top = Math.min(window.innerHeight - ph - 10, rect.bottom + 10);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  // ---------- Skeletons & Custom Confirm Modal ----------
  function skeletonRowsHtml(count = 6) {
    return Array.from({ length: count }, () => `
      <div class="skeleton-row" aria-hidden="true">
        <div class="skeleton skeleton-thumb"></div>
        <div class="skeleton-lines">
          <div class="skeleton skeleton-line"></div>
          <div class="skeleton skeleton-line short"></div>
        </div>
      </div>
    `).join("");
  }

  function skeletonCardsHtml(count = 10) {
    return Array.from({ length: count }, () => `
      <div class="skeleton-card" aria-hidden="true">
        <div class="skeleton skeleton-cover"></div>
        <div class="skeleton-lines">
          <div class="skeleton skeleton-line"></div>
          <div class="skeleton skeleton-line short"></div>
        </div>
      </div>
    `).join("");
  }

  let confirmResolver = null;
  function closeConfirmModal(result = false) {
    const modal = $("confirm-modal");
    if (modal) modal.classList.add("hidden");
    if (confirmResolver) {
      const resolve = confirmResolver;
      confirmResolver = null;
      resolve(Boolean(result));
    }
  }

  function openConfirmModal({ title = "Confirm action", message = "", confirmText = "Confirm", danger = true } = {}) {
    const modal = $("confirm-modal");
    if (!modal) return Promise.resolve(false);
    $("confirm-title").textContent = title;
    $("confirm-msg").textContent = message;
    const okBtn = $("btn-confirm-ok");
    okBtn.textContent = confirmText;
    okBtn.classList.toggle("danger", danger);
    okBtn.classList.toggle("primary", !danger);
    modal.classList.remove("hidden");
    okBtn.focus();
    return new Promise((resolve) => {
      confirmResolver = resolve;
    });
  }

  if ($("btn-confirm-cancel")) $("btn-confirm-cancel").onclick = () => closeConfirmModal(false);
  if ($("btn-confirm-ok")) $("btn-confirm-ok").onclick = () => closeConfirmModal(true);
  if ($("confirm-modal")) {
    $("confirm-modal").addEventListener("click", (e) => {
      if (e.target === $("confirm-modal")) closeConfirmModal(false);
    });
  }

  function bindTwoClickClear(btnId, defaultLabel, armedLabel, shouldConfirm, onConfirm) {
    const btn = $(btnId);
    if (!btn) return;
    let timer = null;
    let armed = false;
    const disarm = () => {
      armed = false;
      clearTimeout(timer);
      timer = null;
      btn.textContent = defaultLabel;
      btn.classList.remove("confirm-armed");
    };
    btn.onclick = () => {
      if (btn.disabled) return;
      if (!armed && shouldConfirm()) {
        armed = true;
        btn.textContent = armedLabel;
        btn.classList.add("confirm-armed");
        timer = setTimeout(disarm, 3000);
        return;
      }
      disarm();
      onConfirm();
    };
  }

  // ---------- Lyrics Sync Offset (per track, persisted) ----------
  let lyricsOffsets = {};
  try {
    lyricsOffsets = JSON.parse(localStorage.getItem("nj_lyrics_offsets") || "{}") || {};
  } catch {
    lyricsOffsets = {};
  }

  function getLyricsOffsetMs(trackId) {
    if (!trackId) return 0;
    return Number(lyricsOffsets[trackId]) || 0;
  }

  function renderLyricsOffsetUI() {
    const ctl = $("lyrics-offset-ctl");
    const valEl = $("btn-lyrics-offset-reset");
    if (!ctl || !valEl) return;
    const synced = Boolean(state.lyricsData && state.lyricsData.synced);
    ctl.classList.toggle("hidden", !synced);
    const ms = getLyricsOffsetMs(state.lyricsTrackId);
    const sec = (ms / 1000).toFixed(1);
    valEl.textContent = `${ms > 0 ? "+" : ""}${sec} s`;
    valEl.classList.toggle("active", ms !== 0);
  }

  function adjustLyricsOffset(deltaMs, reset = false) {
    const tid = state.lyricsTrackId;
    if (!tid) return;
    const next = reset ? 0 : Math.max(-15000, Math.min(15000, getLyricsOffsetMs(tid) + deltaMs));
    if (next === 0) delete lyricsOffsets[tid];
    else lyricsOffsets[tid] = next;
    try { localStorage.setItem("nj_lyrics_offsets", JSON.stringify(lyricsOffsets)); } catch {}
    renderLyricsOffsetUI();
    state.lyricsActiveIdx = -1;
    updateLyricsHighlight({ forceScroll: true });
  }

  // ---------- Audio Tech Info Popover ----------
  function fmtBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return "";
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    if (n >= 1024) return `${Math.round(n / 1024)} KB`;
    return `${n} B`;
  }

  function fmtSampleRate(hz) {
    const n = Number(hz) || 0;
    if (n <= 0) return "";
    const khz = n / 1000;
    return `${Number.isInteger(khz) ? khz : khz.toFixed(1)} kHz`;
  }

  function closeTechPopover() {
    const pop = $("tech-popover");
    if (pop) pop.classList.add("hidden");
  }

  function toggleTechPopover(anchorEl) {
    const pop = $("tech-popover");
    const tr = state.room && state.room.current_track;
    if (!pop || !tr) return;
    if (!pop.classList.contains("hidden")) {
      closeTechPopover();
      return;
    }
    closeVizPopover();
    const qLabel = $("quality-select").selectedOptions[0].textContent;
    const rows = [
      ["Stream", qLabel],
      ["Source format", tr.suffix || "—"],
      ["Bitrate", tr.bitRate ? `${tr.bitRate} kbps` : ""],
      ["Bit depth", tr.bitDepth ? `${tr.bitDepth}-bit` : ""],
      ["Sample rate", fmtSampleRate(tr.samplingRate)],
      ["Channels", tr.channelCount ? (tr.channelCount === 2 ? "Stereo (2 ch)" : `${tr.channelCount} ch`) : ""],
      ["File size", fmtBytes(tr.size)],
      ["Year", tr.year ? String(tr.year) : ""],
      ["Genre", tr.genre || ""],
    ].filter(([, v]) => Boolean(v));
    pop.innerHTML = `<div class="tech-popover-title">Audio details</div>` +
      rows.map(([k, v]) => `<div class="tech-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join("");
    pop.classList.remove("hidden");
    const rect = anchorEl.getBoundingClientRect();
    const pw = pop.offsetWidth || 264;
    const ph = pop.offsetHeight || 220;
    let left = rect.left + rect.width / 2 - pw / 2;
    left = Math.max(10, Math.min(window.innerWidth - pw - 10, left));
    let top = rect.top - ph - 10;
    if (top < 10) top = rect.bottom + 10;
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  // ---------- Live Reactions ----------
  function spawnReaction(kind, fromName) {
    const layer = $("reactions-layer");
    if (!layer) return;
    const el = document.createElement("div");
    el.className = `rx-float ${kind}`;
    const startPct = 18 + Math.random() * 64;
    const driftPx = Math.round((Math.random() - 0.5) * 90);
    el.style.left = `${startPct}%`;
    el.style.setProperty("--rx-drift", `${driftPx}px`);
    el.innerHTML = `${ic(kind, "sm")}<span>${esc(fromName || "Someone")}</span>`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 2500);
  }

  // ---------- Cinema Mode ----------
  function toggleCinemaQueue(force) {
    const shell = $("view-room");
    const btn = $("btn-cinema-queue");
    if (!shell) return;
    if (!state.cinemaMode && force !== false) return;
    state.cinemaQueueOpen = typeof force === "boolean" ? force : !state.cinemaQueueOpen;
    shell.classList.toggle("cinema-queue-open", state.cinemaQueueOpen);
    if (btn) {
      btn.classList.toggle("active", state.cinemaQueueOpen);
      btn.setAttribute("aria-expanded", String(state.cinemaQueueOpen));
    }
  }

  function toggleCinemaMode(force) {
    const shell = $("view-room");
    if (!shell) return;
    state.cinemaMode = typeof force === "boolean" ? force : !state.cinemaMode;
    toggleCinemaQueue(false);
    if (state.cinemaMode) {
      setMainTab("stage");
      closeTechPopover();
      closeVizPopover();
      closeCrossfadePopover();
      closeContextMenu();
    } else if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    shell.classList.toggle("cinema-mode", state.cinemaMode);
    if ($("btn-cinema")) $("btn-cinema").classList.toggle("active", state.cinemaMode);
    applyVisualizerUI();
  }

  // ---------- Buffering Indicator ----------
  function setBuffering(isBuffering) {
    const btn = $("btn-play");
    if (btn) btn.classList.toggle("buffering", Boolean(isBuffering));
  }

  // ---------- Synchronized Lyrics (#6) ----------
  async function loadLyricsForTrack(track) {
    if (!track || !track.id) {
      state.lyricsTrackId = null;
      state.lyricsData = null;
      renderLyrics();
      return;
    }
    if (state.lyricsTrackId === track.id && state.lyricsData !== null) return;
    state.lyricsTrackId = track.id;
    state.lyricsActiveIdx = -1;

    if (state.lyricsCache.has(track.id)) {
      state.lyricsData = state.lyricsCache.get(track.id);
      renderLyrics();
      return;
    }

    $("lyrics-content").innerHTML = `<p class="muted center-pad">Loading lyrics…</p>`;
    try {
      const qs = new URLSearchParams({
        artist: track.artist || "",
        title: track.title || "",
        album: track.album || "",
      });
      if (track.duration) qs.set("duration", String(Math.round(track.duration)));
      const data = await api(
        `/api/rooms/${encodeURIComponent(state.roomId)}/lyrics/${encodeURIComponent(track.id)}?${qs}`
      );
      state.lyricsCache.set(track.id, data);
      if (state.lyricsTrackId === track.id) {
        state.lyricsData = data;
        renderLyrics();
      }
    } catch {
      if (state.lyricsTrackId === track.id) {
        state.lyricsData = { synced: false, lines: [] };
        renderLyrics();
      }
    }
  }

  function renderLyrics() {
    const box = $("lyrics-content");
    const meta = $("lyrics-meta");
    const data = state.lyricsData;
    const canControl = state.isHost || (state.room && state.room.guests_can_control);
    box.innerHTML = "";
    if (!data || !data.lines || !data.lines.length) {
      if (meta) meta.textContent = "";
      box.innerHTML = `<p class="muted center-pad">No lyrics found for this song.</p>`;
      renderLyricsOffsetUI();
      return;
    }
    if (meta) meta.textContent = data.synced ? "Synced" : "Plain text";
    renderLyricsOffsetUI();
    data.lines.forEach((ln, idx) => {
      const p = document.createElement("div");
      const text = (ln.value || "").replace(/^♪\s*/, "").trim();
      p.className = data.synced ? `lyric-line${canControl && ln.start !== null ? " seekable" : ""}` : "lyric-line plain";
      p.dataset.lyricIdx = String(idx);
      p.textContent = text || "···";
      if (data.synced && canControl && ln.start !== null) {
        p.onclick = () => sendControl({ action: "seek", position_ms: ln.start });
      }
      box.appendChild(p);
    });
    state.lyricsActiveIdx = -1;
    state.lyricsUserScrolledUntil = 0;
    if ($("btn-lyrics-sync")) $("btn-lyrics-sync").classList.add("hidden");
    updateLyricsHighlight({ forceScroll: true });
  }

  function updateLyricsHighlight({ forceScroll = false } = {}) {
    if (!state.lyricsOpen || !state.lyricsData || !state.lyricsData.synced) return;
    const lines = state.lyricsData.lines;
    if (!lines || !lines.length) return;
    const cur = activeDeck();
    const curMs = (cur.readyState >= 1 ? cur.currentTime : expectedPositionSec()) * 1000 + 180 + getLyricsOffsetMs(state.lyricsTrackId);
    let activeIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].start !== null && lines[i].start <= curMs) {
        activeIdx = i;
      } else if (lines[i].start !== null && lines[i].start > curMs) {
        break;
      }
    }
    if (!forceScroll && activeIdx === state.lyricsActiveIdx) return;
    state.lyricsActiveIdx = activeIdx;
    const box = $("lyrics-content");
    box.querySelectorAll(".lyric-line.active, .lyric-line.near").forEach((el) => {
      el.classList.remove("active", "near");
    });
    if (activeIdx >= 0) {
      const el = box.querySelector(`[data-lyric-idx="${activeIdx}"]`);
      const prevEl = box.querySelector(`[data-lyric-idx="${activeIdx - 1}"]`);
      const nextEl = box.querySelector(`[data-lyric-idx="${activeIdx + 1}"]`);
      if (prevEl) prevEl.classList.add("near");
      if (nextEl) nextEl.classList.add("near");
      if (el) {
        el.classList.add("active");
        const now = Date.now();
        if (forceScroll || now >= state.lyricsUserScrolledUntil) {
          const targetTop = Math.max(0, el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2);
          state.lyricsProgrammaticScrollUntil = now + 700;
          box.scrollTo({ top: targetTop, behavior: "smooth" });
          if ($("btn-lyrics-sync")) $("btn-lyrics-sync").classList.add("hidden");
        } else if ($("btn-lyrics-sync")) {
          $("btn-lyrics-sync").classList.remove("hidden");
        }
      }
    }
  }

  function toggleLyrics(force) {
    // If Lyrics are toggled while browsing library tabs, jump straight to Stage Split-View
    if (typeof force !== "boolean" && !state.lyricsOpen && state.mainTab !== "stage") {
      setMainTab("stage");
    } else if (typeof force !== "boolean" && state.lyricsOpen && state.mainTab !== "stage") {
      setMainTab("stage");
      return;
    }
    state.lyricsOpen = typeof force === "boolean" ? force : !state.lyricsOpen;
    if (state.lyricsOpen && state.mainTab !== "stage") {
      setMainTab("stage");
    }
    $("lyrics-panel").classList.toggle("hidden", !state.lyricsOpen);
    $("stage-layout").classList.toggle("with-lyrics", state.lyricsOpen);
    $("btn-lyrics").classList.toggle("active", state.lyricsOpen);
    if ($("btn-stage-lyrics")) $("btn-stage-lyrics").classList.toggle("active", state.lyricsOpen);
    if (state.lyricsOpen && state.room && state.room.current_track) {
      loadLyricsForTrack(state.room.current_track);
      updateLyricsHighlight();
    }
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
      ...opts,
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        if (j.detail) detail = j.detail;
      } catch {}
      const err = new Error(detail);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  function inviteUrl(roomId, token) {
    return `${location.origin}/r/${encodeURIComponent(roomId)}?invite=${encodeURIComponent(token)}`;
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }

  function coverUrl(coverId, size = 300) {
    if (!coverId || !state.roomId) return "";
    return `/api/rooms/${encodeURIComponent(state.roomId)}/cover/${size}/${encodeURIComponent(coverId)}.jpg`;
  }

  // ---------- Routing ----------
  async function init() {
    const m = location.pathname.match(/^\/r\/([a-zA-Z0-9_-]+)\/?$/);
    if (m) {
      state.roomId = m[1];
      const params = new URLSearchParams(location.search);
      const invite = params.get("invite");
      await enterRoomFlow(state.roomId, invite);
    } else {
      await loadHome();
    }
  }

  async function loadHome() {
    try {
      const me = await api("/api/auth/me");
      showView("view-home");
      if (me.authenticated) {
        $("host-login-box").classList.add("hidden");
        $("host-dashboard").classList.remove("hidden");
        $("host-username").textContent = me.username;
        renderMyRooms(me.rooms || []);
      } else {
        $("host-login-box").classList.remove("hidden");
        $("host-dashboard").classList.add("hidden");
      }
    } catch {
      showView("view-home");
    }
  }

  function renderMyRooms(list) {
    const wrap = $("my-rooms-wrap");
    const container = $("my-rooms-list");
    container.innerHTML = "";
    if (!list.length) {
      wrap.classList.add("hidden");
      return;
    }
    wrap.classList.remove("hidden");
    for (const r of list) {
      const div = document.createElement("div");
      div.className = "room-row-card";
      div.innerHTML = `
        <div>
          <strong>${esc(r.name)}</strong>
          <div class="muted small">${r.listeners} ${r.listeners === 1 ? "listener" : "listeners"}${r.current_track ? " · " + esc(r.current_track.title) : ""}</div>
        </div>
        <div class="room-row-actions">
          <button class="btn secondary small" data-copy title="Copy invite link">${ic("link", "sm")}</button>
          <a class="btn primary small" href="/r/${encodeURIComponent(r.room_id)}">Open</a>
          <button class="btn danger small" data-del title="Close room">${ic("close", "sm")}</button>
        </div>
      `;
      div.querySelector("[data-copy]").onclick = async () => {
        await copyText(inviteUrl(r.room_id, r.invite_token));
        toast("Invite link copied!");
      };
      div.querySelector("[data-del]").onclick = async () => {
        const ok = await openConfirmModal({
          title: "Close room?",
          message: `Close "${r.name}" and disconnect all listeners?`,
          confirmText: "Close room",
        });
        if (!ok) return;
        await api(`/api/rooms/${encodeURIComponent(r.room_id)}`, { method: "DELETE" });
        toast("Room closed.");
        loadHome();
      };
      container.appendChild(div);
    }
  }

  $("login-form").onsubmit = async (e) => {
    e.preventDefault();
    $("login-error").classList.add("hidden");
    try {
      await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          username: $("login-user").value,
          password: $("login-pass").value,
        }),
      });
      $("login-pass").value = "";
      await loadHome();
    } catch (err) {
      $("login-error").textContent = err.message;
      $("login-error").classList.remove("hidden");
    }
  };

  $("btn-logout").onclick = async () => {
    await api("/api/auth/logout", { method: "POST" });
    await loadHome();
  };

  $("create-room-form").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api("/api/rooms", {
        method: "POST",
        body: JSON.stringify({
          name: $("new-room-name").value,
          guests_can_queue: $("new-room-queue").checked,
          guests_can_control: $("new-room-control").checked,
          scrobble_enabled: $("new-room-scrobble").checked,
          fair_queue: $("new-room-fair").checked,
          auto_dj: $("new-room-autodj").checked,
          vote_skip_enabled: Boolean($("new-room-voteskip") && $("new-room-voteskip").checked),
        }),
      });
      location.href = `/r/${encodeURIComponent(res.room_id)}`;
    } catch (err) {
      toast(err.message);
    }
  };

  // ---------- Room Entry & Invite Check ----------
  async function enterRoomFlow(roomId, invite) {
    try {
      const qs = invite ? `?invite=${encodeURIComponent(invite)}` : "";
      const info = await api(`/api/rooms/${encodeURIComponent(roomId)}/check${qs}`);
      if (info.access === "host" || info.access === "guest") {
        state.isHost = info.access === "host";
        state.nickname = info.nickname;
        state.clientId = info.client_id || "";
        state.inviteToken = info.invite_token || null;
        if (invite) {
          history.replaceState({}, "", `/r/${encodeURIComponent(roomId)}`);
        }
        openRoomUI();
      } else if (info.access === "invite_valid") {
        state.inviteToken = invite;
        $("join-room-name").textContent = info.name;
        $("join-host-name").textContent = info.host_username;
        $("join-listener-count").textContent = `${info.listeners}/${info.max_listeners} listeners`;
        $("join-nickname").value = localStorage.getItem("nj_nickname") || "";
        showView("view-join");
      }
    } catch (err) {
      $("denied-title").textContent = err.status === 404 ? "Room not found" : "Invalid invite link";
      $("denied-msg").textContent = err.message;
      showView("view-denied");
    }
  }

  $("join-form").onsubmit = async (e) => {
    e.preventDefault();
    $("join-error").classList.add("hidden");
    const nick = $("join-nickname").value.trim();
    try {
      await api(`/api/rooms/${encodeURIComponent(state.roomId)}/join`, {
        method: "POST",
        body: JSON.stringify({ invite_token: state.inviteToken, nickname: nick }),
      });
      localStorage.setItem("nj_nickname", nick);
      state.isHost = false;
      state.nickname = nick;
      // Strip invite token from address bar after cookie is stored
      history.replaceState({}, "", `/r/${encodeURIComponent(state.roomId)}`);
      // Prime both audio decks on user gesture to satisfy browser autoplay policies
      for (const d of decks) {
        d.play().catch(() => {});
        d.pause();
      }
      openRoomUI();
    } catch (err) {
      $("join-error").textContent = err.message;
      $("join-error").classList.remove("hidden");
    }
  };

  // ---------- Room UI & WebSocket Sync ----------
  function openRoomUI() {
    showView("view-room");
    $("view-room").classList.toggle("on-stage", state.mainTab === "stage");
    $("quality-select").value = state.quality;
    $("host-toolbar").classList.toggle("hidden", !state.isHost);
    setupMediaSessionHandlers();
    applyVisualizerUI();
    connectWS();
    startSyncLoop();
  }

  // Gapless deck-ended handler (#17): when active deck ends naturally at crossfade=0,
  // immediately swap to preloaded standby deck & notify server so transition is sample-tight.
  for (const d of decks) {
    d.addEventListener("waiting", () => {
      if (d === activeDeck() && state.room && state.room.is_playing) setBuffering(true);
    });
    d.addEventListener("stalled", () => {
      if (d === activeDeck() && state.room && state.room.is_playing && d.readyState < 3) setBuffering(true);
    });
    d.addEventListener("playing", () => {
      if (d === activeDeck()) setBuffering(false);
    });
    d.addEventListener("canplay", () => {
      if (d === activeDeck()) setBuffering(false);
    });
    d.addEventListener("pause", () => {
      if (d === activeDeck()) setBuffering(false);
    });
    d.addEventListener("ended", () => {
      if (d === activeDeck()) setBuffering(false);
      if (d !== activeDeck()) return;
      const r = state.room;
      if (!r || !r.is_playing || !r.current_track || (r.crossfade_sec || 0) > 0) return;
      const endedQid = r.current_track.qid || "";
      if (endedQid && state.gaplessSwappedQid === endedQid) return;
      state.gaplessSwappedQid = endedQid;

      const next = getNextTrack(r);
      if (next && r.repeat_mode !== "one") {
        const sb = standbyDeck();
        const sbReady = sb.dataset.trackId === next.id && sb.dataset.quality === state.quality && sb.readyState >= 2;
        if (sbReady) {
          d.pause();
          d.volume = 0;
          delete d.dataset.trackId;
          delete d.dataset.quality;
          activeDeckIdx = 1 - activeDeckIdx;
          const cur = activeDeck();
          state.loadedTrackId = next.id;
          state.loadedQuality = state.quality;
          cur.volume = masterVolume();
          cur.muted = currentVolPct === 0;
          try { cur.currentTime = 0; } catch {}
          ensureVisualizerAudio();
          cur.play().catch(() => {});
        }
      }
      if (state.ws && state.ws.readyState === WebSocket.OPEN && endedQid) {
        state.ws.send(JSON.stringify({ type: "track_ended", qid: endedQid }));
      }
    });
  }

  function setSyncBadge(text, cls = "") {
    const el = $("sync-badge");
    el.textContent = text;
    el.className = `sync-badge ${cls}`.trim();
  }

  let wsRetryAttempts = 0;
  let wsPermanentClose = false;

  function scheduleWSReconnect(immediate = false) {
    if (wsPermanentClose || !state.roomId) return;
    if (state.ws && (state.ws.readyState === WebSocket.OPEN || state.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    clearTimeout(state.wsRetryTimer);
    if (!navigator.onLine) {
      setSyncBadge("Offline", "err");
      return;
    }
    const delay = immediate ? 150 : Math.min(10000, 1000 * Math.pow(2, wsRetryAttempts));
    if (!immediate) wsRetryAttempts = Math.min(wsRetryAttempts + 1, 5);
    state.wsRetryTimer = setTimeout(connectWS, delay);
  }

  window.addEventListener("offline", () => {
    if (state.room) setSyncBadge("Offline", "err");
  });
  window.addEventListener("online", () => {
    if (state.room && !wsPermanentClose) {
      wsRetryAttempts = 0;
      setSyncBadge("Reconnecting…", "warn");
      scheduleWSReconnect(true);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.room && !wsPermanentClose) {
      if (!state.ws || state.ws.readyState === WebSocket.CLOSED) {
        wsRetryAttempts = 0;
        setSyncBadge("Reconnecting…", "warn");
        scheduleWSReconnect(true);
      } else if (state.ws.readyState === WebSocket.OPEN) {
        sendPing();
      }
    }
  });

  function connectWS() {
    if (state.ws) {
      try { state.ws.onclose = null; state.ws.close(); } catch {}
    }
    wsPermanentClose = false;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws/${encodeURIComponent(state.roomId)}`);
    state.ws = ws;

    ws.onopen = () => {
      wsRetryAttempts = 0;
      setSyncBadge("Connected", "");
      sendPing();
      ws.send(JSON.stringify({ type: "quality", quality: state.quality }));
      clearInterval(state.pingTimer);
      state.pingTimer = setInterval(sendPing, 10000);
    };

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === "pong") {
        const now = Date.now();
        const rtt = Math.max(0, now - msg.t0);
        const offset = msg.server_now - (msg.t0 + rtt / 2);
        state.rttMs = rtt;
        // NTP min-RTT filter: ignore high-jitter ping spikes, gradually relax baseline
        state.bestRttMs = Math.min(state.bestRttMs + 2, rtt);
        if (state.clockOffsetMs === 0) {
          state.clockOffsetMs = offset;
          state.bestRttMs = rtt;
        } else if (rtt <= state.bestRttMs + 20) {
          state.clockOffsetMs = state.clockOffsetMs * 0.75 + offset * 0.25;
        }
        updateSyncBadge();
      } else if (msg.type === "state") {
        if (msg.server_now && state.clockOffsetMs === 0) {
          state.clockOffsetMs = msg.server_now - Date.now();
        }
        applyRoomState(msg.state);
      } else if (msg.type === "reaction") {
        spawnReaction(msg.kind, msg.from);
      } else if (msg.type === "closed" || msg.type === "kicked") {
        clearInterval(state.pingTimer);
        clearInterval(state.syncTimer);
        stopFade({ clearStandby: true });
        for (const d of decks) {
          d.pause();
          d.removeAttribute("src");
          d.load();
        }
        $("denied-title").textContent = msg.type === "closed" ? "Room closed" : "Disconnected";
        $("denied-msg").textContent = msg.reason || "This room is no longer available.";
        wsPermanentClose = true;
        showView("view-denied");
      }
    };

    ws.onclose = (ev) => {
      clearInterval(state.pingTimer);
      if (ev.code === 4000 || ev.code === 4003) {
        wsPermanentClose = true;
        return;
      }
      setSyncBadge(navigator.onLine ? "Reconnecting…" : "Offline", "err");
      scheduleWSReconnect(false);
    };
  }

  function sendPing() {
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(JSON.stringify({ type: "ping", t0: Date.now() }));
    }
  }

  function serverNowMs() {
    return Date.now() + state.clockOffsetMs;
  }

  function expectedPositionSec() {
    const r = state.room;
    if (!r || !r.current_track) return 0;
    const elapsed = r.is_playing ? Math.max(0, serverNowMs() - r.updated_at_ms) : 0;
    const sec = (r.position_ms + elapsed) / 1000;
    const dur = r.current_track.duration || 0;
    return dur > 0 ? Math.min(dur, Math.max(0, sec)) : Math.max(0, sec);
  }

  function streamUrl(trackId, quality) {
    return `/api/rooms/${encodeURIComponent(state.roomId)}/stream/${encodeURIComponent(trackId)}?quality=${encodeURIComponent(quality)}`;
  }

  function getNextTrack(room) {
    if (!room || !room.queue || !room.queue.length) return null;
    if (room.repeat_mode === "one") return room.current_track;
    if (room.queue.length > 1) return room.queue[1];
    if (room.repeat_mode === "all") return room.queue[0];
    return null;
  }

  function maybePreloadNext(room, curDeck) {
    if (!room || !room.is_playing || !room.current_track || fadeTimer) return;
    const dur = room.current_track.duration || curDeck.duration || 0;
    if (dur <= 0) return;
    const remaining = dur - (curDeck.readyState >= 1 ? curDeck.currentTime : expectedPositionSec());
    const preloadWindow = Math.max(18, (room.crossfade_sec || 0) + 12);
    if (remaining > preloadWindow) return;
    const next = getNextTrack(room);
    if (!next) return;
    const sb = standbyDeck();
    if (sb.dataset.trackId === next.id && sb.dataset.quality === state.quality) return;
    sb.pause();
    sb.volume = 0;
    sb.muted = currentVolPct === 0;
    sb.dataset.trackId = next.id;
    sb.dataset.quality = state.quality;
    sb.src = streamUrl(next.id, state.quality);
    sb.load();
  }

  function updateSyncBadge() {
    const r = state.room;
    if (!r) return;
    if (!r.current_track || !r.is_playing) {
      setSyncBadge(`Ready · RTT ${Math.round(state.rttMs)} ms`, "");
      return;
    }
    const cur = activeDeck();
    const driftMs = Math.round((expectedPositionSec() - cur.currentTime) * 1000);
    const abs = Math.abs(driftMs);
    if (abs < 1500) {
      setSyncBadge(`Synced · ±${abs} ms`, "");
    } else {
      setSyncBadge(`Syncing…`, "warn");
    }
  }

  function startSyncLoop() {
    clearInterval(state.syncTimer);
    let posTick = 0;
    state.syncTimer = setInterval(() => {
      const r = state.room;
      if (!r || !r.current_track) return;

      const cur = activeDeck();
      const target = expectedPositionSec();
      const dur = r.current_track.duration || cur.duration || 0;
      const curPos = cur.readyState >= 1 ? cur.currentTime : target;
      if (!state.isSeeking) {
        $("time-cur").textContent = fmtTime(curPos);
        renderDurationLabel(curPos, dur);
        const maxVal = dur > 0 ? dur : 100;
        const bar = $("seek-bar");
        bar.max = maxVal;
        bar.value = curPos;
        const pct = maxVal > 0 ? Math.max(0, Math.min(100, (curPos / maxVal) * 100)) : 0;
        bar.style.setProperty("--pct", `${pct.toFixed(2)}%`);
        setMobileProgressPct(pct);
      }

      if (state.lyricsOpen) {
        updateLyricsHighlight();
      }
      posTick = (posTick + 1) % 4;
      if (posTick === 0 && r.is_playing) {
        updateMediaPosition(curPos, dur);
      }

      if (!r.is_playing) {
        if (!cur.paused) cur.pause();
        stopFade();
        stopVisualizerLoop();
        if (cur.playbackRate !== 1.0) cur.playbackRate = 1.0;
        updateSyncBadge();
        return;
      }

      if (cur.playbackRate !== 1.0) cur.playbackRate = 1.0;

      if (cur.paused && cur.readyState >= 2) {
        ensureVisualizerAudio();
        cur.play().then(() => {
          $("autoplay-banner").classList.add("hidden");
          startVisualizerLoop();
        }).catch(() => {
          $("autoplay-banner").classList.remove("hidden");
        });
      } else if (!cur.paused && state.vizEnabled && !vizRafId) {
        startVisualizerLoop();
      }

      // Preload upcoming track in standby deck for seamless crossfade / gapless switch
      maybePreloadNext(r, cur);

      // Bit-clean sync: never alter playbackRate (avoids Firefox WSOLA volume/timbre pumping);
      // only hard-seek on genuine >1.5s drift with cooldown.
      if (cur.readyState >= 2 && !state.isSeeking) {
        const drift = target - cur.currentTime;
        const now = Date.now();
        if (Math.abs(drift) > 1.5 && now - state.lastHardSeekAt > 2500) {
          state.lastHardSeekAt = now;
          try {
            cur.currentTime = target;
          } catch {}
        }
      }
      updateSyncBadge();
    }, 250);
  }

  function applyRoomState(room) {
    state.room = room;
    if (room.invite_token) state.inviteToken = room.invite_token;

    $("room-name").textContent = room.name;

    // Permissions
    const canQueue = state.isHost || room.guests_can_queue;
    const canControl = state.isHost || room.guests_can_control;
    $("lib-locked-msg").classList.toggle("hidden", canQueue || state.mainTab === "stage");
    document.querySelectorAll("[data-lib-tab]").forEach((btn) => {
      btn.style.display = canQueue ? "" : "none";
    });
    if ($("btn-stage-browse")) $("btn-stage-browse").style.display = canQueue ? "" : "none";
    if (canQueue && !state.playlistsLoaded) {
      state.playlistsLoaded = true;
      loadPlaylists();
      loadAlbums(state.albumsKind);
    }
    if (canQueue && !state.genresLoaded) {
      state.genresLoaded = true;
      loadGenres();
    }

    for (const id of [
      "btn-play",
      "btn-prev",
      "btn-next",
      "btn-shuffle",
      "btn-repeat",
      "btn-clear-queue",
      "btn-clear-history",
      "btn-fair-queue",
      "btn-auto-dj",
      "btn-dedupe-queue",
    ]) {
      $(id).disabled = !canControl;
    }
    $("seek-bar").disabled = !canControl;
    $("crossfade-bar").disabled = !canControl;
    if (!crossfadeDragging) {
      renderCrossfadeSlider(room.crossfade_sec || 0);
    }

    $("btn-fair-queue").classList.toggle("active", Boolean(room.fair_queue));
    $("btn-auto-dj").classList.toggle("active", Boolean(room.auto_dj));
    const voteBtn = $("btn-vote-skip");
    if (voteBtn) {
      const showVote = Boolean(room.vote_skip_enabled && room.current_track);
      voteBtn.classList.toggle("hidden", !showVote);
      if (showVote) {
        const votes = Array.isArray(room.skip_votes) ? room.skip_votes : [];
        const needed = room.skip_votes_needed || 1;
        const myVoterId = state.isHost ? "host" : state.clientId;
        const hasVoted = Boolean(myVoterId && votes.includes(myVoterId));
        voteBtn.classList.toggle("voted", hasVoted);
        $("vote-skip-label").textContent = hasVoted
          ? `Voted skip ${votes.length}/${needed}`
          : `Vote skip ${votes.length}/${needed}`;
      }
    }
    if (!room.is_playing || !room.current_track) {
      setBuffering(false);
    }
    // Allow guests to click Next when Vote-to-Skip is enabled even if guests_can_control is off
    if (room.vote_skip_enabled && !state.isHost) {
      $("btn-next").disabled = !room.current_track;
    }
    const canSimilar = Boolean(canQueue && room.current_track);
    $("btn-similar-now").disabled = !canSimilar;
    if ($("btn-stage-similar")) $("btn-stage-similar").disabled = !canSimilar;

    // Repeat button visual (SVG)
    const repBtn = $("btn-repeat");
    repBtn.classList.toggle("active", room.repeat_mode !== "off");
    repBtn.innerHTML = ic(room.repeat_mode === "one" ? "repeatOne" : "repeat");
    const repLabels = { off: "Off", all: "All", one: "One song" };
    repBtn.title = `Repeat: ${repLabels[room.repeat_mode] || room.repeat_mode}`;

    updateTabAndFavicon(room);
    updateMediaSession(room);

    // Stage "Up next" preview (great in Focus Mode when sidebar is hidden)
    const upNextBtn = $("stage-up-next");
    const upNextText = $("stage-up-next-text");
    if (upNextBtn && upNextText) {
      const nextTr = room.queue && room.queue.length > 1 ? room.queue[1] : null;
      if (nextTr) {
        upNextText.textContent = `${nextTr.artist} – ${nextTr.title}`;
        upNextBtn.classList.remove("hidden");
      } else {
        upNextBtn.classList.add("hidden");
      }
    }

    // Now Playing (Stage + Bottom Player Dock)
    const tr = room.current_track;
    $("btn-play").innerHTML = ic(room.is_playing ? "pause" : "play");
    const coverWrap = $("cover-wrap");
    if (coverWrap) coverWrap.classList.toggle("is-paused", !room.is_playing || !tr);
    const npArtistEl = $("np-artist");
    const npAlbumEl = $("np-album");
    const dockArtistEl = $("dock-artist");
    const dockAlbumEl = $("dock-album");
    const dockEq = $("dock-eq");

    const bindArtist = (el, track) => {
      if (canQueue && track && track.artist) {
        el.classList.add("np-link");
        el.title = `Open artist "${track.artist}"`;
        el.onclick = () => openArtistFromTrack(track);
      } else {
        el.classList.remove("np-link");
        el.title = "";
        el.onclick = null;
      }
    };
    const bindAlbum = (el, track) => {
      if (canQueue && track && track.album && track.albumId) {
        el.classList.add("np-link");
        el.title = `Open album "${track.album}"`;
        el.onclick = () => openAlbumDetail(track.albumId);
      } else {
        el.classList.remove("np-link");
        el.title = "";
        el.onclick = null;
      }
    };

    if (tr) {
      $("np-title").textContent = tr.title;
      npArtistEl.textContent = tr.artist;
      npAlbumEl.textContent = tr.album || "";
      bindArtist(npArtistEl, tr);
      bindAlbum(npAlbumEl, tr);

      $("dock-title").textContent = tr.title;
      dockArtistEl.textContent = tr.artist;
      dockAlbumEl.textContent = tr.album || "";
      $("dock-sep").classList.toggle("hidden", !tr.album);
      bindArtist(dockArtistEl, tr);
      bindAlbum(dockAlbumEl, tr);

      const fmtText =
        state.quality === "flac"
          ? `${tr.suffix || "FLAC"}${tr.bitRate ? " · " + tr.bitRate + " kbps" : ""}`
          : $("quality-select").selectedOptions[0].textContent;
      $("np-format").classList.remove("hidden");
      $("np-format").textContent = fmtText;
      $("dock-format").classList.remove("hidden");
      $("dock-format").textContent = state.quality === "flac" ? (tr.suffix || "FLAC") : fmtText.split(" ")[0];

      const cUrl = coverUrl(tr.coverArt, 512);
      const thumbUrl = coverUrl(tr.coverArt, 128);
      setNpCover(cUrl, thumbUrl);

      dockEq.classList.remove("hidden");
      const dockEqBars = dockEq.querySelector(".eq-bars");
      if (dockEqBars) dockEqBars.classList.toggle("paused", !room.is_playing);

      syncAudioSource(tr);
      if (state.lyricsOpen) {
        loadLyricsForTrack(tr);
      } else if (state.lyricsTrackId !== tr.id) {
        state.lyricsTrackId = null;
        state.lyricsData = null;
      }
      if (room.is_playing) startVisualizerLoop();
      else stopVisualizerLoop();
    } else {
      $("np-title").textContent = "Nothing in queue";
      npArtistEl.textContent = "Pick a song from Search, Playlists, or Discover";
      npAlbumEl.textContent = "";
      bindArtist(npArtistEl, null);
      bindAlbum(npAlbumEl, null);

      $("dock-title").textContent = "Nothing in queue";
      dockArtistEl.textContent = "Ready";
      dockAlbumEl.textContent = "";
      $("dock-sep").classList.add("hidden");
      bindArtist(dockArtistEl, null);
      bindAlbum(dockAlbumEl, null);

      $("np-format").classList.add("hidden");
      $("dock-format").classList.add("hidden");
      dockEq.classList.add("hidden");
      setNpCover("", "");

      $("time-cur").textContent = "0:00";
      renderDurationLabel(0, 0);
      $("seek-bar").value = 0;
      $("seek-bar").style.setProperty("--pct", "0%");
      setMobileProgressPct(0);

      state.lyricsTrackId = null;
      state.lyricsData = null;
      if (state.lyricsOpen) renderLyrics();
      stopVisualizerLoop();
      if (state.loadedTrackId) {
        state.loadedTrackId = null;
        stopFade({ clearStandby: true });
        for (const d of decks) {
          d.pause();
          d.removeAttribute("src");
          d.load();
          delete d.dataset.trackId;
          delete d.dataset.quality;
        }
      }
    }

    renderQueue(room, canControl);
    renderHistory(room, canControl, canQueue);
    renderListeners(room);
    renderTopbarListeners(room);
  }

  function startEqualPowerFade(oldDeck, newDeck, cfSec) {
    stopFade();
    fadingOutDeck = oldDeck;
    const durationMs = Math.max(300, cfSec * 1000);
    const startTs = performance.now();

    const beginNewPlayback = () => {
      const pos = expectedPositionSec();
      if (pos > 0.35) {
        try { newDeck.currentTime = pos; } catch {}
      }
      newDeck.volume = 0;
      newDeck.muted = currentVolPct === 0;
      ensureVisualizerAudio();
      newDeck.play().then(() => {
        $("autoplay-banner").classList.add("hidden");
        startVisualizerLoop();
      }).catch(() => {
        $("autoplay-banner").classList.remove("hidden");
      });
    };

    if (newDeck.readyState >= 2) {
      beginNewPlayback();
    } else {
      newDeck.oncanplay = () => {
        newDeck.oncanplay = null;
        if (activeDeck() === newDeck && state.room && state.room.is_playing) {
          beginNewPlayback();
        }
      };
    }

    fadeTimer = setInterval(() => {
      const p = Math.min(1, (performance.now() - startTs) / durationMs);
      const mv = masterVolume();
      const outGain = Math.cos(p * Math.PI * 0.5);
      const inGain = Math.sin(p * Math.PI * 0.5);
      oldDeck.volume = mv * outGain;
      newDeck.volume = mv * inGain;

      if (p >= 1 || oldDeck.ended) {
        stopFade({ clearStandby: true });
      }
    }, 50);
  }

  function syncAudioSource(track) {
    const trackChanged = state.loadedTrackId !== track.id;
    const qualityChanged = state.loadedQuality !== state.quality;
    const needLoad = trackChanged || qualityChanged;
    const target = expectedPositionSec();

    if (needLoad) {
      const prevTrackId = state.loadedTrackId;
      state.loadedTrackId = track.id;
      state.loadedQuality = state.quality;

      const cfSec = state.room ? (state.room.crossfade_sec || 0) : 0;
      const oldDeck = activeDeck();
      const sbDeck = standbyDeck();
      const sbReady = sbDeck.dataset.trackId === track.id && sbDeck.dataset.quality === state.quality;
      const shouldCrossfade =
        trackChanged &&
        !qualityChanged &&
        cfSec > 0 &&
        prevTrackId !== null &&
        state.room &&
        state.room.is_playing &&
        !oldDeck.paused &&
        oldDeck.readyState >= 2 &&
        target < 3.5;

      if (shouldCrossfade) {
        activeDeckIdx = 1 - activeDeckIdx;
        const newDeck = activeDeck();
        if (!sbReady) {
          newDeck.pause();
          newDeck.volume = 0;
          newDeck.dataset.trackId = track.id;
          newDeck.dataset.quality = state.quality;
          newDeck.src = streamUrl(track.id, state.quality);
          newDeck.load();
        }
        startEqualPowerFade(oldDeck, newDeck, cfSec);
        return;
      }

      // Non-crossfade switch (0s, quality change, or fresh join)
      stopFade({ clearStandby: !sbReady });
      if (sbReady && !qualityChanged) {
        oldDeck.pause();
        oldDeck.volume = 0;
        oldDeck.removeAttribute("src");
        oldDeck.load();
        delete oldDeck.dataset.trackId;
        delete oldDeck.dataset.quality;
        activeDeckIdx = 1 - activeDeckIdx;
        const cur = activeDeck();
        cur.volume = masterVolume();
        cur.muted = currentVolPct === 0;
        if (target > 0.4 && cur.readyState >= 1) {
          try { cur.currentTime = target; } catch {}
        }
        if (state.room && state.room.is_playing) {
          ensureVisualizerAudio();
          cur.play().then(() => {
            $("autoplay-banner").classList.add("hidden");
            startVisualizerLoop();
          }).catch(() => {
            $("autoplay-banner").classList.remove("hidden");
          });
        }
        return;
      }

      const cur = activeDeck();
      cur.volume = masterVolume();
      cur.muted = currentVolPct === 0;
      cur.dataset.trackId = track.id;
      cur.dataset.quality = state.quality;
      cur.src = streamUrl(track.id, state.quality);
      cur.load();
      cur.onloadedmetadata = () => {
        const pos = expectedPositionSec();
        if (pos > 0.5) {
          try { cur.currentTime = pos; } catch {}
        }
        if (state.room && state.room.is_playing) {
          ensureVisualizerAudio();
          cur.play().then(() => {
            $("autoplay-banner").classList.add("hidden");
            startVisualizerLoop();
          }).catch(() => {
            $("autoplay-banner").classList.remove("hidden");
          });
        }
      };
    } else {
      const cur = activeDeck();
      if (state.room.is_playing) {
        if (Math.abs(target - cur.currentTime) > 1.5 && cur.readyState >= 1) {
          state.lastHardSeekAt = Date.now();
          try { cur.currentTime = target; } catch {}
        }
        if (cur.paused) {
          ensureVisualizerAudio();
          cur.play().then(() => {
            $("autoplay-banner").classList.add("hidden");
            startVisualizerLoop();
          }).catch(() => {
            $("autoplay-banner").classList.remove("hidden");
          });
        }
      } else {
        stopFade();
        stopVisualizerLoop();
        if (!cur.paused) cur.pause();
        if (Math.abs(target - cur.currentTime) > 0.4 && cur.readyState >= 1) {
          try { cur.currentTime = target; } catch {}
        }
      }
    }
  }

  // ---------- Transport & Quality Events ----------
  async function sendControl(payload) {
    try {
      await api(`/api/rooms/${encodeURIComponent(state.roomId)}/control`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    } catch (err) {
      toast(err.message);
    }
  }

  $("btn-play").onclick = () => sendControl({ action: "toggle" });
  $("btn-next").onclick = () => sendControl({ action: "next" });
  $("btn-prev").onclick = () => sendControl({ action: "prev" });
  $("btn-shuffle").onclick = () => sendControl({ action: "shuffle" });
  $("btn-repeat").onclick = () => sendControl({ action: "repeat" });
  bindTwoClickClear(
    "btn-clear-queue",
    "Clear",
    "Sure?",
    () => Boolean(state.room && state.room.queue && state.room.queue.length > 2),
    () => sendControl({ action: "clear" })
  );
  bindTwoClickClear(
    "btn-clear-history",
    "Clear",
    "Sure?",
    () => Boolean(state.room && state.room.history && state.room.history.length > 2),
    () => sendControl({ action: "clear_history" })
  );
  $("btn-fair-queue").onclick = () => sendControl({ action: "fair_queue" });
  $("btn-auto-dj").onclick = () => sendControl({ action: "auto_dj" });
  $("btn-dedupe-queue").onclick = () => {
    sendControl({ action: "dedupe" });
    toast("Duplicates removed from queue.");
  };
  if ($("stage-up-next")) {
    $("stage-up-next").onclick = () => {
      toggleRail(true);
      setSideTab("queue");
    };
  }
  $("btn-lyrics").onclick = () => toggleLyrics();
  if ($("btn-stage-lyrics")) $("btn-stage-lyrics").onclick = () => toggleLyrics();
  if ($("btn-lyrics-close")) $("btn-lyrics-close").onclick = () => toggleLyrics(false);
  if ($("btn-lyrics-offset-minus")) $("btn-lyrics-offset-minus").onclick = () => adjustLyricsOffset(-500);
  if ($("btn-lyrics-offset-plus")) $("btn-lyrics-offset-plus").onclick = () => adjustLyricsOffset(500);
  if ($("btn-lyrics-offset-reset")) $("btn-lyrics-offset-reset").onclick = () => adjustLyricsOffset(0, true);
  if ($("np-format")) {
    $("np-format").onclick = (e) => {
      e.stopPropagation();
      toggleTechPopover($("np-format"));
    };
  }
  if ($("dock-format")) {
    $("dock-format").onclick = (e) => {
      e.stopPropagation();
      toggleTechPopover($("dock-format"));
    };
  }
  document.addEventListener("click", (e) => {
    const pop = $("tech-popover");
    if (pop && !pop.classList.contains("hidden") && !pop.contains(e.target) && !e.target.closest("#np-format, #dock-format")) {
      closeTechPopover();
    }
  });
  if ($("btn-cinema")) $("btn-cinema").onclick = () => toggleCinemaMode();
  if ($("btn-cinema-exit")) $("btn-cinema-exit").onclick = () => toggleCinemaMode(false);
  if ($("btn-cinema-queue")) $("btn-cinema-queue").onclick = () => toggleCinemaQueue();
  if ($("btn-cinema-fullscreen")) {
    $("btn-cinema-fullscreen").onclick = () => {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    };
  }
  if ($("btn-vote-skip")) {
    $("btn-vote-skip").onclick = () => sendControl({ action: "vote_skip" });
  }
  document.querySelectorAll("[data-reaction]").forEach((btn) => {
    btn.onclick = () => {
      if (!state.ws || state.ws.readyState !== WebSocket.OPEN) return;
      state.ws.send(JSON.stringify({ type: "reaction", kind: btn.dataset.reaction }));
    };
  });
  const seekWrap = $("seek-wrap");
  const seekTip = $("seek-tooltip");
  if (seekWrap && seekTip) {
    const updateSeekTooltip = (e) => {
      const r = state.room;
      const dur = r && r.current_track ? (r.current_track.duration || activeDeck().duration || 0) : 0;
      if (!dur || dur <= 0) {
        seekTip.classList.add("hidden");
        return;
      }
      const rect = $("seek-bar").getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / (rect.width || 1)));
      seekTip.textContent = fmtTime(frac * dur);
      seekTip.style.left = `${(frac * 100).toFixed(2)}%`;
      seekTip.classList.remove("hidden");
    };
    seekWrap.addEventListener("pointermove", updateSeekTooltip);
    seekWrap.addEventListener("pointerleave", () => seekTip.classList.add("hidden"));
  }
  if ($("lyrics-content")) {
    const pauseLyricsAutoScroll = () => {
      if (!state.lyricsData || !state.lyricsData.synced) return;
      if (Date.now() < state.lyricsProgrammaticScrollUntil) return;
      state.lyricsUserScrolledUntil = Date.now() + 4500;
      if ($("btn-lyrics-sync")) $("btn-lyrics-sync").classList.remove("hidden");
    };
    $("lyrics-content").addEventListener("wheel", pauseLyricsAutoScroll, { passive: true });
    $("lyrics-content").addEventListener("touchmove", pauseLyricsAutoScroll, { passive: true });
  }
  if ($("btn-lyrics-sync")) {
    $("btn-lyrics-sync").onclick = () => {
      state.lyricsUserScrolledUntil = 0;
      $("btn-lyrics-sync").classList.add("hidden");
      updateLyricsHighlight({ forceScroll: true });
    };
  }
  if ($("time-dur")) {
    $("time-dur").onclick = () => {
      state.showRemainingTime = !state.showRemainingTime;
      localStorage.setItem("nj_time_rem", state.showRemainingTime ? "1" : "0");
      const r = state.room;
      const cur = activeDeck();
      const dur = r && r.current_track ? (r.current_track.duration || cur.duration || 0) : 0;
      const curPos = cur.readyState >= 1 ? cur.currentTime : expectedPositionSec();
      renderDurationLabel(curPos, dur);
    };
  }
  const closeCrossfadePopover = () => {
    const pop = $("crossfade-popover");
    const btn = $("btn-crossfade-toggle");
    if (pop) pop.classList.add("hidden");
    if (btn) btn.setAttribute("aria-expanded", "false");
  };
  if ($("btn-crossfade-toggle")) {
    $("btn-crossfade-toggle").onclick = (e) => {
      e.stopPropagation();
      const pop = $("crossfade-popover");
      const isOpen = pop.classList.contains("hidden");
      if (isOpen) {
        closeVizPopover();
        closeTechPopover();
      }
      pop.classList.toggle("hidden", !isOpen);
      $("btn-crossfade-toggle").setAttribute("aria-expanded", String(isOpen));
    };
  }
  document.addEventListener("click", (e) => {
    const anchor = $("crossfade-anchor");
    if (anchor && !anchor.contains(e.target)) closeCrossfadePopover();
  });
  const toggleShortcutsModal = (force) => {
    const modal = $("shortcuts-modal");
    if (!modal) return;
    const open = typeof force === "boolean" ? force : modal.classList.contains("hidden");
    modal.classList.toggle("hidden", !open);
  };
  if ($("btn-shortcuts")) $("btn-shortcuts").onclick = () => toggleShortcutsModal(true);
  if ($("btn-shortcuts-close")) $("btn-shortcuts-close").onclick = () => toggleShortcutsModal(false);
  if ($("shortcuts-modal")) {
    $("shortcuts-modal").addEventListener("click", (e) => {
      if (e.target === $("shortcuts-modal")) toggleShortcutsModal(false);
    });
  }
  const quickToggleViz = (e) => {
    e.preventDefault();
    state.vizEnabled = !state.vizEnabled;
    localStorage.setItem("nj_viz", state.vizEnabled ? "1" : "0");
    applyVisualizerUI();
    toast(state.vizEnabled ? "Visualizer on" : "Visualizer off");
  };
  $("btn-viz").onclick = (e) => {
    e.stopPropagation();
    toggleVizPopover($("btn-viz"));
  };
  $("btn-viz").addEventListener("contextmenu", quickToggleViz);
  if ($("btn-stage-viz")) {
    $("btn-stage-viz").onclick = (e) => {
      e.stopPropagation();
      toggleVizPopover($("btn-stage-viz"));
    };
    $("btn-stage-viz").addEventListener("contextmenu", quickToggleViz);
  }
  if ($("btn-viz-enable")) {
    $("btn-viz-enable").onclick = () => {
      state.vizEnabled = !state.vizEnabled;
      localStorage.setItem("nj_viz", state.vizEnabled ? "1" : "0");
      applyVisualizerUI();
    };
  }
  document.querySelectorAll(".viz-mode-btn").forEach((btn) => {
    btn.onclick = () => {
      state.vizMode = btn.dataset.vizMode;
      localStorage.setItem("nj_viz_mode", state.vizMode);
      state.vizEnabled = true;
      localStorage.setItem("nj_viz", "1");
      applyVisualizerUI();
    };
  });
  document.querySelectorAll(".viz-sens-btn").forEach((btn) => {
    btn.onclick = () => {
      state.vizSens = btn.dataset.vizSens;
      localStorage.setItem("nj_viz_sens", state.vizSens);
      applyVisualizerUI();
    };
  });
  document.querySelectorAll(".viz-pos-btn").forEach((btn) => {
    btn.onclick = () => {
      state.vizCinemaPos = btn.dataset.vizPos;
      localStorage.setItem("nj_viz_cinema_pos", state.vizCinemaPos);
      applyVisualizerUI();
    };
  });
  document.addEventListener("click", (e) => {
    const pop = $("viz-popover");
    if (pop && !pop.classList.contains("hidden") && !pop.contains(e.target) && !e.target.closest("#btn-viz, #btn-stage-viz")) {
      closeVizPopover();
    }
  });
  const triggerSimilarNow = () => {
    if (state.room && state.room.current_track) {
      enqueueSimilar(state.room.current_track.id, 5);
    }
  };
  $("btn-similar-now").onclick = triggerSimilarNow;
  if ($("btn-stage-similar")) $("btn-stage-similar").onclick = triggerSimilarNow;
  if ($("btn-stage-browse")) {
    $("btn-stage-browse").onclick = () => {
      setMainTab("search");
      $("search-input").focus();
    };
  }
  if ($("dock-cover-btn")) $("dock-cover-btn").onclick = () => setMainTab("stage");
  if ($("dock-title")) $("dock-title").onclick = () => setMainTab("stage");
  if ($("btn-toggle-rail")) $("btn-toggle-rail").onclick = () => toggleRail();
  if ($("topbar-listeners")) {
    $("topbar-listeners").onclick = () => {
      toggleRail(true);
      setSideTab("listeners");
    };
  }

  $("seek-bar").oninput = () => {
    state.isSeeking = true;
    const bar = $("seek-bar");
    const v = parseFloat(bar.value) || 0;
    const m = parseFloat(bar.max) || 100;
    bar.style.setProperty("--pct", `${Math.max(0, Math.min(100, (v / m) * 100)).toFixed(2)}%`);
    $("time-cur").textContent = fmtTime(v);
  };
  $("seek-bar").onchange = () => {
    const posMs = Math.round(parseFloat($("seek-bar").value) * 1000);
    state.isSeeking = false;
    sendControl({ action: "seek", position_ms: posMs });
  };

  $("volume-bar").oninput = () => {
    applyVolumePct($("volume-bar").value);
  };

  $("volume-pct").oninput = () => {
    const raw = $("volume-pct").value.trim();
    if (raw === "") return;
    const n = Number(raw);
    if (!Number.isNaN(n)) applyVolumePct(n, { updateInput: false });
  };

  $("volume-pct").onchange = () => {
    applyVolumePct($("volume-pct").value, { updateInput: true });
  };

  $("volume-pct").onkeydown = (e) => {
    if (e.key === "Enter") {
      applyVolumePct($("volume-pct").value, { updateInput: true });
      $("volume-pct").blur();
    }
  };

  $("volume-wrap").addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const step = e.deltaY < 0 ? 2 : -2;
      applyVolumePct(currentVolPct + step);
    },
    { passive: false }
  );

  $("btn-mute").onclick = () => {
    if (currentVolPct === 0 || activeDeck().muted) {
      applyVolumePct(lastNonZeroVolPct || 50);
    } else {
      lastNonZeroVolPct = currentVolPct;
      applyVolumePct(0);
    }
  };

  $("crossfade-bar").oninput = () => {
    crossfadeDragging = true;
    renderCrossfadeSlider($("crossfade-bar").value);
  };

  $("crossfade-bar").onchange = () => {
    const sec = Math.max(0, Math.min(10, Math.round(Number($("crossfade-bar").value) || 0)));
    crossfadeDragging = false;
    renderCrossfadeSlider(sec);
    sendControl({ action: "crossfade", crossfade_sec: sec });
  };

  $("btn-unlock-audio").onclick = () => {
    const cur = activeDeck();
    const pos = expectedPositionSec();
    if (cur.readyState >= 1) {
      try { cur.currentTime = pos; } catch {}
    }
    ensureVisualizerAudio();
    cur.play().then(() => {
      $("autoplay-banner").classList.add("hidden");
      startVisualizerLoop();
    }).catch((e) => toast("Could not start audio: " + e.message));
  };

  $("quality-select").onchange = () => {
    state.quality = $("quality-select").value;
    localStorage.setItem("nj_quality", state.quality);
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(JSON.stringify({ type: "quality", quality: state.quality }));
    }
    if (state.room && state.room.current_track) {
      syncAudioSource(state.room.current_track);
      applyRoomState(state.room);
    }
    toast(`Quality switched to ${$("quality-select").selectedOptions[0].textContent}`);
  };

  // ---------- Host Toolbar ----------
  $("btn-copy-invite").onclick = async () => {
    if (!state.inviteToken) return;
    await copyText(inviteUrl(state.roomId, state.inviteToken));
    toast("Invite link copied!");
  };

  $("btn-rotate-invite").onclick = async () => {
    const ok = await openConfirmModal({
      title: "Rotate invite link?",
      message: "All existing links will stop working immediately and current guests will be disconnected.",
      confirmText: "Rotate link",
    });
    if (!ok) return;
    try {
      const res = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/rotate-invite`, { method: "POST" });
      state.inviteToken = res.invite_token;
      await copyText(inviteUrl(state.roomId, state.inviteToken));
      toast("New invite link created & copied!");
    } catch (err) {
      toast(err.message);
    }
  };

  $("btn-close-room").onclick = async () => {
    const ok = await openConfirmModal({
      title: "Close room?",
      message: "All listeners will be disconnected and this room will be removed.",
      confirmText: "Close room",
    });
    if (!ok) return;
    await api(`/api/rooms/${encodeURIComponent(state.roomId)}`, { method: "DELETE" });
    location.href = "/";
  };

  $("btn-settings").onclick = () => {
    if (!state.room) return;
    $("set-room-name").value = state.room.name;
    $("set-guests-queue").checked = state.room.guests_can_queue;
    $("set-guests-control").checked = state.room.guests_can_control;
    $("set-scrobble").checked = state.room.scrobble_enabled !== false;
    $("set-fair-queue").checked = Boolean(state.room.fair_queue);
    $("set-auto-dj").checked = Boolean(state.room.auto_dj);
    if ($("set-vote-skip")) $("set-vote-skip").checked = Boolean(state.room.vote_skip_enabled);
    $("settings-modal").classList.remove("hidden");
  };

  $("btn-settings-cancel").onclick = () => $("settings-modal").classList.add("hidden");
  $("settings-modal").addEventListener("click", (e) => {
    if (e.target === $("settings-modal")) $("settings-modal").classList.add("hidden");
  });

  $("settings-form").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api(`/api/rooms/${encodeURIComponent(state.roomId)}/settings`, {
        method: "PATCH",
        body: JSON.stringify({
          name: $("set-room-name").value,
          guests_can_queue: $("set-guests-queue").checked,
          guests_can_control: $("set-guests-control").checked,
          scrobble_enabled: $("set-scrobble").checked,
          fair_queue: $("set-fair-queue").checked,
          auto_dj: $("set-auto-dj").checked,
          vote_skip_enabled: Boolean($("set-vote-skip") && $("set-vote-skip").checked),
        }),
      });
      $("settings-modal").classList.add("hidden");
      toast("Settings saved.");
    } catch (err) {
      toast(err.message);
    }
  };

  // ---------- Queue, History & Listeners ----------
  let dragFromIdx = null;

  function renderQueue(room, canControl) {
    const canQueue = state.isHost || room.guests_can_queue;
    $("queue-count").textContent = String(room.queue.length);
    const totalSec = room.queue.reduce((acc, t) => acc + (Number(t.duration) || 0), 0);
    $("queue-summary").textContent = room.queue.length
      ? `${room.queue.length} ${room.queue.length === 1 ? "song" : "songs"} · ${fmtTotalDuration(totalSec)}`
      : "0 songs";

    // Detect duplicates in upcoming queue (including repeats of currently playing track)
    const seenIds = new Set();
    const dupIndices = new Set();
    room.queue.forEach((tr, idx) => {
      if (idx === 0) {
        seenIds.add(tr.id);
      } else if (seenIds.has(tr.id)) {
        dupIndices.add(idx);
      } else {
        seenIds.add(tr.id);
      }
    });
    const dedupeBtn = $("btn-dedupe-queue");
    if (dupIndices.size > 0 && canControl) {
      dedupeBtn.classList.remove("hidden");
      dedupeBtn.textContent = `${dupIndices.size} ${dupIndices.size === 1 ? "duplicate" : "duplicates"}`;
    } else {
      dedupeBtn.classList.add("hidden");
    }

    const list = $("queue-list");
    list.innerHTML = "";
    list.classList.remove("queue-drop-active");

    // Allow dropping a library track onto the queue container itself (appends to end)
    list.ondragover = (e) => {
      if (!canQueue || !dragLibraryTrackId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      list.classList.add("queue-drop-active");
    };
    list.ondragleave = (e) => {
      if (e.target === list) list.classList.remove("queue-drop-active");
    };
    list.ondrop = (e) => {
      list.classList.remove("queue-drop-active");
      if (!canQueue || !dragLibraryTrackId) return;
      e.preventDefault();
      const tid = dragLibraryTrackId;
      dragLibraryTrackId = null;
      enqueueTracks([tid], "append");
    };

    if (!room.queue.length) {
      list.innerHTML = `<p class="muted center-pad">No songs in queue yet. Drag songs from the library here or click +.</p>`;
      return;
    }

    const cur = room.queue[0];
    if (cur) {
      list.insertAdjacentHTML("beforeend", `<div class="section-label">Now playing</div>`);
      const curDiv = document.createElement("div");
      curDiv.className = "track-row playing";
      curDiv.innerHTML = `
        <div class="thumb-wrap">
          <img class="thumb" src="${coverUrl(cur.coverArt, 128)}" loading="lazy" alt="" />
          <div class="thumb-eq-overlay">${eqBarsHtml(room.is_playing)}</div>
        </div>
        <div class="track-meta">
          <div class="track-title">${esc(cur.title)}</div>
          <div class="track-sub">${esc(cur.artist)} · ${fmtTime(cur.duration)}${userPillHtml(cur.added_by)}</div>
        </div>
        ${
          canControl
            ? `<div class="row-actions">
                 <button class="mini-btn danger" data-rm title="Skip &amp; remove">${ic("close", "sm")}</button>
               </div>`
            : ""
        }
      `;
      curDiv.oncontextmenu = (e) => openTrackContextMenu(e, cur);
      if (canControl) {
        curDiv.querySelector("[data-rm]").onclick = (e) => {
          e.stopPropagation();
          sendControl({ action: "remove", index: 0 });
        };
      }
      list.appendChild(curDiv);
    }

    const upcoming = room.queue.slice(1);
    if (!upcoming.length) {
      const hint = room.auto_dj
        ? "Auto-DJ will queue similar songs shortly…"
        : "No more songs up next.";
      list.insertAdjacentHTML("beforeend", `<p class="muted center-pad small">${hint}</p>`);
      return;
    }

    list.insertAdjacentHTML("beforeend", `<div class="section-label">Up next (${upcoming.length})</div>`);
    const lastIdx = room.queue.length - 1;
    upcoming.forEach((tr, offset) => {
      const idx = offset + 1;
      const isDup = dupIndices.has(idx);
      const div = document.createElement("div");
      div.className = `track-row ${canControl ? "clickable" : ""}`;
      if (canControl) div.draggable = true;
      div.innerHTML = `
        ${canControl ? `<span class="drag-handle" title="Drag to reorder">${ic("grip", "sm")}</span>` : ""}
        <img class="thumb" src="${coverUrl(tr.coverArt, 128)}" loading="lazy" alt="" />
        <div class="track-meta">
          <div class="track-title">${esc(tr.title)}${isDup ? `<span class="dup-pill">Duplicate</span>` : ""}</div>
          <div class="track-sub">${esc(tr.artist)} · ${fmtTime(tr.duration)}${userPillHtml(tr.added_by)}</div>
        </div>
        ${
          canControl
            ? `<div class="row-actions">
                 <button class="mini-btn" data-up title="Move up" ${idx === 1 ? "disabled" : ""}>${ic("chevronUp", "sm")}</button>
                 <button class="mini-btn" data-down title="Move down" ${idx === lastIdx ? "disabled" : ""}>${ic("chevronDown", "sm")}</button>
                 <button class="mini-btn danger" data-rm title="Remove">${ic("close", "sm")}</button>
               </div>`
            : ""
        }
      `;
      div.oncontextmenu = (e) => openTrackContextMenu(e, tr);

      if (canControl) {
        div.onclick = (e) => {
          if (e.target.closest("[data-rm], [data-up], [data-down], .drag-handle")) return;
          sendControl({ action: "jump", index: idx });
        };
        div.querySelector("[data-up]").onclick = (e) => {
          e.stopPropagation();
          if (idx > 1) sendControl({ action: "move", index: idx, to_index: idx - 1 });
        };
        div.querySelector("[data-down]").onclick = (e) => {
          e.stopPropagation();
          if (idx < lastIdx) sendControl({ action: "move", index: idx, to_index: idx + 1 });
        };
        div.querySelector("[data-rm]").onclick = (e) => {
          e.stopPropagation();
          sendControl({ action: "remove", index: idx });
        };

        div.ondragstart = (e) => {
          dragFromIdx = idx;
          dragLibraryTrackId = null;
          div.classList.add("dragging");
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(idx));
        };
        div.ondragend = () => {
          dragFromIdx = null;
          div.classList.remove("dragging");
          list.querySelectorAll(".drag-over-top, .drag-over-bottom").forEach((el) => {
            el.classList.remove("drag-over-top", "drag-over-bottom");
          });
        };
      }

      if (canControl || canQueue) {
        div.ondragover = (e) => {
          if (dragFromIdx !== null && dragFromIdx !== idx && canControl) {
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = "move";
            div.classList.toggle("drag-over-top", dragFromIdx > idx);
            div.classList.toggle("drag-over-bottom", dragFromIdx < idx);
          } else if (dragLibraryTrackId && canQueue) {
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = "copy";
            const rect = div.getBoundingClientRect();
            const topHalf = e.clientY < rect.top + rect.height / 2;
            div.classList.toggle("drag-over-top", topHalf);
            div.classList.toggle("drag-over-bottom", !topHalf);
          }
        };
        div.ondragleave = () => {
          div.classList.remove("drag-over-top", "drag-over-bottom");
        };
        div.ondrop = (e) => {
          div.classList.remove("drag-over-top", "drag-over-bottom");
          list.classList.remove("queue-drop-active");
          if (dragFromIdx !== null && dragFromIdx !== idx && canControl) {
            e.preventDefault();
            e.stopPropagation();
            sendControl({ action: "move", index: dragFromIdx, to_index: idx });
            dragFromIdx = null;
          } else if (dragLibraryTrackId && canQueue) {
            e.preventDefault();
            e.stopPropagation();
            const rect = div.getBoundingClientRect();
            const topHalf = e.clientY < rect.top + rect.height / 2;
            const insertAt = topHalf ? idx : idx + 1;
            const tid = dragLibraryTrackId;
            dragLibraryTrackId = null;
            enqueueTracks([tid], "append", insertAt);
          }
        };
      }
      list.appendChild(div);
    });
  }

  function fmtPlayedTime(tsMs) {
    if (!tsMs) return "";
    const d = new Date(tsMs);
    return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
  }

  function renderHistory(room, canControl, canQueue) {
    const hist = room.history || [];
    $("history-count").textContent = String(hist.length);
    const list = $("history-list");
    list.innerHTML = "";
    if (!hist.length) {
      list.innerHTML = `<p class="muted center-pad">No songs played yet.</p>`;
      return;
    }
    for (const tr of hist) {
      const div = document.createElement("div");
      div.className = "track-row history-row";
      const timeStr = fmtPlayedTime(tr.played_at_ms);
      div.innerHTML = `
        <img class="thumb" src="${coverUrl(tr.coverArt, 128)}" loading="lazy" alt="" />
        <div class="track-meta">
          <div class="track-title">${esc(tr.title)}</div>
          <div class="track-sub">${esc(tr.artist)} · ${fmtTime(tr.duration)}${timeStr ? " · " + timeStr : ""}${tr.added_by ? userPillHtml(tr.added_by) : ""}</div>
        </div>
        ${
          canQueue
            ? `<div class="row-actions">
                 ${canControl ? `<button class="mini-btn" data-now title="Play again now">${ic("play", "sm")}</button>` : ""}
                 <button class="mini-btn" data-next title="Play next">${ic("skipForward", "sm")}</button>
                 <button class="mini-btn" data-add title="Add back to queue">${ic("plus", "sm")}</button>
               </div>`
            : ""
        }
      `;
      div.oncontextmenu = (e) => openTrackContextMenu(e, tr);
      if (canQueue && canControl) {
        div.ondblclick = (e) => {
          if (e.target.closest("button")) return;
          enqueueTracks([tr.id], "play_now");
        };
      }
      if (canQueue) {
        const nowBtn = div.querySelector("[data-now]");
        if (nowBtn) nowBtn.onclick = () => enqueueTracks([tr.id], "play_now");
        div.querySelector("[data-next]").onclick = () => enqueueTracks([tr.id], "next");
        div.querySelector("[data-add]").onclick = () => enqueueTracks([tr.id], "append");
      }
      list.appendChild(div);
    }
  }

  function renderListeners(room) {
    $("listeners-count").textContent = String(room.listeners.length);
    const list = $("listeners-list");
    list.innerHTML = "";
    const qLabels = { flac: "FLAC", mp3_320: "MP3 320k", opus_192: "Opus 192k", mp3_192: "MP3 192k" };
    for (const l of room.listeners) {
      const hue = userHue(l.nickname);
      const div = document.createElement("div");
      div.className = "track-row";
      div.innerHTML = `
        <span class="listener-avatar" style="color:hsl(${hue},82%,82%);background:hsla(${hue},75%,62%,0.18);border:1px solid hsla(${hue},75%,65%,0.35)">${esc(userInitials(l.nickname))}</span>
        <div class="track-meta">
          <div class="track-title"><span>${esc(l.nickname)}</span>${l.is_host ? `<span class="role-pill">Host</span>` : ""}</div>
          <div class="track-sub">${qLabels[l.quality] || l.quality}</div>
        </div>
        ${state.isHost && !l.is_host ? `<button class="mini-btn text-btn danger" data-kick>Kick</button>` : ""}
      `;
      const kickBtn = div.querySelector("[data-kick]");
      if (kickBtn) {
        kickBtn.onclick = async () => {
          await api(`/api/rooms/${encodeURIComponent(state.roomId)}/kick/${encodeURIComponent(l.client_id)}`, { method: "POST" });
          toast(`${l.nickname} was removed.`);
        };
      }
      list.appendChild(div);
    }
  }

  function renderTopbarListeners(room) {
    const stack = $("topbar-listeners");
    if (!stack) return;
    const listeners = room.listeners || [];
    stack.innerHTML = "";
    const maxShown = 5;
    listeners.slice(0, maxShown).forEach((l) => {
      const hue = userHue(l.nickname);
      const b = document.createElement("span");
      b.className = "avatar-bubble";
      b.style.color = `hsl(${hue}, 82%, 84%)`;
      b.style.background = `hsl(${hue}, 42%, 22%)`;
      b.title = `${l.nickname}${l.is_host ? " (Host)" : ""}`;
      b.textContent = userInitials(l.nickname);
      stack.appendChild(b);
    });
    if (listeners.length > maxShown) {
      const extra = document.createElement("span");
      extra.className = "avatar-bubble overflow";
      extra.textContent = `+${listeners.length - maxShown}`;
      stack.appendChild(extra);
    }
    stack.title = listeners.length
      ? `${listeners.length} ${listeners.length === 1 ? "listener" : "listeners"} in room: ${listeners.map((l) => l.nickname).join(", ")}`
      : "Show listeners";
  }

  // ---------- Main Canvas & Side Rail Navigation ----------
  let detailStack = [];

  function resetDetailStack() {
    detailStack = [];
    $("lib-detail").classList.add("hidden");
  }

  function setMainTab(tab) {
    state.mainTab = tab;
    $("view-room").classList.toggle("on-stage", tab === "stage");
    document.querySelectorAll("[data-main-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.mainTab === tab);
    });
    $("main-tab-stage").classList.toggle("active", tab === "stage");
    if ($("main-tab-whatsnew")) $("main-tab-whatsnew").classList.toggle("active", tab === "whatsnew");
    for (const t of ["search", "playlists", "albums", "discover"]) {
      $(`lib-tab-${t}`).classList.toggle("active", t === tab);
    }
    if (state.room) {
      const canQueue = state.isHost || state.room.guests_can_queue;
      $("lib-locked-msg").classList.toggle("hidden", canQueue || tab === "stage" || tab === "whatsnew");
    }
    resetDetailStack();
  }

  function setSideTab(tab) {
    document.querySelectorAll("[data-side-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.sideTab === tab);
    });
    for (const t of ["queue", "history", "listeners"]) {
      $(`side-tab-${t}`).classList.toggle("active", t === tab);
    }
  }

  function toggleRail(force) {
    state.railOpen = typeof force === "boolean" ? force : !state.railOpen;
    $("workspace").classList.toggle("rail-collapsed", !state.railOpen);
    if ($("btn-toggle-rail")) $("btn-toggle-rail").classList.toggle("active", state.railOpen);
  }

  document.querySelectorAll("[data-main-tab]").forEach((btn) => {
    btn.onclick = () => setMainTab(btn.dataset.mainTab);
  });

  document.querySelectorAll("[data-side-tab]").forEach((btn) => {
    btn.onclick = () => setSideTab(btn.dataset.sideTab);
  });

  async function enqueueTracks(trackIds, mode = "append", insertIndex = null) {
    try {
      const existing = new Set(((state.room && state.room.queue) || []).map((t) => t.id));
      const dupCount = mode === "play_now" ? 0 : trackIds.filter((id) => existing.has(id)).length;
      const body = { track_ids: trackIds, mode };
      if (insertIndex !== null && insertIndex !== undefined) {
        body.insert_index = insertIndex;
      }
      const res = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/queue`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (mode === "replace") {
        toast(`Replaced queue with ${res.added} ${res.added === 1 ? "track" : "tracks"}.`);
      } else if (mode === "play_now" && res.added === 1) {
        toast("Playing now.");
      } else if (dupCount > 0 && res.added === 1) {
        toast("Added to queue (already in queue).");
      } else if (dupCount > 0) {
        toast(`Added ${res.added} tracks (${dupCount} already in queue).`);
      } else {
        toast(res.added === 1 ? "Added track to queue." : `Added ${res.added} tracks to queue.`);
      }
    } catch (err) {
      toast(err.message);
    }
  }

  async function enqueueSimilar(songId, count = 5) {
    try {
      const res = await api(
        `/api/rooms/${encodeURIComponent(state.roomId)}/similar/${encodeURIComponent(songId)}?count=${count}`,
        { method: "POST" }
      );
      const hint = res.source === "artist" ? " (artist mix)" : res.source === "random" ? " (random mix)" : "";
      toast(`Queued ${res.added} similar tracks${hint}.`);
    } catch (err) {
      toast(err.message);
    }
  }

  // ---------- Right-Click Context Menu (#23) ----------
  function closeContextMenu() {
    const menu = $("ctx-menu");
    if (menu) {
      menu.classList.add("hidden");
      menu.innerHTML = "";
    }
  }

  function openTrackContextMenu(e, track) {
    const canQueue = state.isHost || (state.room && state.room.guests_can_queue);
    const canControl = state.isHost || (state.room && state.room.guests_can_control);
    if (!canQueue || !track) return;
    e.preventDefault();
    e.stopPropagation();

    const menu = $("ctx-menu");
    menu.innerHTML = "";
    const addItem = (iconName, label, fn) => {
      const b = document.createElement("button");
      b.className = "ctx-item";
      b.type = "button";
      b.innerHTML = `${ic(iconName, "sm")}<span>${esc(label)}</span>`;
      b.onclick = () => {
        closeContextMenu();
        fn();
      };
      menu.appendChild(b);
    };
    const addSep = () => {
      const sep = document.createElement("div");
      sep.className = "ctx-sep";
      menu.appendChild(sep);
    };

    if (canControl) addItem("play", "Play now", () => enqueueTracks([track.id], "play_now"));
    addItem("skipForward", "Play next", () => enqueueTracks([track.id], "next"));
    addItem("plus", "Add to queue", () => enqueueTracks([track.id], "append"));
    addItem("radio", "Similar songs (+5)", () => enqueueSimilar(track.id, 5));
    if (track.artist || track.albumId) {
      addSep();
      if (track.artist) addItem("user", "Go to artist", () => openArtistFromTrack(track));
      if (track.albumId) addItem("disc", "Go to album", () => openAlbumDetail(track.albumId));
    }

    menu.classList.remove("hidden");
    const mw = menu.offsetWidth || 200;
    const mh = menu.offsetHeight || 220;
    const x = Math.min(window.innerWidth - mw - 10, Math.max(8, e.clientX));
    const y = Math.min(window.innerHeight - mh - 10, Math.max(8, e.clientY));
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
  }

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#ctx-menu")) closeContextMenu();
  });
  document.addEventListener("scroll", closeContextMenu, true);

  function makeSongRow(s) {
    const canControl = state.isHost || (state.room && state.room.guests_can_control);
    const canQueue = state.isHost || (state.room && state.room.guests_can_queue);
    const div = document.createElement("div");
    div.className = "track-row";
    if (canQueue) div.draggable = true;
    div.innerHTML = `
      <img class="thumb" src="${coverUrl(s.coverArt, 128)}" loading="lazy" alt="" />
      <div class="track-meta">
        <div class="track-title">${esc(s.title)}</div>
        <div class="track-sub">${esc(s.artist)} · ${esc(s.album)} · ${fmtTime(s.duration)}</div>
      </div>
      <div class="row-actions">
        ${canControl ? `<button class="mini-btn" data-now title="Play now">${ic("play", "sm")}</button>` : ""}
        <button class="mini-btn" data-next title="Play next">${ic("skipForward", "sm")}</button>
        <button class="mini-btn" data-add title="Add to queue">${ic("plus", "sm")}</button>
      </div>
    `;
    div.oncontextmenu = (e) => openTrackContextMenu(e, s);
    if (canControl) {
      div.title = "Double-click to play now";
      div.ondblclick = (e) => {
        if (e.target.closest("button")) return;
        enqueueTracks([s.id], "play_now");
      };
    }
    if (canQueue) {
      div.ondragstart = (e) => {
        dragLibraryTrackId = s.id;
        dragFromIdx = null;
        div.classList.add("dragging");
        e.dataTransfer.effectAllowed = "copy";
        e.dataTransfer.setData("application/x-nj-track", s.id);
      };
      div.ondragend = () => {
        dragLibraryTrackId = null;
        div.classList.remove("dragging");
        $("queue-list").classList.remove("queue-drop-active");
        $("queue-list").querySelectorAll(".drag-over-top, .drag-over-bottom").forEach((el) => {
          el.classList.remove("drag-over-top", "drag-over-bottom");
        });
      };
    }
    const nowBtn = div.querySelector("[data-now]");
    if (nowBtn) nowBtn.onclick = () => enqueueTracks([s.id], "play_now");
    div.querySelector("[data-next]").onclick = () => enqueueTracks([s.id], "next");
    div.querySelector("[data-add]").onclick = () => enqueueTracks([s.id], "append");
    return div;
  }

  // ---------- Discover: Genres / Years / Random Mix (#5) ----------
  async function loadGenres() {
    const sel = $("discover-genre");
    if (!sel) return;
    try {
      const res = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/genres`);
      sel.innerHTML = `<option value="">All genres</option>`;
      for (const g of res.genres || []) {
        const opt = document.createElement("option");
        opt.value = g.name;
        opt.textContent = `${g.name} (${g.songCount})`;
        sel.appendChild(opt);
      }
    } catch {}
  }

  async function rollDiscover() {
    const box = $("discover-list");
    const addBtn = $("btn-discover-add-all");
    box.innerHTML = skeletonRowsHtml(6);
    addBtn.disabled = true;
    const params = new URLSearchParams({ size: "30" });
    const genre = $("discover-genre").value.trim();
    const fromY = $("discover-from").value.trim();
    const toY = $("discover-to").value.trim();
    if (genre) params.set("genre", genre);
    if (fromY) params.set("from_year", fromY);
    if (toY) params.set("to_year", toY);
    try {
      const res = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/discover?${params}`);
      state.discoverSongs = res.songs || [];
      box.innerHTML = "";
      if (!state.discoverSongs.length) {
        box.innerHTML = `<p class="muted center-pad">No songs matched these filters.</p>`;
        return;
      }
      addBtn.disabled = false;
      for (const s of state.discoverSongs) {
        box.appendChild(makeSongRow(s));
      }
    } catch (err) {
      box.innerHTML = `<p class="error-text center-pad">${esc(err.message)}</p>`;
    }
  }

  $("btn-discover-roll").onclick = () => rollDiscover();
  $("btn-discover-add-all").onclick = () => {
    if (state.discoverSongs.length) {
      enqueueTracks(state.discoverSongs.map((s) => s.id), "append");
    }
  };
  document.querySelectorAll("[data-discover-preset]").forEach((btn) => {
    btn.onclick = () => {
      const preset = btn.dataset.discoverPreset;
      if (preset === "random") {
        $("discover-genre").value = "";
        $("discover-from").value = "";
        $("discover-to").value = "";
      } else {
        const [f, t] = preset.split("-");
        $("discover-from").value = f || "";
        $("discover-to").value = t || "";
      }
      rollDiscover();
    };
  });

  // ---------- Keyboard Shortcuts (#25) ----------
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const ctxOpen = !$("ctx-menu").classList.contains("hidden");
      const popOpen = $("crossfade-popover") && !$("crossfade-popover").classList.contains("hidden");
      const techOpen = $("tech-popover") && !$("tech-popover").classList.contains("hidden");
      const vizOpen = $("viz-popover") && !$("viz-popover").classList.contains("hidden");
      const scOpen = $("shortcuts-modal") && !$("shortcuts-modal").classList.contains("hidden");
      const setOpen = !$("settings-modal").classList.contains("hidden");
      const confOpen = $("confirm-modal") && !$("confirm-modal").classList.contains("hidden");
      if (ctxOpen || popOpen || techOpen || vizOpen || scOpen || setOpen || confOpen) {
        closeContextMenu();
        closeCrossfadePopover();
        closeTechPopover();
        closeVizPopover();
        toggleShortcutsModal(false);
        closeConfirmModal(false);
        $("settings-modal").classList.add("hidden");
        return;
      }
      if (state.cinemaMode) {
        if (state.cinemaQueueOpen) {
          toggleCinemaQueue(false);
          return;
        }
        toggleCinemaMode(false);
        return;
      }
      const filterEl = $("detail-filter-input");
      if (document.activeElement === filterEl && filterEl && filterEl.value) {
        filterEl.value = "";
        filterEl.dispatchEvent(new Event("input"));
        return;
      }
      if (!$("lib-detail").classList.contains("hidden")) {
        $("btn-detail-back").click();
      }
      return;
    }
    if (!state.room || $("view-room").classList.contains("hidden")) return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable)) {
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const canControl = state.isHost || state.room.guests_can_control;
    const canQueue = state.isHost || state.room.guests_can_queue;

    if (e.code === "Space") {
      e.preventDefault();
      if (canControl) sendControl({ action: "toggle" });
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      if (canControl && state.room.current_track) {
        const cur = activeDeck();
        const dur = state.room.current_track.duration || cur.duration || 0;
        const nextSec = Math.min(dur || 99999, (cur.readyState >= 1 ? cur.currentTime : expectedPositionSec()) + 5);
        sendControl({ action: "seek", position_ms: Math.round(nextSec * 1000) });
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (canControl && state.room.current_track) {
        const cur = activeDeck();
        const nextSec = Math.max(0, (cur.readyState >= 1 ? cur.currentTime : expectedPositionSec()) - 5);
        sendControl({ action: "seek", position_ms: Math.round(nextSec * 1000) });
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      applyVolumePct(currentVolPct + 5);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      applyVolumePct(currentVolPct - 5);
    } else if (e.key === "m" || e.key === "M") {
      e.preventDefault();
      $("btn-mute").click();
    } else if (e.key === "l" || e.key === "L") {
      e.preventDefault();
      toggleLyrics();
    } else if (e.key === "f" || e.key === "F") {
      e.preventDefault();
      if (state.cinemaMode) {
        toggleCinemaQueue();
      } else if (state.railOpen) {
        setMainTab("stage");
        toggleRail(false);
      } else {
        toggleRail(true);
      }
    } else if (e.key === "n" || e.key === "N") {
      if (canControl) sendControl({ action: "next" });
    } else if (e.key === "p" || e.key === "P") {
      if (canControl) sendControl({ action: "prev" });
    } else if (e.key === "/") {
      if (canQueue) {
        e.preventDefault();
        setMainTab("search");
        $("search-input").focus();
        $("search-input").select();
      }
    } else if (e.key === "c" || e.key === "C") {
      e.preventDefault();
      toggleCinemaMode();
    } else if (e.key === "?") {
      e.preventDefault();
      toggleShortcutsModal();
    }
  });

  let searchDebounceTimer = null;
  let searchSeq = 0;

  async function runSearch(rawQ) {
    const q = (rawQ || "").trim();
    const box = $("search-results");
    if (!q) {
      searchSeq++;
      box.innerHTML = `<p class="muted center-pad">Search the entire FLAC library or pick a playlist.</p>`;
      return;
    }
    const seq = ++searchSeq;
    box.innerHTML = skeletonRowsHtml(7);
    try {
      const res = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/search?q=${encodeURIComponent(q)}`);
      if (seq !== searchSeq) return;
      box.innerHTML = "";
      if (res.artists && res.artists.length) {
        box.insertAdjacentHTML("beforeend", `<div class="section-label">Artists</div>`);
        for (const ar of res.artists.slice(0, 5)) {
          const row = document.createElement("div");
          row.className = "track-row clickable";
          row.innerHTML = `
            <img class="thumb" src="${coverUrl(ar.coverArt, 128)}" loading="lazy" alt="" />
            <div class="track-meta">
              <div class="track-title">${esc(ar.name)}</div>
              <div class="track-sub">${ar.albumCount || 0} ${ar.albumCount === 1 ? "album" : "albums"}</div>
            </div>
          `;
          row.onclick = () => openArtistDetail(ar.id);
          box.appendChild(row);
        }
      }
      if (res.albums && res.albums.length) {
        box.insertAdjacentHTML("beforeend", `<div class="section-label">Albums</div>`);
        for (const al of res.albums.slice(0, 8)) {
          const row = document.createElement("div");
          row.className = "track-row clickable";
          row.innerHTML = `
            <img class="thumb" src="${coverUrl(al.coverArt, 128)}" loading="lazy" alt="" />
            <div class="track-meta">
              <div class="track-title">${esc(al.name)}</div>
              <div class="track-sub">${esc(al.artist)}${al.year ? " · " + al.year : ""}</div>
            </div>
          `;
          row.onclick = () => openAlbumDetail(al.id);
          box.appendChild(row);
        }
      }
      if (res.songs && res.songs.length) {
        box.insertAdjacentHTML("beforeend", `<div class="section-label">Songs</div>`);
        for (const s of res.songs) {
          box.appendChild(makeSongRow(s));
        }
      }
      if (!box.children.length) {
        box.innerHTML = `<p class="muted center-pad">No results for "${esc(q)}".</p>`;
      }
    } catch (err) {
      if (seq !== searchSeq) return;
      box.innerHTML = `<p class="error-text center-pad">${esc(err.message)}</p>`;
    }
  }

  $("search-form").onsubmit = (e) => {
    e.preventDefault();
    clearTimeout(searchDebounceTimer);
    runSearch($("search-input").value);
  };

  $("search-input").addEventListener("input", () => {
    clearTimeout(searchDebounceTimer);
    const val = $("search-input").value.trim();
    if (!val) {
      runSearch("");
      return;
    }
    if (val.length < 2) return;
    searchDebounceTimer = setTimeout(() => runSearch(val), 300);
  });

  function shuffleArray(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  async function enqueuePlaylist(plId, { mode = "append", shuffle = false } = {}) {
    try {
      const pl = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/playlists/${encodeURIComponent(plId)}`);
      let ids = (pl.songs || []).map((t) => t.id).filter(Boolean);
      if (!ids.length) {
        toast("This playlist is empty.");
        return;
      }
      if (shuffle) ids = shuffleArray(ids);
      if (ids.length > 250) {
        toast(`Playlist has ${ids.length} tracks; queuing ${shuffle ? "250 random" : "first 250"}.`);
        ids = ids.slice(0, 250);
      }
      await enqueueTracks(ids, mode);
    } catch (err) {
      toast(err.message);
    }
  }

  function openPlaylistContextMenu(e, pl) {
    const canQueue = state.isHost || (state.room && state.room.guests_can_queue);
    const canControl = state.isHost || (state.room && state.room.guests_can_control);
    if (!pl) return;
    e.preventDefault();
    e.stopPropagation();

    const menu = $("ctx-menu");
    menu.innerHTML = "";
    const addItem = (iconName, label, fn) => {
      const b = document.createElement("button");
      b.className = "ctx-item";
      b.type = "button";
      b.innerHTML = `${ic(iconName, "sm")}<span>${esc(label)}</span>`;
      b.onclick = () => {
        closeContextMenu();
        fn();
      };
      menu.appendChild(b);
    };
    const addSep = () => {
      const sep = document.createElement("div");
      sep.className = "ctx-sep";
      menu.appendChild(sep);
    };

    if (canControl) {
      addItem("play", "Play now", () => enqueuePlaylist(pl.id, { mode: "play_now" }));
      addItem("shuffle", "Play shuffled now", () => enqueuePlaylist(pl.id, { mode: "play_now", shuffle: true }));
    }
    if (canQueue) {
      addItem("skipForward", "Play next", () => enqueuePlaylist(pl.id, { mode: "next" }));
      addItem("plus", "Add to queue", () => enqueuePlaylist(pl.id, { mode: "append" }));
      addItem("shuffle", "Add shuffled", () => enqueuePlaylist(pl.id, { mode: "append", shuffle: true }));
    }
    if (canControl) {
      addSep();
      addItem("repeat", "Replace queue & play", () => enqueuePlaylist(pl.id, { mode: "replace" }));
      addItem("shuffle", "Replace queue & shuffle", () => enqueuePlaylist(pl.id, { mode: "replace", shuffle: true }));
    }
    if (canControl || canQueue) addSep();
    addItem("list", "Open playlist", () => openPlaylistDetail(pl.id));

    menu.classList.remove("hidden");
    const mw = menu.offsetWidth || 220;
    const mh = menu.offsetHeight || 280;
    const x = Math.min(window.innerWidth - mw - 10, Math.max(8, e.clientX));
    const y = Math.min(window.innerHeight - mh - 10, Math.max(8, e.clientY));
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
  }

  async function loadPlaylists() {
    const box = $("playlists-list");
    box.innerHTML = skeletonRowsHtml(7);
    try {
      const res = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/playlists`);
      const canQueue = state.isHost || (state.room && state.room.guests_can_queue);
      const canControl = state.isHost || (state.room && state.room.guests_can_control);
      box.innerHTML = "";
      for (const pl of res.playlists || []) {
        const row = document.createElement("div");
        row.className = "track-row clickable";
        row.innerHTML = `
          <img class="thumb" src="${coverUrl(pl.coverArt, 128)}" loading="lazy" alt="" />
          <div class="track-meta">
            <div class="track-title">${esc(pl.name)}</div>
            <div class="track-sub">${pl.songCount} ${pl.songCount === 1 ? "song" : "songs"} · ${fmtTotalDuration(pl.duration)}</div>
          </div>
          ${canQueue ? `
          <div class="row-actions">
            ${canControl ? `<button class="mini-btn" type="button" data-pl-play title="Play playlist now" aria-label="Play playlist now">${ic("play", "sm")}</button>` : ""}
            <button class="mini-btn" type="button" data-pl-shuffle title="Add playlist shuffled" aria-label="Add playlist shuffled">${ic("shuffle", "sm")}</button>
            <button class="mini-btn" type="button" data-pl-add title="Add playlist to queue" aria-label="Add playlist to queue">${ic("plus", "sm")}</button>
          </div>` : ""}
        `;
        row.onclick = () => openPlaylistDetail(pl.id);
        row.oncontextmenu = (e) => openPlaylistContextMenu(e, pl);
        const playBtn = row.querySelector("[data-pl-play]");
        const shuffleBtn = row.querySelector("[data-pl-shuffle]");
        const addBtn = row.querySelector("[data-pl-add]");
        if (playBtn) playBtn.onclick = (e) => { e.stopPropagation(); enqueuePlaylist(pl.id, { mode: "play_now" }); };
        if (shuffleBtn) shuffleBtn.onclick = (e) => { e.stopPropagation(); enqueuePlaylist(pl.id, { mode: "append", shuffle: true }); };
        if (addBtn) addBtn.onclick = (e) => { e.stopPropagation(); enqueuePlaylist(pl.id, { mode: "append" }); };
        box.appendChild(row);
      }
      if (!box.children.length) {
        box.innerHTML = `<p class="muted center-pad">No playlists found.</p>`;
      }
    } catch (err) {
      box.innerHTML = `<p class="error-text center-pad">${esc(err.message)}</p>`;
    }
  }

  document.querySelectorAll("[data-album-kind]").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll("[data-album-kind]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.albumsKind = btn.dataset.albumKind;
      loadAlbums(state.albumsKind);
    };
  });

  async function loadAlbums(kind) {
    const grid = $("albums-grid");
    grid.innerHTML = skeletonCardsHtml(10);
    try {
      const res = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/albums/recent?kind=${encodeURIComponent(kind)}`);
      grid.innerHTML = "";
      const canControl = state.isHost || (state.room && state.room.guests_can_control);
      for (const al of res.albums || []) {
        const card = document.createElement("div");
        card.className = "album-card";
        card.tabIndex = 0;
        card.setAttribute("role", "button");
        card.innerHTML = `
          <div class="album-cover-wrap">
            <img src="${coverUrl(al.coverArt, 256)}" loading="lazy" alt="" />
            <button class="album-play-btn" type="button" title="${canControl ? "Play album" : "Queue album"}" aria-label="${canControl ? "Play album" : "Queue album"}">${ic(canControl ? "play" : "plus", "sm")}</button>
          </div>
          <div class="track-title">${esc(al.name)}</div>
          <div class="track-sub">${esc(al.artist)}</div>
        `;
        card.onclick = () => openAlbumDetail(al.id);
        card.onkeydown = (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openAlbumDetail(al.id);
          }
        };
        const playBtn = card.querySelector(".album-play-btn");
        playBtn.onclick = async (e) => {
          e.stopPropagation();
          try {
            const alb = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/albums/${encodeURIComponent(al.id)}`);
            const ids = (alb.songs || []).map((s) => s.id);
            if (!ids.length) return;
            await enqueueTracks(ids, canControl ? "play_now" : "append");
          } catch (err) {
            toast(err.message);
          }
        };
        grid.appendChild(card);
      }
    } catch (err) {
      grid.innerHTML = `<p class="error-text center-pad">${esc(err.message)}</p>`;
    }
  }

  $("btn-detail-back").onclick = () => {
    detailStack.pop();
    const prev = detailStack[detailStack.length - 1];
    if (!prev) {
      $("lib-detail").classList.add("hidden");
      return;
    }
    if (prev.type === "artist") openArtistDetail(prev.id, { push: false });
    else if (prev.type === "album") openAlbumDetail(prev.id, { push: false });
    else if (prev.type === "playlist") openPlaylistDetail(prev.id, { push: false });
  };

  function openDetail(title, sub, actionsHtml, coverArtId = "") {
    $("detail-title").textContent = title;
    $("detail-sub").textContent = sub;
    $("detail-actions").innerHTML = actionsHtml;
    const cov = $("detail-cover");
    if (cov) {
      if (coverArtId) {
        cov.src = coverUrl(coverArtId, 128);
        cov.classList.remove("hidden");
      } else {
        cov.classList.add("hidden");
      }
    }
    $("detail-filter-bar").classList.add("hidden");
    $("detail-filter-input").value = "";
    $("detail-filter-input").oninput = null;
    $("detail-filter-count").textContent = "";
    $("detail-body").innerHTML = skeletonRowsHtml(7);
    $("lib-detail").classList.remove("hidden");
  }

  async function openAlbumDetail(albumId, { push = true, fromDetail = false } = {}) {
    if (push) {
      if (!fromDetail) detailStack = [];
      detailStack.push({ type: "album", id: albumId });
    }
    openDetail("Album", "", "");
    const alb = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/albums/${encodeURIComponent(albumId)}`);
    $("detail-title").textContent = alb.name;
    $("detail-sub").textContent = `${alb.artist}${alb.year ? " · " + alb.year : ""} · ${alb.songs.length} ${alb.songs.length === 1 ? "track" : "tracks"}`;
    if (alb.coverArt && $("detail-cover")) {
      $("detail-cover").src = coverUrl(alb.coverArt, 128);
      $("detail-cover").classList.remove("hidden");
    }
    $("detail-actions").innerHTML = `<button id="btn-add-all" class="btn primary small">${ic("plus", "sm")}<span>All</span></button>`;
    $("btn-add-all").onclick = () => enqueueTracks(alb.songs.map((s) => s.id), "append");
    const body = $("detail-body");
    body.innerHTML = "";
    for (const s of alb.songs) body.appendChild(makeSongRow(s));
  }

  async function openPlaylistDetail(plId, { push = true } = {}) {
    if (push) detailStack = [{ type: "playlist", id: plId }];
    openDetail("Playlist", "", "");
    const pl = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/playlists/${encodeURIComponent(plId)}`);
    $("detail-title").textContent = pl.name;
    $("detail-sub").textContent = `${pl.songs.length} ${pl.songs.length === 1 ? "track" : "tracks"}`;
    if (pl.coverArt && $("detail-cover")) {
      $("detail-cover").src = coverUrl(pl.coverArt, 128);
      $("detail-cover").classList.remove("hidden");
    }
    $("detail-actions").innerHTML = `
      <button id="btn-pl-shuffle" class="btn secondary small" title="Queue 50 random tracks">${ic("shuffle", "sm")}<span>Mix</span></button>
      <button id="btn-pl-all" class="btn primary small">${ic("plus", "sm")}<span>All</span></button>
    `;

    const allSongs = pl.songs || [];
    let filteredSongs = allSongs;

    const renderList = () => {
      const body = $("detail-body");
      body.innerHTML = "";
      if (!filteredSongs.length) {
        body.innerHTML = `<p class="muted center-pad">No songs found.</p>`;
        return;
      }
      let shown = 0;
      const renderBatch = () => {
        const oldMore = body.querySelector("[data-load-more]");
        if (oldMore) oldMore.remove();
        const slice = filteredSongs.slice(shown, shown + 80);
        for (const s of slice) body.appendChild(makeSongRow(s));
        shown += slice.length;
        if (shown < filteredSongs.length) {
          const moreBtn = document.createElement("button");
          moreBtn.className = "btn secondary full small";
          moreBtn.setAttribute("data-load-more", "1");
          moreBtn.style.marginTop = "8px";
          moreBtn.textContent = `Load more (${filteredSongs.length - shown} remaining)`;
          moreBtn.onclick = renderBatch;
          body.appendChild(moreBtn);
        }
      };
      renderBatch();
    };

    const filterBar = $("detail-filter-bar");
    const filterInput = $("detail-filter-input");
    const filterCount = $("detail-filter-count");
    filterBar.classList.remove("hidden");
    filterInput.value = "";
    filterCount.textContent = `${allSongs.length}`;

    filterInput.oninput = () => {
      const q = filterInput.value.trim().toLowerCase();
      if (!q) {
        filteredSongs = allSongs;
        filterCount.textContent = `${allSongs.length}`;
      } else {
        const terms = q.split(/\s+/).filter(Boolean);
        filteredSongs = allSongs.filter((s) => {
          const hay = `${s.title || ""} ${s.artist || ""} ${s.album || ""}`.toLowerCase();
          return terms.every((t) => hay.includes(t));
        });
        filterCount.textContent = `${filteredSongs.length} / ${allSongs.length}`;
      }
      renderList();
    };

    $("btn-pl-all").onclick = () => enqueueTracks(filteredSongs.slice(0, 200).map((s) => s.id), "append");
    $("btn-pl-shuffle").onclick = () => {
      const ids = filteredSongs.map((s) => s.id);
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
      enqueueTracks(ids.slice(0, 50), "append");
    };

    renderList();
  }

  async function openArtistFromTrack(tr) {
    if (tr.artistId) {
      return openArtistDetail(tr.artistId);
    }
    try {
      const res = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/search?q=${encodeURIComponent(tr.artist)}`);
      const artists = res.artists || [];
      const exact = artists.find((a) => (a.name || "").toLowerCase() === (tr.artist || "").toLowerCase());
      const pick = exact || artists[0];
      if (pick) {
        return openArtistDetail(pick.id);
      }
      toast(`Artist "${tr.artist}" not found.`);
    } catch (err) {
      toast(err.message);
    }
  }

  async function openArtistDetail(artistId, { push = true } = {}) {
    if (push) detailStack = [{ type: "artist", id: artistId }];
    openDetail("Artist", "", "");
    const art = await api(`/api/rooms/${encodeURIComponent(state.roomId)}/artists/${encodeURIComponent(artistId)}`);
    $("detail-title").textContent = art.name;
    $("detail-sub").textContent = `${art.albums.length} ${art.albums.length === 1 ? "album" : "albums"}`;
    const body = $("detail-body");
    body.innerHTML = "";
    for (const al of art.albums) {
      const row = document.createElement("div");
      row.className = "track-row clickable";
      row.innerHTML = `
        <img class="thumb" src="${coverUrl(al.coverArt, 128)}" loading="lazy" alt="" />
        <div class="track-meta">
          <div class="track-title">${esc(al.name)}</div>
          <div class="track-sub">${al.year || ""} · ${al.songCount || 0} ${al.songCount === 1 ? "track" : "tracks"}</div>
        </div>
      `;
      row.onclick = () => openAlbumDetail(al.id, { push: true, fromDetail: true });
      body.appendChild(row);
    }
  }

  init();
})();
