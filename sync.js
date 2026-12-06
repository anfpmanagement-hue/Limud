// Limud: automatic cloud backup + evening reminders (talks to Aron's Zichru Supabase).
// Loaded by nach-schedule.js. Works next to the main page script without changing it:
// it watches what the page saves on the phone and copies it to the cloud.
(function () {
  "use strict";
  var API = "https://ahwgzmwxxqkbzdoievdb.supabase.co";
  var KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFod2d6bXd4eHFrYnpkb2lldmRiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ1OTI1NDksImV4cCI6MjExMDE2ODU0OX0.pKWVDARjKk63FEi_oEObzeF-tSzLA610ncPI7y8KJjk"; // public key, safe to share
  var FN = API + "/functions/v1/limud-remind";
  var LS = window.localStorage;
  var DAYS = "limud:days", START = "limud:start", CODE = "limud:code", SENT = "limud:sent", LAST = "limud:backedUp";

  function get(k) { try { return LS.getItem(k); } catch (e) { return null; } }
  function rawSet(k, v) { try { Storage.prototype.setItem.__orig.call(LS, k, v); } catch (e) {} }
  function readDays() { try { return JSON.parse(get(DAYS) || "{}") || {}; } catch (e) { return {}; } }

  // ---------- the phone's secret recovery code ----------
  var ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  function newCode() {
    var b = new Uint8Array(24), s = "";
    crypto.getRandomValues(b);
    for (var i = 0; i < 24; i++) { s += ABC[b[i] % ABC.length]; if (i % 4 === 3 && i < 23) s += "-"; }
    return s;
  }
  function norm(c) {
    var s = String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), o = "";
    for (var i = 0; i < s.length; i++) { o += s[i]; if (i % 4 === 3 && i < s.length - 1) o += "-"; }
    return o;
  }
  var code = get(CODE);
  if (!code) { code = newCode(); try { LS.setItem(CODE, code); } catch (e) {} }

  function rpc(name, body) {
    return fetch(API + "/rest/v1/rpc/" + name, {
      method: "POST",
      headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) { if (!r.ok) throw new Error("save failed " + r.status); return r.json(); });
  }

  // ---------- status line ----------
  function status(text, state) {
    var el = document.getElementById("status");
    if (!el) return;
    el.dataset.s = state;
    var sp = el.querySelector("span");
    if (sp) sp.textContent = text;
  }
  var lastState = null;
  function showState() {
    if (lastState === "ok") status("Backed up", "saved");
    else if (lastState === "offline") status("Saved on phone, backup waiting", "local");
  }

  // ---------- backup ----------
  var timer = null, busy = false, again = false, reminders = false;
  function changed() {
    var days = readDays(), sent = {};
    try { sent = JSON.parse(get(SENT) || "{}") || {}; } catch (e) {}
    var out = {};
    for (var k in days) if (JSON.stringify(days[k]) !== JSON.stringify(sent[k])) out[k] = days[k];
    return { out: out, days: days };
  }
  function sync(first) {
    if (busy) { again = true; return; }
    busy = true;
    var c = changed();
    return rpc("limud_sync", { p_code: code, p_days: first ? c.days : c.out, p_start: get(START) })
      .then(function (res) {
        reminders = !!res.reminders;
        rawSet(SENT, JSON.stringify(c.days));
        rawSet(LAST, String(Date.now()));
        lastState = "ok"; showState();
        // anything saved in the cloud that this phone doesn't have (new phone / reinstall): bring it back
        var local = readDays(), add = 0;
        for (var k in res.days || {}) if (!local[k]) { local[k] = res.days[k]; add++; }
        if (!get(START) && res.start) { rawSet(START, res.start); add++; }
        if (add) {
          rawSet(DAYS, JSON.stringify(local));
          rawSet(SENT, JSON.stringify(local));
          if (!sessionStorage.getItem("limud:reloaded")) { sessionStorage.setItem("limud:reloaded", "1"); location.reload(); }
        }
        refreshPanel();
      })
      .catch(function () { lastState = "offline"; showState(); })
      .then(function () { busy = false; if (again) { again = false; later(); } });
  }
  function later() { clearTimeout(timer); timer = setTimeout(function () { sync(false); }, 1200); }

  // watch what the page saves
  var orig = Storage.prototype.setItem;
  if (!orig.__orig) {
    var wrapped = function (k, v) { orig.call(this, k, v); if (this === LS && (k === DAYS || k === START)) later(); };
    wrapped.__orig = orig;
    Storage.prototype.setItem = wrapped;
  }
  window.addEventListener("online", function () { sync(false); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") sync(false); });

  // ---------- reminders ----------
  function b64(s) {
    var p = "=".repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")), a = new Uint8Array(r.length);
    for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i);
    return a;
  }
  var canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  function turnOn() {
    if (!canPush) return Promise.reject(new Error("This browser can't show reminders. Open Limud from the home-screen icon in Chrome."));
    return Notification.requestPermission().then(function (p) {
      if (p !== "granted") throw new Error("Notifications are blocked. Allow them in Android Settings → Apps → Chrome (or Limud) → Notifications, then try again.");
      return Promise.all([navigator.serviceWorker.ready, fetch(FN + "?key=1").then(function (r) { return r.json(); })]);
    }).then(function (x) {
      var reg = x[0], key = x[1].key;
      return reg.pushManager.getSubscription().then(function (s) {
        return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
      });
    }).then(function (sub) {
      return rpc("limud_set_push", { p_code: code, p_sub: sub.toJSON(), p_remind: true });
    }).then(function () { reminders = true; });
  }
  function turnOff() {
    return rpc("limud_set_push", { p_code: code, p_sub: null, p_remind: false }).then(function () { reminders = false; });
  }
  function test() {
    return fetch(FN, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code, test: 1 }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) throw new Error(j.why || "The test didn't go through (" + (j.result || "unknown") + ")."); });
  }

  // ---------- panel inside Settings ----------
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function when() {
    var t = +get(LAST);
    return t ? new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : null;
  }
  function panelHTML() {
    var w = when();
    return '<div class="field" id="lz-panel" style="margin-top:22px;padding-top:16px;border-top:1px solid var(--rule)">' +
      '<label>Evening reminders</label>' +
      '<p class="help">' + (reminders ? "On. At 7 PM and 10 PM (New York time) you get a reminder if today's Daf or Nach is not checked off. Not on Shabbos or Yom Tov." : "Get a reminder at 7 PM and 10 PM if today's learning is not checked off yet.") + '</p>' +
      '<div class="actions">' + (reminders
        ? '<button class="btn" data-lz="test">Send a test reminder</button><button class="btn" data-lz="off">Turn off</button>'
        : '<button class="btn primary" data-lz="on">Turn on reminders</button>') + '</div>' +
      '<label style="margin-top:18px">Automatic backup</label>' +
      '<p class="help">Every check-off is backed up right away' + (w ? ". Last backup: " + esc(w) + "." : ", as soon as the phone is online.") + ' If you change phones or reinstall, type your recovery code below and everything comes back.</p>' +
      '<p style="font:600 1.15rem/1.4 ui-monospace,Menlo,monospace;letter-spacing:.04em;margin:4px 0">' + esc(code) + '</p>' +
      '<div class="actions"><button class="btn" data-lz="copy">Copy recovery code</button></div>' +
      '<label for="lz-code" style="margin-top:14px">Use a recovery code from before</label>' +
      '<input id="lz-code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" style="font-size:16px">' +
      '<div class="actions"><button class="btn" data-lz="use">Bring back my learning</button></div>' +
      '<p class="help" id="lz-msg" role="status"></p></div>';
  }
  function msg(t) { var m = document.getElementById("lz-msg"); if (m) m.textContent = t; }
  function refreshPanel() {
    var p = document.getElementById("lz-panel");
    if (p) { var keep = (document.getElementById("lz-msg") || {}).textContent || ""; p.outerHTML = panelHTML(); msg(keep); }
    banner();
  }
  function attach() {
    var body = document.getElementById("sheet-body");
    if (!body) return;
    new MutationObserver(function () {
      if (document.getElementById("startdate") && !document.getElementById("lz-panel")) body.insertAdjacentHTML("beforeend", panelHTML());
    }).observe(body, { childList: true });
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-lz]");
      if (!b) return;
      var a = b.getAttribute("data-lz");
      if (a === "on" || a === "banner-on") {
        msg("Turning on…");
        turnOn().then(function () { refreshPanel(); return test(); })
          .then(function () { msg("Reminders are on. A test reminder was just sent."); })
          .catch(function (err) { refreshPanel(); msg(err.message); alertBanner(err.message); });
      } else if (a === "off") {
        turnOff().then(function () { refreshPanel(); msg("Reminders are off."); }, function () { msg("Couldn't reach the backup right now. Try again when online."); });
      } else if (a === "test") {
        msg("Sending…");
        test().then(function () { msg("Sent. It should pop up in a few seconds."); }, function (err) { msg(err.message); });
      } else if (a === "copy") {
        navigator.clipboard.writeText(code).then(function () { msg("Copied. Save it in a note or email it to yourself."); }, function () { msg("Couldn't copy; write it down instead."); });
      } else if (a === "use") {
        var c = norm(document.getElementById("lz-code").value);
        if (c.replace(/-/g, "").length !== 24) { msg("That code should have 24 letters and numbers."); return; }
        code = c; rawSet(CODE, c); rawSet(SENT, "{}"); sessionStorage.removeItem("limud:reloaded");
        msg("Bringing back your learning…");
        sync(true).then(function () {
          if (Notification && Notification.permission === "granted" && reminders === false) return turnOn().catch(function () {});
        }).then(function () { msg("Done. Your learning is back."); refreshPanel(); });
      } else if (a === "dismiss") {
        rawSet("limud:bannerOff", "1"); banner();
      }
    });
  }

  // one small invitation at the top until reminders are on
  function alertBanner(t) { var el = document.getElementById("lz-banner-msg"); if (el) el.textContent = t; }
  function banner() {
    var el = document.getElementById("lz-banner");
    var show = canPush && !reminders && lastState === "ok" && !get("limud:bannerOff");
    if (!show) { if (el) el.remove(); return; }
    if (el) return;
    var main = document.querySelector("main");
    if (!main) return;
    main.insertAdjacentHTML("beforebegin",
      '<div id="lz-banner" style="max-width:620px;margin:6px auto 0;padding:12px 16px;border:1px solid var(--rule);border-radius:16px;background:var(--leaf);display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px">' +
      '<span style="flex:1 1 220px">Get a reminder at 7 PM and 10 PM if you haven’t learned yet.<br><small id="lz-banner-msg" style="color:var(--missed)"></small></span>' +
      '<button class="btn primary" data-lz="banner-on">Turn on</button><button class="btn" data-lz="dismiss" aria-label="Not now">Not now</button></div>');
  }

  // Tapping "Today" (bottom bar or the Limud name) always jumps back to today's daf,
  // even after stepping to another day.
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href="#today"]');
    if (!a) return;
    var back = document.querySelector('.backtoday [data-act="goto"]');
    if (back) back.click();
    window.scrollTo(0, 0);
  }, true);

  function start() {
    attach();
    sync(true);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
