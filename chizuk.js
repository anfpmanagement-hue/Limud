// Limud: "Daily Chizuk" tab + once-a-day full-screen sheet.
// Loaded by sync.js. The sheets come from Aron's Gmail (chizuk-gmail-script.txt) through the
// Supabase function "limud-chizuk"; this file reads the list with rpc limud_chizuk_list.
(function () {
  "use strict";
  var API = "https://ahwgzmwxxqkbzdoievdb.supabase.co";
  var KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFod2d6bXd4eHFrYnpkb2lldmRiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ1OTI1NDksImV4cCI6MjExMDE2ODU0OX0.pKWVDARjKk63FEi_oEObzeF-tSzLA610ncPI7y8KJjk"; // public key, safe to share
  var LIST = "limud:chizuk", SEEN = "limud:chizukSeen";
  var LS = window.localStorage;
  function get(k) { try { return LS.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { (Storage.prototype.setItem.__orig || Storage.prototype.setItem).call(LS, k, v); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function safeUrl(u) { return /^https:\/\/ahwgzmwxxqkbzdoievdb\.supabase\.co\/storage\//.test(u || "") ? u : ""; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function keyOf(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function dateOf(k) { var p = k.split("-"); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
  var HMON = { Tishri: "תשרי", Heshvan: "חשון", Kislev: "כסלו", Tevet: "טבת", Shevat: "שבט", Adar: "אדר", "Adar I": "אדר א׳", "Adar II": "אדר ב׳", Nisan: "ניסן", Iyar: "אייר", Sivan: "סיון", Tamuz: "תמוז", Av: "אב", Elul: "אלול" };
  var GL = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"], GT = ["", "י", "כ", "ל"];
  function hday(n) { var s = n === 15 ? "טו" : n === 16 ? "טז" : GT[Math.floor(n / 10)] + GL[n % 10]; return s.length === 1 ? s + "׳" : s.slice(0, -1) + "״" + s.slice(-1); }
  function hebOf(k) {
    var o = {};
    try { new Intl.DateTimeFormat("en-u-ca-hebrew", { day: "numeric", month: "long" }).formatToParts(dateOf(k)).forEach(function (p) { o[p.type] = p.value; }); } catch (e) { return ""; }
    return hday(parseInt(o.day, 10)) + " " + (HMON[o.month] || o.month);
  }
  function enOf(k) { return dateOf(k).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }); }

  var items = [];
  try { items = JSON.parse(get(LIST) || "[]") || []; } catch (e) { items = []; }

  // ---------- styles ----------
  var css = document.createElement("style");
  css.textContent =
    ".cz-wrap{max-width:720px;margin:10px auto 0}" +
    ".cz-head h1{font:700 1.7rem/1.2 var(--ui)}.cz-head p{color:var(--ink-2);margin-top:2px}" +
    ".cz-card{background:var(--leaf);border:1px solid var(--rule);border-radius:18px;margin-top:18px;overflow:hidden}" +
    ".cz-card header{display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:12px 16px;border-bottom:1px solid var(--rule)}" +
    ".cz-card header b{font-weight:700}.cz-card header div{display:flex;flex-direction:column;gap:3px}" +
    ".cz-kind{font:700 .74rem/1 var(--ui);letter-spacing:.02em;align-self:flex-start;padding:4px 8px;border-radius:999px;background:var(--binding-soft);color:var(--binding)}.cz-kind.cz-shabbos{background:var(--wood);color:var(--on-wood)}" +
    ".cz-filters{margin-top:14px;display:inline-flex}" +
    ".cz-card header span{font:600 1.15rem var(--he);color:var(--ink-2)}" +
    ".cz-card .new{color:var(--on-binding);background:var(--binding);border-radius:10px;padding:1px 8px;font:700 .75rem var(--ui);margin-left:8px}" +
    ".cz-img{display:block;width:100%;height:auto;background:var(--paper)}" +
    ".cz-body{padding:14px 16px;white-space:pre-wrap;font:500 1.15rem/1.6 var(--he)}" +
    ".cz-pdf{display:inline-flex;align-items:center;min-height:44px;margin:12px 16px;padding:0 18px;border-radius:22px;border:1.5px solid var(--binding);color:var(--binding);font-weight:700;text-decoration:none}" +
    ".cz-open{display:block;width:100%;padding:0;text-align:left}" +
    ".cz-empty{padding:28px 4px;color:var(--ink-2)}.cz-empty b{color:var(--ink);display:block;font-size:1.1rem}" +
    "#cz-pop{position:fixed;inset:0;z-index:50;background:var(--paper);overflow-y:auto;-webkit-overflow-scrolling:touch;animation:czin .25s ease-out}" +
    "@keyframes czin{from{opacity:0}to{opacity:1}}" +
    "#cz-pop .bar{position:sticky;top:0;display:flex;align-items:center;gap:10px;padding:10px 14px calc(10px);background:var(--leaf);border-bottom:1px solid var(--rule)}" +
    "#cz-pop .bar div{flex:1}#cz-pop .bar b{display:block;font-weight:700}#cz-pop .bar small{color:var(--ink-2)}" +
    "#cz-pop .x{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;color:var(--ink-2)}#cz-pop .x svg{width:22px;height:22px}" +
    "#cz-pop .in{max-width:760px;margin:0 auto;padding:0 0 calc(24px + env(safe-area-inset-bottom))}" +
    "#cz-pop .hint{text-align:center;color:var(--ink-3);font-size:.85rem;padding:12px}";
  document.head.appendChild(css);

  // ---------- tab ----------
  var nav = document.querySelector("nav.tabs");
  var main = document.querySelector("main");
  if (!nav || !main) return;
  nav.insertAdjacentHTML("beforeend", '<a href="#chizuk" data-route="chizuk"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"/></svg>Chizuk</a>');
  main.insertAdjacentHTML("beforeend", '<section class="view" id="v-chizuk" aria-label="Daily Chizuk"></section>');
  var view = document.getElementById("v-chizuk");
  var link = nav.querySelector('a[data-route="chizuk"]');

  function onChizuk() { return location.hash === "#chizuk"; }
  // two kinds of sheet; both arrive the night before and show from a set hour of their day
  var KINDS = { chizuk: { name: "Chizuk Yomi", hour: 9 }, shabbos: { name: "Hilchos Shabbos", hour: 13 } };
  function kindOf(it) { return /הלכות\s*שבת/.test(it.subject || "") ? "shabbos" : "chizuk"; }
  // New York time, whatever the phone is set to (Aron is in New York)
  function ny() {
    var o = {};
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", hourCycle: "h23" }).formatToParts(new Date()).forEach(function (p) { o[p.type] = p.value; });
    return { day: o.year + "-" + o.month + "-" + o.day, hour: +o.hour };
  }
  function released(it) { var n = ny(); return it.day < n.day || (it.day === n.day && n.hour >= KINDS[kindOf(it)].hour); }
  function shown() { return items.filter(released); }
  var filter = "all";
  function show() {
    var on = onChizuk();
    document.querySelectorAll("main > .view").forEach(function (v) { if (v !== view && on) v.classList.remove("on"); });
    view.classList.toggle("on", on);
    if (on) {
      nav.querySelectorAll("a").forEach(function (a) { a.removeAttribute("aria-current"); });
      link.setAttribute("aria-current", "page");
      renderTab();
    } else link.removeAttribute("aria-current");
  }
  window.addEventListener("hashchange", show);
  // the main page re-draws now and then; keep this tab showing while it is open
  new MutationObserver(function () { if (onChizuk() && !view.classList.contains("on")) show(); else if (onChizuk()) document.querySelectorAll("main > .view.on").forEach(function (v) { if (v !== view) v.classList.remove("on"); }); })
    .observe(main, { subtree: true, attributes: true, attributeFilter: ["class"] });

  function itemHTML(it, big) {
    var out = "";
    (it.files || []).forEach(function (f) {
      var u = safeUrl(f.url);
      if (!u) return;
      if (/^image\//.test(f.mime)) out += '<img class="cz-img" src="' + esc(u) + '" alt="Daily Chizuk sheet" loading="' + (big ? "eager" : "lazy") + '">';
      else out += '<a class="cz-pdf" href="' + esc(u) + '" target="_blank" rel="noopener">Open the PDF</a>';
    });
    if (!out && it.body) out = '<div class="cz-body" dir="auto">' + esc(it.body) + "</div>";
    return out;
  }
  function renderTab() {
    var seen = seenMap(), list = "", all = shown();
    all.forEach(function (it) {
      var k = kindOf(it);
      if (filter !== "all" && filter !== k) return;
      list += '<article class="cz-card"><header><div><span class="cz-kind cz-' + k + '">' + KINDS[k].name + '</span><b>' + esc(enOf(it.day)) + (seen[it.id] ? "" : '<span class="new">New</span>') + '</b></div><span lang="he" dir="rtl">' + esc(hebOf(it.day)) + "</span></header>" +
        '<button class="cz-open" data-cz="' + it.id + '" aria-label="Open full screen">' + itemHTML(it, false) + "</button></article>";
    });
    var F = [["all", "All"], ["chizuk", "Chizuk Yomi"], ["shabbos", "Hilchos Shabbos"]];
    view.innerHTML = '<div class="cz-wrap"><div class="cz-head"><h1>Daily Chizuk</h1><p>Chizuk Yomi every morning from 9 AM, Hilchos Shabbos from 1 PM. Newest on top; tap one to open it full screen.</p></div>' +
      (all.length ? '<div class="filters cz-filters" role="group" aria-label="Show">' + F.map(function (f) { return '<button data-czf="' + f[0] + '" aria-pressed="' + (filter === f[0]) + '">' + f[1] + "</button>"; }).join("") + "</div>" : "") +
      (list || (all.length ? '<div class="cz-empty"><b>Nothing here yet</b>No ' + (filter === "shabbos" ? "Hilchos Shabbos" : "Chizuk Yomi") + ' sheets so far.</div>'
        : '<div class="cz-empty"><b>No sheets yet</b>Chizuk Yomi shows here each morning from 9 AM and Hilchos Shabbos from 1 PM. To set it up, open Settings and look for "Daily Chizuk".</div>')) + "</div>";
  }

  // ---------- full-screen sheet ----------
  function seenMap() { try { return JSON.parse(get(SEEN) || "{}") || {}; } catch (e) { return {}; } }
  function markSeen(id) { var s = seenMap(); s[id] = Date.now(); var ks = Object.keys(s); if (ks.length > 400) ks.sort(function (a, b) { return s[a] - s[b]; }).slice(0, ks.length - 400).forEach(function (k) { delete s[k]; }); put(SEEN, JSON.stringify(s)); }
  function closePop() { var p = document.getElementById("cz-pop"); if (!p) return; markSeen(p.getAttribute("data-id")); p.remove(); document.documentElement.style.overflow = ""; if (onChizuk()) renderTab(); setTimeout(maybePop, 250); }
  function openPop(it) {
    if (!it || document.getElementById("cz-pop")) return;
    document.body.insertAdjacentHTML("beforeend",
      '<div id="cz-pop" role="dialog" aria-modal="true" aria-label="' + KINDS[kindOf(it)].name + '" data-id="' + it.id + '">' +
      '<div class="bar"><div><b>' + KINDS[kindOf(it)].name + '</b><small>' + esc(enOf(it.day)) + ' · <span lang="he" dir="rtl">' + esc(hebOf(it.day)) + '</span></small></div>' +
      '<button class="x" data-cz-close aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
      '<div class="in">' + itemHTML(it, true) + '<p class="hint">Tap anywhere to close</p></div></div>');
    document.documentElement.style.overflow = "hidden";
  }
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (t.closest && t.closest("#cz-pop")) {
      if (t.closest(".cz-pdf")) return; // let the PDF link open
      e.preventDefault(); closePop(); return;
    }
    var f = t.closest && t.closest("[data-czf]");
    if (f) { filter = f.getAttribute("data-czf"); renderTab(); return; }
    var b = t.closest && t.closest("[data-cz]");
    if (b) { var id = +b.getAttribute("data-cz"); if (t.closest(".cz-pdf")) return; openPop(items.filter(function (x) { return x.id === id; })[0]); }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closePop(); });

  // each kind's newest sheet (today's or yesterday's) pops up full screen once, after its hour
  function maybePop() {
    if (document.getElementById("cz-pop")) return;
    var seen = seenMap(), y = dateOf(ny().day); y.setDate(y.getDate() - 1);
    var list = shown(), pick = null;
    ["chizuk", "shabbos"].some(function (k) {
      var it = list.filter(function (x) { return kindOf(x) === k; })[0];
      if (it && !seen[it.id] && it.day >= keyOf(y)) { pick = it; return true; }
      return false;
    });
    if (pick) openPop(pick);
  }
  // the app may stay open past 9 AM or 1 PM: check again every minute
  var shownCount = -1;
  setInterval(function () { var n = shown().length; if (n !== shownCount) { shownCount = n; if (onChizuk()) renderTab(); maybePop(); } }, 60000);

  // ---------- load ----------
  function load() {
    return fetch(API + "/rest/v1/rpc/limud_chizuk_list", {
      method: "POST", headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" }, body: JSON.stringify({ p_limit: 120 })
    }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (list) {
      if (!Array.isArray(list)) return;
      if (!get(SEEN) && list.length) { var s = {}, keep = {}; list.forEach(function (x) { var k = kindOf(x); if (keep[k]) s[x.id] = 1; else keep[k] = 1; }); put(SEEN, JSON.stringify(s)); } // first time: only the newest of each kind counts as new
      items = list;
      put(LIST, JSON.stringify(list));
      if (onChizuk()) renderTab();
      if (window.limudProblem) window.limudProblem.solved("chizuk");
    }).catch(function () { if (navigator.onLine && window.limudProblem) window.limudProblem.add("chizuk", "Couldn't load the Daily Chizuk sheets. It tries again each time you open the app."); });
  }
  function refresh() { load().then(maybePop); }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") refresh(); });
  show();
  maybePop();
  refresh();

  // ---------- Settings: how to connect Gmail ----------
  function panel() {
    var on = items.length > 0;
    var steps = '<ol class="help steps">' +
      '<li>In Gmail, search for: from:(office@hitchazkut-yomit.org.il OR 9797236@gmail.com). Click the settings icon in the search box, then "Create filter". Tick "Skip the Inbox", "Mark as read", "Apply the label" (new label: Chizuk Yomi) and "Also apply filter to matching conversations". Click "Create filter".</li>' +
      '<li>Go to script.google.com (same Gmail) and click "New project". Delete what is there.</li>' +
      '<li>Tap "Copy the Gmail script" here, paste it in, and click save.</li>' +
      '<li>Pick "setup" next to the Run button and click Run. Allow access (if Google warns, click Advanced → Go to project). Done: it learns what time the Chizuk comes and only looks then.</li></ol>';
    var copyBtn = '<div class="actions"><button class="btn' + (on ? "" : " primary") + '" data-czs="copy">Copy the Gmail script</button></div>';
    return '<section class="sg" id="cz-panel"><div class="sg-head"><h3>Daily Chizuk</h3><span class="pill' + (on ? "" : " off") + '">' + (on ? "Connected" : "Not set up") + '</span></div>' +
      (on
        ? '<p class="help">Claude brings the sheets in from your Gmail every night. Chizuk Yomi shows from 9 AM and Hilchos Shabbos from 1 PM, each with a ping (when reminders are on) and full screen once. Last sheet: ' + esc(enOf(items[0].day)) + '.</p>' +
          '<details><summary>Other way: your own Gmail script</summary>' + copyBtn + steps + '</details>'
        : '<p class="help">Gets the Chizuk Yomi and Hilchos Shabbos emails from your Gmail (they skip the inbox). Set it up once, on a computer, in the Gmail that gets the Chizuk.</p>' +
          '<details><summary>Set it up</summary>' + copyBtn + steps + '</details>') +
      '<p class="sg-msg" id="cz-msg" role="status"></p></section>';
  }
  var body = document.getElementById("sheet-body");
  if (body) new MutationObserver(function () {
    if (document.getElementById("startdate") && !document.getElementById("cz-panel")) { var bk = document.getElementById("sg-backup"); if (bk) bk.insertAdjacentHTML("afterend", panel()); else body.insertAdjacentHTML("afterbegin", panel()); }
  }).observe(body, { childList: true, subtree: true });
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest('[data-czs="copy"]');
    if (!b) return;
    var msg = document.getElementById("cz-msg"), code = get("limud:code");
    fetch("chizuk-gmail-script.txt", { cache: "no-store" }).then(function (r) { if (!r.ok) throw 0; return r.text(); })
      .then(function (t) { return navigator.clipboard.writeText(t.replace("__LIMUD_CODE__", code || "")); })
      .then(function () { if (msg) msg.textContent = "Script copied (with your recovery code in it). Paste it into script.google.com (step 3)."; },
        function () { if (msg) msg.textContent = "Couldn't copy. Try again, or open the app in Chrome."; });
  });
})();
