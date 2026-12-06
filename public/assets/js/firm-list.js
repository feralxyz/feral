/* Firms (/firms/): search, division filter and "open now", plus closing programmes whose date has passed
   since the page was built. The page is built by scripts/build-firms.ts from the Recruiting calendar. */
(function () {
  "use strict";
  var root = document.querySelector(".fx");
  if (!root) return;
  var ctl = root.querySelector(".fx-ctl"), q = ctl.querySelector("input[type=search]"), only = ctl.querySelector(".fx-open input");
  var count = ctl.querySelector(".fx-count"), none = root.querySelector(".fx-none");
  var firms = [].slice.call(root.querySelectorAll(".fx-firm")), div = "";
  var today = new Date().toISOString().slice(0, 10);
  [].forEach.call(root.querySelectorAll(".fx-p[data-close]"), function (p) {
    if (p.getAttribute("data-close") < today && p.getAttribute("data-st") !== "closed") {
      p.setAttribute("data-st", "closed");
      var s = p.querySelector(".fx-st"); s.className = "fx-st fx-st--closed"; s.textContent = "Closed";
    }
  });
  function norm(s) { return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
  function apply() {
    var words = norm(q.value).split(/\s+/).filter(Boolean), nf = 0, np = 0;
    firms.forEach(function (f) {
      var head = norm(f.querySelector(".fx-firm__head").textContent + " " + (f.querySelector(".fx-line") || { textContent: "" }).textContent), shown = 0;
      [].forEach.call(f.querySelectorAll(".fx-p"), function (p) {
        var text = head + " " + norm(p.textContent);
        var ok = (!div || (" " + p.getAttribute("data-div") + " ").indexOf(" " + div + " ") >= 0) &&
          (!only.checked || p.getAttribute("data-st") === "open") &&
          words.every(function (w) { return text.indexOf(w) >= 0; });
        p.hidden = !ok; if (ok) shown++;
      });
      f.hidden = !shown; if (shown) { nf++; np += shown; }
    });
    [].forEach.call(root.querySelectorAll(".fx-group"), function (g) { g.hidden = !g.querySelector(".fx-firm:not([hidden])"); });
    none.hidden = nf > 0;
    count.textContent = nf + (nf === 1 ? " firm, " : " firms, ") + np + (np === 1 ? " programme" : " programmes");
  }
  [].forEach.call(ctl.querySelectorAll("[data-div]"), function (b) {
    b.addEventListener("click", function () {
      div = b.getAttribute("data-div");
      [].forEach.call(ctl.querySelectorAll("[data-div]"), function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      apply();
    });
  });
  q.addEventListener("input", apply);
  only.addEventListener("change", apply);
  ctl.hidden = false;
  apply();
})();
