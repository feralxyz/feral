/* Feral hub pages (Research, Markets, Careers, Tools): the chapters' live previews and the page's motion.
   Every figure shown is read from the linked page on this site as it is served now; when a page cannot be
   read, its chapter keeps the short description written into the hub's HTML. Nothing here is made up. */
(function () {
  "use strict";
  if (window.FeralLive) return;
  var main = document.querySelector("main.hub, .hub");
  var d = document, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, r) { return (r || d).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var txt = function (e) { return e ? e.textContent.replace(/\s+/g, " ").trim() : ""; };
  var own = function (e) { /* an element's own text, without its children's */
    if (!e) return "";
    var s = "";
    e.childNodes.forEach(function (n) { if (n.nodeType === 3) s += n.textContent; });
    return s.replace(/\s+/g, " ").trim() || txt(e);
  };
  var dir = function (s) { return /^[−-]/.test(s) ? "dn" : /^\+/.test(s) ? "up" : ""; };

  /* ---- reading the linked pages (each fetched once) ---- */
  var cache = {};
  function page(u) {
    if (!cache[u]) cache[u] = fetch(u, { credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (t) { return new DOMParser().parseFromString(t, "text/html"); });
    return cache[u];
  }

  /* ---- the hero's figures, filled in as the chapters read their pages ---- */
  function stat(key, value) {
    $$('[data-stat="' + key + '"]').forEach(function (el) {
      var b = $("b", el);
      if (!b || value == null || value === "") return;
      b.textContent = value;
      el.hidden = false;
      el.classList.add("on");
    });
  }

  function rows(list) {
    return '<ul class="hc-rows">' + list.map(function (r, i) {
      return '<li style="--i:' + i + '"><span class="hc-name">' + esc(r[0]) + (r[3] ? "<small>" + esc(r[3]) + "</small>" : "") + "</span>" +
        '<span class="hc-fig">' + esc(r[1] || "") + "</span>" +
        '<span class="hc-chg ' + dir(r[2] || "") + '">' + esc(r[2] || "") + "</span></li>";
    }).join("") + "</ul>";
  }

  /* ---- one function per kind of preview: (the page, the card's element) -> HTML ---- */
  var KIND = {
    notes: function (doc, el) {
      var a = $$(".note-list a[data-chg]", doc);
      if (!a.length) return "";
      stat("notes", a.length.toLocaleString("en-US"));
      var base = new URL(el.dataset.src, location.href);
      $$("[data-latest]").forEach(function (l) { l.href = new URL(a[0].getAttribute("href"), base).href; });
      var n = +el.dataset.n || 5;
      return rows(a.slice(0, n).map(function (x) {
        var c = +x.getAttribute("data-chg");
        return [txt($(".note-list__title", x)), "S&P " + (+x.getAttribute("data-spx")).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
          (c > 0 ? "+" : c < 0 ? "−" : "") + Math.abs(c).toFixed(2) + "%", txt($("time", x))];
      }));
    },
    chart: function (doc, el) {
      var all = $$(el.dataset.sel || "svg.chart", doc);
      var s = all[+el.dataset.i || 0];
      if (!s) return "";
      var cap = (s.getAttribute("aria-label") || "").split(":")[0];
      return '<figure class="hc-chart">' + s.outerHTML + (cap ? "<figcaption>" + esc(cap) + "</figcaption>" : "") + "</figure>";
    },
    table: function (doc, el) {
      var tb = $(el.dataset.sel || "table", doc);
      var tr = (tb ? $$("tbody tr", tb) : []).filter(function (r) { return r.querySelector("td"); });
      if (!tr.length) return "";
      if (el.dataset.count) {
        var ct = el.dataset.countSel ? $(el.dataset.countSel, doc) : tb;
        var cn = ct ? $$("tbody tr", ct).filter(function (r) { return r.querySelector("td"); }).length : 0;
        if (cn) stat(el.dataset.count, cn.toLocaleString("en-US"));
      }
      return rows(tr.slice(0, +el.dataset.n || 6).map(function (r) {
        var name = $(".cl__ev", r) || $(".cb-bank", r) || $("th a", r) || $("td a", r) || $("th", r);
        var fig = $(".cb-fig", r) || $(".cs-price", r) || $("td.num", r) || $("td", r);
        var mv = $(".mv", r) || $(".cs-day span", r), chg = "";
        if (mv) {
          chg = txt(mv);
          var nx = mv.nextSibling;
          if (nx && nx.nodeType === 3 && /^\s*bp/.test(nx.textContent)) chg += " bp";
        }
        var sub = $(".rw-sig", r);
        if ($(".cg-top", r)) { fig = $(".cs-cap", r); sub = $(".cg-top", r); }
        return [own(name), own(fig), chg, sub ? txt(sub) : ""];
      }));
    },
    kpi: function (doc, el) {
      var k = $$(".kpi__item", doc);
      if (!k.length) return "";
      /* data-stat-kpi="Price:btc" puts the item named Price into the hero figure btc */
      (el.dataset.statKpi || "").split(",").forEach(function (pair) {
        var p = pair.split(":");
        var hit = p[1] && k.filter(function (x) { return txt($(".kpi__name", x)) === p[0]; })[0];
        if (hit) stat(p[1], txt($(".kpi__level", hit)));
      });
      return rows(k.slice(0, +el.dataset.n || 6).map(function (x) {
        return [txt($(".kpi__name", x)), txt($(".kpi__level", x)), txt($(".kpi__chg", x))];
      }));
    },
    history: function (doc, el) {
      var e = $$(".mh-tl__name", doc).map(function (n) {
        var a = n.closest("a") || n.parentNode;
        var f = txt($(".mh-tl__fall", a));
        return { n: txt(n), y: txt($(".mh-tl__years", a)), f: f, v: Math.abs(parseFloat(f.replace("−", "-").replace(/[^\d.-]/g, ""))) || 0 };
      });
      if (!e.length) return "";
      stat("episodes", e.length);
      var top = e.slice().sort(function (a, b) { return b.v - a.v; }).slice(0, +el.dataset.n || 6);
      var max = top[0].v || 1;
      return '<ul class="hc-bars">' + top.map(function (x, i) {
        return '<li style="--i:' + i + ';--w:' + (x.v / max * 100).toFixed(1) + '%"><span class="hc-name">' + esc(x.n) + "<small>" + esc(x.y) + '</small></span><span class="hc-bar"><i></i></span><span class="hc-chg dn">' + esc(x.f) + "</span></li>";
      }).join("") + "</ul>";
    },
    library: function (doc) {
      var pdf = $$('a[type="application/pdf"], a[href$=".pdf"]', doc);
      var seen = {};
      pdf = pdf.filter(function (a) { var h = a.getAttribute("href"); if (seen[h]) return false; seen[h] = 1; return true; });
      if (pdf.length) stat("reports", pdf.length.toLocaleString("en-US"));
      var lead = $(".lib-lead__title", doc);
      var out = lead ? '<p class="hc-kick">Latest report</p><p class="hc-quote">' + esc(txt(lead)) + "</p>" : "";
      var items = $$("a", doc).filter(function (a) { return $(".lib-res__t", a); }).slice(0, 4);
      return out + rows(items.map(function (a) { return [txt($(".lib-res__t", a)), "", txt($(".lib-res__topic", a)), txt($("time", a))]; }));
    },
    cal: function (doc, el) {
      var now = Date.now();
      var ev = $$("tr.cl__row", doc).map(function (r) {
        var t = $("time[datetime]", r);
        return { r: r, t: t ? Date.parse(t.getAttribute("datetime")) : NaN, imp: r.getAttribute("data-imp") };
      }).filter(function (x) { return x.t > now; }).sort(function (a, b) { return a.t - b.t; });
      if (!ev.length) return "";
      var hi = ev.filter(function (x) { return /high/i.test(x.imp || ""); });
      var pick = (hi.length >= 3 ? hi : ev).slice(0, +el.dataset.n || 6);
      stat("events", ev.length);
      return rows(pick.map(function (x) {
        var dt = new Date(x.t);
        var day = dt.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: "America/New_York" });
        var hrs = Math.round((x.t - now) / 36e5);
        return [txt($(".cl__ev", x.r)), day, hrs < 48 ? "in " + hrs + " h" : "in " + Math.round(hrs / 24) + " days", txt($(".cl__region", x.r))];
      }));
    },
    recruit: function (doc, el) {
      var r = $$(".rc-row", doc);
      if (!r.length) return "";
      stat("roles", r.length.toLocaleString("en-US"));
      var open = r.filter(function (x) { return /open|rolling/i.test(x.getAttribute("data-status") || "") || x.closest('[data-month="now"]'); });
      stat("open", open.length.toLocaleString("en-US"));
      return rows((open.length ? open : r).slice(0, +el.dataset.n || 6).map(function (x) {
        return [txt($(".cl__ev", x)), txt($(".rc-when", x)), "", (txt($(".rc-sub", x)).split(".")[0] || "").slice(0, 70)];
      }));
    },
    firms: function (doc, el) {
      var f = $$(".fm-firm", doc);
      if (!f.length) return "";
      stat("firms", f.length);
      var groups = {};
      f.forEach(function (x) { var g = x.getAttribute("data-group") || "other"; groups[g] = (groups[g] || 0) + 1; });
      var names = { bank: "Banks", boutique: "Boutiques", am: "Asset managers", hf: "Hedge funds", trading: "Trading and quant", quant: "Trading and quant" };
      var keys = Object.keys(groups).sort(function (a, b) { return groups[b] - groups[a]; });
      var max = groups[keys[0]];
      return '<ul class="hc-bars">' + keys.map(function (k, i) {
        return '<li style="--i:' + i + ';--w:' + (groups[k] / max * 100).toFixed(1) + '%"><span class="hc-name">' + esc(names[k] || k) + '</span><span class="hc-bar"><i></i></span><span class="hc-fig">' + groups[k] + "</span></li>";
      }).join("") + "</ul>";
    },
    lede: function (doc) {
      var l = $(".lede", doc) || $(".page__head p", doc);
      var h = $$("main h2:not(.visually-hidden):not([class*=dlg])", doc).map(function (h) { return txt(h); })
        .filter(function (s) { return s && !/^(On this page|About this guide|How it works|In the chart|Kept in this browser)$/.test(s); }).slice(0, 6);
      return (l ? '<p class="hc-quote">' + esc(txt(l)) + "</p>" : "") + (h.length ? '<ol class="hc-toc">' + h.map(function (s, i) { return '<li style="--i:' + i + '">' + esc(s) + "</li>"; }).join("") + "</ol>" : "");
    },
    tool: function (doc) {
      var l = $(".lede", doc);
      var m = $('meta[name="description"]', doc);
      var s = l ? txt(l) : m ? (m.getAttribute("content") || "").trim() : "";
      return s ? esc(s.length > 150 ? s.slice(0, 147).replace(/\s+\S*$/, "") + "…" : s) : "";
    }
  };

  /* the same readers, for other pages (the Research map's lens) */
  window.FeralLive = { page: page, kinds: KIND, txt: txt, esc: esc };
  if (!main) return;

  function fill(el) {
    var kind = KIND[el.dataset.live];
    if (!kind || !el.dataset.src) return;
    page(el.dataset.src).then(function (doc) {
      var html = kind(doc, el);
      if (!html) throw new Error("empty");
      el.innerHTML = html;
      el.classList.add("is-live");
      el.closest(".hc") && el.closest(".hc").classList.add("is-live");
    }).catch(function () {
      el.classList.add("is-off");
    });
  }

  /* ---- motion: chapters reveal, cards tilt, the index follows ---- */
  var chapters = $$(".hub-ch");
  var live = $$("[data-live]");
  if ("IntersectionObserver" in window) {
    var seen = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add("in");
        $$("[data-live]", e.target).forEach(function (x) { if (!x.dataset.done) { x.dataset.done = 1; fill(x); } });
        seen.unobserve(e.target);
      });
    }, { rootMargin: "0px 0px 25% 0px", threshold: 0.01 });
    chapters.forEach(function (c) { seen.observe(c); });
    $$(".hub-tools .tl").forEach(function (c) { seen.observe(c); });
    var idx = $$(".hub-index a");
    if (idx.length) {
      var on = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          idx.forEach(function (a) { a.classList.toggle("on", a.getAttribute("href") === "#" + e.target.id); });
        });
      }, { rootMargin: "-45% 0px -50% 0px" });
      chapters.forEach(function (c) { if (c.id) on.observe(c); });
    }
  } else {
    chapters.forEach(function (c) { c.classList.add("in"); });
  }
  /* hero stats read their pages straight away */
  live.forEach(function (x) { if (x.hasAttribute("data-now") && !x.dataset.done) { x.dataset.done = 1; fill(x); } });
  /* if nothing has drawn after a while (a background tab, an old browser), show everything */
  setTimeout(function () {
    chapters.forEach(function (c) { c.classList.add("in"); });
    live.forEach(function (x) { if (!x.dataset.done) { x.dataset.done = 1; fill(x); } });
  }, 6000);

  /* the title, letter by letter */
  var t = $(".hub-title");
  if (t && !still && !t.dataset.split) {
    t.dataset.split = 1;
    var s = t.textContent;
    t.setAttribute("aria-label", s);
    t.innerHTML = s.split("").map(function (ch, i) { return '<span aria-hidden="true" style="--i:' + i + '">' + (ch === " " ? "&nbsp;" : esc(ch)) + "</span>"; }).join("");
  }

  if (still || !matchMedia("(hover:hover) and (pointer:fine)").matches) return;
  $$(".hc, .tl").forEach(function (c) {
    c.addEventListener("pointermove", function (e) {
      var r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      c.style.setProperty("--rx", (-y * 5).toFixed(2) + "deg");
      c.style.setProperty("--ry", (x * 7).toFixed(2) + "deg");
      c.style.setProperty("--mx", (e.clientX - r.left) + "px");
      c.style.setProperty("--my", (e.clientY - r.top) + "px");
    });
    c.addEventListener("pointerleave", function () { c.style.setProperty("--rx", "0deg"); c.style.setProperty("--ry", "0deg"); });
  });
  /* the hero drifts back as you leave it */
  var hero = $(".hub-hero");
  if (hero) {
    var tick = function () {
      var p = Math.min(1, Math.max(0, scrollY / (hero.offsetHeight || 1)));
      hero.style.setProperty("--p", p.toFixed(3));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
})();
