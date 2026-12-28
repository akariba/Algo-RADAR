"use strict";
const $ = (id) => document.getElementById(id);
const fmt = (x) =>
  x.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });
const pct = (x) => x.toFixed(2) + "%";
const tone = (x) => (x > 0 ? "pos" : x < 0 ? "neg" : "zero");
const rows = (obj) =>
  Object.entries(obj)
    .map(
      ([k, v]) =>
        '<div class="stat"><span>' +
        k +
        '</span><strong class="' +
        tone(v) +
        '">' +
        fmt(v) +
        "</strong></div>",
    )
    .join("");
async function read(path, body) {
  const res = await fetch(
    path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw Error("Desk unavailable. Check access and input size.");
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Unable to process request.");
  return result;
}
const msg = (e) => {
  $("status").textContent = e?.message || "";
};
const page = () => location.hash.slice(1) || "portfolio";
function show() {
  const target = ["portfolio", "atlas", "advanced", "methodology"].includes(
    page(),
  )
    ? page()
    : "portfolio";
  document
    .querySelectorAll("main>section")
    .forEach((el) => (el.hidden = el.id !== target));
  document
    .querySelectorAll("[data-show]")
    .forEach((el) => el.classList.toggle("active", el.dataset.show === target));
  msg();
  window.scrollTo(0, 0);
  $("mode").textContent =
    target === "atlas"
      ? "SIMULATED NEWS"
      : target === "portfolio"
        ? "WHAT-IF ONLY"
        : "OFFLINE RESEARCH";
  if (target === "advanced") loadRisk();
}
document
  .querySelectorAll("[data-show]")
  .forEach((el) => (el.onclick = () => (location.hash = el.dataset.show)));
window.addEventListener("hashchange", show);
let snapshot,
  selected,
  land = "",
  requestId = 0;
const point = (lon, lat) => [
  ((lon + 180) * 1000) / 360,
  ((84 - lat) * 1000) / 360,
];
function world(polygons) {
  const path = polygons
    .map(
      (poly) =>
        "M" +
        poly
          .map(([x, y]) =>
            point(x, y)
              .map((v) => v.toFixed(1))
              .join(","),
          )
          .join("L") +
        "Z",
    )
    .join(" ");
  land =
    '<defs><pattern id="grid" width="83.333" height="83.333" y="66.667" patternUnits="userSpaceOnUse"><path d="M0 83.333V0H83.333" stroke="#254058" stroke-width="1" fill="none"/></pattern></defs><rect width="100%" height="100%" fill="url(#grid)"/><path stroke="#52758b" stroke-width=".75" fill="#203f55" d="' +
    path +
    '"/>';
}
const safe = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
function invalidate() {
  scenarioId++;
  $("out").innerHTML =
    "<h2>Before and after hedging</h2><p>Enter both shocks and signed exposures. No price move is inferred from a headline.</p>";
}
function draw() {
  if (!snapshot) return;
  const q = $("filter").value.toLowerCase().trim();
  const items = snapshot.events.filter((e) =>
    [e.title, e.city, e.country, e.topic, e.region, ...e.tickers]
      .join(" ")
      .toLowerCase()
      .includes(q),
  );
  const next = items.find((e) => e.id === selected?.id) || items[0];
  if (next?.id !== selected?.id) {
    $("eq").value = "";
    $("oil").value = "";
    invalidate();
  }
  selected = next;
  const e = selected;
  $("source").textContent = e
    ? "Research context · " +
      e.city +
      " / " +
      e.title +
      " · Simulated event. Set your own exposures and shocks."
    : "No linked story. Enter a standalone scenario.";
  $("totals").textContent =
    items.length + " mapped · " + snapshot.as_of.slice(11, 16) + " UTC";
  $("counts").textContent =
    snapshot.raw_count +
    " records · " +
    snapshot.duplicate_count +
    " duplicate(s) removed";
  $("geo").innerHTML =
    land +
    items
      .map((d, i) => {
        const [x, y] = point(d.lon, d.lat),
          c =
            d.sentiment > 0
              ? "#62efce"
              : d.sentiment < 0
                ? "#ff8b79"
                : "#98bdff",
          on = e === d;
        return (
          '<g transform="translate(' +
          x +
          " " +
          y +
          ')" tabindex="0" role="button" class="pin" data-i="' +
          i +
          '" aria-label="' +
          safe(d.city + " — " + d.title) +
          '"><title>' +
          safe(d.city + " · " + d.title) +
          '</title><circle r="' +
          (on ? 26 : 14) +
          '" fill="' +
          c +
          '" opacity="0.14"/><circle r="' +
          (on ? 16 : 10) +
          '" stroke="' +
          c +
          '" stroke-width="1.5" fill="none"/><circle r="' +
          (on ? 8 : 5) +
          '" fill="' +
          c +
          '"/>' +
          (on
            ? '<text x="' +
              (x > 790 ? -22 : 22) +
              '" text-anchor="' +
              (x > 790 ? "end" : "start") +
              '" y="-11" fill="white" stroke="#132942" stroke-width="5" paint-order="stroke" font-size="21" font-weight="600">' +
              safe(d.city) +
              "</text>"
            : "") +
          "</g>"
        );
      })
      .join("");
  $("feed").innerHTML = items
    .map(
      (d, i) =>
        '<button data-i="' +
        i +
        '" class="story ' +
        (e === d ? "selected" : "") +
        '"><small>' +
        d.available_at.slice(8, 10) +
        " DEC<br>" +
        d.available_at.slice(11, 16) +
        "</small><b>" +
        safe(d.title) +
        "</b><span>" +
        safe(d.city) +
        "</span><small>" +
        safe(d.topic) +
        '</small><span class="' +
        tone(d.sentiment) +
        '">' +
        safe(d.tickers[0]) +
        "<br>" +
        d.sentiment.toFixed(2) +
        "</span></button>",
    )
    .join("");
  for (const node of document.querySelectorAll("[data-i]")) {
    node.onclick = () => {
      const index = node.dataset.i;
      const pin = node.classList.contains("pin");
      const d = items[Number(index)];
      if (d.id !== selected?.id) {
        $("eq").value = "";
        $("oil").value = "";
        invalidate();
      }
      selected = d;
      draw();
      document
        .querySelector((pin ? ".pin" : ".story") + '[data-i="' + index + '"]')
        .focus({ preventScroll: true });
      if (!pin || innerWidth < 861)
        $("detail").scrollIntoView({ block: "nearest" });
    };
    if (node.classList.contains("pin"))
      node.onkeydown = (ev) => {
        if (["Enter", " "].includes(ev.key)) {
          ev.preventDefault();
          node.onclick();
        }
      };
  }
  if (!e) {
    $("detail").textContent =
      "No matching events. Try another ticker, location or time.";
    return;
  }
  $("detail").innerHTML =
    '<span class="eyebrow">' +
    safe(e.city.toUpperCase()) +
    " / " +
    safe(e.topic.toUpperCase()) +
    "</span><h2>" +
    safe(e.title) +
    "</h2><p>" +
    safe(e.evidence) +
    "</p><small>TONE BY ASSET · ILLUSTRATIVE</small>" +
    e.tickers
      .filter((k) => Object.hasOwn(e.sentiment_by_ticker, k))
      .map((k) => [k, e.sentiment_by_ticker[k]])
      .map(
        ([k, s]) =>
          '<span class="pill ' +
          tone(s) +
          '">' +
          safe(k) +
          " " +
          (s > 0 ? "+" : "") +
          s.toFixed(2) +
          "</span>",
      )
      .join("") +
    "<p><b>Possible impact</b> · " +
    safe(e.impact) +
    "</p><p><b>Counterpoint</b> · " +
    safe(e.uncertainty) +
    "</p><small>" +
    safe(e.source) +
    " · severity " +
    e.severity +
    "/5<br>Published " +
    e.published_at.slice(11, 16) +
    " · available " +
    e.available_at.slice(11, 16) +
    " UTC · " +
    e.available_at.slice(0, 10) +
    '</small><button class="accent" id="stress">Stress a portfolio →</button>';
  $("stress").onclick = () => focusStory(e);
}
async function replay() {
  const n = ++requestId;
  msg();
  $("detail").textContent = "Loading…";
  $("feed").replaceChildren();
  $("geo").replaceChildren();
  $("totals").textContent = "Loading…";
  $("counts").textContent = "";
  snapshot = null;
  refreshConnections();
  try {
    const [data, polys] = await Promise.all([
      read(
        "api/events" +
          ($("when").value
            ? "?as_of=" + encodeURIComponent($("when").value)
            : ""),
      ),
      land ? null : read("assets/world.json"),
    ]);
    if (n !== requestId) return;
    if (polys) world(polys);
    snapshot = data;
    refreshConnections();
    draw();
  } catch (e) {
    if (n === requestId) {
      $("detail").textContent = "Event snapshot unavailable.";
      $("totals").textContent = "Unavailable";
      msg(e);
    }
  }
}
$("filter").oninput = draw;
$("when").onchange = replay;
const sample = [
  ["Asset1", 0, 1, 0],
  ["Asset2", 0, 0, 1],
  ["Asset3", 0, 0, 0],
];
$("book").innerHTML = sample
  .map(
    (r, i) =>
      '<div class="grid">' +
      r
        .map(
          (v, j) =>
            '<input aria-label="' +
            ["Position", "Signed USD", "Equity beta", "Oil beta"][j] +
            " " +
            (i + 1) +
            '" type="' +
            (j ? "number" : "text") +
            '" ' +
            (j
              ? 'step="any"'
              : 'maxlength="32" pattern="[A-Za-z0-9][A-Za-z0-9._\\-]{0,31}"') +
            ' required value="' +
            v +
            '">',
        )
        .join("") +
      "</div>",
  )
  .join("");
let scenarioId = 0,
  riskId = 0,
  supplied = null,
  csvId = 0;
$("shockform").oninput = invalidate;
$("shockform").onsubmit = async (ev) => {
  ev.preventDefault();
  const n = ++scenarioId;
  msg();
  $("out").textContent = "Calculating…";
  try {
    const positions = Object.create(null);
    for (const row of $("book").children) {
      const [k, v, x, y] = [...row.children].map((c) => c.value);
      if (Object.hasOwn(positions, k))
        throw Error("Each row needs a unique position name.");
      positions[k] = { value: +v, betas: { equity: +x, oil: +y } };
    }
    const params = {
      positions,
      shocks: { equity: +$("eq").value / 100, oil: +$("oil").value / 100 },
      hedge: {
        value: +$("overlay").value,
        betas: { equity: 1 },
        cost: +$("fee").value,
      },
    };
    if (params.hedge.value === 0 && params.hedge.cost !== 0)
      throw Error("Set hedge cost to zero when there is no hedge.");
    const d = await read("api/scenario", params);
    if (n !== scenarioId) return;
    $("out").innerHTML =
      '<span class="eyebrow">NET P&amp;L · AFTER COSTS</span><div class="big ' +
      tone(d.net_pnl) +
      '">' +
      fmt(d.net_pnl) +
      "</div>" +
      rows({
        "Before hedge": d.unhedged_pnl,
        "Hedge incl. cost": d.hedge_pnl,
        "Opposite move · net": d.opposite.net_pnl,
      }) +
      "<h2>Positions · before hedge</h2>" +
      rows(
        Object.fromEntries(
          Object.entries(d.by_position).map(([k, v]) => [safe(k), v]),
        ),
      ) +
      "<h2>Factors · before hedge</h2>" +
      rows(d.by_factor) +
      '<p>Both shocks reverse in the opposite case. Hedge cost stays fixed.</p><button id="export">Save calculation ↓</button>';
    $("export").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob(
          [
            JSON.stringify(
              {
                version: 1,
                event: selected?.id || null,
                synthetic_event: true,
                inputs: params,
                results: d,
              },
              null,
              2,
            ),
          ],
          { type: "application/json" },
        ),
      );
      a.download = "sybil-scenario.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
  } catch (e) {
    if (n === scenarioId) $("out").textContent = e.message;
  }
};
function chart(series) {
  const data = series.flatMap((d) => [d.hedged, d.unhedged]),
    min = Math.min(...data),
    max = Math.max(...data),
    range = max - min || 1;
  let str =
    '<svg viewBox="0 0 760 310" role="img" aria-label="Portfolio indices starting at 100">';
  for (let i = 0; i < 5; i++) {
    const y = 20 + 62 * i;
    str +=
      '<path d="M58 ' +
      y +
      'H746" stroke="#2b4056"/><text x="1" y="' +
      (y + 5) +
      '" font-size="14" fill="#a5bdd6">' +
      (max - (range * i) / 4).toFixed(1) +
      "</text>";
  }
  for (const k of ["unhedged", "hedged"])
    str +=
      '<polyline stroke="' +
      (k === "hedged" ? "#63edcc" : "#91baff") +
      '" stroke-width="2.1" fill="none" points="' +
      series
        .map(
          (v, i) =>
            58 +
            (688 * i) / (series.length - 1) +
            "," +
            (20 + (248 * (max - v[k])) / range),
        )
        .join(" ") +
      '"/>';
  return (
    str +
    '<text x="58" y="298" fill="#a5bdd6">' +
    series[0].date +
    '</text><text x="746" y="298" fill="#a5bdd6" text-anchor="end">' +
    series.at(-1).date +
    "</text></svg>"
  );
}
function renderHistory(d, target) {
  const a = d.unhedged,
    b = d.hedged;
  const dims = [
    ["Total return", "return_pct"],
    ["Annual volatility", "vol_pct"],
    ["Max drawdown", "drawdown_pct"],
    ["Daily VaR 95", "var95_pct"],
    ["Daily ES 95", "es95_pct"],
  ];
  const warn = b.es95_pct > a.es95_pct || b.drawdown_pct > a.drawdown_pct;
  target.innerHTML =
    '<div class="workspace"><div class="panel"><div class="between"><b>Indexed value · base 100</b><small>' +
    (d.mode !== "supplied" ? "SIMULATED" : "SUPPLIED CSV") +
    " / " +
    d.observations +
    " DAYS</small></div>" +
    chart(d.series) +
    '<div class="between"><span class="zero">● Unhedged</span><span class="pos">● With ' +
    d.hedge +
    ' hedge</span></div></div><div class="panel"><span class="eyebrow">VARIANCE REDUCTION</span><div class="big">' +
    (d.variance_reduction_pct === null
      ? "n/a"
      : pct(d.variance_reduction_pct)) +
    "</div><table><tr><th>Measure</th><th>Before</th><th>After</th></tr>" +
    dims
      .map(
        ([k, v]) =>
          "<tr><td>" +
          k +
          "</td><td>" +
          pct(a[v]) +
          "</td><td>" +
          pct(b[v]) +
          "</td></tr>",
      )
      .join("") +
    '</table><p class="warn">' +
    (warn
      ? "Caution · Tail loss or drawdown worsened. Review both before drawing a conclusion."
      : "") +
    "</p><small>Last ratio " +
    d.hedge_ratio.toFixed(3) +
    " · summed costs " +
    pct(d.cost_pct) +
    '</small></div></div><ul class="risknotes">' +
    d.notes.map((s) => "<li>" + safe(s) + "</li>").join("") +
    "</ul>";
}
async function loadRisk() {
  const n = ++riskId;
  $("risk").textContent = "Calculating…";
  try {
    if (!supplied) {
      $("risk").textContent = $("csv").files.length
        ? "Select a valid return file."
        : "Choose a file to compare its two return histories.";
      return;
    }
    const d = await read("api/risk", {
      hedge: $("proxy").value,
      window: +$("look").value,
      cost_bps: +$("cost").value,
      ...supplied,
    });
    if (n !== riskId) return;
    renderHistory(d, $("risk"));
  } catch (e) {
    if (n === riskId) $("risk").textContent = e.message;
  }
}
for (const id of ["look", "proxy", "cost"]) $(id).onchange = loadRisk;
$("csv").onchange = async () => {
  const n = ++csvId;
  riskId++;
  supplied = null;
  $("risk").textContent = "";
  $("proxy").disabled = true;
  try {
    const file = $("csv").files[0];
    if (!file) return loadRisk();
    if (file.size > 480000) throw Error("CSV exceeds the 480 KB limit.");
    const text = await file.text();
    if (n !== csvId) return;
    const lines = text.trim().split(/\r?\n/);
    const h = lines
      .shift()
      .trim()
      .match(/^date,portfolio,(SPY|TLT|QQQ)$/);
    if (!h) throw Error("Header must be date,portfolio,SPY (or TLT or QQQ).");
    const p = {},
      b = {};
    for (const line of lines) {
      const cells = line.split(",").map((s) => s.trim());
      const [d, x, y] = cells;
      if (
        cells.length !== 3 ||
        !/^\d{4}-\d\d-\d\d$/.test(d) ||
        d in p ||
        ![x, y].every(
          (v) =>
            /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/.test(v) &&
            Number.isFinite(+v),
        )
      )
        throw Error("Invalid or duplicate return row. Check the CSV format.");
      p[d] = +x;
      b[d] = +y;
    }
    $("proxy").value = h[1];
    $("proxy").disabled = true;
    supplied = { portfolio_returns: p, hedge_returns: b };
    loadRisk();
  } catch (e) {
    if (n === csvId) $("risk").textContent = e.message;
  }
};
$("clear").onclick = () => {
  csvId++;
  supplied = null;
  $("risk").textContent = "";
  $("proxy").disabled = true;
  $("csv").value = "";
  loadRisk();
};
