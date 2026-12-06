/* Feral redesign (Dec 2026): the motion layer on every page, with /assets/css/redesign.css.
   Smooth wheel scrolling, the custom cursor, reveals, charts that draw in, the cursor light on
   panels, magnetic buttons, the header's New York clock and the footer's wordmark.
   Reduced-motion users get none of the movement; touch devices keep native scrolling and cursor. */
(function () {
  if (window.__rdMotion) return;
  window.__rdMotion = 1;
  var d = document, H = d.documentElement;
  var RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var FINE = matchMedia("(hover:hover) and (pointer:fine)").matches;
  var $ = function (s, r) { return (r || d).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || d).querySelectorAll(s)); };
  function el(tag, cls, html) { var e = d.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }

  function init() {
    var body = d.body, home = H.classList.contains("opening") || !!$("#home-data");

    /* atmosphere */
    if (!$(".rd-grain") && !$(".grain")) { body.appendChild(el("div", "rd-grain")).setAttribute("aria-hidden", "true"); }
    if (!$(".rd-vig") && !$(".vig")) { var v = el("div", "rd-vig"); v.setAttribute("aria-hidden", "true"); body.insertBefore(v, body.firstChild); }
    var prog = $(".rd-prog") || $("#prog");
    if (!prog) { prog = el("div", "rd-prog"); prog.setAttribute("aria-hidden", "true"); body.appendChild(prog); }

    /* header: New York clock, rolling link labels */
    var head = $(".site-header");
    if (head && !$(".rd-clock", head)) {
      var brand = $(".site-header .brand");
      var ck = el("div", "rd-clock", '<i class="rd-pulse red"></i><span>New York <b>--:--</b></span><span class="rd-mkt"></span>');
      ck.setAttribute("aria-hidden", "true");
      if (brand && brand.parentNode) brand.parentNode.insertBefore(ck, brand.nextSibling);
    }
    $$(".site-header .nav__btn, .site-footer .foot__group a").forEach(function (a) {
      if (a.children.length || !a.textContent.trim()) return;
      var t = a.textContent.trim();
      a.innerHTML = '<span class="rd-t"><span data-t="' + t.replace(/"/g, "&quot;") + '">' + t + "</span></span>";
      a.setAttribute("aria-label", a.getAttribute("aria-label") || t);
    });
    var nyF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hour12: false, weekday: "short" });
    function clock() {
      var ck = $(".rd-clock"); if (!ck) return;
      var p = {}; nyF.formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      var hh = +p.hour % 24, mins = hh * 60 + +p.minute, open = p.weekday !== "Sat" && p.weekday !== "Sun" && mins >= 570 && mins < 960;
      $("b", ck).textContent = (hh < 10 ? "0" : "") + hh + ":" + p.minute;
      $(".rd-mkt", ck).textContent = open ? "· market open" : "· market closed";
      $(".rd-pulse", ck).className = "rd-pulse" + (open ? "" : " red");
    }
    clock(); setInterval(clock, 15000);

    /* footer wordmark */
    var foot = $(".site-footer"), word = null;
    if (foot && !$(".rd-word", foot)) { word = el("div", "rd-word", "FERAL"); word.setAttribute("aria-hidden", "true"); foot.appendChild(word); }

    /* glass panels get the cursor light */
    var GLASS = ".report__side,.co-pane>section,.co-split>section,.co-two>section,.fr__panel,.cl-wrap,.fx-latest,.fx-market,.fx-charts,.cotd__fig,.dash-grid>li,.archive__month,.cl__sources,.rd-glass,.card";
    $$(GLASS).forEach(function (g) { g.classList.add("rd-lit"); });
    d.addEventListener("pointermove", function (e) {
      var c = e.target.closest && e.target.closest(".rd-lit"); if (!c) return;
      var r = c.getBoundingClientRect();
      c.style.setProperty("--mx", e.clientX - r.left + "px"); c.style.setProperty("--my", e.clientY - r.top + "px");
    }, { passive: true });

    if (RM) { loopLite(); return; }
    var sweep = null;

    /* reveal what sits below the fold, with a small stagger between neighbours */
    if (!home) {
      var REV = GLASS + ",.page__body>section,.page__body>p,.page__body>figure,.tools-map>ol>li,.atoms>ol>li,.kpi__item,.cotd__day,.archive>section,.co-tabs,.fx-archive,.lg-figs>div,.cs-more";
      var seen = new Set(), fold = innerHeight * 0.92, pending = [];
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          e.target.classList.add("rd-in"); io.unobserve(e.target); drawCharts(e.target);
        });
      }, { threshold: 0.08, rootMargin: "0px 0px -6% 0px" });
      $$(REV, $("main") || body).forEach(function (n) {
        if (seen.has(n) || n.closest(".rd-r") || !n.offsetParent) return;
        var r = n.getBoundingClientRect();
        if (r.top < fold || r.height > innerHeight * 3) return;
        seen.add(n);
        var i = 0, s = n.previousElementSibling; while (s && i < 6) { if (seen.has(s)) i++; s = s.previousElementSibling; }
        n.style.setProperty("--rd-d", (i * 0.07).toFixed(2) + "s");
        n.classList.add("rd-r"); io.observe(n); pending.push(n);
      });
      // a scroll check as well, in case the observer is late (background tabs, fast flings)
      var sweepAt = 0;
      sweep = function (now) {
        if (!pending.length || now - sweepAt < 120) return; sweepAt = now;
        pending = pending.filter(function (n) {
          if (n.classList.contains("rd-in")) return false;
          var r = n.getBoundingClientRect();
          if (r.top < innerHeight * 0.96 && r.bottom > 0) { n.classList.add("rd-in"); io.unobserve(n); drawCharts(n); return false; }
          return true;
        });
      };
      // charts above the fold draw in once the page has settled
      setTimeout(function () { $$("main svg").forEach(function (s) { var r = s.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0 && !s.closest(".rd-r")) drawCharts(s.parentNode); }); }, 350);
    }

    /* charts: a line draws itself in (only plain, undashed lines, so nothing else changes) */
    function drawCharts(root) {
      $$("svg path, svg polyline", root).forEach(function (p) {
        if (p.__rd || !p.getTotalLength) return; p.__rd = 1;
        var cs = getComputedStyle(p);
        if (cs.stroke === "none" || (cs.fill !== "none" && cs.fill !== "rgba(0, 0, 0, 0)") || (cs.strokeDasharray && cs.strokeDasharray !== "none")) return;
        var L; try { L = p.getTotalLength(); } catch (e) { return; }
        if (!(L > 60) || L > 20000) return;
        p.animate([{ strokeDasharray: L + " " + L, strokeDashoffset: L }, { strokeDasharray: L + " " + L, strokeDashoffset: 0 }], { duration: 1800, easing: "cubic-bezier(.65,0,.35,1)" });
      });
    }

    /* magnetic buttons */
    if (FINE) $$("main .btn, .site-header .contact-btn[href$='account/']").forEach(function (b) {
      b.addEventListener("pointermove", function (e) { var r = b.getBoundingClientRect(); b.style.transform = "translate(" + ((e.clientX - r.left - r.width / 2) * 0.22).toFixed(1) + "px," + ((e.clientY - r.top - r.height / 2) * 0.3).toFixed(1) + "px)"; });
      b.addEventListener("pointerleave", function () { b.style.transform = ""; });
    });

    /* custom cursor */
    var C = null, D = null, mx = innerWidth / 2, my = innerHeight / 2, cx = mx, cy = my;
    if (FINE && !$("#cur")) {
      C = body.appendChild(el("div", "rd-cur", "<span>Open</span>")); D = body.appendChild(el("div", "rd-dot"));
      C.setAttribute("aria-hidden", "true"); D.setAttribute("aria-hidden", "true");
      H.classList.add("rd-has-cur");
      addEventListener("pointermove", function (e) { mx = e.clientX; my = e.clientY; if (e.pointerType !== "mouse") { C.classList.add("off"); D.classList.add("off"); } }, { passive: true });
      d.addEventListener("pointerover", function (e) {
        var t = e.target, native = t.closest && t.closest("canvas,.maplibregl-map,input,textarea,select,[contenteditable],.rd-native,iframe");
        C.classList.toggle("off", !!native); D.classList.toggle("off", !!native);
        var big = !native && t.closest && t.closest("main .btn,[data-cur],.dash-grid>li a,.ls__t");
        C.classList.toggle("big", !!big);
        if (big) $("span", C).textContent = big.getAttribute("data-cur") || "Open";
        var link = !native && !big && t.closest && t.closest("a,button,summary,[role=tab],label");
        C.style.width = C.style.height = link ? "54px" : ""; C.style.margin = link ? "-27px 0 0 -27px" : "";
      });
      d.addEventListener("mouseleave", function () { C.classList.add("off"); D.classList.add("off"); });
      d.addEventListener("mouseenter", function () { C.classList.remove("off"); D.classList.remove("off"); });
    }

    /* smooth wheel scrolling: the page glides to where the wheel sends it */
    var cur = scrollY, tgt = scrollY, smooth = false, maxY = 0, own = false;
    function measure() { maxY = Math.max(0, H.scrollHeight - innerHeight); }
    measure(); addEventListener("resize", measure); addEventListener("load", measure);
    function scrollsItself(t, dy) {
      for (var n = t; n && n !== body && n !== H; n = n.parentElement) {
        if (n.matches && n.matches("canvas,.maplibregl-map,iframe,textarea,select,[data-wheel],.rd-native")) return true;
        var s = getComputedStyle(n), oy = s.overflowY;
        if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 1) {
          if ((dy > 0 && n.scrollTop + n.clientHeight < n.scrollHeight - 1) || (dy < 0 && n.scrollTop > 0)) return true;
        }
      }
      return false;
    }
    if (FINE) {
      addEventListener("wheel", function (e) {
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || H.classList.contains("rd-lock")) return;
        if ($(".site-header.is-open") || $("dialog[open]") || scrollsItself(e.target, e.deltaY)) return;
        e.preventDefault(); measure();
        if (!smooth) cur = tgt = scrollY;
        tgt = Math.max(0, Math.min(maxY, tgt + e.deltaY * (e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? innerHeight : 1)));
        smooth = true;
      }, { passive: false });
      addEventListener("scroll", function () { if (own) { own = false; return; } if (!smooth || Math.abs(scrollY - cur) > 3) { smooth = false; cur = tgt = scrollY; } }, { passive: true });
      addEventListener("keydown", function () { smooth = false; });
      addEventListener("pointerdown", function () { smooth = false; });
    }
    // in-page links glide too
    d.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a || e.defaultPrevented) return;
      var id = a.getAttribute("href").slice(1); if (!id) return;
      var t = d.getElementById(id); if (!t || a.closest(".site-header .nav") && $(".site-header.is-open")) return;
      e.preventDefault(); measure();
      var nav = parseFloat(getComputedStyle(H).getPropertyValue("--nav-h")) || 0;
      tgt = Math.max(0, Math.min(maxY, t.getBoundingClientRect().top + scrollY - (home ? 0 : nav + 16)));
      if (FINE) { cur = scrollY; smooth = true; } else scrollTo({ top: tgt, behavior: "smooth" });
      if (history.replaceState) history.replaceState(null, "", "#" + id);
    });

    /* one frame loop for everything that follows the scroll or the pointer */
    var lastY = scrollY, vel = 0, last = performance.now(), hideAt = home ? 1e9 : innerHeight * 0.6;
    function frame(now) {
      var dt = Math.min(64, now - last); last = now;
      if (smooth) {
        cur += (tgt - cur) * (1 - Math.pow(0.9, dt / 16.7));
        if (Math.abs(tgt - cur) < 0.5) { cur = tgt; smooth = false; }
        own = true; scrollTo(0, cur);
      }
      if (sweep) sweep(now);
      var y = scrollY; vel += ((y - lastY) - vel) * 0.2; lastY = y;
      if (prog) prog.style.transform = "scaleX(" + (maxY ? Math.min(1, y / maxY) : 0).toFixed(4) + ")";
      if (head && Math.abs(vel) > 1.5) head.classList.toggle("rd-hide", vel > 0 && y > hideAt);
      if (head && y < 10) head.classList.remove("rd-hide");
      if (word) { var r = word.getBoundingClientRect(); word.style.setProperty("--fill", Math.max(0, Math.min(1, (innerHeight - r.top) / (r.height * 0.9))).toFixed(3)); }
      if (C) { cx += (mx - cx) * 0.2; cy += (my - cy) * 0.2; C.style.transform = "translate3d(" + cx + "px," + cy + "px,0)"; D.style.transform = "translate3d(" + mx + "px," + my + "px,0)"; }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // reduced motion: only the progress line and a filled wordmark
  function loopLite() {
    var prog = $(".rd-prog");
    addEventListener("scroll", function () { var m = H.scrollHeight - innerHeight; if (prog) prog.style.transform = "scaleX(" + (m ? scrollY / m : 0) + ")"; }, { passive: true });
  }

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", init); else init();
})();
