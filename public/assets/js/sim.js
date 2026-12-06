/* Interview simulator (/interview-simulator/): a timed mock interview, answered out loud.
   Questions come from the technicals pages and Interview Prep (the JSON in #sim-data). Each one has a
   clock; then the model answer, and you rate yourself. Ratings stay in this browser (feral-isim). */
(function () {
  "use strict";
  var box = document.getElementById("isim"), D = document.getElementById("sim-data");
  if (!box || !D) return;
  var data = JSON.parse(D.textContent), KEY = "feral-isim", SECS = data.secs;
  var TOP = {}; data.topics.forEach(function (t) { TOP[t.id] = t; });
  var TR = {}; data.tracks.forEach(function (t) { TR[t.id] = t; });
  function load() { try { var s = JSON.parse(localStorage.getItem(KEY)); return s && typeof s === "object" ? s : {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function mmss(s) { return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }
  var st = load(); st.r = st.r || {}; st.best = st.best || {};
  var track = TR[st.track] ? st.track : data.tracks[0].id, len = [10, 20, 30].indexOf(+st.len) >= 0 ? +st.len : 20;
  var run = null, timer = null;
  var view = box.querySelector(".sim-view");

  /* choose questions: missed first, then unseen, then the rest, spread across the track's topics */
  function draw(n) {
    var rank = { m: 0, undefined: 1, p: 2, n: 3 };
    var pools = TR[track].topics.map(function (tid) {
      return data.qs.filter(function (q) { return q.t === tid; })
        .map(function (q) { return [rank[st.r[q.id]] + Math.random() * 0.9, q]; })
        .sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; });
    });
    for (var i = pools.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = pools[i]; pools[i] = pools[j]; pools[j] = t; }
    /* topics with a missed question go first, so missed questions come back first */
    var miss = function (p) { return p[0] && st.r[p[0].id] === "m" ? 0 : 1; };
    pools.sort(function (a, b) { return miss(a) - miss(b); });
    var out = [];
    for (var k = 0; out.length < n && k < 50; k++) pools.forEach(function (p) { if (out.length < n && p[k]) out.push(p[k]); });
    return out;
  }

  function setup() {
    stop();
    var b = st.best[track + "-" + len];
    view.innerHTML =
      '<div class="sim-set"><div class="sim-set__row"><p class="sim-set__l" id="sim-tl">Track</p><div class="sim-pick" role="group" aria-labelledby="sim-tl">' +
      data.tracks.map(function (t) { return '<button type="button" data-track="' + t.id + '" aria-pressed="' + (t.id === track) + '"><b>' + esc(t.name) + "</b><span>" + esc(t.blurb) + "</span></button>"; }).join("") +
      '</div></div><div class="sim-set__row"><p class="sim-set__l" id="sim-ll">Length</p><div class="sim-pick sim-pick--len" role="group" aria-labelledby="sim-ll">' +
      [10, 20, 30].map(function (m) { return '<button type="button" data-len="' + m + '" aria-pressed="' + (m === len) + '"><b>' + m + " min</b><span>" + m / 2.5 + " questions</span></button>"; }).join("") +
      '</div></div><p class="sim-best">' + (b ? "Your best on this track and length: " + b.n + " nailed of " + b.of + "." : "Two minutes a question. Answer out loud, as you would in the room.") +
      '</p><div class="tc-card__btns"><button type="button" class="tc-b tc-b--show" data-go>Start the interview</button></div></div>';
  }

  function ask() {
    var q = run.qs[run.i], left = SECS;
    view.innerHTML =
      '<div class="sim-run"><div class="sim-clock" aria-hidden="true"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52"></circle><circle class="on" cx="60" cy="60" r="52" pathLength="100" style="stroke-dashoffset:0"></circle></svg><p><b>' + mmss(left) + "</b><span>left</span></p></div>" +
      '<div class="tc-card"><p class="tc-card__meta"><span>Question ' + (run.i + 1) + " of " + run.qs.length + "</span><span>" + esc(TOP[q.t].name) + '</span></p><p class="tc-card__q">' + esc(q.q) + '</p><p class="tc-card__hint">Answer out loud. Stop when you would stop in the room.</p>' +
      '<div class="tc-card__btns"><button type="button" class="tc-b tc-b--show" data-done>I\'ve answered</button><button type="button" class="tc-b" data-quit>End the interview</button></div></div></div>';
    var clock = view.querySelector(".sim-clock"), ring = clock.querySelector(".on"), num = clock.querySelector("b");
    view.querySelector("[data-done]").focus();
    timer = setInterval(function () {
      left--;
      num.textContent = left >= 0 ? mmss(left) : "+" + mmss(-left);
      ring.style.strokeDashoffset = Math.min(100, (1 - Math.max(left, 0) / SECS) * 100);
      clock.classList.toggle("late", left < 20);
      if (left === -1) clock.querySelector("span").textContent = "over";
    }, 1000);
  }

  function answer() {
    stop();
    var q = run.qs[run.i];
    view.querySelector(".tc-card").innerHTML =
      '<p class="tc-card__meta"><span>Question ' + (run.i + 1) + " of " + run.qs.length + "</span><span>" + esc(TOP[q.t].name) + '</span></p><p class="tc-card__q">' + esc(q.q) +
      '</p><div class="tc-card__a">' + q.a.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") + (q.f ? '<p class="tc-follow"><b>They may follow with:</b> ' + esc(q.f) + "</p>" : "") +
      '</div><p class="sim-set__l">How did you do?</p><div class="tc-card__btns sim-rate"><button type="button" class="tc-b tc-b--got" data-rate="n">Nailed it</button><button type="button" class="tc-b tc-b--part" data-rate="p">Partly</button><button type="button" class="tc-b tc-b--again" data-rate="m">Missed it</button></div>';
    view.querySelector("[data-rate]").focus();
  }

  function end() {
    stop();
    var c = { n: 0, p: 0, m: 0 }, done = run.qs.slice(0, run.i);
    done.forEach(function (q) { c[run.got[q.id]]++; });
    if (done.length === run.qs.length) {
      var k = track + "-" + len, b = st.best[k];
      if (!b || c.n > b.n) st.best[k] = { n: c.n, of: done.length };
      save();
    }
    view.innerHTML = '<div class="sim-end"><p class="tc-card__q">' + (done.length ? "Here's how it went." : "Interview ended before the first answer.") + "</p>" +
      (done.length ? '<ul class="sim-score"><li class="n"><b>' + c.n + '</b><span>Nailed</span></li><li class="p"><b>' + c.p + '</b><span>Partly</span></li><li class="m"><b>' + c.m + '</b><span>Missed</span></li></ul>' +
        '<ol class="sim-review">' + done.map(function (q) {
          var r = run.got[q.id];
          return '<li><span><b class="' + r + '">' + { n: "Nailed", p: "Partly", m: "Missed" }[r] + "</b> · " + esc(q.q) + '</span><a href="' + TOP[q.t].href + '">' + esc(TOP[q.t].name) + " →</a></li>";
        }).join("") + "</ol>" : "") +
      '<div class="tc-card__btns"><button type="button" class="tc-b tc-b--show" data-again>Another interview</button><button type="button" class="tc-b" data-setup>Change track or length</button></div></div>';
    view.querySelector("button").focus();
  }

  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  function start() {
    run = { qs: draw(len / 2.5), i: 0, got: {} };
    st.track = track; st.len = len; save();
    box.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    ask();
  }

  view.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-track")) { track = b.getAttribute("data-track"); st.track = track; save(); setup(); return; }
    if (b.hasAttribute("data-len")) { len = +b.getAttribute("data-len"); st.len = len; save(); setup(); return; }
    if (b.hasAttribute("data-go") || b.hasAttribute("data-again")) { start(); return; }
    if (b.hasAttribute("data-setup")) { setup(); return; }
    if (b.hasAttribute("data-done")) { answer(); return; }
    if (b.hasAttribute("data-quit")) { end(); return; }
    var r = b.getAttribute("data-rate");
    if (r) {
      var q = run.qs[run.i]; run.got[q.id] = r; st.r[q.id] = r; save();
      run.i++;
      if (run.i >= run.qs.length) end(); else ask();
    }
  });
  var clear = document.getElementById("isim-clear");
  if (clear) clear.addEventListener("click", function () { st = { r: {}, best: {} }; save(); setup(); clear.textContent = "Cleared"; });
  box.hidden = false;
  var nojs = document.querySelector(".sim-nojs"); if (nojs) nojs.hidden = true;
  setup();
})();
