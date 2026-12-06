/* Getting into finance (/break-into-wall-street/): the contents bar follows the section you're reading, the email
   templates switch and copy, and the checklist keeps its ticks in this browser (feral-guide-check). */
(function () {
  "use strict";
  var root = document.querySelector(".gd");
  if (!root) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* contents: light the section in view */
  var links = $$(".gd-toc a");
  var secs = links.map(function (a) { return document.getElementById(a.getAttribute("href").slice(1)); });
  function spy() {
    var line = innerHeight * 0.35, cur = -1;
    secs.forEach(function (s, i) { if (s && s.getBoundingClientRect().top < line) cur = i; });
    links.forEach(function (a, i) {
      var on = i === cur;
      if (a.classList.contains("on") === on) return;
      a.classList.toggle("on", on);
      if (on) {
        a.setAttribute("aria-current", "true");
        var bar = a.closest(".gd-toc"), r = a.getBoundingClientRect(), b = bar.getBoundingClientRect();
        if (r.left < b.left || r.right > b.right) bar.scrollTo({ left: bar.scrollLeft + r.left - b.left - 24, behavior: "smooth" });
      } else a.removeAttribute("aria-current");
    });
  }
  addEventListener("scroll", spy, { passive: true });
  spy();

  /* email templates */
  var tabs = $$(".gd-tpl__tabs button"), cards = $$(".gd-tpl__card"), st = $(".gd-copy__st"), cur = 0;
  function pick(i) {
    cur = i;
    tabs.forEach(function (t, j) { t.setAttribute("aria-selected", String(j === i)); t.tabIndex = j === i ? 0 : -1; });
    cards.forEach(function (c, j) { c.hidden = j !== i; });
    if (st) st.textContent = "";
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { pick(i); });
    t.addEventListener("keydown", function (e) {
      var k = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!k) return;
      e.preventDefault();
      var n = (i + k + tabs.length) % tabs.length;
      pick(n);
      tabs[n].focus();
    });
  });
  var copy = $(".gd-copy");
  if (copy) copy.addEventListener("click", function () {
    var c = cards[cur], text = "Subject: " + $(".gd-tpl__subj", c).textContent + "\n\n" + $("pre", c).textContent;
    var done = function () { st.textContent = "Copied. Change every [bracket] before you send it."; };
    var fail = function () { st.textContent = "Couldn't copy: select the text and copy it instead."; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fail); else fail();
  });

  /* checklist */
  var KEY = "feral-guide-check", boxes = $$(".gd-check__list input"), saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { saved = {}; }
  var ring = $(".gd-ring__on"), num = $(".gd-ring__n");
  function count() {
    var n = boxes.filter(function (b) { return b.checked; }).length;
    if (num) num.textContent = n;
    if (ring) ring.style.strokeDashoffset = String(100 - n / boxes.length * 100);
  }
  boxes.forEach(function (b) {
    b.checked = !!saved[b.dataset.k];
    b.addEventListener("change", function () {
      saved[b.dataset.k] = b.checked ? 1 : 0;
      try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* not saved, still counts */ }
      count();
    });
  });
  count();
})();
