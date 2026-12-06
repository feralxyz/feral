/* Data sources (/sources/): the source ring (every source a point, streaming into Feral at the pace it is read),
   rows that rise in as they scroll into view, and a jump from a point to its row. Reads the rows on the page;
   no data of its own. */
(function () {
  "use strict";
  var root = document.querySelector(".srcx");
  if (!root) return;
  var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* rows rise in */
  var rows = [].slice.call(root.querySelectorAll(".srcx-r, .srcx-g__head"));
  if ("IntersectionObserver" in window && !calm) {
    root.classList.add("srcx--anim");
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    rows.forEach(function (r) {
      var list = r.parentNode.children; r.style.setProperty("--d", ([].indexOf.call(list, r) % 8) * 60 + "ms"); io.observe(r);
    });
  }

  /* the ring */
  var fig = root.querySelector(".srcx-hero"), cv = fig && fig.querySelector("canvas");
  if (!cv || !cv.getContext) return;
  var cx = cv.getContext("2d"), tip = fig.querySelector(".srcx-tip");
  var SPEED = { live: 1, "30m": 0.55, daily: 0.18, fixed: 0.05 };
  var nodes = [];
  [].forEach.call(root.querySelectorAll(".srcx-g:not(.srcx-rules)"), function (g) {
    var c = g.style.getPropertyValue("--c").trim();
    [].forEach.call(g.querySelectorAll(".srcx-r"), function (r) {
      nodes.push({ el: r, c: c, name: r.querySelector(".srcx-r__name").textContent.replace("↗", "").trim(), rate: r.getAttribute("data-rate"), group: g.querySelector("h2").textContent });
    });
  });
  var W = 0, H = 0, R = 0, dpr = 1, parts = [], hover = -1, run = false, t0 = 0;
  function size() {
    var b = fig.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = b.width; H = Math.max(320, Math.min(560, W * 0.62));
    cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + "px";
    var core = fig.querySelector(".srcx-core"); if (core) core.style.top = H / 2 + "px";
    R = Math.min((W / 2 - 34) / 1.18, H * 0.4);
    /* groups sit together round the ring, with a gap between groups */
    var gaps = 0, last = ""; nodes.forEach(function (n) { if (n.group !== last) { gaps++; last = n.group; } });
    var step = (Math.PI * 2) / (nodes.length + gaps), a = -Math.PI / 2; last = "";
    nodes.forEach(function (n, i) {
      if (n.group !== last) { a += step; last = n.group; }
      n.a = a; n.x = W / 2 + Math.cos(a) * R * 1.18; n.y = H / 2 + Math.sin(a) * R; a += step;
      n.ph = i * 0.7;
    });
    /* a label for each group, just outside its arc */
    labels = [];
    nodes.forEach(function (n) {
      var l = labels[labels.length - 1];
      if (!l || l.g !== n.group) labels.push(l = { g: n.group, c: n.c, a0: n.a, a1: n.a }); else l.a1 = n.a;
    });
    labels.forEach(function (l) {
      var a = (l.a0 + l.a1) / 2, x = W / 2 + Math.cos(a) * (R * 1.18 + 30), y = H / 2 + Math.sin(a) * (R + 30);
      l.align = Math.cos(a) > 0.3 ? "left" : Math.cos(a) < -0.3 ? "right" : "center";
      l.x = Math.max(4, Math.min(W - 4, x)); l.y = Math.max(12, Math.min(H - 6, y));
    });
  }
  var labels = [];
  function drawLabels() {
    cx.font = "500 10px Inter, system-ui, sans-serif";
    labels.forEach(function (l) {
      cx.textAlign = l.align; cx.fillStyle = "rgba(" + l.c + ",.75)";
      cx.fillText(l.g.toUpperCase(), l.x, l.y + 3);
    });
  }
  function spawn(n) {
    /* a stream bends towards the centre along a gentle curve */
    var mx = (n.x + W / 2) / 2 + Math.sin(n.a) * R * 0.25, my = (n.y + H / 2) / 2 - Math.cos(n.a) * R * 0.25;
    parts.push({ n: n, t: 0, v: 0.004 + SPEED[n.rate] * 0.006 + Math.random() * 0.002, mx: mx, my: my });
  }
  function at(p) {
    var u = 1 - p.t, n = p.n;
    return [u * u * n.x + 2 * u * p.t * p.mx + p.t * p.t * W / 2, u * u * n.y + 2 * u * p.t * p.my + p.t * p.t * H / 2];
  }
  function frame(now) {
    if (!run) return;
    var time = (now - t0) / 1000;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.clearRect(0, 0, W, H);
    /* faint guides */
    nodes.forEach(function (n, i) {
      cx.strokeStyle = "rgba(" + n.c + "," + (hover === i ? 0.45 : 0.07) + ")"; cx.lineWidth = hover === i ? 1.2 : 1;
      cx.beginPath(); cx.moveTo(n.x, n.y);
      cx.quadraticCurveTo((n.x + W / 2) / 2 + Math.sin(n.a) * R * 0.25, (n.y + H / 2) / 2 - Math.cos(n.a) * R * 0.25, W / 2, H / 2); cx.stroke();
      if (Math.random() < SPEED[n.rate] * 0.09) spawn(n);
    });
    /* particles */
    cx.globalCompositeOperation = "lighter";
    for (var k = parts.length - 1; k >= 0; k--) {
      var p = parts[k]; p.t += p.v;
      if (p.t >= 1) { parts.splice(k, 1); continue; }
      var xy = at(p), al = Math.sin(p.t * Math.PI) * (hover < 0 || nodes[hover] === p.n ? 0.95 : 0.25);
      cx.fillStyle = "rgba(" + p.n.c + "," + al + ")";
      cx.beginPath(); cx.arc(xy[0], xy[1], 1.6, 0, 6.283); cx.fill();
    }
    /* the core glow */
    var g = cx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, R * 0.42);
    g.addColorStop(0, "rgba(140,190,255," + (0.16 + Math.sin(time * 1.6) * 0.04) + ")"); g.addColorStop(1, "rgba(140,190,255,0)");
    cx.fillStyle = g; cx.beginPath(); cx.arc(W / 2, H / 2, R * 0.42, 0, 6.283); cx.fill();
    cx.globalCompositeOperation = "source-over";
    /* the source points, pulsing at their own pace */
    nodes.forEach(function (n, i) {
      var pulse = (Math.sin(time * (1 + SPEED[n.rate] * 5) + n.ph) + 1) / 2, big = hover === i;
      cx.fillStyle = "rgba(" + n.c + "," + (0.12 + pulse * 0.18) + ")";
      cx.beginPath(); cx.arc(n.x, n.y, (big ? 14 : 8) + pulse * 4, 0, 6.283); cx.fill();
      cx.fillStyle = "rgb(" + n.c + ")";
      cx.beginPath(); cx.arc(n.x, n.y, big ? 5 : 3.2, 0, 6.283); cx.fill();
    });
    drawLabels();
    requestAnimationFrame(frame);
  }
  function still() { /* reduced motion: one quiet frame */
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    nodes.forEach(function (n) {
      cx.strokeStyle = "rgba(" + n.c + ",.18)"; cx.beginPath(); cx.moveTo(n.x, n.y); cx.lineTo(W / 2, H / 2); cx.stroke();
      cx.fillStyle = "rgb(" + n.c + ")"; cx.beginPath(); cx.arc(n.x, n.y, 3.5, 0, 6.283); cx.fill();
    });
    drawLabels();
  }
  function near(e) {
    var b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, best = -1, d = 26 * 26;
    nodes.forEach(function (n, i) { var q = (n.x - x) * (n.x - x) + (n.y - y) * (n.y - y); if (q < d) { d = q; best = i; } });
    return best;
  }
  cv.addEventListener("pointermove", function (e) {
    var i = near(e); if (i === hover) return; hover = i;
    cv.style.cursor = i < 0 ? "" : "pointer";
    if (i < 0) { tip.classList.remove("on"); if (calm) still(); return; }
    var n = nodes[i];
    tip.innerHTML = "<b>" + n.name + "</b><span>" + n.group + " · " + n.el.querySelector(".srcx-r__rate").textContent + "</span>";
    tip.style.left = Math.max(90, Math.min(W - 90, n.x)) + "px"; tip.style.top = n.y + "px"; tip.style.setProperty("--c", n.c);
    tip.classList.add("on");
  });
  cv.addEventListener("pointerleave", function () { hover = -1; tip.classList.remove("on"); });
  cv.addEventListener("click", function (e) {
    var i = near(e); if (i < 0) return;
    var r = nodes[i].el;
    r.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
    r.classList.remove("flash"); void r.offsetWidth; r.classList.add("flash");
  });
  size();
  if (calm) { still(); addEventListener("resize", function () { size(); still(); }); return; }
  addEventListener("resize", size);
  var vis = new IntersectionObserver(function (es) {
    var on = es[0].isIntersecting && !document.hidden;
    if (on && !run) { run = true; t0 = performance.now(); requestAnimationFrame(frame); } else if (!on) run = false;
  });
  vis.observe(fig);
  document.addEventListener("visibilitychange", function () { if (document.hidden) run = false; else { vis.unobserve(fig); vis.observe(fig); } });
})();
