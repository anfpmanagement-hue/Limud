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

  // ---------- problems (shown at the top of Settings) ----------
  var PROB = "limud:problems";
  function probs() { try { return JSON.parse(get(PROB) || "[]") || []; } catch (e) { return []; } }
  function addProblem(area, text) {
    var l = probs().filter(function (p) { return p.area !== area; });
    l.unshift({ area: area, text: String(text || "Something went wrong."), t: Date.now() });
    rawSet(PROB, JSON.stringify(l.slice(0, 8)));
    if (typeof refreshPanel === "function") refreshPanel();
  }
  function solved(area) {
    var l = probs(), n = l.filter(function (p) { return p.area !== area; });
    if (n.length !== l.length) { rawSet(PROB, JSON.stringify(n)); if (typeof refreshPanel === "function") refreshPanel(); }
  }
  window.limudProblem = { add: addProblem, solved: solved };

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
        lastState = "ok"; showState(); solved("backup");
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
        sheetSend(false).then(function () { solved("sheet"); }, function () { if (navigator.onLine) addProblem("sheet", "The Google Sheet didn't answer, so today wasn't copied there. It tries again next time. If this keeps happening, check the sheet's Web app link."); });
      })
      .catch(function () { lastState = "offline"; showState(); if (navigator.onLine) addProblem("backup", "The backup server didn't answer. Your check-offs are safe on this phone and are sent as soon as it answers."); })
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

  // ---------- Google Sheet backup (optional): one row per day, one column per program ----------
  var SHEET = "limud:sheet", SHEETSENT = "limud:sheetSent";
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function keyOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function dateOf(k) { var p = k.split("-"); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
  function addDays(k, n) { var d = dateOf(k); d.setDate(d.getDate() + n); return keyOf(d); }
  var GL = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"], GT = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"], GH = ["", "ק", "ר", "ש", "ת"];
  function gem(n) { var s = GH[Math.floor(n / 100)] || "", r = n % 100; return s + (r === 15 ? "טו" : r === 16 ? "טז" : GT[Math.floor(r / 10)] + GL[r % 10]); }
  function punct(s) { return s.length === 1 ? s + "׳" : s.slice(0, -1) + "״" + s.slice(-1); }
  function heb(k) {
    var o = {};
    new Intl.DateTimeFormat("en-u-ca-hebrew", { day: "numeric", month: "long", year: "numeric" }).formatToParts(dateOf(k)).forEach(function (p) { o[p.type] = p.value; });
    return { d: parseInt(o.day, 10), m: o.month, y: parseInt(o.year, 10) };
  }
  var MHE = { Tishri: "תשרי", Heshvan: "חשון", Kislev: "כסלו", Tevet: "טבת", Shevat: "שבט", Adar: "אדר", "Adar I": "אדר א׳", "Adar II": "אדר ב׳", Nisan: "ניסן", Iyar: "אייר", Sivan: "סיון", Tamuz: "תמוז", Av: "אב", Elul: "אלול" };
  var MAS = [["ברכות",64],["שבת",157],["עירובין",105],["פסחים",121],["שקלים",22],["יומא",88],["סוכה",56],["ביצה",40],["ראש השנה",35],["תענית",31],["מגילה",32],["מועד קטן",29],["חגיגה",27],["יבמות",122],["כתובות",112],["נדרים",91],["נזיר",66],["סוטה",49],["גיטין",90],["קידושין",82],["בבא קמא",119],["בבא מציעא",119],["בבא בתרא",176],["סנהדרין",113],["מכות",24],["שבועות",49],["עבודה זרה",76],["הוריות",14],["זבחים",120],["מנחות",110],["חולין",142],["בכורות",61],["ערכין",34],["תמורה",34],["כריתות",28],["מעילה",37],["נדה",73]];
  function dafText(k) {
    var total = 0, i, d = dateOf(k);
    for (i = 0; i < MAS.length; i++) total += MAS[i][1] - 1;
    var x = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2020, 0, 5)) / 864e5);
    x = ((x % total) + total) % total;
    for (i = 0; i < MAS.length; i++) {
      if (x < MAS[i][1] - 1) {
        var n = x + 2, name = MAS[i][0];
        if (name === "מעילה") name = n <= 22 ? "מעילה" : n <= 25 ? "קינים" : n <= 33 ? "תמיד" : "מדות";
        return name + " " + gem(n);
      }
      x -= MAS[i][1] - 1;
    }
    return "";
  }
  function nachText(k) {
    if (typeof NACH !== "object") return null;
    var h = heb(k), m = h.m === "Adar II" ? "Adar" : h.m;
    if (m === "Adar I") return null;
    var e = (NACH[m] || [])[h.d];
    if (!e) return null;
    if (e.indexOf("|") < 0) return e + " (חזרה)";
    var p = e.split("|");
    return p[1] === "א" && p[2] === "סוף" ? p[0] + " (כולו)" : p[2] === "סוף" ? p[0] + " " + p[1] + " עד הסוף" : p[0] + " " + p[1] + "–" + p[2];
  }
  var ALIYOS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שביעי"];
  function chumashText(k) {
    if (typeof CHUMASH !== "object") return null;
    var dow = dateOf(k).getDay(), sh = addDays(k, 6 - dow);
    for (var i = 0; i < 4 && !CHUMASH[sh]; i++) sh = addDays(sh, 7);
    return CHUMASH[sh] ? CHUMASH[sh][0] + " " + ALIYOS[dow] : null;
  }
  function saText(k) {
    if (typeof SHULCHAN_ARUCH !== "object") return null;
    var dow = dateOf(k).getDay();
    if (dow > 4) return null;
    var w = SHULCHAN_ARUCH[addDays(k, -dow)], e = w ? w[1 + dow] : null;
    return Object.prototype.toString.call(e) === "[object Array]" ? "סימן " + e[0] + " סעיף " + e[1] : null;
  }
  var TEH = ["", "א–ט", "י–יז", "יח–כב", "כג–כח", "כט–לד", "לה–לח", "לט–מג", "מד–מח", "מט–נד", "נה–נט", "ס–סה", "סו–סח", "סט–עא", "עב–עו", "עז–עח", "עט–פב", "פג–פז", "פח–פט", "צ–צו", "צז–קג", "קד–קה", "קו–קז", "קח–קיב", "קיג–קיח", "קיט, א–צו", "קיט, צז–קעו", "קכ–קלד", "קלה–קלט", "קמ–קמד", "קמה–קנ"];
  function tehText(k) { var d = heb(k).d; return "תהילים " + (d === 29 && heb(addDays(k, 1)).d === 1 ? "קמ–קנ" : TEH[d]); }
  function mishText(k) {
    if (typeof MISHNAYOS !== "object") return null;
    var h = heb(k), m = h.m === "Adar II" ? "Adar" : h.m;
    if (m === "Adar I") return null;
    var e = (MISHNAYOS[m] || [])[h.d];
    if (!e) return null;
    if (m === "Kislev" && h.d === 29 && heb(addDays(k, 1)).m !== "Kislev") { var x = MISHNAYOS.Kislev[30]; e = [e[0], e[1], e[2], x[3], x[4], x[5]]; }
    var g = gem, a = e[0] + " " + g(e[1]) + ":" + g(e[2]);
    if (e[3] !== e[0]) return a + " – " + e[3] + " " + (e[5] ? g(e[4]) + ":" + g(e[5]) : "פרק " + g(e[4]));
    if (e[4] === e[1] && e[5] === e[2]) return a;
    return e[4] === e[1] ? a + "–" + g(e[5]) : a + " – " + g(e[4]) + ":" + g(e[5]);
  }
  var PROGTEXT = { daf: dafText, nach: nachText, chumash: chumashText, sa: saText, tehillim: tehText, mishnayos: mishText };
  function sheetDay(k, rec) {
    var h = heb(k), out = { weekday: dateOf(k).toLocaleDateString("en-US", { weekday: "short" }), hebrew: punct(gem(h.d)) + " " + (MHE[h.m] || h.m) + " " + punct(gem(h.y % 1000)), progs: {} };
    rec = rec || {};
    for (var id in PROGTEXT) {
      var t = null;
      try { t = PROGTEXT[id](k); } catch (e) {}
      if (!t) continue;
      var at = rec[id + "At"];
      out.progs[id] = { text: t, done: rec[id] === true, time: rec[id] === true && at ? new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "" };
    }
    return out;
  }
  // every day from today to the end of the Jewish year (if that is under 2 months away, the year after)
  function calendar() {
    var out = {}, k = keyOf(new Date()), n = 0;
    for (; n < 800; n++, k = addDays(k, 1)) {
      var h = heb(addDays(k, 1));
      if (h.m === "Tishri" && h.d === 1 && n > 60) { out[k] = calDay(k); break; }
      out[k] = calDay(k);
    }
    return out;
  }
  function calDay(k) {
    var d = sheetDay(k, null), o = { weekday: d.weekday, hebrew: d.hebrew, progs: {} };
    for (var id in d.progs) o.progs[id] = d.progs[id].text;
    return o;
  }
  function sheetSend(all) {
    var url = get(SHEET);
    if (!url) return Promise.resolve(false);
    var days = readDays(), sent = {}, today = keyOf(new Date()), keys = {}, k;
    try { sent = JSON.parse(get(SHEETSENT) || "{}") || {}; } catch (e) {}
    if (all) {
      var first = get(START) || today;
      for (k in days) if (k < first) first = k;
      for (k = first; k <= today; k = addDays(k, 1)) keys[k] = 1;
    } else {
      for (k in days) if (k <= today && JSON.stringify(days[k]) !== JSON.stringify(sent[k])) keys[k] = 1;
      if (!sent[today] && !(today in sent)) keys[today] = 1;
    }
    var list = Object.keys(keys), withCal = all || Date.now() - (+get("limud:sheetCal") || 0) > 7 * 864e5;
    if (!list.length && !withCal) return Promise.resolve(true);
    if (!list.length) list = [today];
    var chunks = [];
    for (var i = 0; i < list.length; i += 120) chunks.push(list.slice(i, i + 120));
    return chunks.reduce(function (p, ch) {
      return p.then(function () {
        var body = { app: "limud", tz: Intl.DateTimeFormat().resolvedOptions().timeZone, days: {} };
        ch.forEach(function (key) { body.days[key] = sheetDay(key, days[key]); });
        if (withCal && ch === chunks[0]) body.calendar = calendar();
        return fetch(url, { method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body) }).then(function () {
          ch.forEach(function (key) { sent[key] = days[key] || null; });
          rawSet(SHEETSENT, JSON.stringify(sent));
        });
      });
    }, Promise.resolve()).then(function () { rawSet("limud:sheetAt", String(Date.now())); if (withCal) rawSet("limud:sheetCal", String(Date.now())); return true; });
  }

  // ---------- panel inside Settings ----------
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function when() {
    var t = +get(LAST);
    return t ? new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : null;
  }
  function fmt(t) { return new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
  function head(title, on, onText, offText) { return '<div class="sg-head"><h3>' + title + '</h3><span class="pill' + (on ? "" : " off") + '">' + (on ? onText || "On" : offText || "Off") + '</span></div>'; }
  function panelHTML() {
    var w = when(), sheet = get(SHEET), sheetAt = get("limud:sheetAt");
    var sheetForm =
      '<label class="sg-label" for="lz-sheet">Web app link</label>' +
      '<input id="lz-sheet" autocomplete="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(sheet || "") + '">' +
      '<div class="actions"><button class="btn primary" data-lz="sheet-save">Save link</button><button class="btn" data-lz="sheet-script">Copy the sheet script</button></div>' +
      '<ol class="help steps">' +
      '<li>On a computer, go to sheets.new and name the sheet "Limud".</li>' +
      '<li>Click Extensions → Apps Script and delete what is there.</li>' +
      '<li>Tap "Copy the sheet script" here, paste it in, and click save.</li>' +
      '<li>Click Deploy → New deployment → the gear → Web app. Set "Execute as: Me" and "Who has access: Anyone", then Deploy and allow access (if Google warns, click Advanced → Go to project).</li>' +
      '<li>Copy the Web app link (it ends with /exec), paste it above and tap "Save link".</li></ol>';
    var list = probs(), live = [];
    if (reminders && "Notification" in window && Notification.permission !== "granted") live.push({ text: "Reminders are on, but notifications are blocked on this phone, so none can show. Allow them in Android Settings → Apps → Chrome (or Limud) → Notifications." });
    var lt = +get(LAST), pend = Object.keys(changed().out).length;
    if (pend && lt && Date.now() - lt > 2 * 864e5) live.push({ text: "Not backed up since " + fmt(lt) + ". Open the app while online so the backup can catch up." });
    var all = live.concat(list), n = all.length;
    var probHTML = '<section class="sg" id="sg-problems"><div class="sg-head"><h3>Problems</h3><span class="pill' + (n ? " bad" : "") + '">' + (n ? n + (n === 1 ? " to look at" : " to look at") : "All good") + '</span></div>' +
      (n ? '<ul class="probs">' + all.map(function (p) { return '<li>' + esc(p.text) + (p.t ? '<small>' + esc(fmt(p.t)) + '</small>' : "") + '</li>'; }).join("") + '</ul>' +
          (list.length ? '<div class="actions"><button class="btn" data-lz="clear">Clear the list</button></div>' : "")
        : '<p class="help">Nothing went wrong. If a backup, reminder, sheet copy or Chizuk ever fails, it shows here.</p>') + '</section>';
    return '<div id="lz-panel">' + probHTML +
      '<section class="sg" id="sg-remind">' + head("Evening reminders", reminders) +
      '<p class="help">' + (reminders ? "At 7 PM and 10 PM (New York time), only if something is still open. Not on Shabbos or Yom Tov." : "A reminder at 7 PM and 10 PM if today's learning is still open.") + '</p>' +
      '<div class="actions">' + (reminders
        ? '<button class="btn" data-lz="test">Send a test</button><button class="btn" data-lz="off">Turn off</button>'
        : '<button class="btn primary" data-lz="on">Turn on reminders</button>') + '</div>' +
      '<p class="sg-msg" id="lz-msg-remind" role="status"></p></section>' +
      '<section class="sg" id="sg-backup">' + head("Backup", lastState !== "offline", "On", "Waiting") +
      '<p class="help">Every check-off is saved right away' + (w ? ". Last backup: " + esc(w) + "." : ", as soon as the phone is online.") + '</p>' +
      '<label class="sg-label">Your recovery code</label>' +
      '<p class="code" dir="ltr">' + esc(code) + '</p>' +
      '<div class="actions"><button class="btn" data-lz="copy">Copy code</button></div>' +
      '<details><summary>New phone? Bring back my learning</summary>' +
      '<p class="help">Type the recovery code from your old phone and everything comes back.</p>' +
      '<input id="lz-code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX">' +
      '<div class="actions"><button class="btn primary" data-lz="use">Bring back my learning</button></div></details>' +
      '<p class="sg-msg" id="lz-msg-backup" role="status"></p></section>' +
      '<section class="sg" id="sg-sheet">' + head("Google Sheet copy", !!sheet) +
      (sheet
        ? '<p class="help">Every day is copied to your Google Sheet' + (sheetAt ? ". Last sent: " + esc(fmt(+sheetAt)) : "") + '.</p>' +
          '<div class="actions"><button class="btn" data-lz="sheet-all">Send everything now</button></div>' +
          '<details><summary>Change the link</summary>' + sheetForm + '<p class="help">To turn it off, empty the box and tap "Save link".</p></details>'
        : '<p class="help">Optional. Keeps a copy of your learning in a Google Sheet. Set it up once, on a computer.</p>' +
          '<details><summary>Set it up</summary>' + sheetForm + '</details>') +
      '<p class="sg-msg" id="lz-msg-sheet" role="status"></p></section>' +
      '</div>';
  }
  var msgTo = "remind";
  function msg(t) { var m = document.getElementById("lz-msg-" + msgTo); if (m) m.textContent = t; }
  function refreshPanel() {
    var p = document.getElementById("lz-panel");
    if (p) {
      var keep = {};
      ["remind", "backup", "sheet"].forEach(function (g) { var m = document.getElementById("lz-msg-" + g); keep[g] = m ? m.textContent : ""; });
      var open = Array.prototype.map.call(p.querySelectorAll("details"), function (d) { return d.open; });
      p.outerHTML = panelHTML();
      ["remind", "backup", "sheet"].forEach(function (g) { var m = document.getElementById("lz-msg-" + g); if (m) m.textContent = keep[g]; });
      var np = document.getElementById("lz-panel");
      if (np) np.querySelectorAll("details").forEach(function (d, i) { if (open[i]) d.open = true; });
    }
    banner();
  }
  function attach() {
    var body = document.getElementById("sheet-body");
    if (!body) return;
    new MutationObserver(function () {
      if (document.getElementById("startdate") && !document.getElementById("lz-panel")) body.insertAdjacentHTML("afterbegin", panelHTML());
    }).observe(body, { childList: true });
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-lz]");
      if (!b) return;
      var a = b.getAttribute("data-lz");
      msgTo = /^sheet/.test(a) ? "sheet" : (a === "copy" || a === "use") ? "backup" : "remind";
      if (a === "on" || a === "banner-on") {
        msg("Turning on…");
        turnOn().then(function () { refreshPanel(); return test(); })
          .then(function () { solved("remind"); msg("Reminders are on. A test reminder was just sent."); })
          .catch(function (err) { addProblem("remind", err.message); msg(err.message); alertBanner(err.message); });
      } else if (a === "off") {
        turnOff().then(function () { refreshPanel(); msg("Reminders are off."); }, function () { msg("Couldn't reach the backup right now. Try again when online."); });
      } else if (a === "test") {
        msg("Sending…");
        test().then(function () { solved("remind"); msg("Sent. It should pop up in a few seconds."); }, function (err) { addProblem("remind", err.message); msg(err.message); });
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
      } else if (a === "sheet-save") {
        var u = (document.getElementById("lz-sheet").value || "").trim();
        if (!u) { rawSet(SHEET, ""); try { LS.removeItem(SHEET); } catch (e) {} refreshPanel(); msg("Google Sheet backup is off."); return; }
        if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(u)) { msg("That doesn't look like the Web app link. It starts with https://script.google.com/macros/s/ and ends with /exec."); return; }
        rawSet(SHEET, u); rawSet(SHEETSENT, "{}");
        msg("Saved. Sending all your days to the sheet…");
        sheetSend(true).then(function () { solved("sheet"); refreshPanel(); msg("Sent. Open your Google Sheet to see it (it can take a minute)."); }, function () { refreshPanel(); msg("Saved, but the phone is offline. It will send when you're online."); });
      } else if (a === "sheet-all") {
        msg("Sending every day…");
        sheetSend(true).then(function () { solved("sheet"); refreshPanel(); msg("Sent. Open your Google Sheet to see it (it can take a minute)."); }, function () { msg("Couldn't reach Google right now. Try again when online."); });
      } else if (a === "sheet-script") {
        fetch("google-sheet-script.txt", { cache: "no-store" }).then(function (r) { if (!r.ok) throw 0; return r.text(); })
          .then(function (t) { return navigator.clipboard.writeText(t); })
          .then(function () { msg("Script copied. Paste it into Apps Script (step 3)."); }, function () { msg("Couldn't copy. Open anfpmanagement-hue.github.io/Limud/google-sheet-script.txt and copy it from there."); });
      } else if (a === "clear") {
        rawSet(PROB, "[]"); refreshPanel();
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
    var cz = document.createElement("script"); cz.src = "chizuk.js"; document.body.appendChild(cz); // Daily Chizuk tab
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
