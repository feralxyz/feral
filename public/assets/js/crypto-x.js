/* Crypto pages (Dec 2026): a sticky bar of the page's sections, and on coin pages the coins ranked either side.
   The neighbours and their prices are read from /crypto/prices/ as it is served. */
(function () {
  "use strict";
  var main = document.querySelector("main.cs-page");
  if (!main || window.__cx) return;
  window.__cx = 1;
  var d = document;
  var $ = function (s, r) { return (r || d).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var txt = function (e) { return e ? e.textContent.replace(/\s+/g, " ").trim() : ""; };

  /* ---- the section bar ---- */
  var heads = $$(".page__body > section > h2[id], .dd__main > section > h2[id]").filter(function (h) { return h.offsetParent !== null || true; });
  if (heads.length > 2) {
    var nav = d.createElement("nav");
    nav.className = "cx-bar";
    nav.setAttribute("aria-label", "On this page");
    nav.innerHTML = '<ol>' + heads.map(function (h, i) {
      return '<li><a href="#' + h.id + '"><i>' + String(i + 1).padStart(2, "0") + "</i>" + esc(txt(h)) + "</a></li>";
    }).join("") + "</ol>";
    var body = $(".page__body") || $(".dd__main");
    body.insertBefore(nav, body.firstChild);
    main.classList.add("cx-has-bar");
    var links = $$("a", nav);
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          links.forEach(function (a) {
            var on = a.getAttribute("href") === "#" + e.target.id;
            a.classList.toggle("on", on);
            if (on) { var l = a.offsetLeft - nav.clientWidth / 2 + a.offsetWidth / 2; nav.scrollTo({ left: l, behavior: "smooth" }); }
          });
        });
      }, { rootMargin: "-30% 0px -60% 0px" });
      heads.forEach(function (h) { io.observe(h); });
    }
    /* stuck: a stronger glass once it sits under the header */
    var sentinel = d.createElement("i");
    sentinel.className = "cx-sent";
    nav.parentNode.insertBefore(sentinel, nav);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) { nav.classList.toggle("stuck", !es[0].isIntersecting); }, { rootMargin: "-80px 0px 0px 0px" }).observe(sentinel);
    }
  }

  /* ---- coin pages: the coins either side by market value ---- */
  var px = $(".co-px");
  if (!px) return;
  var slug = (location.pathname.match(/crypto\/([^/]+)\//) || [])[1];
  fetch("../prices/", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) {
    if (!t) return;
    var doc = new DOMParser().parseFromString(t, "text/html");
    var tb = doc.querySelector("table.cs-tab tbody");
    if (!tb) return;
    var rows = $$("tr", tb).filter(function (r) { return r.querySelector(".cs-name"); });
    var at = -1;
    rows.forEach(function (r, i) { if ((r.querySelector(".cs-name").getAttribute("href") || "").indexOf("/" + slug + "/") >= 0) at = i; });
    if (at < 0) return;
    var card = function (r, dir) {
      if (!r) return "<span></span>";
      var a = r.querySelector(".cs-name"), href = a.getAttribute("href").replace(/^(\.\.\/)+crypto\//, "../");
      var chg = r.querySelector(".cs-day span");
      return '<a class="cx-peer ' + dir + '" href="' + esc(href) + '"><small>' + (dir === "prev" ? "← Number " : "Number ") + esc(txt(r.querySelector(".cs-rank"))) + (dir === "next" ? " →" : "") + "</small>" +
        "<b>" + esc(txt(a)) + " <span>" + esc(txt(r.querySelector(".cs-sym"))) + "</span></b>" +
        "<em>" + esc(txt(r.querySelector(".cs-price"))) + (chg ? ' <span class="' + esc(chg.className) + '">' + esc(txt(chg)) + "</span>" : "") + "</em></a>";
    };
    var box = d.createElement("nav");
    box.className = "cx-peers";
    box.setAttribute("aria-label", "Coins either side by market value");
    box.innerHTML = card(rows[at - 1], "prev") + '<a class="cx-all" href="../prices/">All ' + rows.length + " coins</a>" + card(rows[at + 1], "next");
    var after = $(".page__body") || $(".dd__main");
    after.appendChild(box);
  }).catch(function () { /* the page stands without it */ });
})();
