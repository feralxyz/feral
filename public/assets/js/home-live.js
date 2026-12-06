/* The home page (Dec 2026 redesign): fills the page with the latest figures from the site's own pages
   and runs its motion. Sources, all same-site, so nothing here goes stale between deploys:
     /reports/                 the latest close note and the S&P 500 closes (data-spx on each note)
     the latest note page      its figures (risk score, breadth, 10Y...) and the day's moves
     /hedge-fund-data/         the eight live tiles (served with figures from the 30-minute collector)
     /calendar/week/<Monday>/  this week's and next week's high-importance events
     /crypto/bitcoin/          the Bitcoin price, served with the 30-minute figures
   Anything that fails to load keeps its placeholder; the rest of the page is unaffected.
   Shared pieces (cursor, smooth scroll, progress line) come from /assets/js/motion.js. */
(function () {
  var NS = "http://www.w3.org/2000/svg", d = document;
  var RM = matchMedia("(prefers-reduced-motion: reduce)").matches, FINE = matchMedia("(hover:hover) and (pointer:fine)").matches;
  var $ = function (s, r) { return (r || d).querySelector(s); }, $$ = function (s, r) { return [].slice.call((r || d).querySelectorAll(s)); };
  var MINUS = "−";
  var esc = function (s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
  var txt = function (n) { return n ? n.textContent.replace(/\s+/g, " ").trim() : ""; };
  var dir = function (s) { return /^\s*[-−]/.test(s) ? "down" : /^\s*\+/.test(s) ? "up" : ""; };
  function getDoc(u) { return fetch(u, { credentials: "same-origin" }).then(function (r) { if (!r.ok) throw new Error(u + " " + r.status); return r.text(); }).then(function (h) { return new DOMParser().parseFromString(h, "text/html"); }); }

  /* ---------- clock ---------- */
  var nyF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, weekday: "short" });
  function clock() {
    var p = {}; nyF.formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
    var hh = +p.hour % 24, mins = hh * 60 + +p.minute, open = p.weekday !== "Sat" && p.weekday !== "Sun" && mins >= 570 && mins < 960;
    $("#nyt").textContent = (hh < 10 ? "0" : "") + hh + ":" + p.minute + ":" + p.second;
    $("#mkt").textContent = open ? "· US market open" : "· US market closed";
    $("#clockdot").className = "pulse" + (open ? "" : " red");
  }

  /* ---------- headings, labels, nav ---------- */
  $$("[data-split]").forEach(function (el) { el.innerHTML = el.textContent.split(" ").map(function (w, i) { return '<span class="split-w"><span style="--i:' + (i + 1) + '">' + esc(w) + "</span></span>"; }).join(" "); });
  $$(".bar .nav a").forEach(function (a) { if (a.children.length) return; var t = a.textContent; a.innerHTML = '<span class="t" data-t="' + esc(t) + '">' + esc(t) + "</span>"; });
  var GL = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789·—";
  function scramble(el) {
    if (RM || el._s) return; el._s = 1;
    var fin = el.textContent, n = fin.length, f = 0, tot = Math.min(36, 10 + n);
    (function st() { var o = ""; for (var i = 0; i < n; i++) { var c = fin[i]; o += c === " " || i < (f / tot) * n ? c : GL[(Math.random() * GL.length) | 0]; } el.textContent = o; if (++f <= tot) requestAnimationFrame(st); else { el.textContent = fin; el._s = 0; } })();
  }

  /* ---------- sparklines ---------- */
  function mk(n, a) { var e = d.createElementNS(NS, n); for (var k in a) e.setAttribute(k, a[k]); return e; }
  var gid = 0, SPX = null, SPXP = null, SPXD = null;
  function draw(box, t) {
    if (!box || !t || !t[1] || t[1].length < 2) return;
    var w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
    var kind = t[0], dd = t[1];
    var s = mk("svg", { class: "spark", viewBox: "0 0 " + w + " " + h, preserveAspectRatio: "none", "aria-hidden": "true" });
    s.style.setProperty("--d", box.getAttribute("data-delay") || 0);
    if (kind === "line") {
      var lo = Math.min.apply(null, dd), hi = Math.max.apply(null, dd), r = hi - lo || 1, end = box.hasAttribute("data-end"), pad = end ? 14 : 3, wr = end ? w - 16 : w;
      var P = dd.map(function (y, i) { return [(i / (dd.length - 1)) * wr, pad + (1 - (y - lo) / r) * (h - pad * 2)]; });
      var path = "M" + P[0][0].toFixed(1) + " " + P[0][1].toFixed(1);
      for (var i = 0; i < P.length - 1; i++) { var p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2; path += "C" + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + " " + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) + " " + (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + " " + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) + " " + p2[0].toFixed(1) + " " + p2[1].toFixed(1); }
      if (box.hasAttribute("data-area")) {
        var id = "g" + ++gid, g = mk("linearGradient", { id: id, x1: 0, y1: 0, x2: 0, y2: 1 });
        g.appendChild(mk("stop", { offset: 0, "stop-color": "#fff", "stop-opacity": 0.18 })); g.appendChild(mk("stop", { offset: 1, "stop-color": "#fff", "stop-opacity": 0 }));
        var defs = mk("defs", {}); defs.appendChild(g); s.appendChild(defs);
        s.appendChild(mk("path", { class: "a", d: path + "L" + P[P.length - 1][0] + " " + h + "L0 " + h + "Z", fill: "url(#" + id + ")" }));
      }
      s.appendChild(mk("path", { class: "l", d: path, pathLength: 1, stroke: "rgba(242,243,243,.92)" }));
      if (end) { var e = P[P.length - 1], gg = mk("g", { class: "dot" }); gg.appendChild(mk("circle", { class: "ring", cx: e[0], cy: e[1], r: 3.5, fill: "none", stroke: "#fff", "stroke-width": 1 })); gg.appendChild(mk("circle", { cx: e[0], cy: e[1], r: 3.5, fill: "#fff" })); s.appendChild(gg); }
      if (box.id === "spxSpark") SPXP = P;
    } else {
      var n = dd.length, gap = 3, bw = (w - gap * (n - 1)) / n, m = Math.max.apply(null, dd.map(Math.abs)) || 1;
      dd.forEach(function (y, i) {
        var pm = kind === "pm", bh = Math.max(1.5, (Math.abs(y) / m) * (pm ? h / 2 - 1 : h - 1)), yy = pm ? (y >= 0 ? h / 2 - bh : h / 2) : h - bh;
        var rc = mk("rect", { x: i * (bw + gap), y: yy, width: bw, height: bh, rx: 1.5, fill: pm ? (y >= 0 ? "#5be49b" : "#ff6b5e") : "#f2f3f3", "fill-opacity": pm ? 0.85 : i === 0 ? 0.95 : 0.32 });
        if (pm && y < 0) rc.setAttribute("class", "neg"); rc.style.setProperty("--j", i); s.appendChild(rc);
      });
    }
    box.innerHTML = ""; box.appendChild(s);
  }
  var charts = [];
  function chart(box, t) { charts.push([box, t]); draw(box, t); }
  var rt; addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { charts.forEach(function (c) { draw(c[0], c[1]); }); simSize(); }, 200); });

  /* ---------- count-ups ---------- */
  function fmt(v, dec) { return (v < 0 ? MINUS : "") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function count(sec) {
    $$("[data-to]", sec).forEach(function (n) {
      if (n._c) return; n._c = 1; if (RM) return;
      var to = +n.getAttribute("data-to"), dec = +n.getAttribute("data-dec") || 0, pre = n.getAttribute("data-pre") || "", suf = n.getAttribute("data-suf") || "", t0 = performance.now() + 200, dur = 2000;
      (function f(now) { var k = Math.max(0, Math.min(1, (now - t0) / dur)), e = k >= 1 ? 1 : 1 - Math.pow(2, -10 * k); n.textContent = pre + fmt(to * e, dec) + suf; if (k < 1) requestAnimationFrame(f); })(performance.now());
    });
  }
  // "7,297.07" -> data-to with its decimals, so it counts up from zero
  function numAttrs(s, pre, suf) {
    var m = String(s).replace(/,/g, "").match(/^([^\d−-]*)([−-]?\d+(?:\.\d+)?)(.*)$/);
    if (!m) return { html: esc(s) };
    var v = +m[2].replace(MINUS, "-"), dec = (m[2].split(".")[1] || "").length;
    return { html: '<span data-to="' + v + '" data-dec="' + dec + '" data-pre="' + esc((pre || "") + m[1]) + '" data-suf="' + esc(m[3] + (suf || "")) + '">' + esc((pre || "") + s + (suf || "")) + "</span>" };
  }
  function recount(el) { var s = el.closest(".sec"); if (s && s.classList.contains("in")) count(s); }

  /* ---------- reveal on view ---------- */
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      var s = e.target; s.classList.add("in"); count(s);
      $$("[data-scr]", s).forEach(function (l, i) { setTimeout(function () { scramble(l); }, 150 + i * 120); });
      io.unobserve(s);
    });
  }, { threshold: 0.12 });
  $$(".sec").forEach(function (s) { if (s.id !== "top") io.observe(s); });
  setTimeout(function () { $$("#top [data-scr]").forEach(scramble); }, d.documentElement.classList.contains("opening--quick") ? 900 : 2300);

  /* ---------- 3D tilt on the data tiles ---------- */
  d.addEventListener("pointermove", function (e) {
    var c = e.target.closest && e.target.closest(".card"); if (!c) return;
    var r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    c.style.setProperty("--mx", x + "px"); c.style.setProperty("--my", y + "px");
    if (c.hasAttribute("data-tilt") && !RM && FINE) c.style.transform = "rotateX(" + ((0.5 - y / r.height) * 10).toFixed(2) + "deg) rotateY(" + ((x / r.width - 0.5) * 12).toFixed(2) + "deg)";
  }, { passive: true });
  d.addEventListener("pointerout", function (e) { var c = e.target.closest && e.target.closest("[data-tilt]"); if (c && !c.contains(e.relatedTarget)) c.style.transform = ""; });

  /* ---------- the data ---------- */
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var fmtDay = function (iso) { var t = new Date(iso + "T12:00:00Z"); return DAYS[t.getUTCDay()] + " " + t.getUTCDate() + " " + t.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }); };

  function loadNote() {
    return getDoc("/reports/").then(function (doc) {
      var as = $$(".note-list a[data-spx]", doc);
      if (!as.length) throw new Error("no notes");
      var latest = as[0], href = "reports/" + latest.getAttribute("href"), iso = (latest.querySelector("time") || {}).getAttribute ? latest.querySelector("time").getAttribute("datetime") : "";
      var series = as.slice(0, 68).reverse();
      SPX = series.map(function (a) { return +a.getAttribute("data-spx"); });
      SPXD = series.map(function (a) { var t = a.querySelector("time"); return t ? fmtDay(t.getAttribute("datetime")) : ""; });
      var chg = +latest.getAttribute("data-chg"), title = txt(latest.querySelector(".note-list__title"));
      $("#kick").href = href; $("#kickT").textContent = "Close note · " + fmtDay(iso) + " · " + title;
      $("#noteDate").textContent = "Close note · " + fmtDay(iso);
      var nl = $("#noteLink"); nl.href = href; nl.textContent = title;
      $("#spxLast").innerHTML = numAttrs(SPX[SPX.length - 1].toLocaleString("en-US", { minimumFractionDigits: 2 })).html;
      var c = $("#spxChg"); c.className = "chg num " + (chg < 0 ? "down" : "up"); c.textContent = (chg < 0 ? "↓ " : "↑ ") + Math.abs(chg).toFixed(2) + "%";
      $("#noteDot").className = "pulse" + (chg < 0 ? " red" : "");
      chart($("#spxSpark"), ["line", SPX]);
      recount($("#spxLast"));
      return getDoc("/" + href).then(function (note) { fillNote(note, chg); });
    });
  }

  function fillNote(note, spxChg) {
    var lede = txt($(".lede", note));
    if (lede) $("#noteLede").textContent = lede.length > 230 ? lede.slice(0, lede.lastIndexOf(" ", 225)) + "…" : lede;
    var K = {};
    $$(".report__side .kpi__item", note).forEach(function (li) { K[txt($(".kpi__name", li))] = { v: txt($(".kpi__level", li)), c: txt($(".kpi__chg", li)) }; });
    var risk = K["Risk score"], br = K["Breadth"], ust = K["US 10Y yield"] || K["US 10Y"], vix = K["VIX"];
    if (risk) {
      var rv = +risk.v.replace(MINUS, "-");
      var rb = $("#risk"); rb.innerHTML = numAttrs(risk.v).html; rb.className = "num " + (rv < 0 ? "down" : "up");
      $("#riskL").textContent = risk.c;
      // the gauge runs from -1 (left) to +1 (right)
      if (isFinite(rv)) d.documentElement.style.setProperty("--risk-pos", (Math.max(0, Math.min(1, (rv + 1) / 2)) * 100).toFixed(1) + "%");
    }
    if (br) $("#breadth").innerHTML = br.v.replace(/^(\d+)(.*)$/, function (_, a, b) { return numAttrs(a).html + '<span style="color:var(--ink-3)">' + esc(b) + "</span>"; });
    if (ust) $("#ust").innerHTML = numAttrs(ust.v).html;
    recount($("#risk"));

    // the day's moves: "VIX: +17.39%, close 21.67"
    var mv = $$("svg.chart", note).filter(function (s) { return /^The day.s moves/.test(s.getAttribute("aria-label") || ""); })[0];
    var moves = (mv ? $$("g > title", mv) : []).map(function (t) { var m = t.textContent.match(/^(.+?):\s*([+−-][\d.,]+%),\s*close\s*([\d.,]+)/); return m && { n: m[1], c: m[2], v: m[3] }; }).filter(Boolean);
    var hs = [];
    var spxM = moves.filter(function (m) { return m.n === "S&P 500"; })[0];
    hs.push('<a class="hs" href="reports/"><div><span class="lbl">S&amp;P 500</span><b class="num">' + esc(spxM ? spxM.v : SPX[SPX.length - 1].toLocaleString("en-US", { minimumFractionDigits: 2 })) + '</b><i class="num ' + (spxChg < 0 ? "down" : "up") + '">' + (spxChg < 0 ? MINUS : "+") + Math.abs(spxChg).toFixed(2) + '%</i></div><div class="mini" id="heroSpark"></div></a>');
    if (ust) hs.push('<a class="hs" href="reports/"><div><span class="lbl">US 10Y</span><b class="num">' + esc(ust.v) + '</b><i class="num ' + (dir(ust.c) === "down" ? "up" : "down") + '">' + esc(ust.c) + "</i></div></a>");
    if (vix) hs.push('<a class="hs" href="reports/"><div><span class="lbl">VIX</span><b class="num">' + esc(vix.v) + '</b><i class="num ' + (dir(vix.c) === "up" ? "down" : "up") + '">' + esc(vix.c) + "</i></div></a>");
    hs.push('<a class="hs" href="crypto/bitcoin/" id="hsBtc" hidden><div><span class="lbl">Bitcoin</span><b class="num"></b><i class="num"></i></div></a>');
    $("#heroStats").innerHTML = hs.join("");
    chart($("#heroSpark"), ["line", SPX.slice(-30)]);
    if (BTC) showBtc();

    // rows under the note and the ticker
    var rows = moves.filter(function (m) { return m.n !== "S&P 500"; });
    var mx = Math.max.apply(null, rows.map(function (m) { return Math.abs(parseFloat(m.c.replace(MINUS, "-"))); })) || 1;
    $("#rows").innerHTML = rows.map(function (m, i) {
      var c = dir(m.c) || "up", a = Math.abs(parseFloat(m.c.replace(MINUS, "-")));
      return '<div class="row num" style="--i:' + i + '"><span>' + esc(m.n) + "</span><span>" + esc(m.v) + '</span><span class="' + c + '">' + esc(m.c) + '</span><i class="mag ' + c + '" style="--m:' + (a / mx).toFixed(3) + '"></i></div>';
    }).join("");
    var tq = moves.map(function (m) { return '<span class="q num"><b>' + esc(m.n) + "</b>" + esc(m.v) + ' <i class="' + (dir(m.c) || "up") + '">' + esc(m.c) + "</i></span>"; });
    if (ust) tq.splice(1, 0, '<span class="q num"><b>US 10Y</b>' + esc(ust.v) + ' <i class="' + (dir(ust.c) === "down" ? "up" : "down") + '">' + esc(ust.c) + "</i></span>");
    tapeHtml = tq.join(""); fillTape();
  }

  var BTC = null, tapeHtml = "";
  function fillTape() { var b = BTC ? '<span class="q num"><b>Bitcoin</b>' + esc(BTC.v) + ' <i class="' + (dir(BTC.c) || "up") + '">' + esc(BTC.c) + "</i></span>" : ""; var h = tapeHtml + b; if (h) $("#tape").innerHTML = h + h + h; }
  function showBtc() {
    var a = $("#hsBtc"); if (a) { a.hidden = false; $("b", a).textContent = BTC.v; var i = $("i", a); i.textContent = BTC.c; i.className = "num " + (dir(BTC.c) || "up"); }
  }
  function loadBtc() {
    return getDoc("/crypto/bitcoin/").then(function (doc) {
      var li = $$(".kpi__item", doc).filter(function (l) { return txt($(".kpi__name", l)) === "Price"; })[0];
      if (!li) return;
      var v = txt($(".kpi__level", li)), c = txt($(".kpi__chg span", li)) || txt($(".kpi__chg", li)).split(" ")[0];
      BTC = { v: v, c: c };
      $("#btcPx").innerHTML = numAttrs(v).html;
      var ch = $("#btcChg"), dn = dir(c) === "down"; ch.className = "chg num " + (dn ? "down" : "up"); ch.textContent = (dn ? "↓ " : "↑ ") + c.replace(/^[+−-]/, "");
      recount($("#btcPx")); showBtc(); fillTape();
    });
  }

  function loadTiles() {
    return getDoc("/hedge-fund-data/").then(function (doc) {
      var data = []; try { data = JSON.parse(txt($("#hf-landing", doc))); } catch (e) {}
      var LIVE = { jets: 1, power: 1 };
      var html = $$("a.ls__t", doc).map(function (a, i) {
        var name = (a.getAttribute("href") || "").replace(/\/$/, ""), lab = txt($("small", a)), v = txt($("b", a)), c = txt($("span", a));
        return '<a class="card tile" href="hedge-fund-data/' + esc(name) + '/" data-r data-tilt data-cur="Open" style="--i:' + (3 + i) + '" title="' + esc(a.getAttribute("title") || "") + '"><div class="k"><span class="lbl' + (LIVE[name] ? " live" : "") + '">' + (LIVE[name] ? '<i class="pulse"></i>' : "") + esc(lab) + '</span><span class="go2">↗</span></div><div class="v num">' + numAttrs(v).html + '</div><div class="c">' + esc(c) + '</div><div class="s" data-i="' + i + '" data-delay="' + i * 110 + '"></div></a>';
      });
      if (!html.length) return;
      $("#tiles").innerHTML = html.join("");
      $$("#tiles .s").forEach(function (b) { chart(b, data[+b.getAttribute("data-i")]); });
      recount($("#tiles"));
    });
  }

  function mondayOf(t) { var x = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x; }
  function loadCalendar() {
    var m = mondayOf(new Date()), n = new Date(m); n.setUTCDate(n.getUTCDate() + 7);
    var weeks = [m, n].map(function (x) { return "/calendar/week/" + x.toISOString().slice(0, 10) + "/"; });
    return Promise.all(weeks.map(function (u) { return getDoc(u).catch(function () { return null; }); })).then(function (docs) {
      var now = Date.now(), ev = [];
      docs.forEach(function (doc) {
        if (!doc) return;
        $$("tr.cl__row", doc).forEach(function (tr) {
          var t = $("time[datetime]", tr); if (!t) return;
          var at = Date.parse(t.getAttribute("datetime")); if (!(at > now)) return;
          var imp = tr.getAttribute("data-imp");
          ev.push({ at: at, imp: imp, name: txt($(".cl__ev", tr)), meta: txt($(".cl__meta", tr)).replace(/^[^.]*\.\s*/, ""), region: txt($(".cl__region", tr)), prior: txt($(".cl__prior", tr)), ny: txt(t) });
        });
      });
      ev.sort(function (a, b) { return a.at - b.at; });
      var hi = ev.filter(function (e) { return e.imp === "High"; });
      var pick = hi.slice(0, 6);
      if (pick.length < 6) pick = pick.concat(ev.filter(function (e) { return e.imp !== "High"; }).slice(0, 6 - pick.length)).sort(function (a, b) { return a.at - b.at; });
      if (!pick.length) return;
      var dayF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" }), dateF = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", day: "numeric", month: "short" });
      $("#tl").innerHTML = pick.map(function (e, i) {
        var t = new Date(e.at);
        return '<a class="ev' + (e.imp === "High" ? " hot" : "") + '" href="calendar/" data-r style="--i:' + (i + 1) + '"><div class="d">' + dayF.format(t) + "<b>" + dateF.format(t) + '</b></div><div class="t">' + esc(e.name) + "<span>" + esc([e.region, e.ny + " ET", e.prior ? "last " + e.prior : ""].filter(Boolean).join(" · ")) + '</span></div><div class="x num"><span class="cd" data-at="' + e.at + '">—</span><small>to go</small></div></a>';
      }).join("");
      countdowns();
    });
  }
  function countdowns() {
    var now = Date.now();
    $$("[data-at]").forEach(function (n) {
      var s = Math.round((+n.getAttribute("data-at") - now) / 1000);
      if (s <= 0) { n.textContent = "out now"; n.nextSibling.textContent = "released"; return; }
      var dd = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
      n.textContent = (dd ? dd + "d " : "") + (dd || h ? h + "h " : "") + (m < 10 && (dd || h) ? "0" : "") + m + "m " + (x < 10 ? "0" : "") + x + "s";
    });
  }
  function tick() { clock(); countdowns(); }
  tick(); setInterval(tick, 1000);

  [loadNote, loadTiles, loadCalendar, loadBtc].forEach(function (f) { f().catch(function (e) { if (window.console) console.warn("home:", e && e.message); }); });

  /* ---------- S&P chart crosshair ---------- */
  var ch = $("#spxchart");
  ch.addEventListener("pointermove", function (e) {
    if (!SPXP || !SPX) return;
    var r = ch.getBoundingClientRect(), x = e.clientX - r.left, n = SPXP.length, i = Math.max(0, Math.min(n - 1, Math.round((x / SPXP[n - 1][0]) * (n - 1)))), p = SPXP[i], v = SPX[i], c = (SPX[n - 1] / v - 1) * 100;
    $(".xh", ch).style.left = p[0] + "px"; var pt = $(".pt", ch); pt.style.left = p[0] + "px"; pt.style.top = p[1] + "px";
    var tip = $(".tip", ch); tip.style.left = Math.max(80, Math.min(r.width - 80, p[0])) + "px";
    tip.innerHTML = "<b>" + v.toLocaleString("en-US", { minimumFractionDigits: 2 }) + "</b>" + esc(SPXD[i]) + (i < n - 1 ? ' · <span class="' + (c < 0 ? "down" : "up") + '">' + (c < 0 ? MINUS : "+") + Math.abs(c).toFixed(1) + "% since</span>" : " · last close");
  });

  /* ---------- Leagues demo: a made-up session that plays itself ---------- */
  var cv = $("#sim"), cx = cv.getContext("2d"), simT = 0, simRun = false, you = [], idx = [], seed = 7, DP = Math.min(2, devicePixelRatio || 1);
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  function newSim() { you = [0]; idx = [0]; var a = 0, b = 0; for (var i = 1; i < 390; i++) { var m = (rnd() - 0.5) * 0.11 + (i > 200 && i < 260 ? -0.02 : 0); b += m; a += m * 1.6 + (rnd() - 0.48) * 0.07; idx.push(b); you.push(a); } simT = 0; }
  function simSize() { var r = cv.getBoundingClientRect(); cv.width = r.width * DP; cv.height = r.height * DP; cx.setTransform(DP, 0, 0, DP, 0, 0); }
  function simDraw() {
    var W = cv.width / DP, H = cv.height / DP, n = Math.min(390, Math.floor(simT)); cx.clearRect(0, 0, W, H);
    var all = you.concat(idx), lo = Math.min.apply(null, all) - 0.2, hi = Math.max.apply(null, all) + 0.2, X = function (i) { return 30 + (i / 389) * (W - 60); }, Y = function (v) { return 62 + (1 - (v - lo) / (hi - lo)) * (H - 80); };
    cx.strokeStyle = "rgba(255,255,255,.06)"; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(30, Y(0)); cx.lineTo(W - 30, Y(0)); cx.stroke();
    function line(a, col, lw) { cx.strokeStyle = col; cx.lineWidth = lw; cx.beginPath(); for (var i = 0; i <= n && i < a.length; i++) i ? cx.lineTo(X(i), Y(a[i])) : cx.moveTo(X(i), Y(a[i])); cx.stroke(); }
    line(idx, "rgba(255,255,255,.35)", 1); line(you, "#ffffff", 1.6);
    if (n > 0) {
      var j = Math.min(n, 389); cx.fillStyle = "#fff"; cx.beginPath(); cx.arc(X(j), Y(you[j]), 3.2, 0, 7); cx.fill();
      var yv = you[j], iv = idx[j], mm = 570 + j;
      $("#simYou").textContent = (yv >= 0 ? "+" : MINUS) + Math.abs(yv).toFixed(2) + "%"; $("#simYou").className = yv >= iv ? "up" : "down";
      $("#simIdx").textContent = (iv >= 0 ? "+" : MINUS) + Math.abs(iv).toFixed(2) + "%"; $("#simClk").textContent = Math.floor(mm / 60) + ":" + ("0" + (mm % 60)).slice(-2);
    }
  }
  newSim(); simSize();
  new IntersectionObserver(function (es) { simRun = es[0].isIntersecting; }, { threshold: 0.2 }).observe(cv);
  if (RM) { simT = 390; simDraw(); }

  /* ---------- one loop: ticker, bands, header, wordmark, demo ---------- */
  var lastY = scrollY, vel = 0, last = performance.now(), bandX = [], bands = $$("[data-band]"), bar = $("#bar"), word = $("#word"), end = $("#contact"), tape = $("#tape"), tapeX = 0;
  (function loop(now) {
    var dt = Math.min(64, now - last); last = now;
    var y = scrollY; vel += (y - lastY - vel) * 0.2; lastY = y;
    if (!RM) {
      tapeX -= (0.5 + Math.min(8, Math.abs(vel) * 0.3)) * dt / 16.7;
      var tw = tape.scrollWidth / 3; if (tw && -tapeX > tw) tapeX += tw;
      tape.style.transform = "translate3d(" + tapeX.toFixed(1) + "px,0,0)";
      bands.forEach(function (b, i) {
        var dr = +b.getAttribute("data-band"), bw = b.scrollWidth / 2; bandX[i] = (bandX[i] || 0) - dr * (0.6 + Math.abs(vel) * 0.5) * dt / 16.7;
        if (bandX[i] < -bw) bandX[i] += bw; if (bandX[i] > 0) bandX[i] -= bw;
        b.style.transform = "translate3d(" + bandX[i].toFixed(1) + "px,0,0) skewX(" + Math.max(-12, Math.min(12, -vel * 0.25)).toFixed(2) + "deg)";
      });
    }
    bar.classList.toggle("solid", y > 40);
    if (Math.abs(vel) > 2) bar.classList.toggle("hide", vel > 0 && y > innerHeight);
    var r = end.getBoundingClientRect(), f = Math.max(0, Math.min(1, 1 - r.top / innerHeight));
    word.style.setProperty("--fill", f.toFixed(3)); word.style.transform = "translate3d(0," + ((1 - f) * 80).toFixed(1) + "px,0)";
    if (simRun && !RM) { simT += (dt / 16.7) * 1.4; if (simT > 470) newSim(); simDraw(); }
    requestAnimationFrame(loop);
  })(performance.now());
})();
