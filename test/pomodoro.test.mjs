// Pomodoro on the hero dial: timing, long-break cycle, daily reset, keyboard guards, i18n parity, desktop-unchanged CSS.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const js = readFileSync(join(root, "site/app.js"), "utf8");
const css = readFileSync(join(root, "site/style.css"), "utf8");
const html = readFileSync(join(root, "site/index.html"), "utf8");
const core = js.slice(js.indexOf("// <pomo-core>"), js.indexOf("// </pomo-core>"));
const P = new Function(core + "; return { pomoCfg, pomoMs, pomoDay, pomoNew, pomoLoad, pomoLeft, pomoTick, pomoStart, pomoPause, pomoReset, pomoSkip, pomoApplyCfg, pomoFmt, pomoKey, pomoTyping, pomoGuard, pomoActive, pomoDur, pomoNextMidnight };")();
const cfg = P.pomoCfg({});
const T0 = new Date(2026, 11, 9, 10, 0, 0).getTime(); // local time, so the daily-reset tests are zone independent
const MIN = 60000;

describe("pomodoro timing (timestamp based)", () => {
  it("defaults are 25 / 5 / 15, long break after 4", () => {
    assert.deepEqual([cfg.focus, cfg.short, cfg.long, cfg.every, cfg.auto, cfg.sound, cfg.notify], [25, 5, 15, 4, false, true, false]);
  });
  it("clamps and sanitises settings (out-of-range high → max; 0 / invalid → that field's default)", () => {
    const c = P.pomoCfg({ focus: 9999, short: 0, long: "x", every: 1, auto: 1, sound: false });
    assert.deepEqual([c.focus, c.short, c.long, c.every, c.auto, c.sound], [180, 5, 15, 2, true, false]);
  });
  it("remaining time derives from endAt, not from tick counting (hidden tab / locked phone)", () => {
    let st = P.pomoStart(P.pomoNew(cfg, T0), T0);
    assert.equal(P.pomoLeft(st, T0 + 7 * MIN + 5000), 25 * MIN - 7 * MIN - 5000);
    assert.equal(P.pomoFmt(P.pomoLeft(st, T0 + 7 * MIN + 5000)), "17:55");
  });
  it("pause freezes, resume continues from the frozen value", () => {
    let st = P.pomoStart(P.pomoNew(cfg, T0), T0);
    st = P.pomoPause(st, T0 + 10 * MIN);
    assert.equal(st.endAt, 0); assert.equal(P.pomoLeft(st, T0 + 99 * MIN), 15 * MIN);
    st = P.pomoStart(st, T0 + 20 * MIN); assert.equal(P.pomoLeft(st, T0 + 21 * MIN), 14 * MIN);
  });
  it("reset restores the full length of the current phase and stops", () => {
    let st = P.pomoPause(P.pomoStart(P.pomoNew(cfg, T0), T0), T0 + 3 * MIN);
    st = P.pomoReset(st, cfg); assert.equal(st.left, 25 * MIN); assert.equal(st.endAt, 0);
  });
  it("formats mm:ss rounding up so 00:00 only shows at the end", () => {
    assert.equal(P.pomoFmt(1), "00:01"); assert.equal(P.pomoFmt(0), "00:00"); assert.equal(P.pomoFmt(25 * MIN), "25:00"); assert.equal(P.pomoFmt(180 * MIN), "180:00");
  });
});

