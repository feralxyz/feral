/* Research map and Tools atoms (Dec 2026): live readings laid over the drawings, which stay as they were.
   Research: a lens in the middle of the constellation (the latest close note, or the section you point at) and
   a live figure under each section's star. Tools: the tool you point at, described under its atom.
   Every figure is read from this site's own pages (window.FeralLive, from hub.js); nothing is invented. */
(function () {
  "use strict";
  var L = window.FeralLive;
  if (!L || window.__mapx) return;
  window.__mapx = 1;
  var d = document, esc = L.esc, txt = L.txt;
  var $ = function (s, r) { return (r || d).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); };
  var still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* run one of hub.js's readers on a page; opts become the element's data-* settings */
  function read(src, kind, opts) {
    var el = d.createElement("div");
    el.dataset.src = src;
    for (var k in opts || {}) el.dataset[k] = opts[k];
    return L.page(src).then(function (doc) { return { doc: doc, html: L.kinds[kind](doc, el) || "" }; });
  }

  /* =================== Research: the constellation =================== */
  var map = $(".tools-map[data-page='research']");
  if (map) research(map);

  function research(map) {
    var CFG = {
      "reports": { src: "../reports/", kind: "notes", opts: { n: 3 }, head: "Latest close notes" },
      "research": { src: "../research/", kind: "library", opts: {}, head: "From the library" },
      "chart-of-the-day": { src: "../chart-of-the-day/", kind: "chart", opts: {}, head: "Today's chart" },
      "central-banks": { src: "../central-banks/", kind: "table", opts: { sel: ".cb-tab", n: 4 }, head: "The four big central banks" },
      "recession-watch": { src: "../recession-watch/", kind: "table", opts: { sel: ".rw-tab", n: 5 }, head: "Recession indicators now" },
      "market-history": { src: "../market-history/", kind: "history", opts: { n: 5 }, head: "The deepest falls since 1928" }
    };
    /* the figure under each star, from the same pages */
    var TAG = {
      "reports": function (doc) {
        var a = $(".note-list a[data-chg]", doc); if (!a) return "";
        var c = +a.getAttribute("data-chg");
        return ["S&P " + (c > 0 ? "+" : c < 0 ? "−" : "") + Math.abs(c).toFixed(2) + "%", c > 0 ? "up" : c < 0 ? "dn" : "", txt($("time", a))];
      },
      "research": function (doc) {
        var seen = {}, n = 0;
        $$('a[type="application/pdf"], a[href$=".pdf"]', doc).forEach(function (a) { var h = a.getAttribute("href"); if (!seen[h]) { seen[h] = 1; n++; } });
        return n ? [n + " reports", "", ""] : "";
      },
      "chart-of-the-day": function (doc) {
        var s = $("svg.chart", doc); if (!s) return "";
        var t = (s.getAttribute("aria-label") || "").split(",")[0].split(":")[0];
        return t ? [t.length > 32 ? t.slice(0, 30) + "…" : t, "", ""] : "";
      },
      "central-banks": function (doc) {
        var r = $(".cb-tab tbody tr", doc); if (!r) return "";
        return [txt($(".cb-bank", r)).split(" ")[0] + " " + txt($(".cb-fig", r)), "", ""];
      },
      "recession-watch": function (doc) {
        var r = $(".rw-tab tbody tr", doc); if (!r) return "";
        var mv = $(".mv", r);
        return [txt($(".rw-name", r)) + " " + txt($(".cb-fig", r)), "", txt($(".rw-sig", r))];
      },
      "market-history": function (doc) {
        var n = $$(".mh-tl__name", doc).length;
        return n ? [n + " episodes since 1928", "", ""] : "";
      }
    };

    var groups = $$(":scope > ol > li", map).map(function (li) {
      return { li: li, key: li.getAttribute("data-key"), label: $(":scope > .tools-map__name", li), kids: $$(":scope > ol > li > a", li) };
    });
    var stage = $(":scope > ol", map);
    if (!stage || groups.length < 3) return;

    /* the live figure under each star */
    groups.forEach(function (g) {
      var f = TAG[g.key], c = CFG[g.key];
      if (!f || !c) return;
      L.page(c.src).then(function (doc) {
        var t = f(doc);
        if (!t || !t[0]) return;
        var s = d.createElement("span");
        s.className = "rx-tag" + (t[1] ? " " + t[1] : "");
        s.setAttribute("aria-hidden", "true");
        s.innerHTML = esc(t[0]) + (t[2] ? "<small>" + esc(t[2]) + "</small>" : "");
        g.label.appendChild(s);
        requestAnimationFrame(function () { s.classList.add("on"); });
      }).catch(function () { /* the star keeps its name */ });
    });

    /* the lens */
    var lens = d.createElement("div");
    lens.className = "rx-lens";
    lens.setAttribute("aria-live", "polite");
    lens.innerHTML = '<svg class="rx-dial" viewBox="0 0 200 200" aria-hidden="true">' + dial() + '</svg><div class="rx-in"><p class="rx-kick"></p><div class="rx-body"></div><a class="rx-go" href="../reports/"></a></div>';
    stage.appendChild(lens);
    var kick = $(".rx-kick", lens), body = $(".rx-body", lens), go = $(".rx-go", lens);

    function dial() {
      var s = '<circle cx="100" cy="100" r="98" class="rx-r1"/><circle cx="100" cy="100" r="91" class="rx-r2"/><g class="rx-ticks">';
      for (var i = 0; i < 120; i++) {
        var a = i * 3 * Math.PI / 180, long = i % 10 === 0, r1 = long ? 84 : 88;
        s += '<line x1="' + (100 + Math.cos(a) * r1).toFixed(2) + '" y1="' + (100 + Math.sin(a) * r1).toFixed(2) + '" x2="' + (100 + Math.cos(a) * 91).toFixed(2) + '" y2="' + (100 + Math.sin(a) * 91).toFixed(2) + '"' + (long ? ' class="l"' : "") + "/>";
      }
      return s + '</g><circle cx="100" cy="100" r="78" class="rx-r3"/>';
    }

    /* keep the lens in the middle of the six stars, sized to the space between them */
    function place() {
      var pts = groups.map(function (g) { var s = g.label.style; return [parseFloat(s.left), parseFloat(s.top)]; }).filter(function (p) { return isFinite(p[0]) && isFinite(p[1]); });
      if (pts.length < 3) return;
      var cx = 0, cy = 0;
      pts.forEach(function (p) { cx += p[0] / pts.length; cy += p[1] / pts.length; });
      var near = Math.min.apply(null, pts.map(function (p) { return Math.hypot(p[0] - cx, p[1] - cy); }));
      var size = Math.max(200, Math.min(380, near * 1.35));
      lens.style.left = cx + "px";
      lens.style.top = cy + "px";
      lens.style.width = lens.style.height = size + "px";
      lens.classList.toggle("small", size < 280);
    }
    /* names that land on each other are moved apart, and kept inside the map */
    var kids = groups.reduce(function (a, g) { return a.concat(g.kids); }, []);
    function declutter() {
      var box = map.getBoundingClientRect();
      var k = stage.getBoundingClientRect().width / (stage.offsetWidth || 1) || 1;
      kids.forEach(function (a) {
        var r = a.getBoundingClientRect();
        if (!r.width) return;
        var lo = Math.max(box.left, 0) + 6, hi = Math.min(box.right, d.documentElement.clientWidth) - 6;
        var dx = r.left < lo ? lo - r.left : r.right > hi ? hi - r.right : 0;
        if (dx) a.style.left = parseFloat(a.style.left) + dx / k + "px";
      });
      var rs = kids.map(function (a) { return { a: a, r: a.getBoundingClientRect() }; }).filter(function (x) { return x.r.width; }).sort(function (p, q) { return p.r.top - q.r.top; });
      for (var i = 0; i < rs.length; i++) for (var j = i + 1; j < rs.length; j++) {
        var p = rs[i].r, q = rs[j].r;
        if (p.left < q.right - 2 && q.left < p.right - 2 && p.top < q.bottom - 1 && q.top < p.bottom - 1) {
          var dy = p.bottom - q.top + 3;
          rs[j].a.style.top = parseFloat(rs[j].a.style.top) + dy / k + "px";
          rs[j].r = rs[j].a.getBoundingClientRect();
        }
      }
    }
    place();
    declutter();
    setInterval(function () { place(); declutter(); }, 400);
    addEventListener("resize", place);

    /* what the lens shows */
    var shown = null, timer = 0;
    function show(key, tool) {
      var id = (key || "") + "|" + (tool ? tool.textContent : "");
      if (id === shown) return;
      shown = id;
      clearTimeout(timer);
      timer = setTimeout(function () {
        var c = CFG[key || "reports"] || CFG.reports;
        var g = groups.filter(function (x) { return x.key === (key || "reports"); })[0];
        lens.classList.add("swap");
        read(c.src, c.kind, c.opts).then(function (r) {
          if (shown !== id) return;
          var gname = g ? g.label.firstChild.textContent.trim() : "";
          kick.textContent = !key ? "Latest close notes" : tool ? gname + " · " + tool.textContent : c.head;
          body.innerHTML = r.html || "";
          body.className = "rx-body k-" + c.kind;
          go.href = tool ? tool.getAttribute("href") : g ? g.label.getAttribute("href") : c.src;
          go.textContent = "Open " + (tool ? tool.textContent : gname);
          lens.classList.remove("swap");
          lens.classList.add("on");
        }).catch(function () { lens.classList.remove("swap"); });
      }, key ? 90 : 260);
    }

    /* which star the drawing has lit: the one group whose name is lit, and if only one of its links is lit, that link */
    function picked() {
      if (!map.classList.contains("has-pick")) return null;
      for (var i = 0; i < groups.length; i++) {
        var g = groups[i];
        if (!g.label.classList.contains("is-on")) continue;
        var on = g.kids.filter(function (a) { return a.classList.contains("is-on"); });
        return { key: g.key, tool: on.length === 1 && g.kids.length > 1 ? on[0] : null };
      }
      return null;
    }
    var mo = new MutationObserver(function () { var p = picked(); show(p ? p.key : null, p ? p.tool : null); });
    mo.observe(map, { attributes: true, attributeFilter: ["class"], subtree: true });
    show(null, null);
  }

  /* =================== Tools: the atoms =================== */
  var atoms = $(".atoms");
  if (atoms) tools(atoms);

  function tools(root) {
    /* Guess the Fed's page carries Panic Test's description, so its own opening line is used instead */
    var desc = { "../simulators/guess-the-fed/": Promise.resolve("Ten hidden months from the Fed's history since 1983. You see what the Fed saw. Will it cut, hold or hike?") };
    function about(a) {
      var href = a.getAttribute("href");
      if (desc[href]) return desc[href];
      desc[href] = read(href, "tool").then(function (r) { return r.html; }).catch(function () { return ""; });
      return desc[href];
    }
    function wire() {
      $$(".atom", root).forEach(function (atom) {
        if (atom.dataset.mx) return;
        atom.dataset.mx = 1;
        var foot = $(".atom__foot", atom);
        if (!foot) return;
        var card = d.createElement("div");
        card.className = "ax-card";
        card.setAttribute("aria-live", "polite");
        card.innerHTML = '<b></b><p></p>';
        foot.appendChild(card);
        var b = $("b", card), p = $("p", card), cur = null;
        $$(".atom__tool", atom).forEach(function (a) {
          var on = function () {
            cur = a;
            b.textContent = a.textContent;
            p.textContent = "";
            card.classList.add("on");
            about(a).then(function (html) { if (cur === a) { p.innerHTML = html; } });
          };
          var off = function () { cur = null; card.classList.remove("on"); };
          a.addEventListener("pointerenter", on);
          a.addEventListener("focus", on);
          a.addEventListener("pointerleave", off);
          a.addEventListener("blur", off);
        });
        /* fetch the descriptions while the page is idle, so the first hover is instant */
        var idle = window.requestIdleCallback || function (f) { setTimeout(f, 1500); };
        idle(function () { $$(".atom__tool", atom).forEach(about); });
      });
    }
    wire();
    new MutationObserver(wire).observe(root, { childList: true });
  }
})();
