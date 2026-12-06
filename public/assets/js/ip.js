/* Interview Prep (/interview-prep/): the live week board, the 60-second update and the question bank tabs.
   Prices come from Feral's own /api/quote (a week = the last five trading sessions). The prompts are
   fixed rules on the size and direction of each move; nothing here is written by AI. */
(function () {
  "use strict";
  var root = document.querySelector(".ipx");
  if (!root) return;
  var M = "−";
  /* sym, name, kind, threshold for a "big" week, and the prompt for an up, down and quiet week */
  var A = [
    ["^GSPC", "S&P 500", "idx", 1.5, "US stocks rose {x} this week. Expect: what drove it, and was it broad or a few big names?", "US stocks fell {x} this week. Expect: was it rates, earnings or growth fears, and is it a buying chance?", "A quiet week for US stocks. Have a view on what would break the range."],
    ["^IXIC", "Nasdaq", "idx", 2, "The Nasdaq gained {x}. Be ready to link it to yields and to the largest technology companies.", "The Nasdaq lost {x}. Long-duration growth stocks feel rate rises first: say whether yields were the cause.", "Technology stocks held steady. Know the next big earnings date."],
    ["^TNX", "US 10-year yield", "yld", 10, "The 10-year yield rose {x}. Say why: inflation data, Fed expectations, or heavy bond supply.", "The 10-year yield fell {x}. Was it weaker data, a dovish Fed, or a rush to safety?", "Long yields barely moved. Know the level and what would push it either way."],
    ["^IRX", "US 3-month bill", "yld", 8, "Short yields rose {x}: markets priced fewer or later Fed cuts. Know what changed their mind.", "Short yields fell {x}: markets priced more Fed cuts. Which data release did that?", "Short rates were steady, so Fed expectations didn't shift much."],
    ["DX-Y.NYB", "US dollar index", "idx", 1, "The dollar strengthened {x}. Connect it to US yields or to risk aversion.", "The dollar weakened {x}. Was it falling US yields or stronger growth elsewhere?", "The dollar was flat. Know the euro and yen levels anyway."],
    ["EURUSD=X", "Euro in dollars", "fx", 1, "The euro gained {x} against the dollar. Compare what the ECB and the Fed are expected to do.", "The euro fell {x} against the dollar. Was it US strength or European weakness?", "Euro-dollar was steady. Know where it trades and the next ECB meeting."],
    ["JPY=X", "Dollar in yen", "fx", 1.5, "The yen weakened {x} against the dollar. The gap with US rates is the first place to look.", "The yen strengthened {x}. Was it Bank of Japan talk, lower US yields or carry trades unwinding?", "The yen was steady. Know the level the market sees as a line for intervention."],
    ["BZ=F", "Brent crude", "cmd", 4, "Oil rose {x}. Split the reasons into supply (producers, disruptions) and demand.", "Oil fell {x}. Supply returning or demand fears? Say which, and what it means for inflation.", "Oil was rangebound. Know the Brent level and the next OPEC+ meeting."],
    ["GC=F", "Gold", "cmd", 2.5, "Gold rose {x}. Check real yields, the dollar and central bank buying.", "Gold fell {x}. Rising real yields or a stronger dollar are the usual reasons.", "Gold was steady. Have one sentence on why investors hold it."],
    ["^VIX", "VIX (fear gauge)", "vol", 15, "The VIX jumped {x}: investors paid up for protection. Name the worry.", "The VIX fell {x}: markets calmed. Ask yourself whether that's complacency.", "Volatility was steady. Know roughly where the VIX sits against its long-run average near 20."],
    ["BTC-USD", "Bitcoin", "crypto", 8, "Bitcoin rose {x}. Know whether it moved with stocks or on its own news.", "Bitcoin fell {x}. Did it fall with risk assets or on crypto-specific news?", "Bitcoin was quiet. Have a short, balanced view if you're asked."],
  ];
  var board = root.querySelector(".ipx-board"), upd = root.querySelector(".ipx-update"), when = root.querySelector(".ipx-when");
  function n(v, d) { return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function sgn(v, s) { return (v > 0 ? "+" : v < 0 ? M : "") + s; }
  function level(a, q) {
    var p = q.price;
    if (a[2] === "yld") return n(p, 2) + "%";
    if (a[2] === "fx") return n(p, a[0] === "JPY=X" ? 2 : 4);
    if (a[0] === "BZ=F" || a[0] === "GC=F") return "$" + n(p, a[0] === "GC=F" ? 0 : 2);
    if (a[0] === "BTC-USD") return "$" + n(p, 0);
    return n(p, a[0] === "^VIX" ? 2 : 0);
  }
  function move(a, q) {
    if (a[2] === "yld") { var bp = Math.round(q.week * 100); return { v: bp, s: sgn(bp, Math.abs(bp) + " bp"), size: Math.abs(bp) / a[3] }; }
    var p = Math.round(q.weekPct * 10) / 10; return { v: p, s: sgn(p, n(Math.abs(p), 1) + "%"), size: Math.abs(q.weekPct) / a[3] };
  }
  function get(sym) {
    return fetch("/api/quote?t=" + encodeURIComponent(sym), { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  Promise.all(A.map(function (a) { return get(a[0]); })).then(function (qs) {
    var rows = [];
    qs.forEach(function (q, i) { if (q && q.price != null && q.weekPct != null) rows.push({ a: A[i], q: q, m: move(A[i], q) }); });
    if (!rows.length) { board.innerHTML = '<p class="ipx-off">Live prices aren\'t available right now. The questions below still work.</p>'; if (upd) upd.hidden = true; return; }
    board.innerHTML = rows.map(function (r) {
      var big = r.m.size >= 1, d = r.m.v > 0 ? "up" : r.m.v < 0 ? "dn" : "";
      var say = (big ? (r.m.v > 0 ? r.a[4] : r.a[5]) : r.a[6]).replace("{x}", r.m.s.replace(/^[+−]/, ""));
      return '<li class="ipx-t' + (big ? " big" : "") + '"><p class="ipx-t__n">' + r.a[1] + '</p><p class="ipx-t__v">' + level(r.a, r.q) +
        '</p><p class="ipx-t__m ' + d + '">' + r.m.s + ' <span>this week</span></p><p class="ipx-t__say">' + say + "</p></li>";
    }).join("");
    var t = Math.max.apply(null, rows.map(function (r) { return r.q.time || 0; }));
    if (when && t) when.textContent = "Prices to " + new Date(t * 1000).toLocaleString("en-US", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) + ", your time.";
    if (!upd) return;
    var top = rows.slice().sort(function (x, y) { return y.m.size - x.m.size; }).slice(0, 3);
    function line(r) { return "<b>" + r.a[1] + "</b> " + (r.m.v >= 0 ? "rose" : "fell") + " " + r.m.s.replace(/^[+−]/, "") + " to " + level(r.a, r.q); }
    upd.querySelector(".ipx-update__body").innerHTML =
      "<p>“The biggest move this week: " + line(top[0]) + '. <span class="ipx-gap">I think that was mostly because …</span></p>' +
      (top[1] ? "<p>Alongside that, " + line(top[1]) + (top[2] ? ", and " + line(top[2]) : "") + '. <span class="ipx-gap">The link between them is …</span></p>' : "") +
      '<p><span class="ipx-gap">What I’m watching next is …, because …</span>”</p>';
    upd.hidden = false;
  });

  /* question bank tabs */
  var tabs = [].slice.call(root.querySelectorAll(".ipx-tabs [role=tab]")), panes = [].slice.call(root.querySelectorAll(".ipx-pane"));
  function pick(i, focus) {
    tabs.forEach(function (t, j) { t.setAttribute("aria-selected", j === i ? "true" : "false"); t.tabIndex = j === i ? 0 : -1; });
    panes.forEach(function (p, j) { p.hidden = j !== i; });
    if (focus) tabs[i].focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { pick(i); });
    t.addEventListener("keydown", function (e) {
      var k = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (k) { e.preventDefault(); pick((i + k + tabs.length) % tabs.length, true); }
    });
  });
  if (tabs.length) { root.querySelector(".ipx-tabs").hidden = false; pick(0); }
})();