describe("phase cycle", () => {
  const run = (c, n) => {
    let st = P.pomoNew(c, T0), now = T0; const seq = [];
    for (let i = 0; i < n; i++) { st = P.pomoStart(st, now); now = st.endAt; const r = P.pomoTick(st, c, now); st = r.st; seq.push(r.events[0].mode + ">" + st.mode); }
    return { seq, st };
  };
  it("long break after every 4th focus (default), short breaks otherwise", () => {
    const { seq, st } = run(cfg, 8);
    assert.deepEqual(seq, ["focus>short", "short>focus", "focus>short", "short>focus", "focus>short", "short>focus", "focus>long", "long>focus"]);
    assert.equal(st.done, 4); assert.equal(st.cycle, 0);
  });
  it("long-break interval is configurable", () => {
    const { seq } = run(P.pomoCfg({ every: 2 }), 4);
    assert.deepEqual(seq, ["focus>short", "short>focus", "focus>long", "long>focus"]);
  });
  it("no auto-start: next phase waits, paused, at its full length", () => {
    const st0 = P.pomoStart(P.pomoNew(cfg, T0), T0), r = P.pomoTick(st0, cfg, T0 + 25 * MIN);
    assert.equal(r.st.mode, "short"); assert.equal(r.st.endAt, 0); assert.equal(r.st.left, 5 * MIN); assert.equal(r.st.done, 1);
  });
  it("auto-start: next phase begins exactly at the boundary, even when noticed late", () => {
    const c = P.pomoCfg({ auto: true }), st0 = P.pomoStart(P.pomoNew(c, T0), T0);
    const r = P.pomoTick(st0, c, T0 + 25 * MIN + 40000);
    assert.equal(r.st.mode, "short"); assert.equal(r.st.endAt, T0 + 30 * MIN); assert.equal(P.pomoLeft(r.st, T0 + 25 * MIN + 40000), 5 * MIN - 40000);
  });
  it("catch-up after a long sleep walks every missed boundary (auto-start)", () => {
    const c = P.pomoCfg({ auto: true }), st0 = P.pomoStart(P.pomoNew(c, T0), T0);
    const r = P.pomoTick(st0, c, T0 + 25 * MIN + 5 * MIN + 25 * MIN + 2 * MIN); // focus, short, focus done, 2 min into the next break
    assert.deepEqual(r.events.map(e => e.mode), ["focus", "short", "focus"]);
    assert.equal(r.st.done, 2); assert.equal(r.st.mode, "short"); assert.equal(P.pomoLeft(r.st, T0 + 57 * MIN), 3 * MIN);
  });
  it("skip moves on without counting a session; skipping a long break clears the cycle", () => {
    let st = P.pomoStart(P.pomoNew(cfg, T0), T0); st = P.pomoSkip(st, cfg, T0 + MIN);
    assert.equal(st.mode, "short"); assert.equal(st.done, 0); assert.equal(st.endAt, T0 + MIN + 5 * MIN);
    const l = P.pomoSkip({ ...P.pomoNew(cfg, T0), mode: "long", cycle: 4 }, cfg, T0); assert.equal(l.mode, "focus"); assert.equal(l.cycle, 0);
  });
  it("changing settings: idle timer follows the new length, a running phase keeps its own", () => {
    const n = P.pomoCfg({ focus: 40 });
    assert.equal(P.pomoApplyCfg(P.pomoNew(cfg, T0), cfg, n).left, 40 * MIN);
    const running = P.pomoStart(P.pomoNew(cfg, T0), T0); assert.equal(P.pomoApplyCfg(running, cfg, n), running);
    const part = P.pomoPause(running, T0 + 5 * MIN); assert.equal(P.pomoApplyCfg(part, cfg, n).left, 20 * MIN);
  });
});

describe("today's completed pomodoros reset daily", () => {
  it("count increments only for finished focus sessions", () => {
    let st = P.pomoStart(P.pomoNew(cfg, T0), T0); st = P.pomoTick(st, cfg, T0 + 25 * MIN).st;
    assert.equal(st.done, 1); st = P.pomoTick(P.pomoStart(st, T0 + 26 * MIN), cfg, T0 + 31 * MIN).st; assert.equal(st.done, 1);
  });
  it("a stored state from yesterday loads with done = 0", () => {
    const y = new Date(2026, 11, 8, 23, 0, 0).getTime(), st = P.pomoLoad({ mode: "focus", left: 60000, endAt: 0, cycle: 2, day: P.pomoDay(new Date(y)), done: 5 }, cfg, T0);
    assert.equal(st.done, 0); assert.equal(st.day, P.pomoDay(new Date(T0))); assert.equal(st.cycle, 2);
  });
  it("a focus session that ends after midnight counts for the new day", () => {
    const start = new Date(2026, 11, 8, 23, 50, 0).getTime(); let st = P.pomoLoad({ mode: "focus", left: 25 * MIN, endAt: 0, cycle: 0, day: P.pomoDay(new Date(start)), done: 3 }, cfg, start);
    st = P.pomoStart(st, start); const r = P.pomoTick(st, cfg, start + 26 * MIN);
    assert.equal(r.st.day, "2026-12-09"); assert.equal(r.st.done, 1);
  });
  it("garbage in localStorage falls back to safe defaults", () => {
    for (const bad of [null, "x", 5, { mode: "weird", left: "a", endAt: -1, cycle: 99, done: -4 }]) {
      const st = P.pomoLoad(bad, cfg, T0); assert.equal(st.mode, "focus"); assert.equal(st.endAt, 0); assert.ok(st.left > 0 && st.done >= 0);
    }
  });
});

