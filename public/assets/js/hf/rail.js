/* Hedge Fund Data detail pages: a "Signals" button beside the page's title that opens a panel to move between
   the eight signals, each with its latest figure read from the Hedge Fund Data page as it is served. */
(function () {
  "use strict";
  if (window.__hfRail) return;
  window.__hfRail = 1;
  var d = document;
  var SETS = [["ships", "Ships"], ["orbit", "From orbit"], ["jets", "Corporate jets"], ["attention", "Attention"], ["predictions", "Prediction markets"], ["positioning", "Positioning"], ["insiders", "Insiders and contracts"], ["power", "Power and passengers"]];
  var COL = ["236,240,244", "250,221,176", "250,194,137", "250,167,155", "250,154,191", "220,175,252", "174,190,252", "152,222,252"];
  var here = (location.pathname.match(/hedge-fund-data\/([a-z]+)/) || [])[1];
  var h1 = d.querySelector('[role="heading"][aria-level="1"]');
  if (!h1) return;
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  var btn = d.createElement("button");
  btn.type = "button";
  btn.className = "hfr-btn";
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-controls", "hfr");
  btn.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="1.5" width="5" height="5" rx="1.2"/><rect x="9.5" y="1.5" width="5" height="5" rx="1.2"/><rect x="1.5" y="9.5" width="5" height="5" rx="1.2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1.2"/></svg><span>Signals</span>';
  h1.insertAdjacentElement("afterend", btn);

  var panel = d.createElement("div");
  panel.id = "hfr";
  panel.className = "hfr";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "The eight signals");
  panel.hidden = true;
  panel.innerHTML = '<div class="hfr-head"><span>Hedge Fund Data</span><a href="../">All signals</a></div><ol class="hfr-list">' +
    SETS.map(function (s, i) {
      return '<li><a href="../' + s[0] + '/" style="--c:' + COL[i] + '"' + (s[0] === here ? ' aria-current="page"' : "") + ' data-key="' + s[0] + '">' +
        '<i aria-hidden="true"></i><span class="hfr-n">' + esc(s[1]) + '<small data-what></small></span><b data-big></b></a></li>';
    }).join("") + '</ol><p class="hfr-foot"><a href="../../">Feral home</a><span>Esc to close</span></p>';
  d.body.appendChild(panel);

  var loaded = false;
  function load() {
    if (loaded) return;
    loaded = true;
    fetch("../", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) {
      if (!t) return;
      var doc = new DOMParser().parseFromString(t, "text/html");
      SETS.forEach(function (s) {
        var tile = doc.querySelector('a.ls__t[href="' + s[0] + '/"]');
        var a = panel.querySelector('[data-key="' + s[0] + '"]');
        if (!tile || !a) return;
        var b = tile.querySelector("b"), sp = tile.querySelector("span");
        if (b) a.querySelector("[data-big]").textContent = b.textContent.trim();
        if (sp) a.querySelector("[data-what]").textContent = sp.textContent.trim();
      });
    }).catch(function () { /* names alone still work */ });
  }

  function place() {
    var r = btn.getBoundingClientRect(), w = Math.min(360, innerWidth - 24);
    panel.style.width = w + "px";
    panel.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left)) + "px";
    panel.style.top = (r.bottom + 10) + "px";
  }
  function open(v) {
    panel.hidden = !v;
    btn.setAttribute("aria-expanded", String(v));
    if (v) {
      load();
      place();
      requestAnimationFrame(function () { panel.classList.add("on"); });
      var cur = panel.querySelector('[aria-current="page"]') || panel.querySelector("a");
      if (cur) cur.focus({ preventScroll: true });
    } else {
      panel.classList.remove("on");
    }
  }
  btn.addEventListener("click", function (e) { e.stopPropagation(); open(panel.hidden); });
  btn.addEventListener("pointerenter", load, { once: true });
  d.addEventListener("click", function (e) { if (!panel.hidden && !panel.contains(e.target)) open(false); });
  d.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) { open(false); btn.focus(); } });
  addEventListener("resize", function () { if (!panel.hidden) place(); });
})();
