"use strict";
// The linked scenario and its replay share one set of holdings and a single hedge.
const funds = ["SPY", "QQQ", "TLT"];
const exampleBook = [
  ["SPY", 50],
  ["QQQ", 20],
  ["TLT", 20],
];
const fraction = (x) => (x > 0 ? "+" : "") + (100 * x).toFixed(2) + "%";
const positions = () =>
  [...$("weights").children].map((el) => [
    el.children[0].value,
    el.children[1].value,
  ]);
let chosenStory = null,
  calculation = 0,
  calculated = false,
  manual = false;
function deltas(entries) {
  const scale = Math.max(1e-10, ...entries.map(([, v]) => Math.abs(v || 0)));
  return entries
    .map(([name, v]) => {
      const color = v == null ? "zero" : tone(v);
      return (
        '<div class="pnl-row"><span>' +
        safe(name) +
        '</span><span class="delta ' +
        color +
        '" style="--pct:' +
        (100 * Math.abs(v || 0)) / scale +
        '%"></span><strong class="' +
        color +
        '">' +
        (v == null ? "—" : fraction(v)) +
        "</strong></div>"
      );
    })
    .join("");
}
function blankResults() {
  $("result").innerHTML =
    '<h2>After hedge</h2><div class="big">—</div><small>AWAITING YOUR ASSUMPTIONS</small><h3>Where the change comes from</h3>' +
    deltas(
      [
        "Market",
        "Currency",
        "Before hedge",
        "Hedge after cost",
        "Opposite move",
      ].map((label) => [label, null]),
    ) +
    "<h3>Start with a scenario</h3><p>Enter a move for each fund and the US dollar, or run the worked example. Compare how much the hedge changes the loss and what it costs if markets move the other way.</p>";
}
function stale() {
  calculation++;
  $("book-error").textContent = "";
  $("backward").hidden = true;
  $("calculate").textContent = calculated
    ? "Recalculate →"
    : "Calculate impact →";
  $("result").classList.toggle("stale", calculated);
  if (calculated) {
    $("result").innerHTML =
      '<h2>Inputs changed</h2><div class="big">—</div><p>Recalculate to see the revised result.</p>';
  } else blankResults();
}
function updateCash() {
  const cash = 100 - positions().reduce((s, [, v]) => s + Number(v), 0);
  $("cash").textContent = cash.toFixed(2) + "%";
  $("cash").className = cash < -1e-9 ? "neg" : "";
}
function writeHoldings(rows, user = true) {
  manual = user;
  $("origin").textContent = user ? "Holdings · Yours" : "Holdings · Example";
  $("weights").innerHTML = rows
    .map(
      ([s, w], i) =>
        '<div class="holding-row"><select aria-label="Holding ' +
        (i + 1) +
        '">' +
        funds
          .map(
            (k) =>
              "<option " + (s === k ? "selected" : "") + ">" + k + "</option>",
          )
          .join("") +
        '</select><input aria-label="' +
        s +
        ' weight %" type="number" step="any" min="0" max="100" value="' +
        safe(w) +
        '"><button aria-label="Remove ' +
        s +
        '" type="button">×</button></div>',
    )
    .join("");
  [...$("weights").children].forEach((el, i) => {
    const [ticker, weight, remove] = el.children;
    weight.oninput = () => {
      manual = true;
      $("origin").textContent = "Holdings · Yours";
      updateCash();
      stale();
    };
    ticker.onchange = () => {
      const p = positions(),
        conflict = p.findIndex(([s], j) => j !== i && s === ticker.value);
      if (conflict >= 0) p[conflict][0] = rows[i][0];
      writeHoldings(p);
    };
    remove.onclick = () => writeHoldings(positions().filter((_, j) => i !== j));
  });
  $("add-holding").hidden = rows.length >= funds.length;
  updateCash();
  refreshConnections();
  writeMoves(true);
}
$("add-holding").onclick = () => {
  const p = positions(),
    s = funds.find((f) => !p.some(([k]) => f === k));
  if (s) {
    writeHoldings([...p, [s, ""]]);
    $("weights").lastElementChild.children[1].focus();
  }
};
$("paste-toggle").onclick = () => {
  $("paste-area").hidden = !$("paste-area").hidden;
  $("paste-toggle").setAttribute(
    "aria-expanded",
    String(!$("paste-area").hidden),
  );
  if (!$("paste-area").hidden) $("paste").focus();
};
$("apply").onclick = () => {
  try {
    const seen = new Set(),
      rows = $("paste")
        .value.trim()
        .split(/\r?\n/)
        .map((line, i) => {
          const m = /^(SPY|QQQ|TLT)\s+(\d+(?:[.,]\d+)?)\s*%?$/i.exec(
            line.trim(),
          );
          if (!m)
            throw Error(
              "Check row " +
                (i + 1) +
                ". Use a supported ticker and weight, e.g. SPY 50%.",
            );
          const s = m[1].toUpperCase(),
            v = Number(m[2].replace(",", "."));
          if (seen.has(s) || !(v > 0 && v <= 100))
            throw Error(
              "Enter each fund once with a positive weight up to 100%.",
            );
          seen.add(s);
          return [s, v];
        });
    if (rows.reduce((n, [, v]) => n + v, 0) > 100 + 1e-9)
      throw Error("Weights exceed 100% of NAV.");
    $("paste-msg").textContent = "";
    writeHoldings(rows);
    $("paste").value = "";
    $("paste-toggle").click();
  } catch (e) {
    $("paste-msg").textContent = e.message;
  }
};
function writeMoves(clear = false) {
  const factors = new Set([
    ...positions().map(([s]) => s),
    $("instrument").value,
  ]);
  if ($("base").value !== "USD") factors.add("USD");
  $("moves").innerHTML = [...factors]
    .map(
      (s) =>
        "<label>" +
        (s === "USD" ? "USD vs " + $("base").value : s) +
        ' %<input aria-label="' +
        s +
        ' move %" id="move-' +
        s +
        '" type="number" step="any" placeholder="0.0" value="' +
        (clear ? "" : safe($("move-" + s)?.value || "")) +
        '"></label>',
    )
    .join("");
  stale();
}
$("moves").oninput = stale;
$("base").onchange = () => {
  if ($("move-USD")) $("move-USD").value = "";
  writeMoves();
};
$("instrument").onchange = () => writeMoves();
$("bps").onchange = $("window").onchange = stale;
function refreshConnections(context = null) {
  const owned = positions().map(([s]) => s);
  const stories = (snapshot?.events || []).filter((e) =>
    e.tickers.some((t) => owned.includes(t)),
  );
  const preferred =
    context ||
    stories.find((e) => e.id === chosenStory?.id) ||
    stories[0] ||
    null;
  if (context && !stories.includes(context)) stories.unshift(context);
  if (preferred?.id !== chosenStory?.id) writeMoves(true);
  chosenStory = preferred;
  $("timing").textContent =
    "SIMULATED NEWS" +
    (snapshot ? " · " + snapshot.as_of.slice(11, 16) + " UTC" : "");
  if (!preferred) {
    $("connections").textContent = snapshot
      ? "No direct link to your holdings. Set a custom shock."
      : "No event loaded. Set a custom shock.";
    return;
  }
  const matches = preferred.tickers.filter((t) => owned.includes(t));
  $("connections").innerHTML =
    '<select id="linked" aria-label="Research event">' +
    stories
      .map(
        (e, i) =>
          '<option value="' +
          i +
          '" ' +
          (preferred === e ? "selected" : "") +
          ">" +
          safe(e.title) +
          "</option>",
      )
      .join("") +
    "</select><p>" +
    safe(preferred.evidence) +
    "</p><small>" +
    safe(preferred.city) +
    " · " +
    (matches.length ? matches.join(" / ") : "No direct link to your holdings") +
    "</small>";
  $("linked").onchange = () => {
    const next = stories[+$("linked").value];
    refreshConnections(next);
  };
}
function focusStory(story) {
  refreshConnections(story);
  location.hash = "portfolio";
}
$("show-map").onclick = () => {
  $("filter").value = "";
  selected = chosenStory;
  draw();
  location.hash = "atlas";
};
function paintResult(d, params) {
  const r = d.risk;
  const ratio = r.hedge_ratio;
  const change =
    d.unhedged < 0 ? 100 * (1 - Math.max(0, -d.net) / -d.unhedged) : null;
  $("result").classList.remove("stale");
  $("result").innerHTML =
    "<h2>After hedge · " +
    params.base +
    '</h2><div class="big ' +
    tone(d.net) +
    '">' +
    fraction(d.net) +
    "</div><small>" +
    (ratio === 0 ? "FLAT" : ratio > 0 ? "SHORT" : "LONG") +
    " " +
    params.hedge +
    " · " +
    (Math.abs(ratio) * 100).toFixed(1) +
    "% OF NAV · SIMULATED RATIO</small><h3>Event attribution</h3>" +
    deltas([
      ["Market", d.market],
      ["Currency", d.currency],
      ["Before hedge", d.unhedged],
      ["Hedge after cost", d.overlay],
      ["Opposite move · net", d.opposite.net],
    ]) +
    "<h3>Contribution by holding · before hedge</h3>" +
    deltas(Object.entries(d.by_holding)) +
    "<p>Opposite move before hedge " +
    fraction(d.opposite.unhedged) +
    ". Both directions include the same opening cost in the net result.</p>";
  $("summary").textContent =
    (r.variance_reduction_pct === null
      ? "Variance comparison unavailable."
      : "Simulated variance reduction " + pct(r.variance_reduction_pct) + ".") +
    (change === null ? "" : " Event loss reduction " + pct(change) + ".") +
    " Modelled daily weights, flat historical FX and zero cash yield.";
  $("backward").hidden = false;
  renderHistory(r, $("history"));
  if (r.hedged.es95_pct > r.unhedged.es95_pct)
    $("history").querySelector(".warn").textContent =
      "This hedge made bad days worse. Expected shortfall increased.";
  const record = {
    assumptions: params,
    context: chosenStory?.title || null,
    cutoff: snapshot?.as_of || null,
    holdings: manual ? "user" : "example",
    history: "simulated",
    news: "fictional",
    units: "scenario fractions of NAV; risk *_pct in percentage points",
    results: d,
  };
  $("save-book").onclick = () => {
    const a = document.createElement("a");
    a.download = "sybil-portfolio.json";
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  calculated = true;
  $("calculate").textContent = "Recalculate →";
  if (innerWidth < 971)
    $("result").parentElement.scrollIntoView({ block: "start" });
}
async function calculateBook() {
  const id = ++calculation;
  $("book-error").textContent = "";
  try {
    const weights = {},
      moves = {},
      base = $("base").value,
      hedge = $("instrument").value;
    for (const [s, v] of positions()) {
      if (!(+v > 0 && +v <= 100))
        throw Error("Enter a positive weight for " + s + ".");
      weights[s] = +v / 100;
    }
    if (!Object.keys(weights).length) throw Error("Add at least one holding.");
    if (Object.values(weights).reduce((a, b) => a + b, 0) > 1 + 1e-12)
      throw Error("Weights exceed 100% of NAV.");
    function assumption(key) {
      const v = $("move-" + key).value;
      if (!v)
        throw Error("Needs input · " + key + " move. Enter 0 for no change.");
      if (!Number.isFinite(+v) || Math.abs(+v) >= 100)
        throw Error("Enter a move strictly between −100% and +100%.");
      return +v / 100;
    }
    for (const s of new Set([...Object.keys(weights), hedge]))
      moves[s] = assumption(s);
    const params = {
      weights,
      moves,
      base,
      hedge,
      usd_move: base === "USD" ? 0 : assumption("USD"),
      window: +$("window").value,
      cost_bps: +$("bps").value,
    };
    $("calculate").textContent = "Calculating…";
    const d = await read("api/book", params);
    if (id === calculation) paintResult(d, params);
  } catch (e) {
    if (id === calculation) {
      stale();
      $("book-error").textContent = e.message;
    }
  }
}
$("calculate").onclick = calculateBook;
$("worked").onclick = async () => {
  if (
    manual &&
    !confirm(
      "Replace your holdings and assumptions with the worked EUR example?",
    )
  )
    return;
  $("base").value = "EUR";
  $("instrument").value = "SPY";
  $("bps").value = 5;
  $("window").value = 60;
  if ($("when").value || !snapshot) {
    $("when").value = "";
    await replay();
  }
  chosenStory = null;
  writeHoldings(exampleBook, false);
  for (const [k, v] of Object.entries({ SPY: -4, QQQ: -6, TLT: -5, USD: -2 }))
    $("move-" + k).value = v;
  await calculateBook();
};
$("base").value = "EUR";
writeHoldings(exampleBook, false);
invalidate();
show();
replay();