describe("keyboard guards (P / Space / R / Esc)", () => {
  const ev = (key, o = {}) => ({ key, target: { tagName: "BODY" }, ...o });
  const off = { focusMode: false, inDial: false }, on = { focusMode: true, inDial: false };
  it("P toggles focus mode from anywhere, Esc only exits while in focus mode", () => {
    assert.equal(P.pomoKey(ev("p"), off), "focus"); assert.equal(P.pomoKey(ev("P"), on), "focus");
    assert.equal(P.pomoKey(ev("Escape"), on), "exit"); assert.equal(P.pomoKey(ev("Escape"), off), null);
  });
  it("ignored while typing: input, textarea, select, contenteditable, textbox role", () => {
    for (const target of [{ tagName: "INPUT" }, { tagName: "TEXTAREA" }, { tagName: "SELECT" }, { tagName: "DIV", isContentEditable: true },
      { tagName: "SPAN", getAttribute: k => (k === "contenteditable" ? "plaintext-only" : null) }, { tagName: "DIV", getAttribute: k => (k === "role" ? "textbox" : null) }]) {
      for (const key of ["p", " ", "r", "Escape"]) assert.equal(P.pomoKey(ev(key, { target }), on), null, `${target.tagName} ${key}`);
    }
  });
  it("ignored with Ctrl / Cmd / Alt", () => {
    for (const m of ["ctrlKey", "metaKey", "altKey"]) for (const key of ["p", " ", "r", "Escape"]) assert.equal(P.pomoKey(ev(key, { [m]: true }), on), null, m + key);
  });
  it("ignored during IME composition (isComposing / keyCode 229)", () => {
    assert.equal(P.pomoKey(ev("p", { isComposing: true }), on), null); assert.equal(P.pomoKey(ev("Process", { keyCode: 229 }), on), null); assert.equal(P.pomoKey(ev("p", { keyCode: 229 }), off), null);
  });
  it("Space and R never act outside focus mode unless the dial panel has focus (no scroll hijack)", () => {
    assert.equal(P.pomoKey(ev(" "), off), null); assert.equal(P.pomoKey(ev("r"), off), null);
    assert.equal(P.pomoKey(ev(" "), { focusMode: false, inDial: true }), "toggle"); assert.equal(P.pomoKey(ev("r"), { focusMode: false, inDial: true }), "reset");
    assert.equal(P.pomoKey(ev(" "), on), "toggle"); assert.equal(P.pomoKey(ev("R"), on), "reset");
  });
  it("Space on a button/link/summary keeps its native behaviour (no double toggle)", () => {
    for (const tagName of ["BUTTON", "A", "SUMMARY"]) assert.equal(P.pomoKey(ev(" ", { target: { tagName } }), on), null);
  });
  it("non-Latin layouts: physical KeyP still works; auto-repeat and already-handled events are ignored", () => {
    assert.equal(P.pomoKey(ev("ㅔ", { code: "KeyP" }), off), "focus");
    assert.equal(P.pomoKey(ev("p", { repeat: true }), off), null); assert.equal(P.pomoKey(ev("p", { defaultPrevented: true }), off), null);
  });
});

