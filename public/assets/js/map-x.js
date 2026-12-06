/* Research and Careers constellations and the Tools atoms (Dec 2026): live readings laid over the drawings, which
   stay as they were. Each constellation gets a lens in the middle and a live figure under each star; the Careers
   lens is the recruiting year as a dial, with a countdown to the next deadline and the reader's own applications.
   Tools: the tool you point at, described under its atom.
   Every figure is read from this site's own pages (window.FeralLive, from hub.js) or, for the reader's own
   applications, from the tracker's copy in this browser; nothing is invented. */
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
  /* the same row and bar markup hub.js draws: [name, figure, change, small] and [name, n] */
  function rows(list) {
    return '<ul class="hc-rows">' + list.map(function (r, i) {
      return '<li style="--i:' + i + '"><span class="hc-name">' + esc(r[0]) + (r[3] ? "<small>" + esc(r[3]) + "</small>" : "") + "</span>" +
        '<span class="hc-fig">' + esc(r[1] || "") + '</span><span class="hc-chg">' + esc(r[2] || "") + "</span></li>";
    }).join("") + "</ul>";
  }
  function bars(list) {
    var max = Math.max.apply(null, list.map(function (x) { return x[1]; }).concat(1));
    return '<ul class="hc-bars">' + list.map(function (x, i) {
      return '<li style="--i:' + i + ";--w:" + (x[1] / max * 100).toFixed(1) + '%"><span class="hc-name">' + esc(x[0]) + '</span><span class="hc-bar"><i></i></span><span class="hc-fig">' + x[1] + "</span></li>";
    }).join("") + "</ul>";
  }

  /* =================== a constellation with a lens in the middle =================== */
  function constellation(map, P) {
    var groups = $$(":scope > ol > li", map).map(function (li) {
      return { li: li, key: li.getAttribute("data-key"), label: $(":scope > .tools-map__name", li), kids: $$(":scope > ol > li > a", li) };
    });
    var stage = $(":scope > ol", map);
    if (!stage || groups.length < 3) return;
    var name = function (g) { return g ? g.label.firstChild.textContent.trim() : ""; };
    var group = function (key) { return groups.filter(function (x) { return x.key === key; })[0]; };
    var from = function (c) { return c.src ? L.page(c.src) : Promise.resolve(null); };

    /* the live figure under each star: [figure, up|dn, small line] */
    groups.forEach(function (g) {
      var f = P.TAG[g.key], c = P.CFG[g.key];
      if (!f || !c) return;
      from(c).then(function (doc) {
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
    lens.className = "rx-lens" + (P.cls ? " " + P.cls : "");
    lens.setAttribute("aria-live", "polite");
    lens.innerHTML = '<svg class="rx-dial" viewBox="0 0 200 200" aria-hidden="true">' + P.dial + '</svg><div class="rx-in"><p class="rx-kick"></p><div class="rx-body"></div><a class="rx-go" href="#"></a></div>';
    stage.appendChild(lens);
    var kick = $(".rx-kick", lens), body = $(".rx-body", lens), go = $(".rx-go", lens);
    if (P.init) P.init($(".rx-dial", lens));

    /* keep the lens in the middle of the stars, sized to the space between them */
    function place() {
      /* on a phone the map is too small to hold it: it sits under the map instead */
      var flat = innerWidth < 900;
      if (flat !== lens.classList.contains("flat")) {
        lens.classList.toggle("flat", flat);
        if (flat) map.parentNode.insertBefore(lens, map.nextSibling); else stage.appendChild(lens);
        lens.style.left = lens.style.top = lens.style.width = lens.style.height = "";
      }
      if (flat) { lens.classList.remove("small"); return; }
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

    /* what the lens shows: the home view, a section, or one of its links */
    var shown = null, timer = 0;
    function show(key, tool) {
      var id = (key || "") + "|" + (tool ? tool.textContent : "");
      if (id === shown) return;
      shown = id;
      clearTimeout(timer);
      timer = setTimeout(function () {
        var c = key ? P.CFG[key] : P.home || P.CFG[P.homeKey];
        var g = group(key || P.homeKey);
        if (!c) return;
        lens.classList.add("swap");
        (c.html ? from(c).then(c.html) : read(c.src, c.kind, c.opts).then(function (r) { return r.html; })).then(function (html) {
          if (shown !== id) return;
          kick.textContent = !key ? P.homeHead : tool ? name(g) + " · " + tool.textContent : c.head;
          body.innerHTML = html || "";
          body.className = "rx-body k-" + (c.kind || key || "home");
          go.href = tool ? tool.getAttribute("href") : g ? g.label.getAttribute("href") : c.src;
          go.textContent = "Open " + (tool ? tool.textContent : name(g));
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

  /* the astrolabe face: two rings, 120 ticks and an inner dashed ring */
  function astrolabe() {
    var s = '<circle cx="100" cy="100" r="98" class="rx-r1"/><circle cx="100" cy="100" r="91" class="rx-r2"/><g class="rx-ticks">';
    for (var i = 0; i < 120; i++) {
      var a = i * 3 * Math.PI / 180, long = i % 10 === 0, r1 = long ? 84 : 88;
      s += '<line x1="' + (100 + Math.cos(a) * r1).toFixed(2) + '" y1="' + (100 + Math.sin(a) * r1).toFixed(2) + '" x2="' + (100 + Math.cos(a) * 91).toFixed(2) + '" y2="' + (100 + Math.sin(a) * 91).toFixed(2) + '"' + (long ? ' class="l"' : "") + "/>";
    }
    return s + '</g><circle cx="100" cy="100" r="78" class="rx-r3"/>';
  }

  /* =================== Research =================== */
  var rmap = $(".tools-map[data-page='research']");
  if (rmap) constellation(rmap, {
    homeKey: "reports", homeHead: "Latest close notes", dial: astrolabe(),
    CFG: {
      "reports": { src: "../reports/", kind: "notes", opts: { n: 3 }, head: "Latest close notes" },
      "research": { src: "../research/", kind: "library", opts: {}, head: "From the library" },
      "chart-of-the-day": { src: "../chart-of-the-day/", kind: "chart", opts: {}, head: "Today's chart" },
      "central-banks": { src: "../central-banks/", kind: "table", opts: { sel: ".cb-tab", n: 4 }, head: "The four big central banks" },
      "recession-watch": { src: "../recession-watch/", kind: "table", opts: { sel: ".rw-tab", n: 5 }, head: "Recession indicators now" },
      "market-history": { src: "../market-history/", kind: "history", opts: { n: 5 }, head: "The deepest falls since 1928" }
    },
    TAG: {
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
        return [txt($(".rw-name", r)) + " " + txt($(".cb-fig", r)), "", txt($(".rw-sig", r))];
      },
      "market-history": function (doc) {
        var n = $$(".mh-tl__name", doc).length;
        return n ? [n + " episodes since 1928", "", ""] : "";
      }
    }
  });

  /* =================== Careers: the recruiting year =================== */
  var cmap = $(".tools-map[data-page='careers']");
  if (cmap) careers(cmap);

  function careers(map) {
    var RC = "../recruiting-calendar/", MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    /* today in New York, as the recruiting calendar and the tracker count it */
    var ny = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
    var today = Date.UTC(ny.getFullYear(), ny.getMonth(), ny.getDate());
    var iso = function (s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ""; };
    var days = function (s) { return Math.round((Date.parse(s) - today) / 864e5); };
    var day = function (s) { var t = new Date(Date.parse(s)); return t.getUTCDate() + " " + MON[t.getUTCMonth()]; };
    var inDays = function (n) { return n === 0 ? "today" : n === 1 ? "tomorrow" : "in " + n + " days"; };
    /* deadlines close at the end of the day in New York */
    var end = function (s) { return Date.parse(s + "T23:59:59-05:00"); };

    /* the calendar's dates, month by month, and how many programmes are open now */
    function season(doc) {
      var ev = [];
      $$("tbody[data-month]", doc).forEach(function (tb) {
        var m = tb.getAttribute("data-month");
        if (!/^\d{4}-\d{2}$/.test(m)) return;
        $$(".rc-row", tb).forEach(function (r) {
          var c = $("[data-close]", r), n = (txt($(".rc-when", r)).match(/\d+/) || [])[0];
          var at = c ? iso(c.getAttribute("data-close")) : n ? m + "-" + ("0" + n).slice(-2) : "";
          if (!at) return;
          ev.push({ iso: at, what: txt($(".rc-what", r)), firm: txt($(".cl__ev", r)), sub: (txt($(".rc-sub", r)).split(".")[0] || "").slice(0, 70) });
        });
      });
      ev.sort(function (a, b) { return a.iso < b.iso ? -1 : 1; });
      return { ev: ev, open: $$('tbody[data-month="now"] .rc-row', doc).length, ahead: ev.filter(function (e) { return days(e.iso) >= 0; }) };
    }
    /* the reader's own applications, as the tracker keeps them in this browser */
    function mine() {
      try { var a = (JSON.parse(localStorage.getItem("feral-tracker")) || {}).apps; return Array.isArray(a) ? a.filter(function (x) { return x && typeof x === "object"; }) : []; } catch (e) { return []; }
    }
    function dates(a) {
      var out = [], dl = a.status === "toapply" ? iso(a.deadline) || iso(a.cal && a.cal.closes) : "";
      if (dl) out.push({ iso: dl, what: "Your deadline", firm: String(a.firm || "").slice(0, 60) });
      if (iso(a.nextDate)) out.push({ iso: a.nextDate, what: String(a.next || "Your next step").slice(0, 60), firm: String(a.firm || "").slice(0, 60) });
      return out;
    }
    function myAhead() {
      return mine().reduce(function (o, a) { return o.concat(dates(a)); }, []).filter(function (e) { return days(e.iso) >= 0; }).sort(function (a, b) { return a.iso < b.iso ? -1 : 1; });
    }
    /* the simulator's table of topics, their questions and tracks */
    function covRows(doc) { var t = $$("table", doc).filter(function (x) { return /Questions/.test(txt($("thead", x))); })[0]; return t ? $$("tbody tr", t) : []; }
    var STAGE = [["toapply", "To apply"], ["applied", "Applied"], ["interview", "Interview"], ["offer", "Offer"]];

    /* the countdown to the next deadline, ticking */
    function clock(to) {
      return '<p class="cr-clock" data-to="' + to + '" aria-hidden="true"></p>';
    }
    function tick() {
      $$(".cr-clock", map).forEach(function (el) {
        var ms = +el.getAttribute("data-to") - Date.now();
        if (ms <= 0) { el.textContent = "Closed"; return; }
        var s = Math.floor(ms / 1000), u = [[Math.floor(s / 86400), "d"], [Math.floor(s / 3600) % 24, "h"], [Math.floor(s / 60) % 60, "m"], [s % 60, "s"]];
        el.innerHTML = u.map(function (x) { return "<span><b>" + ("0" + x[0]).slice(-2) + "</b>" + x[1] + "</span>"; }).join("");
      });
    }
    setInterval(tick, 1000);

    /* the dial: the next twelve months clockwise from the top, this month first; a mark for each date in the calendar
       (filled: a deadline, hollow: an opening) and the reader's own dates in white; the hand is today */
    var cur = new Date(today), y0 = cur.getUTCFullYear(), m0 = cur.getUTCMonth();
    function slot(s) {
      var t = new Date(Date.parse(s)), m = (t.getUTCFullYear() - y0) * 12 + t.getUTCMonth() - m0;
      if (m < 0 || m > 11) return null;
      var dim = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
      return m * 30 + (t.getUTCDate() - .5) / dim * 30;
    }
    function pt(deg, r) { var a = (deg - 90) * Math.PI / 180; return [(100 + Math.cos(a) * r).toFixed(2), (100 + Math.sin(a) * r).toFixed(2)]; }
    function face(s) {
      var count = [], i;
      for (i = 0; i < 12; i++) count.push(0);
      s.ev.forEach(function (e) { var a = slot(e.iso); if (a !== null) count[Math.floor(a / 30)]++; });
      var max = Math.max.apply(null, count.concat(1)), o = '<g class="cr-segs">';
      for (i = 0; i < 12; i++) {
        var p1 = pt(i * 30 + 1.2, 94), p2 = pt(i * 30 + 28.8, 94), lab = pt(i * 30 + 15, 104.5);
        o += '<path pathLength="1" style="--i:' + i + ";--k:" + (count[i] / max).toFixed(2) + '" class="cr-seg' + (count[i] ? " lit" : "") + '" d="M' + p1 + "A94 94 0 0 1 " + p2 + '"/>';
        o += '<text x="' + lab[0] + '" y="' + lab[1] + '" class="cr-mon' + (i === 0 ? " now" : "") + '" style="--i:' + i + '">' + MON[(m0 + i) % 12] + "</text>";
      }
      o += '</g><g class="cr-marks">';
      s.ev.forEach(function (e, j) {
        var a = slot(e.iso); if (a === null) return;
        var c = pt(a, 87.5);
        o += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="1.5" style="--i:' + j + '" class="' + (/open/i.test(e.what) ? "op" : "cl") + (days(e.iso) < 0 ? " past" : "") + '"/>';
      });
      myAhead().forEach(function (e, j) {
        var a = slot(e.iso); if (a === null) return;
        var c = pt(a, 80);
        o += '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="2" style="--i:' + j + '" class="me"/>';
      });
      var now = slot(new Date(today).toISOString().slice(0, 10)), h1 = pt(now, 62), h2 = pt(now, 99);
      return o + '</g><g class="cr-hand"><line x1="' + h1[0] + '" y1="' + h1[1] + '" x2="' + h2[0] + '" y2="' + h2[1] + '"/><circle cx="' + h2[0] + '" cy="' + h2[1] + '" r="2.2"/><circle class="cr-ping" cx="' + h2[0] + '" cy="' + h2[1] + '" r="2.2"/></g>';
    }
    var SEASON = L.page(RC).then(season);

    var CFG = {
      "recruiting-calendar": {
        src: RC, head: "Closing and opening next",
        html: function () {
          return SEASON.then(function (s) {
            return s.ahead.length ? rows(s.ahead.slice(0, 4).map(function (e) { return [e.firm, day(e.iso), inDays(days(e.iso)), e.what + " · " + e.sub]; })) : '<p class="hc-quote">No dated deadlines ahead; see the programmes open on a rolling basis.</p>';
          });
        }
      },
      "firms": { src: "../firms/", kind: "firms", opts: {}, head: "Firms by kind" },
      "interview-prep": {
        src: "../interview-prep/", head: "What moved markets this week",
        html: function (doc) { return rows($$(".ip-topic h3", doc).slice(0, 4).map(function (h) { return [txt(h), "", "", ""]; })); }
      },
      "interview-simulator": {
        src: "../interview-simulator/", head: "Questions in each track",
        html: function (doc) {
          var t = {}, NAME = { "IB": "Investment banking", "S&T": "Sales and trading", "AM/ER": "Asset management, research" };
          covRows(doc).forEach(function (r) {
            var n = +txt($("td.num", r)) || 0;
            $$(".tag", r).forEach(function (g) { var k = txt(g); t[k] = (t[k] || 0) + n; });
          });
          var k = Object.keys(t);
          return k.length ? bars(k.map(function (x) { return [NAME[x] || x, t[x]]; })) : "";
        }
      },
      "break-into-wall-street": { src: "../break-into-wall-street/", kind: "lede", opts: {}, head: "The guide" },
      "application-tracker": {
        head: "Your applications",
        html: function () {
          var a = mine(), next = myAhead()[0];
          if (!a.length) return '<p class="hc-quote">Nothing tracked yet. Add programmes from the Recruiting calendar and your deadlines show on this dial.</p>';
          return bars(STAGE.map(function (s) { return [s[1], a.filter(function (x) { return x.status === s[0]; }).length]; })) +
            (next ? '<p class="cr-mine">' + esc(next.firm) + " · " + esc(next.what) + " " + inDays(days(next.iso)) + "</p>" : "");
        }
      }
    };
    var TAG = {
      "recruiting-calendar": function (doc) {
        var s = season(doc), n = s.ahead.filter(function (e) { return !/open/i.test(e.what); })[0];
        return [s.open + " open now", s.open ? "up" : "", n ? "next deadline " + day(n.iso) : ""];
      },
      "firms": function (doc) { var n = $$(".fm-firm", doc).length; return n ? [n + " firms profiled", "", ""] : ""; },
      "interview-prep": function (doc) {
        var q = $$(".ip-q__cat", doc).length, t = $$(".ip-topic", doc).length;
        return q ? [q + " questions", "", t ? t + " market stories this week" : ""] : "";
      },
      "interview-simulator": function (doc) {
        var n = 0, k = {};
        covRows(doc).forEach(function (r) { n += +txt($("td.num", r)) || 0; $$(".tag", r).forEach(function (g) { k[txt(g)] = 1; }); });
        return n ? [n + " questions", "", Object.keys(k).length + " tracks, timed"] : "";
      },
      "break-into-wall-street": function (doc) { var n = $$("section[id^='pw-']", doc).length; return n ? [n + " chapters", "", "any university, any country"] : ""; },
      "application-tracker": function () {
        var a = mine();
        if (!a.length) return ["Your board is empty", "", "kept in this browser"];
        var by = function (s) { return a.filter(function (x) { return x.status === s; }).length; };
        var parts = STAGE.slice(1).map(function (s) { var n = by(s[0]); return n ? n + " " + s[1].toLowerCase() : ""; }).filter(Boolean);
        return [a.length + " tracked", by("offer") ? "up" : "", parts.join(" · ") || "all still to apply"];
      }
    };

    constellation(map, {
      cls: "rx-lens--season", homeKey: "recruiting-calendar", homeHead: "The recruiting year",
      dial: '<circle cx="100" cy="100" r="98" class="rx-r1"/><circle cx="100" cy="100" r="78" class="rx-r3"/><g class="cr-face"></g>',
      init: function (svg) {
        SEASON.then(function (s) { $(".cr-face", svg).innerHTML = face(s); svg.classList.add("drawn"); }).catch(function () {});
      },
      home: {
        src: RC,
        html: function () {
          return SEASON.then(function (s) {
            var next = s.ahead.filter(function (e) { return !/open/i.test(e.what); })[0], me = myAhead()[0];
            var o = '<p class="cr-big"><b>' + s.open + "</b><span>programmes open now</span></p>";
            if (next) o += '<p class="cr-next">' + esc(next.firm) + " closes " + day(next.iso) + "</p>" + clock(end(next.iso)) + '<span class="visually-hidden">' + inDays(days(next.iso)) + "</span>";
            if (me) o += '<p class="cr-mine">Yours: ' + esc(me.firm) + " · " + esc(me.what) + " " + inDays(days(me.iso)) + "</p>";
            o += '<p class="cr-key" aria-hidden="true"><i class="cl"></i>Deadline<i class="op"></i>Opens' + (me ? '<i class="me"></i>Yours' : "") + "</p>";
            setTimeout(tick, 0);
            return o;
          });
        }
      },
      CFG: CFG, TAG: TAG
    });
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
