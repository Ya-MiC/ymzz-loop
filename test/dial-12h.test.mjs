// 12-hour hero dial: one ring + one dot, device time zone, drift-free scheduler, pause when hidden.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
if (!existsSync(join(root, "site/app.js"))) process.exit(0);
const js = readFileSync(join(root, "site/app.js"), "utf8");
const css = readFileSync(join(root, "site/style.css"), "utf8");
const html = readFileSync(join(root, "site/index.html"), "utf8");
const cfg = readFileSync(join(root, "site/config.js"), "utf8");
const body = js.slice(js.indexOf("  const dial = (() => {"), js.indexOf("  try { document.fonts"));

function el() {
  const attrs = {}, classes = new Set();
  return { attrs, textContent: "", innerHTML: "", dataset: {}, title: "",
    setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return attrs[k]; },
    classList: { add: c => classes.add(c), contains: c => classes.has(c) }, querySelector() { return null; } };
}
function harness({ iso, reduce = false, ipHint = false, fetchImpl, tz = "Asia/Seoul" }) {
  let now = new Date(iso).getTime();
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
  const E = { "#dialSvg": el(), "#dial": el(), "#dialHand": el(), "#clock": el(), "#tzName": el(), "#nextIn": el() };
  const hEl = el(), mEl = el(); E["#clock"].querySelector = s => (s === ".clock-h" ? hEl : mEl);
  const timers = []; const listeners = {}; const winL = {};
  const doc = { hidden: false, addEventListener: (k, f) => { listeners[k] = f; } };
  const env = {
    $: s => E[s] || null, t: k => (k === "dial.local" ? "Your local time" : k), reduce, CFG_IP_HINT: ipHint, document: doc,
    Date: FakeDate,
    Intl: { DateTimeFormat: function (loc, o) { return { resolvedOptions: () => ({ timeZone: tz }),
      formatToParts: () => [{ type: "timeZoneName", value: o && o.timeZone === tz ? "GMT+09:00" : "GMT-05:00" }] }; } },
    setTimeout: (f, ms) => { timers.push({ f, ms, live: true }); return timers.length; },
    clearTimeout: id => { if (id && timers[id - 1]) timers[id - 1].live = false; },
    addEventListener: (k, f) => { winL[k] = f; }, window: { fetch: true }, fetch: fetchImpl || (() => { throw new Error("no network in test"); }),
    sessionStorage: { getItem: () => null, setItem() {} }, AbortController: class { constructor() { this.signal = {}; } abort() {} }
  };
  // the dial uses getTimezoneOffset for the 07:00 UTC reminder; pin it to the fake zone (+09:00)
  FakeDate.prototype.getHours = function () { return new RealDate(this.getTime() + 9 * 3600e3).getUTCHours(); };
  FakeDate.prototype.getMinutes = function () { return new RealDate(this.getTime()).getUTCMinutes(); };
  FakeDate.prototype.getSeconds = function () { return new RealDate(this.getTime()).getUTCSeconds(); };
  FakeDate.prototype.getMilliseconds = function () { return new RealDate(this.getTime()).getUTCMilliseconds(); };
  FakeDate.prototype.getTimezoneOffset = () => -540;
  const names = Object.keys(env);
  const fn = new Function(...names, `"use strict";\n${body.replace("const dial =", "return")}`);
  const api = fn(...names.map(k => env[k]));
  return { api, E, hEl, mEl, timers, listeners, winL, doc, set: iso2 => { now = new Date(iso2).getTime(); }, rot: () => E["#dialHand"].attrs.transform };
}