describe("wiring: markup, CSS gates, i18n, FAQ", () => {
  const dir = join(root, "site/i18n"), files = readdirSync(dir).filter(f => f.endsWith(".json"));
  const keys = ["pomo.focus", "pomo.short", "pomo.long", "pomo.start", "pomo.pause", "pomo.resume", "pomo.reset", "pomo.skip", "pomo.done.focus", "pomo.done.short", "pomo.done.long", "pomo.label",
    "pomo.today", "pomo.settings", "pomo.set.focus", "pomo.set.short", "pomo.set.long", "pomo.set.every", "pomo.set.auto", "pomo.set.sound", "pomo.set.notify", "pomo.notify.denied", "pomo.enter", "pomo.exit", "pomo.hint", "q10", "a10"];
  it("all 5 locales carry every pomodoro key plus the new FAQ item", () => {
    assert.equal(files.length, 5);
    for (const f of files) { const j = JSON.parse(readFileSync(join(dir, f), "utf8")); for (const k of keys) assert.ok(typeof j[k] === "string" && j[k].length > 1, `${f} ${k}`); }
  });
  it("faq renders 10 entries and JSON-LD FAQPage has the matching item", () => {
    assert.match(js, /\[1, 2, 3, 4, 5, 6, 7, 8, 9, 10\]\.map\(i => `<details>/);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    const faq = ld["@graph"].find(x => x["@type"] === "FAQPage"); assert.equal(faq.mainEntity.length, 10);
    assert.match(faq.mainEntity[9].acceptedAnswer.text, /pomodoro/i); assert.match(faq.mainEntity[9].acceptedAnswer.text, /\bP\b/);
  });
  it("every pomodoro element is display:none by default; mobile/focus rules are the only way to show them (desktop unchanged)", () => {
    assert.match(css, /\.pomo-ui,\.pomo-time,\.pomo-mode\{display:none\}/);
    assert.match(css, /\.pomo-fm\{[^}]*opacity:0/);
    const mobile = css.slice(css.indexOf("@media (max-width:48rem){\n  .js .hero.hero-urgency > .dialp{order:0"));
    assert.ok(mobile.includes(".js .dialp .pomo-ui{display:flex"));
    assert.match(css, /\.js\.focus-mode body > \*\{visibility:hidden\}/);
  });
  it("desktop normal mode never boots the timer or writes storage; #focus skips the preloader", () => {
    assert.match(js, /if \(mq\.matches \|\| pomoActive\(pomoLoad\(store\.get\("pomo", null\), cfg, Date\.now\(\)\), cfg\)\) boot\(\);/); assert.match(js, /location\.hash === "#focus"\) enterFocus\(\)/);
    assert.match(js, /seen \|\| location\.hash === "#focus"/);
  });
  it("respects reduced motion (no alternating title flash, no transitions) and never touches the network", () => {
    assert.match(core + js.slice(js.indexOf("// </pomo-core>")), /if \(!reduce\) \{ let n = 0; flash = setInterval/);
    const block = js.slice(js.indexOf("// <pomo-core>"), js.indexOf("window.__ymzzPomoRender"));
    assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(block));
    assert.ok(!/\.pomo[^{]*\{[^}]*transition/.test(css));
  });
  it("notification permission is requested only from the settings checkbox click", () => {
    assert.equal((js.match(/requestPermission\(\)/g) || []).length, 1);
    assert.match(js, /CK\.notify\.addEventListener\("change", onNotifyToggle\)/);
  });
  it("dial markup: live region for phase changes, labelled controls, FAQ, no secrets", () => {
    assert.match(html, /id="pomoSay" role="status" aria-live="polite"/); assert.match(html, /<details class="pomo-set"/);
    for (const id of ["pomoGo", "pomoSkip", "pomoReset", "pomoFm"]) assert.match(html, new RegExp(`id="${id}"`));
    assert.ok(!/AKIA|ghp_|secret/i.test(core));
  });
});

describe("QA fix 1: system clock moves backwards", () => {
  it("remaining never exceeds the phase length (display clamp)", () => {
    const st = P.pomoStart(P.pomoNew(cfg, T0), T0); // ends T0 + 25 min
    assert.equal(P.pomoFmt(P.pomoLeft(st, T0 - 60 * MIN, cfg)), "25:00"); // clock jumped back 1 h → would have shown 85:00
    assert.equal(P.pomoLeft(st, T0 + 99 * MIN, cfg), 0);
  });
  it("a running endAt further away than the phase length is pulled back to now + phase length", () => {
    const st = P.pomoStart(P.pomoNew(cfg, T0), T0), back = T0 - 60 * MIN, g = P.pomoGuard(st, cfg, back);
    assert.equal(g.endAt, back + 25 * MIN); assert.equal(P.pomoLeft(g, back, cfg), 25 * MIN);
    const brk = P.pomoGuard({ ...st, mode: "short", dur: 5 * MIN, endAt: T0 + 60 * MIN }, cfg, T0); // a break phase carries its own 5-min length assert.equal(brk.endAt, T0 + 5 * MIN);
  });
  it("normal running state, paused state and stored state are untouched / corrected on load", () => {
    const st = P.pomoStart(P.pomoNew(cfg, T0), T0); assert.equal(P.pomoGuard(st, cfg, T0 + MIN), st);
    const paused = { ...st, endAt: 0, left: 3 * MIN }; assert.equal(P.pomoGuard(paused, cfg, T0 - 99 * MIN), paused);
    const loaded = P.pomoLoad({ mode: "focus", left: 25 * MIN, endAt: T0 + 25 * MIN, cycle: 0, day: P.pomoDay(new Date(T0)), done: 0 }, cfg, T0 - 60 * MIN);
    assert.equal(loaded.endAt, T0 - 60 * MIN + 25 * MIN);
  });
});

describe("QA fix 2: empty / invalid settings revert to that field's default", () => {
  it("empty string, blank, null, undefined, NaN text, 0 and negatives → default of that field", () => {
    for (const bad of ["", "   ", null, undefined, "abc", 0, -3, "0"]) {
      const c = P.pomoCfg({ focus: bad, short: bad, long: bad, every: bad });
      assert.deepEqual([c.focus, c.short, c.long, c.every], [25, 5, 15, 4], JSON.stringify(bad));
    }
  });
  it("keeps sane min/max and accepts valid values", () => {
    const c = P.pomoCfg({ focus: 30, short: 999, long: 1, every: 1 });
    assert.deepEqual([c.focus, c.short, c.long, c.every], [30, 60, 1, 2]);
    assert.equal(P.pomoCfg({ focus: "45" }).focus, 45);
  });
  it("the settings inputs are written back from the sanitised config", () => {
    assert.match(js, /saveCfg\(\); saveSt\(\); fillForm\(\); render\(\); schedule\(\);/);
  });
});

describe("QA fix 3: controls stay visible/usable whenever a pomodoro is active, on any width", () => {
  it("active = running, paused mid-phase, or a queued break; idle untouched focus is not active", () => {
    const idle = P.pomoNew(cfg, T0);
    assert.equal(P.pomoActive(idle, cfg), false);
    assert.equal(P.pomoActive(P.pomoStart(idle, T0), cfg), true);
    assert.equal(P.pomoActive({ ...idle, left: 10 * MIN }, cfg), true);
    assert.equal(P.pomoActive({ ...idle, mode: "short", left: 5 * MIN }, cfg), true);
    assert.equal(P.pomoActive({ ...idle, mode: "long", left: 15 * MIN }, cfg), true);
    assert.equal(P.pomoActive(null, cfg), false);
  });
  it("CSS shows the controls for html.pomo-active and for (pointer: coarse) + (max-height: 500px)", () => {
    assert.match(css, /\.js\.pomo-active \.dialp \.pomo-ui\{display:flex/);
    assert.match(css, /@media \(pointer:coarse\) and \(max-height:500px\)\{[\s\S]*?\.js \.dialp \.pomo-ui\{display:flex/);
    assert.match(css, /\.js\.focus-mode \.dialp \.pomo-ui\{[^}]*display:flex/);
  });
  it("html gets pomo-active from the state on every render; wide screens boot when a saved pomodoro is in progress", () => {
    assert.match(js, /html\.classList\.toggle\("pomo-active", pomoActive\(st, cfg\)\)/);
    assert.match(js, /mq\.matches \|\| pomoActive\(/);
  });
});

describe("review fix 1: settings changed mid-phase keep the running phase's own length", () => {
  it("lowering focus below the remaining time does not shorten a running session (guard uses the stored phase length)", () => {
    const st = P.pomoStart(P.pomoNew(cfg, T0), T0), now = T0 + 5 * MIN; // 20 min left of a 25-min focus
    const c10 = P.pomoCfg({ focus: 10 }), kept = P.pomoApplyCfg(st, cfg, c10);
    assert.equal(kept, st);
    assert.equal(P.pomoGuard(kept, c10, now), kept);
    assert.equal(P.pomoLeft(kept, now, c10), 20 * MIN);
    assert.equal(P.pomoDur(kept, c10), 25 * MIN);
  });
  it("paused mid-phase: paused remaining survives a lower setting, also across reload", () => {
    const paused = P.pomoPause(P.pomoStart(P.pomoNew(cfg, T0), T0), T0 + 5 * MIN), c10 = P.pomoCfg({ focus: 10 });
    assert.equal(P.pomoApplyCfg(paused, cfg, c10), paused);
    const reloaded = P.pomoLoad(JSON.parse(JSON.stringify(paused)), c10, T0 + 6 * MIN);
    assert.equal(reloaded.left, 20 * MIN); assert.equal(P.pomoDur(reloaded, c10), 25 * MIN);
  });
  it("the clock-backwards guard still clamps to the phase's own length", () => {
    const st = P.pomoStart(P.pomoNew(cfg, T0), T0), back = T0 - 60 * MIN, c10 = P.pomoCfg({ focus: 10 });
    assert.equal(P.pomoGuard(st, c10, back).endAt, back + 25 * MIN);
  });
  it("next phase / reset / skip / idle settings change stamp the new length", () => {
    const c10 = P.pomoCfg({ focus: 10 });
    const r = P.pomoTick(P.pomoStart(P.pomoNew(cfg, T0), T0), cfg, T0 + 25 * MIN).st; assert.equal(r.dur, 5 * MIN);
    assert.equal(P.pomoReset({ ...P.pomoNew(cfg, T0), left: 3 * MIN }, c10).dur, 10 * MIN);
    assert.equal(P.pomoSkip(P.pomoNew(cfg, T0), cfg, T0).dur, 5 * MIN);
    const idle = P.pomoApplyCfg(P.pomoNew(cfg, T0), cfg, c10); assert.equal(idle.left, 10 * MIN); assert.equal(idle.dur, 10 * MIN);
  });
  it("states saved before dur existed get the current config length stamped on load", () => {
    const old = P.pomoLoad({ mode: "focus", left: 25 * MIN, endAt: T0 + 25 * MIN, cycle: 0, day: P.pomoDay(new Date(T0)), done: 0 }, cfg, T0);
    assert.equal(old.dur, 25 * MIN); assert.equal(P.pomoDur(old, cfg), 25 * MIN);
  });
});

describe("review fix 2: daily count rolls over while paused / idle", () => {
  it("delay to the next local midnight (+1 s)", () => {
    const t = new Date(2026, 11, 9, 23, 59, 0).getTime(); assert.equal(P.pomoNextMidnight(t), 61000);
    const m = new Date(2026, 11, 9, 0, 0, 0).getTime(); assert.equal(P.pomoNextMidnight(m), 24 * 3600000 + 1000);
  });
  it("schedule() arms a midnight refresh when nothing is running, and step() rolls the day", () => {
    assert.match(js, /dayTmo = setTimeout\(step, pomoNextMidnight\(Date\.now\(\)\)\)/);
    const y = new Date(2026, 11, 9, 23, 30, 0).getTime(), mid = new Date(2026, 11, 10, 0, 0, 1).getTime();
    const st = { ...P.pomoNew(cfg, y), done: 3 };
    assert.equal(P.pomoTick(st, cfg, mid).st.done, 0);
  });
});

describe("review fix 3: reduced motion keeps the static completion title", () => {
  it("setTitle leaves the title alone while a completion message is set", () => {
    assert.match(js, /const setTitle = \(\) => \{\s*if \(flash \|\| flashMsg\) return;/);
  });
  it("a pointer interaction ends a static (reduced-motion) completion title; the flashing one keeps its own timer", () => {
    assert.match(js, /addEventListener\("pointerdown", endStatic, \{ passive: true \}\); document\.addEventListener\("keydown", endStatic\)/);
  });
});

describe("pomodoro screen-reader readout", () => {
  it("phase and remaining time are exposed outside the aria-hidden dial face", () => {
    const m = html.match(/<p class="vh" id="pomoRead" role="timer"[^>]*><\/p>/);
    assert.ok(m, "a visually hidden role=timer readout exists");
    const face = html.slice(html.indexOf('<div class="dial-c" aria-hidden="true">'));
    assert.ok(!face.slice(0, face.indexOf("</div>")).includes('id="pomoRead"'), "readout is not inside the aria-hidden face");
    assert.ok(/readEl\.textContent = r/.test(js), "render() updates the readout");
  });
});
