// SPDX-License-Identifier: MIT · ymzz-loop site — vanilla JS, no dependencies, network: same-origin i18n JSON + optional signup endpoint + optional IP time-zone hint (both off unless set in config.js)
(() => {
  document.documentElement.classList.add("js");
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem("ymzz:" + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem("ymzz:" + k, JSON.stringify(v)); } catch { /* private mode */ } } };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CFG_IP_HINT = !!(window.YMZZ_CONFIG && window.YMZZ_CONFIG.IP_TZ_HINT);
  const LANGS = ["en", "zh-Hant", "zh-CN", "ko", "ar"];
  const pick = () => { const q = new URLSearchParams(location.search).get("lang"); if (LANGS.includes(q)) return q; const s = store.get("lang"); if (LANGS.includes(s)) return s;
    const n = (navigator.language || "en").toLowerCase(); return n.startsWith("zh") ? (/(tw|hk|mo|hant)/.test(n) ? "zh-Hant" : "zh-CN") : n.startsWith("ko") ? "ko" : "en"; };
  let lang = pick(), dict = {}, en = {};
  const t = k => dict[k] ?? en[k] ?? k;
  const icon = (n, cls = "") => `<svg class="i ${cls}" aria-hidden="true"><use href="icons.svg#i-${n}"/></svg>`;
  const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const pre = (s) => `<pre dir="ltr"><button class="copy" type="button">${icon("copy")}<span>${t("ui.copy")}</span></button><code>${esc(s)}</code></pre>`;
  const load = async l => { const r = await fetch(`i18n/${l}.json`); return r.json(); };

  // faq built from keys
  const renderStatic = () => {
    $("#faqList").innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => `<details><summary>${t("q" + i)}</summary><p>${t("a" + i)}</p></details>`).join("");
  };

  // world-clock tile (feature demo only; no hero clock)
  function drawCities() {
    const el = $("#cities"); if (!el) return;
    const now = new Date(), zones = [["America/Los_Angeles", "LA"], ["Etc/UTC", "UTC"], ["Europe/London", "London"], ["Asia/Seoul", "Seoul"], ["Asia/Taipei", "Taipei"]];
    el.innerHTML = zones.map(([z, n], i) => `<li class="${i === 1 ? "me" : ""}"><span>${n}</span><b>${new Intl.DateTimeFormat("en-GB", { timeZone: z, hour: "2-digit", minute: "2-digit" }).format(now)}</b></li>`).join("");
  }
  drawCities(); if ($("#cities")) setInterval(drawCities, 60000);

  // live 12-hour dial (visitor's own zone): one ring, one dot — 12 h = 360°, no numerals.
  // Time zone: the device's Intl zone is authoritative (offline, no permission, follows the OS).
  // UI language only affects labels, never the zone. Optional IP hint (config IP_TZ_HINT, default off)
  // only annotates a mismatch; it never moves the clock. Paused while the tab is hidden, re-synced on return.
  const dial = (() => {
    const svg = $("#dialSvg"), box = $("#dial"); if (!svg) return { label() {} };
    svg.innerHTML = `<defs><linearGradient id="arcg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="s1"/><stop offset=".5" class="s2"/><stop offset="1" class="s3"/></linearGradient></defs>`
      + `<circle class="halo" r="84"/><circle class="ring" r="84"/><circle class="hair" r="84"/>`
      + `<g class="hand" id="dialHand"><circle class="dot-soft" cx="0" cy="-84" r="9"/><circle class="dot" cx="0" cy="-84" r="4.2"/></g>`;
    const hand = $("#dialHand"), clock = $("#clock"), tzEl = $("#tzName"), next = $("#nextIn");
    const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "Local"; } catch { return "Local"; } };
    let timer = 0, lastMin = -1, hhmm = "";
    const label = () => { if (box && hhmm) box.setAttribute("aria-label", `${t("dial.local")} ${hhmm} · ${zone()}`); };
    const paint = () => {
      const now = new Date(), H = now.getHours(), M = now.getMinutes(), S = now.getSeconds() + now.getMilliseconds() / 1000;
      // 12 h = 720 min = 360°; reduced motion snaps to whole minutes
      const deg = (((H % 12) * 60 + M + (reduce ? 0 : S / 60)) / 720) * 360;
      hand.setAttribute("transform", `rotate(${deg.toFixed(3)})`);
      const minKey = H * 60 + M;
      if (minKey !== lastMin) {
        lastMin = minKey;
        const hh = String(H).padStart(2, "0"), mm = String(M).padStart(2, "0"); hhmm = hh + ":" + mm;
        const hEl = clock && clock.querySelector(".clock-h"), mEl = clock && clock.querySelector(".clock-m");
        if (hEl && mEl) { hEl.textContent = hh; mEl.textContent = mm; } else if (clock) clock.textContent = hhmm;
        if (tzEl) tzEl.textContent = zone();
        const remLocal = ((7 * 60 - now.getTimezoneOffset()) % 1440 + 1440) % 1440, span = (remLocal - minKey + 1440) % 1440 || 1440;
        if (next) next.textContent = `${Math.floor(span / 60)}h ${String(span % 60).padStart(2, "0")}m`;
        label();
      }
      return now;
    };
    // self-correcting scheduler: every tick re-reads the wall clock and aims at the next boundary → no drift
    const loop = () => { const now = paint(), ms = now.getTime(); const step = reduce ? 60000 : 1000; timer = setTimeout(loop, step - (ms % step) + 5); };
    const stop = () => { clearTimeout(timer); timer = 0; };
    const resync = () => { stop(); lastMin = -1; loop(); };
    document.addEventListener("visibilitychange", () => document.hidden ? stop() : resync());
    addEventListener("pageshow", resync); addEventListener("focus", () => { if (!document.hidden) resync(); });
    resync();
    // optional IP time-zone hint — off by default (privacy copy promises no third-party calls). Fails silently.
    if (CFG_IP_HINT && tzEl && "fetch" in window) setTimeout(async () => {
      const off = z => { try { return new Intl.DateTimeFormat("en-US", { timeZone: z, timeZoneName: "longOffset" }).formatToParts(new Date()).find(p => p.type === "timeZoneName").value; } catch { return ""; } };
      let ipZ = ""; try { ipZ = sessionStorage.getItem("ymzz:ipTz") || ""; } catch {}
      for (const [u, pickZ] of [["https://get.geojs.io/v1/ip/geo.json", j => j.timezone], ["https://ipwho.is/?fields=timezone", j => j.timezone && j.timezone.id]]) {
        if (ipZ) break;
        try { const ac = new AbortController(), k = setTimeout(() => ac.abort(), 2500); const r = await fetch(u, { signal: ac.signal, credentials: "omit", referrerPolicy: "no-referrer" }); clearTimeout(k); if (r.ok) ipZ = String(pickZ(await r.json()) || ""); } catch { /* offline / blocked: ignore */ }
      }
      if (!ipZ || !off(ipZ)) return;
      try { sessionStorage.setItem("ymzz:ipTz", ipZ); } catch {}
      if (off(ipZ) !== off(zone())) { tzEl.dataset.ipTz = ipZ; tzEl.title = `IP: ${ipZ} · device: ${zone()}`; tzEl.classList.add("tz-diff"); }
    }, 1200);
    return { label };
  })();
  try { document.fonts && document.fonts.load('500 1em "JetBrains Mono"'); document.fonts.load('500 2.5rem Fraunces'); } catch {}

  // ===== pomodoro: 25/5/15 timer on the hero dial (phones + focus mode). Browser-only (localStorage "ymzz:pomo*"), no network. =====
  // Wall-clock timestamps (endAt) drive everything, so background tabs / locked phones stay correct. Lazily booted: on desktop in normal mode nothing here runs.
  // <pomo-core> pure logic, no DOM access — unit-tested in test/pomodoro.test.mjs
  // empty / blank / non-numeric / < 1 → the field's own default; otherwise clamped to [lo, hi]
  const pomoInt = (v, lo, hi, d) => { if (v === null || v === undefined || String(v).trim() === "") return d; const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 ? Math.min(hi, Math.max(lo, n)) : d; };
  const pomoCfg = c => { c = c || {}; return { focus: pomoInt(c.focus, 1, 180, 25), short: pomoInt(c.short, 1, 60, 5), long: pomoInt(c.long, 1, 120, 15), every: pomoInt(c.every, 2, 12, 4), auto: !!c.auto, sound: c.sound !== false, notify: !!c.notify }; };
  const pomoMs = (cfg, mode) => cfg[mode] * 60000;
  const pomoDay = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const pomoRoll = (st, now) => { const d = pomoDay(new Date(now)); return st.day === d ? st : { ...st, day: d, done: 0 }; };
  // st.dur = the length (ms) the current phase had when it was created (stamped from the config at that moment). Settings changed later do not alter a
  // phase already under way, so the clock-backwards guard clamps against dur, not against the current config. States saved before dur existed get the current config length on load.
  const pomoDurOk = d => Number.isFinite(d) && d >= 1000 && d <= 180 * 60000;
  const pomoDur = (st, cfg) => pomoDurOk(st && st.dur) ? st.dur : (cfg ? pomoMs(cfg, st.mode) : Infinity);
  const pomoStamp = (st, cfg) => ({ ...st, dur: pomoMs(cfg, st.mode) });
  const pomoNew = (cfg, now) => pomoStamp({ mode: "focus", left: pomoMs(cfg, "focus"), endAt: 0, cycle: 0, day: pomoDay(new Date(now)), done: 0 }, cfg);
  const pomoLoad = (raw, cfg, now) => {
    const s = raw && typeof raw === "object" ? raw : {}, mode = s.mode === "short" || s.mode === "long" ? s.mode : "focus", full = pomoMs(cfg, mode);
    const dur = pomoDurOk(s.dur) ? s.dur : full; // boot always goes through pomoLoad: stamp the current config length when the saved state has none
    const left = Number.isFinite(s.left) ? Math.min(Math.max(s.left, 0), dur) : full;
    return pomoGuard(pomoRoll({ mode, left, endAt: Number.isFinite(s.endAt) && s.endAt > 0 ? s.endAt : 0, cycle: pomoInt(s.cycle, 0, 12, 0), day: typeof s.day === "string" ? s.day : "", done: pomoInt(s.done, 0, 999, 0), dur }, now), cfg, now);
  };
  // clock moved backwards (or a corrupt endAt): a running phase can never have more than its own full length left → restart the countdown at that length
  const pomoGuard = (st, cfg, now) => { const full = pomoDur(st, cfg); return st.endAt && st.endAt - now > full ? { ...st, endAt: now + full } : st; };
  // remaining is always within [0, phase length]
  const pomoLeft = (st, now, cfg) => Math.min(pomoDur(st, cfg), Math.max(0, st.endAt ? st.endAt - now : st.left));
  // "active" = something is in progress: running, paused mid-phase, or a break is queued → its controls must stay visible on every screen size
  const pomoActive = (st, cfg) => !!st && (!!st.endAt || st.mode !== "focus" || st.left < pomoDur(st, cfg));
  const pomoNextMode = (mode, cycle, cfg) => mode === "focus" ? (cycle >= cfg.every ? "long" : "short") : "focus";
  // advance through every phase boundary that has passed (catch-up after a locked phone / hidden tab); with auto-start the next phase begins exactly at the boundary
  const pomoTick = (st, cfg, now) => {
    const events = []; let n = 0;
    while (st.endAt && st.endAt <= now && n++ < 200) {
      const at = st.endAt; st = pomoRoll(st, at);
      const was = st.mode; let cycle = st.cycle, done = st.done;
      if (was === "focus") { cycle++; done++; } else if (was === "long") cycle = 0;
      const next = pomoNextMode(was, cycle, cfg);
      st = pomoStamp({ mode: next, left: pomoMs(cfg, next), endAt: cfg.auto ? at + pomoMs(cfg, next) : 0, cycle, day: st.day, done }, cfg);
      events.push({ mode: was, next, at });
    }
    return { st: pomoRoll(st, now), events };
  };
  const pomoStart = (st, now) => st.endAt ? st : { ...st, endAt: now + (st.left > 0 ? st.left : 0) };
  const pomoPause = (st, now) => st.endAt ? { ...st, left: Math.max(0, st.endAt - now), endAt: 0 } : st;
  const pomoReset = (st, cfg) => pomoStamp({ ...st, left: pomoMs(cfg, st.mode), endAt: 0 }, cfg);
  const pomoSkip = (st, cfg, now) => { const cycle = st.mode === "long" ? 0 : st.cycle, next = pomoNextMode(st.mode, cycle, cfg); return pomoStamp({ ...st, mode: next, cycle, left: pomoMs(cfg, next), endAt: st.endAt ? now + pomoMs(cfg, next) : 0 }, cfg); };
  const pomoApplyCfg = (st, oldCfg, cfg) => (!st.endAt && st.left === pomoDur(st, oldCfg) && st.left === pomoMs(oldCfg, st.mode)) ? pomoStamp({ ...st, left: pomoMs(cfg, st.mode) }, cfg) : st;
  // ms from `now` to the next local midnight (+1 s so a timer that fires a hair early still lands on the new day; capped for clock jumps)
  const pomoNextMidnight = now => { const d = new Date(now); d.setHours(24, 0, 0, 0); return Math.min(26 * 3600000, Math.max(1000, d.getTime() - now + 1000)); };
  const pomoFmt = ms => { const s = Math.ceil(Math.max(0, ms) / 1000); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
  const pomoTyping = el => {
    if (!el || !el.tagName) return false;
    const tg = String(el.tagName).toUpperCase(); if (tg === "INPUT" || tg === "TEXTAREA" || tg === "SELECT") return true;
    if (el.isContentEditable) return true;
    const ce = el.getAttribute && el.getAttribute("contenteditable"); if (ce !== null && ce !== undefined && ce !== "false") return true;
    const r = el.getAttribute && el.getAttribute("role"); return r === "textbox" || r === "combobox" || r === "searchbox";
  };
  // keyboard guard: ignores typing targets, Ctrl/Cmd/Alt, IME composition. Space/R only in focus mode or when the dial panel has focus (never hijacks page scrolling).
  const pomoKey = (e, ctx) => {
    if (!e || e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey) return null;
    if (pomoTyping(e.target)) return null;
    const k = e.key || "";
    if (k === "Escape") return ctx.focusMode ? "exit" : null;
    if (e.repeat) return null;
    const lk = /^[a-z]$/i.test(k) ? k.toLowerCase() : (/^Key[A-Z]$/.test(e.code || "") ? e.code.slice(3).toLowerCase() : "");
    if (lk === "p") return "focus";
    if (!(ctx.focusMode || ctx.inDial)) return null;
    if (k === " " || k === "Spacebar") { const tg = e.target && e.target.tagName ? String(e.target.tagName).toUpperCase() : ""; return tg === "BUTTON" || tg === "A" || tg === "SUMMARY" ? null : "toggle"; }
    return lk === "r" ? "reset" : null;
  };
  // </pomo-core>

  (() => {
    const html = document.documentElement, panel = $(".dialp"), svg = $("#dialSvg"), box = $("#dial"), timeEl = $("#pomoTime"), modeEl = $("#pomoMode"), go = $("#pomoGo"), rst = $("#pomoReset"), skp = $("#pomoSkip"),
      sayEl = $("#pomoSay"), readEl = $("#pomoRead"), doneEl = $("#pomoDone"), dotsEl = $("#pomoDots"), fm = $("#pomoFm"), fmTx = $(".pomo-fm-tx"), note = $("#pomoNote"), setBox = $("#pomoSet");
    if (!panel || !svg || !box || !timeEl || !modeEl || !go || !rst || !skp || !fm) return;
    const mq = matchMedia("(max-width:48rem)");
    const FB = { "pomo.focus": "Focus", "pomo.short": "Short break", "pomo.long": "Long break", "pomo.start": "Start", "pomo.pause": "Pause", "pomo.resume": "Resume", "pomo.enter": "Focus mode", "pomo.exit": "Exit focus mode" };
    const IN = { focus: $("#pomoSetFocus"), short: $("#pomoSetShort"), long: $("#pomoSetLong"), every: $("#pomoSetEvery") }, CK = { auto: $("#pomoSetAuto"), sound: $("#pomoSetSound"), notify: $("#pomoSetNotify") };
    let cfg = pomoCfg(store.get("pomoCfg", null)), st = null, arc = null, tick = 0, tmo = 0, dayTmo = 0, flash = 0, flashMsg = "", audio = null, booted = false, lastDots = "", prevFocus = null, prevY = 0;
    const put = (el, key) => { el.dataset.i18n = key; const v = t(key); el.textContent = v === key ? (FB[key] || "") : v; };
    const saveSt = () => store.set("pomo", st), saveCfg = () => store.set("pomoCfg", cfg);
    const announce = msg => { sayEl.textContent = ""; sayEl.textContent = msg; };
    const unlockAudio = () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); } catch { audio = null; } };
    const beep = () => {
      if (!cfg.sound) return;
      try {
        unlockAudio(); if (!audio) return;
        const t0 = audio.currentTime + 0.02;
        [0, 0.28, 0.56].forEach(d => {
          const o = audio.createOscillator(), g = audio.createGain();
          o.type = "sine"; o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
          g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.18, t0 + d + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.22);
          o.start(t0 + d); o.stop(t0 + d + 0.25);
        });
      } catch { /* audio blocked: silent */ }
    };
    const notify = msg => { try { if (cfg.notify && "Notification" in window && Notification.permission === "granted") new Notification(t("pomo.label"), { body: msg, tag: "ymzz-pomo", silent: true }); } catch { /* unsupported (e.g. Android needs a service worker) */ } };
    const setTitle = () => {
      if (flash || flashMsg) return; // a completion message (flashing, or static for reduced motion) stays until the user interacts or the next phase starts
      const want = st.endAt ? pomoFmt(pomoLeft(st, Date.now())) + " · " + t("pomo." + st.mode) : t("meta.title");
      if (document.title !== want && (st.endAt || booted)) document.title = want;
    };
    const stopFlash = () => { if (!flash && !flashMsg) return; clearInterval(flash); flash = 0; flashMsg = ""; setTitle(); };
    const flashTitle = msg => { stopFlash(); flashMsg = msg; document.title = "⏰ " + msg; if (!reduce) { let n = 0; flash = setInterval(() => { document.title = n++ % 2 ? "⏰ " + msg : (st.endAt ? pomoFmt(pomoLeft(st, Date.now())) : t("meta.title")); if (n > 24) stopFlash(); }, 900); } };
    const render = () => {
      const n = Date.now(), g = pomoGuard(st, cfg, n); if (g !== st) { st = g; saveSt(); }
      const ms = pomoLeft(st, n, cfg), full = pomoDur(st, cfg); // the current phase's own length, not a setting changed mid-phase
      html.classList.toggle("pomo-active", pomoActive(st, cfg));
      timeEl.textContent = pomoFmt(ms);
      const off = 100 * (1 - ms / full);
      arc.setAttribute("stroke-dashoffset", off.toFixed(2)); arc.style.visibility = off >= 99.9 ? "hidden" : "visible";
      box.dataset.phase = st.mode; box.classList.toggle("is-break", st.mode !== "focus"); box.classList.toggle("is-running", !!st.endAt);
      put(modeEl, "pomo." + st.mode); put(go, st.endAt ? "pomo.pause" : (st.left < full ? "pomo.resume" : "pomo.start"));
      if (readEl) { const r = modeEl.textContent + " " + pomoFmt(ms); if (readEl.textContent !== r) readEl.textContent = r; } // the dial face is aria-hidden; expose phase + remaining time to screen readers (role=timer is not live, so it is read on demand)
      doneEl.textContent = String(st.done);
      const dots = st.cycle + "/" + cfg.every; if (dots !== lastDots) { lastDots = dots; dotsEl.innerHTML = Array.from({ length: cfg.every }, (_, i) => `<i${i < st.cycle ? ' class="on"' : ""}></i>`).join(""); }
      setTitle();
    };
    const schedule = () => {
      clearTimeout(tmo); tmo = 0;
      clearTimeout(dayTmo); dayTmo = 0;
      if (st.endAt) {
        if (!tick) tick = setInterval(step, 250);
        tmo = setTimeout(step, Math.max(0, st.endAt - Date.now()) + 30);
      } else {
        clearInterval(tick); tick = 0;
        dayTmo = setTimeout(step, pomoNextMidnight(Date.now())); // paused / idle: still roll "pomodoros today" at local midnight
      }
    };
    function step() {
      const n = Date.now(), r = pomoTick(pomoGuard(st, cfg, n), cfg, n);
      if (r.st !== st) { st = r.st; saveSt(); }
      if (r.events.length) {
        const last = r.events[r.events.length - 1], msg = t("pomo.done." + last.mode); announce(msg);
        if (n - last.at <= 90000) { beep(); notify(msg); flashTitle(msg); } // only alert for a phase that just ended, not for a long-past catch-up
      }
      render(); schedule();
    }
    const act = {
      toggle() { stopFlash(); unlockAudio(); const n = Date.now(); st = pomoGuard(st, cfg, n); if (st.endAt) { st = pomoPause(st, n); announce(t("pomo.pause")); } else { st = pomoStart(st, n); announce(t("pomo." + st.mode)); } saveSt(); render(); schedule(); },
      reset() { stopFlash(); st = pomoReset(st, cfg); announce(t("pomo.reset")); saveSt(); render(); schedule(); },
      skip() { stopFlash(); st = pomoSkip(st, cfg, Date.now()); announce(t("pomo." + st.mode)); saveSt(); render(); schedule(); }
    };
    const fillForm = () => { for (const k in IN) if (IN[k]) IN[k].value = cfg[k]; for (const k in CK) if (CK[k]) CK[k].checked = !!cfg[k]; };
    const commit = () => {
      const old = cfg; cfg = pomoCfg({ focus: IN.focus.value, short: IN.short.value, long: IN.long.value, every: IN.every.value, auto: CK.auto.checked, sound: CK.sound.checked, notify: CK.notify.checked });
      st = pomoApplyCfg(st, old, cfg); lastDots = ""; saveCfg(); saveSt(); fillForm(); render(); schedule();
    };
    const onNotifyToggle = async () => {
      note.textContent = "";
      if (CK.notify.checked) {
        let p = "denied"; try { p = "Notification" in window ? Notification.permission : "denied"; if (p === "default") p = await Notification.requestPermission(); } catch { p = "denied"; } // asked only from this click
        if (p !== "granted") { CK.notify.checked = false; note.textContent = t("pomo.notify.denied"); }
      }
      commit();
    };
    const boot = () => {
      if (booted) return; booted = true;
      st = pomoLoad(store.get("pomo", null), cfg, Date.now());
      arc = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      arc.setAttribute("class", "pomo-arc"); arc.setAttribute("r", "84"); arc.setAttribute("pathLength", "100"); arc.setAttribute("transform", "rotate(-90)");
      arc.setAttribute("stroke-dasharray", "100 100"); arc.setAttribute("stroke-dashoffset", "0");
      svg.insertBefore(arc, svg.querySelector(".hand"));
      fillForm();
      go.addEventListener("click", act.toggle); rst.addEventListener("click", act.reset); skp.addEventListener("click", act.skip);
      for (const k in IN) IN[k].addEventListener("change", commit);
      CK.auto.addEventListener("change", commit); CK.sound.addEventListener("change", () => { commit(); if (cfg.sound) unlockAudio(); }); CK.notify.addEventListener("change", onNotifyToggle);
      const resync = () => { if (!document.hidden) stopFlash(); step(); };
      const endStatic = () => { if (!flash && flashMsg) stopFlash(); }; document.addEventListener("pointerdown", endStatic, { passive: true }); document.addEventListener("keydown", endStatic); // reduced motion: a static completion title ends on the user's next interaction
      document.addEventListener("visibilitychange", resync); addEventListener("pageshow", resync); addEventListener("focus", () => { stopFlash(); step(); });
      step();
    };
    // focus mode: only the dial panel stays visible (CSS); other content keeps its layout, so scroll position survives
    const inFocus = () => html.classList.contains("focus-mode");
    const enterFocus = () => {
      if (inFocus()) return;
      prevFocus = document.activeElement; prevY = scrollY; boot();
      html.classList.add("focus-mode"); fm.setAttribute("aria-pressed", "true"); put(fmTx, "pomo.exit");
      try { history.replaceState(null, "", location.pathname + location.search + "#focus"); } catch {}
      render(); try { panel.focus({ preventScroll: true }); } catch {}
    };
    const exitFocus = () => {
      if (!inFocus()) return;
      html.classList.remove("focus-mode"); fm.setAttribute("aria-pressed", "false"); put(fmTx, "pomo.enter");
      try { history.replaceState(null, "", location.pathname + location.search); } catch {}
      scrollTo({ top: prevY, left: 0, behavior: "instant" });
      const pf = prevFocus; prevFocus = null;
      if (pf && pf !== document.body && document.contains(pf) && pf.focus) { try { pf.focus({ preventScroll: true }); } catch {} } else if (document.activeElement && document.activeElement !== document.body) { try { document.activeElement.blur(); } catch {} }
    };
    fm.addEventListener("click", () => inFocus() ? exitFocus() : enterFocus());
    document.addEventListener("keydown", e => {
      const a = pomoKey(e, { focusMode: inFocus(), inDial: booted && panel.contains(e.target) });
      if (!a) return;
      if (a === "focus") { e.preventDefault(); inFocus() ? exitFocus() : enterFocus(); }
      else if (a === "exit") { e.preventDefault(); exitFocus(); }
      else if (booted) { e.preventDefault(); act[a === "reset" ? "reset" : "toggle"](); }
    });
    addEventListener("hashchange", () => { if (location.hash === "#focus") enterFocus(); else if (inFocus()) exitFocus(); });
    window.__ymzzPomoRender = () => { if (booted) { lastDots = ""; render(); } if (fmTx) put(fmTx, inFocus() ? "pomo.exit" : "pomo.enter"); };
    // boot on phones, or on any width when a saved pomodoro is still in progress (e.g. phone rotated to landscape, or desktop reload mid-session)
    if (mq.matches || pomoActive(pomoLoad(store.get("pomo", null), cfg, Date.now()), cfg)) boot();
    const mqL = matchMedia("(pointer: coarse) and (max-height: 500px)"); // touch landscape (e.g. 844x390): controls are shown by CSS, so they must work
    if (mqL.matches) boot();
    mq.addEventListener ? mq.addEventListener("change", e => { if (e.matches) boot(); }) : mq.addListener(e => { if (e.matches) boot(); });
    mqL.addEventListener ? mqL.addEventListener("change", e => { if (e.matches) boot(); }) : mqL.addListener(e => { if (e.matches) boot(); });
    if (location.hash === "#focus") enterFocus();
  })();


  // preloader: brief, skippable, reduced-motion aware; content stays in DOM for crawlers / no-JS
  (() => {
    const pre = $("#pre"); if (!pre) return;
    const html = document.documentElement, seen = sessionStorage.getItem("ymzz:pre");
    const end = () => { if (html.classList.contains("ready")) return; html.classList.add("ready"); try { sessionStorage.setItem("ymzz:pre", "1"); } catch {} setTimeout(() => pre.remove(), 900); };
    if (reduce || seen || location.hash === "#focus" || new URLSearchParams(location.search).has("nopre")) { pre.remove(); html.classList.add("ready"); return; }
    html.classList.add("preloading");
    const n = $("#preN"), t0 = performance.now(), D = 1400;
    const tick = now => { const p = Math.min(1, (now - t0) / D), v = 1 - Math.pow(1 - p, 3); n.textContent = String(Math.round(v * 100)).padStart(2, "0"); pre.style.setProperty("--p", v.toFixed(3)); if (p < 1 && !html.classList.contains("ready")) requestAnimationFrame(tick); else end(); };
    requestAnimationFrame(tick);
    ["pointerdown", "keydown", "wheel", "touchstart"].forEach(ev => addEventListener(ev, end, { once: true, passive: true }));
    setTimeout(end, 2200);
  })();

  // pointer tilt + glow (fine pointers only)
  if (!reduce && matchMedia("(pointer:fine)").matches) {
    $$(".tilt").forEach(el => {
      el.addEventListener("pointermove", e => { const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.style.setProperty("--ry", ((x - .5) * 6).toFixed(2) + "deg"); el.style.setProperty("--rx", ((.5 - y) * 6).toFixed(2) + "deg"); el.style.setProperty("--mx", x * 100 + "%"); el.style.setProperty("--my", y * 100 + "%"); });
      el.addEventListener("pointerleave", () => { el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); });
    });
  }

  const apply = async () => {
    if (!Object.keys(en).length) en = await load("en");
    dict = lang === "en" ? en : await load(lang).catch(() => en);
    const h = document.documentElement; h.lang = dict._lang || lang; h.dir = dict._dir || "ltr";
    $$("[data-i18n]").forEach(el => { el.innerHTML = t(el.dataset.i18n); });
    $$("[data-i18n-placeholder]").forEach(el => { el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder)); });
    $$("[data-i18n-title]").forEach(el => { el.setAttribute("title", t(el.dataset.i18nTitle)); });
    document.title = t("meta.title"); $('meta[name=description]').content = t("meta.desc");
    $("#lang").value = lang; if ($("#palette")) { const o=$("#palette").options; if(o[0]) o[0].text=t("ui.cloud"); if(o[1]) o[1].text=t("ui.earth"); } renderDates();
    if (window.__ymzzHoldSync) window.__ymzzHoldSync(lang);
    renderMarquee(); renderTags(); $$("[data-i18n-aria]").forEach(el => el.setAttribute("aria-label", t(el.dataset.i18nAria)));
    $$("[data-spy-link]").forEach(a => {
      const sec = document.getElementById(a.getAttribute("data-spy-link"));
      const key = sec && sec.getAttribute("data-spy-i18n");
      const span = a.querySelector("span");
      if (span && key) span.textContent = t(key);
    });
    renderStatic(); renderSteps(); renderPanel(); setTheme(document.documentElement.dataset.theme); if (window.__ymzzTodoRender) window.__ymzzTodoRender(); if (window.__ymzzHoldRender) window.__ymzzHoldRender(); if (window.__ymzzPomoRender) window.__ymzzPomoRender(); dial.label();
  };
  $("#lang").onchange = e => { lang = e.target.value; store.set("lang", lang); apply(); };

  // theme (View Transitions when available)
  function setTheme(th) {
    document.documentElement.dataset.theme = th;
    $("#themeIc").setAttribute("href", `icons.svg#i-${th === "dark" ? "sun" : "moon"}`);
    $("#themeTx").textContent = th === "dark" ? t("ui.light") : t("ui.dark");
    const pal = document.documentElement.dataset.palette === "earth" ? "earth" : "cloud";
    // soft Morandi theme-color — never charcoal
    $('meta[name=theme-color]').content = th === "dark"
      ? (pal === "earth" ? "#2F2A22" : "#2A241D")
      : (pal === "earth" ? "#E8E3CC" : "#F8F6EF");
  }
  $("#theme").onclick = () => { const th = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; store.set("theme", th);
    if (document.startViewTransition && !reduce) document.startViewTransition(() => setTheme(th)); else setTheme(th); };

  // palette: cloud (雲箋) | earth (陶土) — dark maps to 暮靄 / 暮林
  function setPalette(pal) {
    document.documentElement.dataset.palette = pal === "earth" ? "earth" : "cloud";
    const sel = $("#palette"); if (sel) sel.value = document.documentElement.dataset.palette;
    const th = document.documentElement.dataset.theme || "light";
    const pal2 = document.documentElement.dataset.palette === "earth" ? "earth" : "cloud";
    $('meta[name=theme-color]').content = th === "dark" ? (pal2 === "earth" ? "#2F2A22" : "#2A241D") : (pal2 === "earth" ? "#E8E3CC" : "#F8F6EF");
  }
  const savedPal = store.get("palette", "cloud");
  setPalette(savedPal === "earth" ? "earth" : "cloud");
  $("#palette") && ($("#palette").onchange = e => { store.set("palette", e.target.value); setPalette(e.target.value); });

  // live data in mockups — all relative to the visitor's browser-local "today"
  const loc = () => dict._lang || lang;
  const day = off => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + off); return x; };
  const iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  const md = x => `${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  function renderDates() {
    const L = loc(), d = day(0), y = day(-1);
    $$(".today").forEach(e => e.textContent = iso(d)); $$(".yday").forEach(e => e.textContent = md(y));
    const fn = $(".fname"); if (fn) fn.textContent = `${md(y).replace("-", "")}_0700_utc.md`;
    const f = o => new Intl.DateTimeFormat(L, o);
    $$("#sheetRows .rd").forEach(e => { const x = day(+e.dataset.off); e.textContent = f({ month: "2-digit", day: "2-digit" }).format(x); e.parentElement.title = iso(x); });
    const dWk = $("#dWk"), dNum = $("#dNum"), dMo = $("#dMo"), week = $("#week");
    if (dWk) dWk.textContent = f({ weekday: "long" }).format(d);
    if (dNum) dNum.textContent = String(d.getDate());
    if (dMo) dMo.textContent = f({ year: "numeric", month: "long" }).format(d);
    if (week) {
      const wd = f({ weekday: "narrow" });
      week.innerHTML = Array.from({ length: 7 }, (_, i) => { const x = day(i - 6); return `<li class="${i === 6 ? "on" : "done"}"><span>${wd.format(x)}</span><b>${x.getDate()}</b></li>`; }).join("");
    }
  }
  // marquee (optional — section may be removed)
  function renderMarquee() {
    const mq = $("#mq"), track = $(".mq-track");
    if (!mq || !track) return;
    const items = [1, 2, 3, 4, 5, 6].map(i => `<li><span class="dot" aria-hidden="true"></span>${t("mq." + i)}</li>`).join("");
    mq.innerHTML = items; const clone = mq.cloneNode(true); clone.removeAttribute("id"); clone.setAttribute("aria-hidden", "true");
    track.querySelectorAll(".mq-list:not(#mq)").forEach(n => n.remove()); track.append(clone);
  }
  // signup
  const CFG = window.YMZZ_CONFIG || {}, TAGS = ["student", "trader", "developer", "creator", "other"];
  let picked = new Set();
  function renderTags() {
    $("#tagRow").innerHTML = TAGS.map(k => `<label class="tag"><input type="checkbox" value="${k}"${picked.has(k) ? " checked" : ""}><span>${t("tag." + k)}</span></label>`).join("");
  }
  $("#tagRow").addEventListener("change", e => { const c = e.target; if (c.checked) picked.add(c.value); else picked.delete(c.value); });
  $("#signup").addEventListener("submit", async e => {
    e.preventDefault(); const msg = $("#suMsg"), say = (k, ok) => { msg.textContent = t(k); msg.dataset.ok = ok ? "1" : "0"; };
    const email = $("#suEmail").value.trim(), custom = $("#suCustom").value.trim().slice(0, 32);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return say("join.bad", false);
    if (!$("#suOk").checked) return say("join.needok", false);
    if ($("#suHp").value) return; // bot
    const tags = [...picked, ...(custom ? [custom] : [])];
    if (!CFG.SIGNUP_ENDPOINT) {
      if (CFG.SIGNUP_MAILTO) { location.href = `mailto:${CFG.SIGNUP_MAILTO}?subject=${encodeURIComponent("ymzz-loop signup")}&body=${encodeURIComponent(`email: ${email}\ntags: ${tags.join(", ")}`)}`; return say("join.mailto", true); }
      return say("join.closed", false);
    }
    const btn = $("#signup button[type=submit]"); btn.disabled = true; say("join.sending", true);
    try {
      const r = await fetch(CFG.SIGNUP_ENDPOINT, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, tags, locale: loc(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "", consent: true }) });
      if (r.ok) { say("join.ok", true); $("#signup").reset(); picked.clear(); renderTags(); } else say(r.status === 429 ? "join.slow" : "join.err", false);
    } catch { say("join.err", false); } finally { btn.disabled = false; }
  });

  // reveal + count up
  const io = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; e.target.classList.add("in"); io.unobserve(e.target);
    $$(".count", e.target).forEach(c => { const to = +c.dataset.to, t0 = performance.now(), dur = reduce ? 0 : 900;
      const tick = n => { const p = dur ? Math.min(1, (n - t0) / dur) : 1; c.textContent = Math.round(to * (1 - Math.pow(1 - p, 4))); if (p < 1) requestAnimationFrame(tick); else c.textContent = String(to); };
      requestAnimationFrame(tick); });
  }), { threshold: .01, rootMargin: "12% 0px 25% 0px" });
  $$(".reveal, .tile, .lp, .fact, .fc").forEach((el, i) => { el.style.setProperty("--i", i % 6); io.observe(el); });
  const secIo = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("sec-in"); secIo.unobserve(e.target); } }), { threshold: 0.04, rootMargin: "8% 0px 20% 0px" });
  $$(".sec, .hero, .marquee, .foot").forEach(el => secIo.observe(el));

  // guided setup
  const SECRETS = ["NOTION_TOKEN", "GOOGLE_SERVICE_ACCOUNT_JSON", "SHEET_ID", "SMTP_USER", "SMTP_PASS", "MAIL_TO"];
  const EXTRA = {
    3: () => pre(`git clone https://github.com/<you>/ymzz-loop && cd ymzz-loop\nNOTION_TOKEN=<token> ./setup.sh "<Notion page URL>"\ngit add sync.config.json && git commit -m "setup ids" && git push`) + pre(`# Windows PowerShell\n$env:NOTION_TOKEN="<token>"; npm install; node scripts/setup-notion.mjs "<Notion page URL>"`),
    6: () => SECRETS.map(s => pre(s)).join(""),
    7: () => tzPanel(),
  };
  const N = 8; const ID = i => "t" + (i + 1);
  let done = new Set(store.get("done", [])), cur = Math.min(store.get("cur", 0), N - 1);
  function renderSteps() {
    $("#steps").innerHTML = Array.from({ length: N }, (_, i) => `<li class="${done.has(ID(i)) ? "done" : ""}"><button type="button" data-i="${i}" ${i === cur ? 'aria-current="step"' : ""}><span class="dot" aria-hidden="true">${done.has(ID(i)) ? icon("check") : `<bdi dir="ltr">${String(i + 1).padStart(2, "0")}</bdi>`}</span><span>${t(ID(i) + ".t")}${done.has(ID(i)) ? `<span class="vh"> ✓</span>` : ""}</span></button></li>`).join("");
    const p = Math.round(done.size / N * 100); $(".progress i").style.inlineSize = p + "%"; $("#pct").textContent = p + "%"; $(".progress").setAttribute("aria-valuenow", p);
  }
  function renderPanel() {
    const id = ID(cur), isDone = done.has(id);
    $("#panel").innerHTML = `<p class="note">${t("setup.step")} <bdi dir="ltr">${String(cur + 1).padStart(2, "0")} / ${String(N).padStart(2, "0")}</bdi></p><h3>${t(id + ".t")}</h3>${t(id + ".b")}${EXTRA[cur + 1] ? EXTRA[cur + 1]() : ""}
      <p class="trouble">${icon("alert-triangle")}<span><b>${t("setup.trouble")}:</b> ${t(id + ".x")}</span></p>
      <div class="acts"><button type="button" class="mark">${icon("check")}<span>${isDone ? t("setup.undo") : t("setup.done")}</span></button>${cur < N - 1 ? `<button type="button" class="next"><span>${t("setup.next")}</span>${icon("arrow-right", "flip")}</button>` : ""}</div>`;
    if (cur === 6) bindTz();
  }
  $("#steps").onclick = e => { const b = e.target.closest("button"); if (!b) return; cur = +b.dataset.i; store.set("cur", cur); renderSteps(); renderPanel(); $("#panel").focus({ preventScroll: true }); };
  $("#panel").onclick = e => {
    const c = e.target.closest(".copy");
    if (c) { navigator.clipboard?.writeText(c.parentElement.querySelector("code").textContent); c.querySelector("span").textContent = t("ui.copied"); return; }
    if (e.target.closest(".mark")) { const id = ID(cur); if (done.has(id)) done.delete(id); else { done.add(id); if (cur < N - 1) cur++; } }
    else if (e.target.closest(".next")) cur++; else return;
    store.set("done", [...done]); store.set("cur", cur); renderSteps(); renderPanel();
  };

  // time zone picker (default UTC 07:00)
  function tzPanel() {
    const zones = Intl.supportedValuesOf ? ["UTC", ...Intl.supportedValuesOf("timeZone").filter(z => z !== "UTC")] : ["UTC", "America/Los_Angeles", "America/New_York", "Europe/London", "Asia/Seoul", "Asia/Taipei", "Asia/Shanghai"];
    const tz = store.get("tz", "UTC"), tm = store.get("tm", "07:00");
    return `<div class="row"><label>${t("tz.zone")}<select id="tzSel" dir="ltr">${zones.map(z => `<option${z === tz ? " selected" : ""}>${z}</option>`).join("")}</select></label><label>${t("tz.time")}<input id="tmIn" type="time" value="${tm}" step="300" dir="ltr"></label><label><span aria-hidden="true">&nbsp;</span><button type="button" class="next chipbtn" id="tzMine">${icon("world")}<span>${t("tz.mine")}</span></button></label></div><div id="tzOut"></div>`;
  }
  function bindTz() {
    const out = () => {
      const tz = $("#tzSel").value, tm = $("#tmIn").value || "07:00"; store.set("tz", tz); store.set("tm", tm);
      const slug = tz.split("/").pop().toLowerCase().replace(/[^a-z0-9]+/g, "_");
      const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, month: "2-digit", day: "2-digit", timeZoneName: "longOffset" }).formatToParts(new Date()), g = k => f.find(p => p.type === k)?.value;
      const off = (g("timeZoneName") || "GMT").replace("GMT", "UTC").replace(/([+-])0?(\d+):00$/, "$1$2"), offL = off === "UTC" ? "UTC+0" : off;
      const m = off.match(/([+-])(\d+)(?::(\d+))?/), mins = m ? (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + +(m[3] || 0)) : 0;
      const [h, mi] = tm.split(":").map(Number), u = ((h * 60 + mi - mins) % 1440 + 1440) % 1440, uh = (Math.ceil((u - 5) / 60) + 24) % 24;
      $("#tzOut").innerHTML = `<p>${t("tz.vars")}</p>${pre(`YMZZ_TZ = ${tz}\nYMZZ_REMIND_TIME = ${tm}`)}<p>${t("tz.cfg")}</p>${pre(`"timezone": "${tz}",\n"remind_time": "${tm}"`)}
        <p class="note">${t("tz.offset")}: <bdi>${offL}</bdi> · ${t("tz.file")}: <bdi><code>notion/${new Date().getFullYear()}/${g("month")}${g("day")}_${tm.replace(":", "")}_${slug}.md</code></bdi> · ${t("tz.utc")}: <bdi>${String(uh).padStart(2, "0")}:05 UTC</bdi></p>`;
    };
    $("#tzSel").onchange = out; $("#tmIn").oninput = out;
    $("#tzMine").onclick = () => { $("#tzSel").value = Intl.DateTimeFormat().resolvedOptions().timeZone; out(); };
    out();
  }




  // holdings editor: 4 sliders · label + % + optional link · browser-only · egg on row 3
  (() => {
    const LS = "holds";
    const COOKIE = "ymzz_holds";
    const root = $("#holdEdit"), resetBtn = $("#holdReset");
    if (!root) return;
    const isAshare = (l = lang) => {
      const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } })();
      const utc8 = /^(Asia\/(Shanghai|Chongqing|Urumqi|Harbin|Kashgar)|Etc\/GMT-8)$/.test(tz)
        || (() => { try { return new Date().getTimezoneOffset() === -480; } catch { return false; } })();
      return l === "zh-CN" && utc8;
    };
    const eggLabel = (l = lang) => isAshare(l) ? "600519.SH" : "2330.TW";
    const defaults = (l = lang) => ([
      { id: "vt", label: "VT", pct: 46, url: "" },
      { id: "qqq", label: "QQQ", pct: 28, url: "" },
      { id: "egg", label: eggLabel(l), pct: 16, url: "", egg: true },
      { id: "cash", label: "Cash", pct: 10, url: "" },
    ]);
    const clamp = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
    const safeUrl = (u) => {
      const s = String(u || "").trim().slice(0, 300);
      if (!s) return "";
      try {
        const x = new URL(s, location.origin);
        if (x.protocol !== "http:" && x.protocol !== "https:") return "";
        return x.href;
      } catch { return ""; }
    };
    const readCookie = () => {
      const m = document.cookie.match(/(?:^|;\s*)ymzz_holds=([^;]*)/);
      if (!m) return null;
      try { return JSON.parse(decodeURIComponent(m[1])); } catch { return null; }
    };
    const writeCookie = (payload) => {
      document.cookie = COOKIE + "=" + encodeURIComponent(JSON.stringify(payload))
        + "; max-age=" + (60 * 60 * 24 * 365) + "; path=/; SameSite=Lax";
    };
    const normalize = (items, l = lang) => {
      const d = defaults(l);
      if (!Array.isArray(items) || items.length !== 4) return d;
      return d.map((def, i) => {
        const it = items[i] || {};
        const label = String(it.label ?? def.label).trim().slice(0, 24) || def.label;
        return {
          id: def.id,
          label,
          pct: clamp(it.pct ?? def.pct),
          url: safeUrl(it.url),
          egg: !!def.egg,
          customEgg: def.egg ? !!it.customEgg : false,
        };
      });
    };
    const load = () => {
      let payload = null;
      try { payload = store.get(LS, null); } catch { payload = null; }
      if (!payload) payload = readCookie();
      if (!payload || typeof payload !== "object") return { items: defaults(), touched: false };
      return { items: normalize(payload.items), touched: !!payload.touched };
    };
    const save = (state) => {
      const payload = { items: state.items.map(({ id, label, pct, url, egg, customEgg }) => ({ id, label, pct, url, egg, customEgg })), touched: true };
      store.set(LS, payload);
      writeCookie(payload);
    };
    let state = load();
    const syncEgg = (l = lang) => {
      const row = state.items.find(x => x.egg);
      if (!row) return;
      if (row.customEgg) return; // user overrode label
      row.label = eggLabel(l);
    };
    const mirrorSection = () => {
      // keep legacy #holdings static card in sync (read-only visual)
      const card = $(".hold-card .holds");
      if (!card) return;
      const rows = card.querySelectorAll(":scope > div");
      state.items.forEach((it, i) => {
        const row = rows[i]; if (!row) return;
        const b = row.querySelector("b"); const w = row.querySelector(".w"); const pct = row.querySelector("i");
        if (b) { b.textContent = it.label; if (it.egg) b.classList.add("js-hold-ticker"); }
        if (w) w.style.setProperty("--w", it.pct + "%");
        if (pct) pct.textContent = it.pct + "%";
      });
    };
    const mini = $("#holdMini");
    const tog = $("#holdEditTog");
    const noteEdit = $(".hold-note-edit", mini) || $(".hold-note-edit");
    let editing = false;
    const setMode = (on) => {
      editing = !!on;
      if (mini) mini.dataset.holdMode = editing ? "edit" : "view";
      if (tog) {
        tog.setAttribute("aria-expanded", editing ? "true" : "false");
        tog.textContent = t(editing ? "hold.done" : "hold.edit");
      }
      if (resetBtn) resetBtn.hidden = !editing;
      if (noteEdit) noteEdit.hidden = !editing;
      render();
    };
    const render = () => {
      syncEgg();
      if (!editing) {
        // calm read view — bars only (edit behind toggle)
        root.innerHTML = state.items.map((it, i) => {
          const go = it.url ? `<a class="hold-go" href="${esc(it.url)}" rel="noopener noreferrer" target="_blank" title="${esc(it.url)}" aria-label="${esc(it.label)}">↗</a>` : "";
          return `<li class="hold-row is-view" data-i="${i}">
            <b class="hold-name${it.egg ? " js-hold-ticker" : ""}">${esc(it.label)}</b>
            <div class="hold-bar" aria-hidden="true"><i style="--w:${it.pct}%"></i></div>
            <span class="hold-pct">${it.pct}%</span>
            ${go}
          </li>`;
        }).join("");
      } else {
        root.innerHTML = state.items.map((it, i) => {
          const linkOpen = it.url ? `<a class="hold-go" href="${esc(it.url)}" rel="noopener noreferrer" target="_blank" title="${esc(it.url)}">↗</a>` : "";
          return `<li class="hold-row is-edit" data-i="${i}">
            <input class="hold-label" type="text" maxlength="24" value="${esc(it.label)}" aria-label="${t("hold.label")} ${i + 1}" data-k="label">
            <label class="hold-range">
              <span class="vh">${t("hold.pct")}</span>
              <input type="range" min="0" max="100" step="1" value="${it.pct}" style="--hold-fill:${it.pct}%" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${it.pct}" aria-label="${t("hold.pct")} ${esc(it.label)}" data-k="pct">
            </label>
            <output class="hold-pct" for="">${it.pct}%</output>
            <div class="hold-link">
              <input class="hold-url" type="url" inputmode="url" maxlength="300" placeholder="${t("hold.linkPh")}" value="${esc(it.url)}" aria-label="${t("hold.link")} ${i + 1}" data-k="url">
              ${linkOpen}
            </div>
          </li>`;
        }).join("");
      }
      mirrorSection();
    };
    root.addEventListener("input", e => {
      const row = e.target.closest(".hold-row"); if (!row) return;
      const i = +row.dataset.i; const it = state.items[i]; if (!it) return;
      const k = e.target.getAttribute("data-k");
      if (k === "pct") {
        it.pct = clamp(e.target.value);
        e.target.setAttribute("aria-valuenow", String(it.pct));
        e.target.style.setProperty("--hold-fill", it.pct + "%");
        const out = row.querySelector(".hold-pct"); if (out) out.textContent = it.pct + "%";
      } else if (k === "label") {
        it.label = e.target.value.slice(0, 24);
        if (it.egg) it.customEgg = true;
      } else if (k === "url") {
        // don't sanitize on every keystroke; save will
        it.url = e.target.value.slice(0, 300);
      }
      save(state); mirrorSection();
    });
    root.addEventListener("change", e => {
      const row = e.target.closest(".hold-row"); if (!row) return;
      const i = +row.dataset.i; const it = state.items[i]; if (!it) return;
      if (e.target.getAttribute("data-k") === "url") {
        it.url = safeUrl(e.target.value);
        e.target.value = it.url;
        save(state); render();
      }
    });
    tog && tog.addEventListener("click", () => setMode(!editing));
    resetBtn && resetBtn.addEventListener("click", () => {
      state = { items: defaults(), touched: false };
      store.set(LS, null);
      document.cookie = COOKIE + "=; max-age=0; path=/; SameSite=Lax";
      // re-save clean defaults so egg sticks for current locale
      store.set(LS, { items: state.items, touched: false });
      writeCookie({ items: state.items, touched: false });
      render();
    });
    window.__ymzzHoldSync = (l) => { syncEgg(l); save(state); if (tog) tog.textContent = t(editing ? "hold.done" : "hold.edit"); render(); };
    window.__ymzzHoldRender = render;
    // expose for tests
    window.__ymzzHoldDefaults = defaults;
    window.__ymzzHoldIsAshare = isAshare;
    window.__ymzzHoldSetMode = setMode;
    setMode(false);
  })();

  // demo to-dos 03–08: unified with Notion preview rows; max 6; browser-only 60h TTL
  (() => {
    const TTL_MS = 60 * 60 * 1000 * 60; // 60 hours
    const MAX = 6;
    const SLOT0 = 3; // first user number → 03
    const LS_KEY = "todos";
    const COOKIE = "ymzz_todos";
    const list = $("#todoList"), form = $("#todoForm"), input = $("#todoInput"), limitMsg = $("#todoLimitMsg");
    if (!list || !form || !input) return;
    const now = () => Date.now();
    const uid = () => "t" + now().toString(36) + Math.random().toString(36).slice(2, 7);
    const pad = n => String(n).padStart(2, "0");
    const readCookie = () => {
      const m = document.cookie.match(/(?:^|;\s*)ymzz_todos=([^;]*)/);
      if (!m) return null;
      try { return JSON.parse(decodeURIComponent(m[1])); } catch { return null; }
    };
    const writeCookie = (payload) => {
      const maxAge = Math.max(0, Math.floor((payload.exp - now()) / 1000));
      document.cookie = COOKIE + "=" + encodeURIComponent(JSON.stringify(payload))
        + "; max-age=" + maxAge + "; path=/; SameSite=Lax";
    };
    const clearCookie = () => { document.cookie = COOKIE + "=; max-age=0; path=/; SameSite=Lax"; };
    const purgeItems = (items, t0 = now()) => (items || []).filter(it => it && typeof it.created === "number" && (t0 - it.created) < TTL_MS).slice(0, MAX);
    const load = () => {
      let payload = null;
      try { payload = store.get(LS_KEY, null); } catch { payload = null; }
      if (!payload) payload = readCookie();
      if (!payload || typeof payload !== "object") return { exp: now() + TTL_MS, items: [] };
      if (typeof payload.exp === "number" && now() >= payload.exp) {
        store.set(LS_KEY, null); clearCookie(); return { exp: now() + TTL_MS, items: [] };
      }
      return { exp: typeof payload.exp === "number" ? payload.exp : now() + TTL_MS, items: purgeItems(payload.items) };
    };
    const save = (payload) => {
      payload.items = purgeItems(payload.items);
      if (!payload.items.length) { store.set(LS_KEY, null); clearCookie(); return; }
      store.set(LS_KEY, payload);
      writeCookie(payload);
    };
    const showLimit = () => {
      if (!limitMsg) return;
      limitMsg.hidden = false;
      limitMsg.textContent = t("todo.limit");
      clearTimeout(showLimit._t);
      showLimit._t = setTimeout(() => { limitMsg.hidden = true; }, 5200);
    };
    let state = load();
    const userRows = () => [...list.querySelectorAll(".todo-user")];
    const render = () => {
      state.items = purgeItems(state.items);
      userRows().forEach(n => n.remove());
      const anchor = list.querySelector('[data-fixed="09"]');
      state.items.forEach((it, i) => {
        const n = SLOT0 + i; // 03..08
        const li = document.createElement("li");
        li.className = "todo-user" + (it.done ? " is-done" : "");
        li.dataset.id = it.id;
        li.innerHTML = `<span class="pn" aria-hidden="true">${pad(n)}</span>`
          + `<label class="todo-check"><input type="checkbox" ${it.done ? "checked" : ""}><span class="todo-text" data-edit="${it.id}" title="${t("todo.add")}">${esc(it.text)}</span></label>`
          + `<button type="button" class="todo-del" aria-label="${t("todo.clear")}" data-del="${it.id}">×</button>`;
        list.insertBefore(li, anchor);
      });
      // keep input enabled so a 7th attempt can show the limit copy
    };
    form.addEventListener("submit", e => {
      e.preventDefault();
      const text = input.value.trim().slice(0, 80);
      if (!text) return;
      state.items = purgeItems(state.items);
      if (state.items.length >= MAX) { showLimit(); input.value = ""; return; }
      state.items.push({ id: uid(), text, done: false, created: now() });
      if (!state.exp || state.exp < now()) state.exp = now() + TTL_MS;
      save(state); input.value = ""; if (limitMsg) limitMsg.hidden = true; render();
    });
    list.addEventListener("change", e => {
      const cb = e.target.closest("input[type=checkbox]"); if (!cb) return;
      const li = cb.closest("[data-id]"); if (!li) return;
      const it = state.items.find(x => x.id === li.dataset.id); if (!it) return;
      it.done = cb.checked; save(state); render();
    });
    list.addEventListener("click", e => {
      const btn = e.target.closest("[data-del]");
      if (btn) {
        state.items = state.items.filter(x => x.id !== btn.getAttribute("data-del"));
        save(state); if (limitMsg) limitMsg.hidden = true; render(); return;
      }
      const tx = e.target.closest("[data-edit]");
      if (!tx || tx.isContentEditable) return;
      const id = tx.getAttribute("data-edit");
      const it = state.items.find(x => x.id === id); if (!it) return;
      tx.contentEditable = "true"; tx.focus();
      const finish = () => {
        tx.contentEditable = "false";
        const next = tx.textContent.trim().slice(0, 80);
        if (next) it.text = next; else state.items = state.items.filter(x => x.id !== id);
        save(state); render();
        tx.removeEventListener("blur", finish);
        tx.removeEventListener("keydown", onKey);
      };
      const onKey = ev => { if (ev.key === "Enter") { ev.preventDefault(); tx.blur(); } if (ev.key === "Escape") { tx.textContent = it.text; tx.blur(); } };
      tx.addEventListener("blur", finish);
      tx.addEventListener("keydown", onKey);
    });
    window.__ymzzTodoRender = render;
    render();
    setInterval(() => { state = load(); render(); }, 600000);
  })();

  // donate: copy receive-only address (never wallet connect / sign / approve)
  const DONATE_ADDR = "0x9C4345b0a652D063a79321fe099C65a7Dc5a9C3A";
  (() => {
    const btn = $("#donateCopy"), msg = $("#donateMsg"), code = $("#donateAddr");
    if (!btn || !code) return;
    if (code.textContent.trim() !== DONATE_ADDR) code.textContent = DONATE_ADDR; // hard guarantee
    btn.addEventListener("click", async () => {
      try { await navigator.clipboard?.writeText(DONATE_ADDR); if (msg) { msg.textContent = t("donate.copied"); msg.dataset.ok = "1"; }
        const span = btn.querySelector("span"); if (span) { span.textContent = t("ui.copied"); setTimeout(() => { span.textContent = t("ui.copy"); }, 1600); }
      } catch { if (msg) { msg.textContent = t("donate.copyfail"); msg.dataset.ok = "0"; } }
    });
  })();


  // reading progress + nav capsule: hero-width → content-width only AFTER hero fully past
  (() => {
    const nav = $(".nav");
    const bar = $(".readbar");
    const hero = $(".hero");
    const root = document.documentElement;
    const spy = $("#secSpy");
    let ticking = false;
    /* Freeze hero-row width while scrolled so elastic delta (hero→content) is not
       eaten by mid-scroll reflow / circular --nav-hero-w ↔ hero width binding. */
    let frozenHeroW = 0;
    const measureHeroW = (fromResize) => {
      if (!hero) return;
      if (!fromResize && scrollY > 8 && frozenHeroW > 0) {
        root.style.setProperty("--nav-hero-w", frozenHeroW + "px");
        if (nav) nav.style.setProperty("--nav-hero-w", frozenHeroW + "px");
        return;
      }
      const w = Math.round(hero.getBoundingClientRect().width);
      if (w < 160) return;
      if (scrollY <= 8 || fromResize || frozenHeroW <= 0) frozenHeroW = w;
      root.style.setProperty("--nav-hero-w", frozenHeroW + "px");
      if (nav) nav.style.setProperty("--nav-hero-w", frozenHeroW + "px");
      // px content width for reliable calc() with --nav-p (avoid min() in multiply)
      const sample = document.querySelector(".intro") || document.querySelector(".hold-card") || document.querySelector(".panel");
      let cw;
      if (sample) cw = Math.round(sample.getBoundingClientRect().width);
      else cw = Math.round(Math.min(72 * 16, innerWidth - 80));
      if (cw > 200) {
        root.style.setProperty("--content-w-px", cw + "px");
        if (nav) nav.style.setProperty("--content-w-px", cw + "px");
      }
    };
    const apply = () => {
      ticking = false;
      measureHeroW(false);
      const max = Math.max(1, root.scrollHeight - innerHeight);
      const p = Math.min(1, Math.max(0, scrollY / max));
      const v = p.toFixed(4);
      root.style.setProperty("--read-p", v);
      if (bar) {
        bar.style.setProperty("--read-p", v);
        bar.setAttribute("aria-valuenow", String(Math.round(p * 100)));
      }
      // bottom spy: glass depth from scroll (no numeric %). Active section via IO below.
      if (spy) {
        const g = (0.42 + p * 0.48).toFixed(3); // more frosted as you go deeper
        spy.style.setProperty("--spy-glass", g);
      }
      if (nav && hero) {
        const hb = hero.getBoundingClientRect().bottom;
        // shrink only after entire first screen has scrolled past (hero bottom ≤ 0)
        let np;
        if (reduce) np = 1;
        else if (hb > 0) np = 0;
        else np = Math.min(1, Math.max(0, (-hb) / 96)); // ease over ~96px after past
        const nv = np.toFixed(4);
        root.style.setProperty("--nav-p", nv);
        nav.style.setProperty("--nav-p", nv);
        const scrolled = np > 0.02;
        nav.classList.toggle("is-scrolled", scrolled);
        root.classList.toggle("nav-scrolled", scrolled);
      }
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(apply); } };
    const onResize = () => {
      frozenHeroW = 0;
      measureHeroW(true);
      onScroll();
    };
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onResize, { passive: true });
    apply();
  })();


  // section strip = whole-page progress preview via glass on items (no numeric %)
  (() => {
    const list = $("#spyList"), spy = $("#secSpy");
    if (!list || !spy) return;
    const secs = $$("[data-spy]");
    if (!secs.length) { spy.hidden = true; return; }
    const n = secs.length;
    list.innerHTML = secs.map((s, i) => {
      const id = s.id || ("spy-" + i);
      const key = s.getAttribute("data-spy-i18n");
      const label = (key && t(key)) || s.getAttribute("data-spy") || id;
      return `<li><a href="#${id}" data-spy-link="${id}" data-spy-i="${i}" style="--spy-i:${i};--spy-fill:0"><i aria-hidden="true"></i><span>${label}</span></a></li>`;
    }).join("");
    const links = $$("[data-spy-link]", list);
    /* Glass fill advances through items as page progress (items themselves = progress preview) */
    const paintGlassProgress = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
      const p = Math.min(1, Math.max(0, scrollY / max));
      links.forEach((a, i) => {
        // 0 before section, 0→1 while crossing, 1 after — frost travels Hero→Donate
        const fill = Math.min(1, Math.max(0, p * n - i));
        a.style.setProperty("--spy-fill", fill.toFixed(3));
      });
      spy.style.setProperty("--spy-glass", (0.42 + p * 0.48).toFixed(3));
      spy.style.setProperty("--read-p", p.toFixed(4));
    };
    const setActive = (id) => {
      let idx = 0;
      links.forEach((a, i) => {
        const on = a.getAttribute("data-spy-link") === id;
        a.classList.toggle("is-on", on);
        if (on) { a.setAttribute("aria-current", "true"); idx = i; } else a.removeAttribute("aria-current");
      });
      if (spy) {
        const t = links.length > 1 ? idx / (links.length - 1) : 0;
        spy.style.setProperty("--spy-sec", t.toFixed(3));
        spy.dataset.active = id;
      }
      paintGlassProgress();
    };
    if ("IntersectionObserver" in window) {
      const ratios = new Map();
      const io = new IntersectionObserver((entries) => {
        entries.forEach(e => ratios.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0));
        let best = null, bestR = 0;
        ratios.forEach((r, id) => { if (r > bestR) { bestR = r; best = id; } });
        if (best) setActive(best);
      }, { rootMargin: "-28% 0px -45% 0px", threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] });
      secs.forEach(s => io.observe(s));
    } else {
      setActive(secs[0].id);
    }
    // glass progress on items tracks whole-page scroll (items = progress preview)
    let spyTick = false;
    const onSpyScroll = () => {
      if (spyTick) return;
      spyTick = true;
      requestAnimationFrame(() => { spyTick = false; paintGlassProgress(); });
    };
    addEventListener("scroll", onSpyScroll, { passive: true });
    addEventListener("resize", onSpyScroll, { passive: true });
    // initial
    setActive(secs[0].id);
    paintGlassProgress();
  })();

  // mobile nav drawer
  (() => {
    const tog = $("#navToggle"), links = $("#navLinks"), header = $(".nav");
    if (!tog || !links) return;
    const close = () => { header.classList.remove("nav-open"); tog.setAttribute("aria-expanded", "false"); };
    const open = () => { header.classList.add("nav-open"); tog.setAttribute("aria-expanded", "true"); };
    tog.addEventListener("click", () => tog.getAttribute("aria-expanded") === "true" ? close() : open());
    links.querySelectorAll("a").forEach(a => a.addEventListener("click", close));
    addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  })();


  // foldable cards (chevron); secondary tiles start collapsed on phone
  (() => {
    const mq = matchMedia("(max-width: 48rem)");
    const label = (open) => open ? t("fold.less") : t("fold.more");
    const setOpen = (root, open) => {
      root.classList.toggle("is-open", open);
      const btn = root.querySelector(".fold-tog");
      if (btn) {
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        const tx = btn.querySelector(".fold-tx"); if (tx) tx.textContent = label(open);
      }
    };
    const init = () => {
      $$(".foldable").forEach(root => {
        const preferCollapse = root.dataset.foldMobile === "collapse" && mq.matches;
        setOpen(root, preferCollapse ? false : true);
      });
    };
    document.addEventListener("click", e => {
      const btn = e.target.closest(".fold-tog"); if (!btn) return;
      const root = btn.closest(".foldable"); if (!root) return;
      setOpen(root, !root.classList.contains("is-open"));
    });
    mq.addEventListener?.("change", init);
    init();
    window.__ymzzFoldRefresh = () => $$(".foldable").forEach(root => setOpen(root, root.classList.contains("is-open")));
  })();

    setTheme(store.get("theme", matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  apply();
})();
