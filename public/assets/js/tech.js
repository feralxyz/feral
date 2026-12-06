/* Technicals pages (/break-into-wall-street/technicals/*): the step-through worked example and the practice deck.
   The deck is built from the question list in the page, so the page reads fine without this script.
   Progress is saved in this browser only, under feral-tech-<topic>. */
(function () {
  "use strict";
  var root = document.querySelector(".tc[data-topic]");
  if (!root) return;
  var topic = root.getAttribute("data-topic"), KEY = "feral-tech-" + topic;
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }

  /* worked example: reveal one row at a time */
  var ex = root.querySelector(".tc-ex");
  if (ex) {
    var rows = [].slice.call(ex.querySelectorAll("tbody tr")), shown = 0;
    var next = root.querySelector(".tc-ex__next"), all = root.querySelector(".tc-ex__all"), foot = root.querySelector(".tc-ex__note");
    function paint() {
      rows.forEach(function (r, i) { r.classList.toggle("off", i >= shown); r.classList.toggle("new", i === shown - 1); });
      var done = shown >= rows.length;
      next.disabled = done; next.textContent = shown ? (done ? "Done" : "Next line") : "Start";
      all.hidden = done; if (foot) foot.classList.toggle("off", !done);
    }
    if (next && all && rows.length) {
      ex.classList.add("tc-ex--step");
      next.parentNode.hidden = false;
      next.addEventListener("click", function () { shown++; paint(); });
      all.addEventListener("click", function () { shown = rows.length; paint(); });
      paint();
    }
  }

  /* practice deck */
  var list = root.querySelector(".tc-list"), deck = root.querySelector(".tc-deck");
  if (!list || !deck) return;
  var qs = [].slice.call(list.querySelectorAll(":scope > li")).map(function (li, i) {
    return { i: i, level: li.getAttribute("data-level"), q: li.querySelector(".tc-q").innerHTML, a: li.querySelector(".tc-a").innerHTML };
  });
  var st = load(), filter = "all", order = [], at = 0, open = false;
  var card = deck.querySelector(".tc-card"), dots = deck.querySelector(".tc-dots"), txt = deck.querySelector(".tc-prog");
  function marks() { return st.m || (st.m = {}); }
  function build() {
    var m = marks();
    order = qs.filter(function (q) {
      return filter === "all" || (filter === "again" ? m[q.i] === "again" : q.level === filter);
    }).map(function (q) { return q.i; });
    var rank = { again: 0, undefined: 1, got: 2 };
    if (filter !== "again") order.sort(function (a, b) { return rank[m[a]] - rank[m[b]] || a - b; });
    at = 0; open = false; draw();
  }
  function draw() {
    var m = marks(), got = 0, again = 0;
    qs.forEach(function (q) { if (m[q.i] === "got") got++; if (m[q.i] === "again") again++; });
    txt.textContent = got + " of " + qs.length + " got, " + again + " to go over again";
    dots.innerHTML = qs.map(function (q) {
      return '<i class="' + (m[q.i] || "") + (order[at] === q.i ? " at" : "") + '"></i>';
    }).join("");
    if (!order.length) {
      card.innerHTML = '<p class="tc-card__empty">' + (filter === "again" ? "Nothing marked to go over again. Nice." : "No questions here.") + "</p>";
      return;
    }
    var q = qs[order[at]];
    card.innerHTML =
      '<p class="tc-card__meta"><span>' + (at + 1) + " / " + order.length + "</span><span>" + (q.level === "advanced" ? "Advanced" : "Core") + "</span>" +
      (m[q.i] ? '<span class="tc-card__mk ' + m[q.i] + '">' + (m[q.i] === "got" ? "You got this" : "Going over again") + "</span>" : "") + "</p>" +
      '<p class="tc-card__q">' + q.q + "</p>" +
      (open
        ? '<div class="tc-card__a">' + q.a + '</div><div class="tc-card__btns"><button type="button" class="tc-b tc-b--again" data-mk="again">Go over again</button><button type="button" class="tc-b tc-b--got" data-mk="got">Got it</button></div>'
        : '<p class="tc-card__hint">Say your answer out loud first.</p><div class="tc-card__btns"><button type="button" class="tc-b tc-b--show" data-show>Show answer</button><button type="button" class="tc-b" data-skip>Skip</button></div>');
  }
  function step() { at = (at + 1) % order.length; open = false; draw(); }
  card.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-show")) { open = true; draw(); var a = card.querySelector(".tc-b--got"); if (a) a.focus(); return; }
    if (b.hasAttribute("data-skip")) { step(); return; }
    var mk = b.getAttribute("data-mk");
    if (mk) { marks()[order[at]] = mk; save(st); step(); card.querySelector("button").focus(); }
  });
  [].forEach.call(deck.querySelectorAll("[data-f]"), function (b) {
    b.addEventListener("click", function () {
      filter = b.getAttribute("data-f");
      [].forEach.call(deck.querySelectorAll("[data-f]"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      build();
    });
  });
  deck.querySelector(".tc-reset").addEventListener("click", function () { st = {}; save(st); build(); });
  deck.hidden = false; list.hidden = true;
  var tog = root.querySelector(".tc-seeall");
  if (tog) { tog.hidden = false; tog.addEventListener("click", function () { list.hidden = !list.hidden; tog.textContent = list.hidden ? "See every question and answer" : "Hide the list"; }); }
  build();
})();
