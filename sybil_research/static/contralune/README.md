# Contralune · editable research prototype

The six pages work without network calls to a quote vendor, an AI service or a broker. Quotes, stories, timestamps, people and releases are fixtures. Scenarios use hypothetical coefficients. Notes, assignments, approvals, comments and remixes persist only in the current browser and origin. Do not enter confidential data.

## Open on a development machine

1. Open `Sybil.code-workspace` on branch `sybil/research-desk`. With Flask installed, use the launch configuration **Contralune · open World locally**, or run `python3 run_desk.py` at repository root and visit http://127.0.0.1:5056/research/desk/world.
2. When running this branch's main Flask app on its default port, use http://localhost:5055/research/desk/world. The same blueprint serves the static assets behind the existing desk access policy. The backtest route is unchanged.
3. Save a source edit and refresh the local page. This folder contains the served assets, so no compilation is required. A separate hosted preview needs its own deployment.

## Edit in VS Code

| Change | File |
| --- | --- |
| Navigation, keyboard search, shared state and browser storage | [app.js](app.js) |
| Sample prices, releases, story text, transit model | [data.js](data.js) |
| Map, time and event detail | [world.js](world.js) and [globe.js](globe.js) |
| Market charts and screener | [charts.js](charts.js) |
| Calendar, Commons, Lab and Team | [research.js](research.js) |
| Projected calendar and stress plots | [ring.js](ring.js) and [labsurface.js](labsurface.js) |
| Palette and responsive styles | [style.css](style.css) and [research.css](research.css) |

The desktop workspace recommends the official Claude Code extension. For a focused design edit, select the relevant file and use a prompt like this in Claude Code.

> Work in sybil_research/static/contralune. Show me a diff for the selected page. Keep interactions accessible, respect reduced motion and preserve the fixture label. Check 390 px and desktop views. Leave the existing APIs and credentials alone. Run the offline tests below.

## Verify

Run `python3 -m unittest discover -s tests -p test_contralune.py` and `node --test tests/contralune.test.js` from repository root.

Open a Panama story, follow it, compare prices with a changed lag, remix the chart, select a release and change a shock in Lab. A 20% transit cut lasting six weeks at 40% exposure on a $2m budget adds $120,000. Saving should open Team with the same values. Verify that the flat displays and list alternatives work as well.

## Data boundary

No automatic switch to live feeds. For a production price service, require a permanent instrument ID, venue, currency, session, event time, received time, precision, adjustment basis, source, permission set and revision. Keep a single price series across charts and studies. A stale record must retain its time. Display a gap when the selected feed is unavailable. Do not copy private inputs into a public remix.

The geographic texture combines Natural Earth boundaries via world-atlas and basemap-data shaded relief. Icons use Lucide. The font is Commissioner. See [third-party notices](LICENSES.txt).