describe("12h dial", () => {
  it("12 h = 360°: 03:00 → 90°, 09:00 → 270°, 15:30 → 105°", () => {
    assert.equal(harness({ iso: "2026-11-29T18:00:00Z" }).rot(), "rotate(90.000)");   // 03:00 KST
    assert.equal(harness({ iso: "2026-11-29T00:00:00Z" }).rot(), "rotate(270.000)");  // 09:00 KST
    assert.equal(harness({ iso: "2026-11-29T06:30:00Z" }).rot(), "rotate(105.000)");  // 15:30 KST
  });
  it("continuous with seconds; reduced motion snaps to whole minutes", () => {
    assert.equal(harness({ iso: "2026-11-29T06:30:30Z" }).rot(), "rotate(105.250)");
    assert.equal(harness({ iso: "2026-11-29T06:30:30Z", reduce: true }).rot(), "rotate(105.000)");
  });
  it("digits, zone, next-review and aria-label follow the device clock", () => {
    const h = harness({ iso: "2026-11-29T12:10:30Z" });
    assert.equal(h.hEl.textContent, "21"); assert.equal(h.mEl.textContent, "10");
    assert.equal(h.E["#tzName"].textContent, "Asia/Seoul");
    assert.equal(h.E["#nextIn"].textContent, "18h 50m"); // 07:00 UTC = 16:00 KST
    assert.equal(h.E["#dial"].attrs["aria-label"], "Your local time 21:10 · Asia/Seoul");
  });
  it("scheduler re-reads the clock and aims at the next boundary (no drift)", () => {
    const h = harness({ iso: "2026-11-29T12:10:30.250Z" });
    assert.equal(h.timers.at(-1).ms, 755);
    h.set("2026-11-29T12:10:31.900Z"); h.timers.at(-1).f();   // late tick (e.g. busy main thread)
    assert.equal(h.timers.at(-1).ms, 105);                      // corrects instead of accumulating
    const r = harness({ iso: "2026-11-29T12:10:30.250Z", reduce: true });
    assert.equal(r.timers.at(-1).ms, 29755);                    // next whole minute
  });
  it("pauses while hidden and re-syncs on return", () => {
    const h = harness({ iso: "2026-11-29T12:10:30Z" });
    const n = h.timers.length; h.doc.hidden = true; h.listeners.visibilitychange();
    assert.equal(h.timers.filter(x => x.live).length, 0, "no live timer while hidden");
    assert.equal(h.timers.length, n);
    h.set("2026-11-29T15:00:00Z"); h.doc.hidden = false; h.listeners.visibilitychange();
    assert.equal(h.hEl.textContent, "00"); assert.equal(h.rot(), "rotate(0.000)");
  });
  it("IP hint is off by default and never contacts the network", () => {
    assert.match(cfg, /IP_TZ_HINT:\s*false/);
    let called = 0; harness({ iso: "2026-11-29T12:10:30Z", fetchImpl: () => { called++; } });
    assert.equal(called, 0);
  });
  it("IP hint (opt-in) marks a mismatch but never moves the clock; failure is silent", async () => {
    const ok = harness({ iso: "2026-11-29T12:10:30Z", ipHint: true, fetchImpl: async () => ({ ok: true, json: async () => ({ timezone: "America/New_York" }) }) });
    const before = ok.rot(); await ok.timers.find(x => x.ms === 1200).f();
    assert.ok(ok.E["#tzName"].classList.contains("tz-diff")); assert.equal(ok.E["#tzName"].dataset.ipTz, "America/New_York");
    assert.equal(ok.rot(), before); assert.equal(ok.E["#tzName"].textContent, "Asia/Seoul");
    const bad = harness({ iso: "2026-11-29T12:10:30Z", ipHint: true, fetchImpl: async () => { throw new Error("offline"); } });
    await bad.timers.find(x => x.ms === 1200).f();
    assert.ok(!bad.E["#tzName"].classList.contains("tz-diff"));
  });
  it("markup: one dot, a soft ring, no numerals, accessible label", () => {
    assert.doesNotMatch(body, /dial-h|<text/);
    assert.equal((body.match(/class="dot"/g) || []).length, 1);
    assert.match(html, /id="dial" role="img" aria-label=/);
    assert.doesNotMatch(css, /\.dial[^{]*\{[^}]*filter:/, "no glow/blur filter on the dial");
  });
});
