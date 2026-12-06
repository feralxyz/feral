/* Hedge Fund Data, below the world: one chapter per signal. Each chapter's figure, label and chart come from the
   page itself as it is served: the tiles in #row and the series in #hf-landing, which the Cloudflare function
   refreshes from the collectors every 30 minutes. Nothing is invented here; with no data a chapter keeps its text. */
(function () {
  "use strict";
  var story = document.querySelector(".hfx");
  var data = document.getElementById("hf-landing");
  if (!story || !data) return;
  var d = document, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, r) { return (r || d).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); };
  var S = [];
  try { S = JSON.parse(data.textContent); } catch (e) { /* the chapters keep their text */ }
  var NS = "http://www.w3.org/2000/svg";

  var fmt = function (v) {
    var a = Math.abs(v), s = v < 0 ? "−" : "";
    if (a >= 1e9) return s + (a / 1e9).toFixed(a >= 1e10 ? 1 : 2) + "bn";
    if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2) + "m";
    if (a >= 1e4) return s + (a / 1e3).toFixed(1) + "k";
    if (a >= 100) return s + Math.round(a).toLocaleString("en-US");
    return s + (+a.toFixed(2)).toString();
  };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  /* labels for bars when a tile's title lists them, e.g. "…: North America 706, Europe 39, …" */
  function labels(title, n) {
    var m = (title || "").split(":")[1];
    if (!m) return null;
    var parts = m.split(",").map(function (p) { return p.trim().replace(/\s+[\d.,]+[%a-z ]*$/i, ""); });
    return parts.length === n ? parts : null;
  }

  function el(tag, attrs, parent) {
    var e = d.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  /* ---- the charts ---- */
  function plot(box, kind, v, title, col) {
    var W = 640, H = 300, P = { l: 6, r: 56, t: 18, b: 26 };
    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, class: "hfx-svg", role: "img", "aria-label": title || "" });
    var defs = el("defs", {}, svg);
    var gid = "g" + Math.random().toString(36).slice(2, 8);
    var lg = el("linearGradient", { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el("stop", { offset: "0", "stop-color": "rgb(" + col + ")", "stop-opacity": ".32" }, lg);
    el("stop", { offset: "1", "stop-color": "rgb(" + col + ")", "stop-opacity": "0" }, lg);
    var iw = W - P.l - P.r, ih = H - P.t - P.b;
    var tip = d.createElement("div");
    tip.className = "hfx-tip";
    box.appendChild(svg);
    box.appendChild(tip);
    var min = Math.min.apply(null, v), max = Math.max.apply(null, v);

    /* light grid */
    for (var g = 0; g <= 3; g++) el("line", { x1: P.l, x2: W - P.r, y1: P.t + ih * g / 3, y2: P.t + ih * g / 3, class: "hfx-grid" }, svg);

    if (kind === "line") {
      if (min === max) { min -= 1; max += 1; }
      var pad = (max - min) * 0.08; min -= pad; max += pad;
      var X = function (i) { return P.l + iw * i / (v.length - 1); };
      var Y = function (y) { return P.t + ih * (1 - (y - min) / (max - min)); };
      var pts = v.map(function (y, i) { return [X(i), Y(y)]; });
      var dd = "M" + pts[0][0].toFixed(1) + "," + pts[0][1].toFixed(1);
      for (var i = 0; i < pts.length - 1; i++) {
        var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
        dd += "C" + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + "," + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) + " " +
          (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + "," + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) + " " + p2[0].toFixed(1) + "," + p2[1].toFixed(1);
      }
      el("path", { d: dd + "L" + X(v.length - 1) + "," + (P.t + ih) + "L" + P.l + "," + (P.t + ih) + "Z", fill: "url(#" + gid + ")", class: "hfx-area" }, svg);
      var line = el("path", { d: dd, class: "hfx-line", stroke: "rgb(" + col + ")" }, svg);
      var last = pts[pts.length - 1];
      el("circle", { cx: last[0], cy: last[1], r: 9, class: "hfx-halo", fill: "rgb(" + col + ")" }, svg);
      el("circle", { cx: last[0], cy: last[1], r: 3.5, fill: "rgb(" + col + ")", class: "hfx-dot" }, svg);
      var tl = el("text", { x: W - P.r + 10, y: last[1] + 4, class: "hfx-lab" }, svg);
      tl.textContent = fmt(v[v.length - 1]);
      var hi = el("text", { x: W - P.r + 10, y: P.t + 4, class: "hfx-lab dim" }, svg); hi.textContent = fmt(Math.max.apply(null, v));
      var lo = el("text", { x: W - P.r + 10, y: P.t + ih, class: "hfx-lab dim" }, svg); lo.textContent = fmt(Math.min.apply(null, v));
      try { var len = line.getTotalLength(); line.style.strokeDasharray = len; line.style.strokeDashoffset = len; line.dataset.len = len; } catch (e) { /* drawn whole */ }
      /* reading along the line */
      var cross = el("line", { y1: P.t, y2: P.t + ih, class: "hfx-cross" }, svg);
      var dot = el("circle", { r: 4.5, class: "hfx-hov", fill: "rgb(" + col + ")" }, svg);
      svg.addEventListener("pointermove", function (e) {
        var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W;
        var i = Math.max(0, Math.min(v.length - 1, Math.round((x - P.l) / iw * (v.length - 1))));
        cross.setAttribute("x1", pts[i][0]); cross.setAttribute("x2", pts[i][0]);
        dot.setAttribute("cx", pts[i][0]); dot.setAttribute("cy", pts[i][1]);
        var back = v.length - 1 - i;
        tip.innerHTML = "<b>" + fmt(v[i]) + "</b>" + (back ? back + " back" : "latest");
        tip.style.left = (pts[i][0] / W * 100) + "%";
        tip.style.top = (pts[i][1] / H * 100) + "%";
        box.classList.add("hov");
      });
      svg.addEventListener("pointerleave", function () { box.classList.remove("hov"); });
    } else {
      var pm = kind === "pm";
      var top = pm ? Math.max(Math.abs(min), Math.abs(max)) || 1 : max || 1;
      var zero = pm ? P.t + ih / 2 : P.t + ih;
      var span = pm ? ih / 2 : ih;
      var bw = iw / v.length, gap = Math.min(10, bw * 0.28);
      var names = labels(title, v.length);
      v.forEach(function (y, i) {
        var h = Math.max(1.5, Math.abs(y) / top * span);
        var x = P.l + i * bw + gap / 2;
        var r = el("rect", { x: x.toFixed(1), y: (y >= 0 ? zero - h : zero).toFixed(1), width: (bw - gap).toFixed(1), height: h.toFixed(1), rx: Math.min(4, (bw - gap) / 3),
          class: "hfx-bar" + (pm ? (y >= 0 ? " up" : " dn") : ""), style: "--i:" + i + ";transform-origin:" + (x + (bw - gap) / 2).toFixed(1) + "px " + zero + "px" }, svg);
        if (!pm) r.setAttribute("fill", "rgb(" + col + ")");
        r.addEventListener("pointerenter", function () {
          tip.innerHTML = "<b>" + fmt(y) + "</b>" + (names ? esc(names[i]) : "");
          tip.style.left = ((x + (bw - gap) / 2) / W * 100) + "%";
          tip.style.top = ((y >= 0 ? zero - h : zero + h) / H * 100) + "%";
          box.classList.add("hov");
        });
        r.addEventListener("pointerleave", function () { box.classList.remove("hov"); });
        if (names && v.length <= 8) {
          var t = el("text", { x: (x + (bw - gap) / 2).toFixed(1), y: H - 6, class: "hfx-lab dim mid" }, svg);
          t.textContent = names[i].length > 14 ? names[i].slice(0, 13) + "…" : names[i];
        }
      });
      if (pm) el("line", { x1: P.l, x2: W - P.r, y1: zero, y2: zero, class: "hfx-zero" }, svg);
      var hl = el("text", { x: W - P.r + 10, y: P.t + 4, class: "hfx-lab dim" }, svg); hl.textContent = fmt(pm ? top : max);
      if (pm) { var ll = el("text", { x: W - P.r + 10, y: P.t + ih, class: "hfx-lab dim" }, svg); ll.textContent = fmt(-top); }
    }
  }

  /* the big figure counts up to its value, keeping what is around the number */
  function countUp(node) {
    var s = node.textContent, m = s.match(/-?[\d,]*\.?\d+/);
    if (!m || still) return;
    var raw = m[0], to = parseFloat(raw.replace(/,/g, "")), dec = (raw.split(".")[1] || "").length, comma = raw.indexOf(",") >= 0;
    var pre = s.slice(0, m.index), post = s.slice(m.index + raw.length), t0 = 0;
    var step = function (t) {
      if (!t0) t0 = t;
      var k = Math.min(1, (t - t0) / 1400), e = 1 - Math.pow(1 - k, 4), n = to * e;
      var str = dec ? n.toFixed(dec) : Math.round(n).toString();
      if (comma) str = (+str).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
      node.textContent = pre + str + post;
      if (k < 1) requestAnimationFrame(step); else node.textContent = s;
    };
    requestAnimationFrame(step);
  }

  var chs = $$(".hfx-ch");
  chs.forEach(function (ch) {
    var key = ch.getAttribute("data-key"), i = +ch.getAttribute("data-i");
    var tile = $('#row a.ls__t[href="' + key + '/"]');
    var col = getComputedStyle(ch).getPropertyValue("--c").trim() || "236,240,244";
    if (tile) {
      var b = $("b", tile), sp = $("span", tile);
      if (b && b.textContent.trim()) $("[data-big]", ch).textContent = b.textContent.trim();
      if (sp && sp.textContent.trim()) $("[data-what]", ch).textContent = sp.textContent.trim();
      var t = tile.getAttribute("title");
      if (t) $("[data-cap]", ch).textContent = t.split(":")[0];
    }
    var s = S[i];
    if (s && s[1] && s[1].length > 1) {
      plot($("[data-plot]", ch), s[0], s[1], tile ? tile.getAttribute("title") : "", col);
      ch.classList.add("has-plot");
    }
  });

  /* the board in the intro mirrors the tiles */
  $$(".hfx-board a").forEach(function (a) {
    var tile = $('#row a.ls__t[href="' + a.getAttribute("data-key") + '/"]');
    var b = tile && $("b", tile);
    if (b && b.textContent.trim()) $("b", a).textContent = b.textContent.trim();
  });

  /* reveal, draw and count as each chapter arrives */
  function arrive(ch) {
    if (ch.classList.contains("in")) return;
    ch.classList.add("in");
    var big = $("[data-big]", ch);
    if (big) countUp(big);
    var line = $(".hfx-line", ch);
    if (line && line.dataset.len) {
      if (still || !line.animate) line.style.strokeDashoffset = 0;
      else line.animate([{ strokeDashoffset: line.dataset.len }, { strokeDashoffset: 0 }], { duration: 2200, easing: "cubic-bezier(.65,0,.35,1)", fill: "forwards", delay: 250 });
    }
  }
  var parts = chs.concat($$(".hfx-intro, .hfx-how, .hfx-col, .hfx-end"));
  if ("IntersectionObserver" in window && !still) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { arrive(e.target); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.05 });
    parts.forEach(function (c) { io.observe(c); });
    setTimeout(function () { parts.forEach(function (c) { if (c.getBoundingClientRect().top < innerHeight) arrive(c); }); }, 4000);
  } else {
    parts.forEach(arrive);
  }

  /* the index on the side follows the chapter you are in */
  var idx = $$(".hfx-index a");
  if (idx.length && "IntersectionObserver" in window) {
    var on = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        idx.forEach(function (a) { a.classList.toggle("on", a.getAttribute("href") === "#" + e.target.id); });
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    chs.forEach(function (c) { on.observe(c); });
    var shown = new IntersectionObserver(function (es) { es.forEach(function (e) { $(".hfx-index").classList.toggle("show", e.isIntersecting); }); }, { rootMargin: "-40% 0px -40% 0px" });
    shown.observe($(".hfx-chs"));
  }
})();
