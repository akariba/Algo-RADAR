# Sybil research desk

An analyst can inspect an event, challenge its interpretation, price a hypothetical shock in both directions and check a hedge against return history. The desk runs independently of the original account and broker services. All map stories are fictional. The initial return series are simulated. No live feed, licensed data or order service is bundled.

## Start in a separate checkout

Use a fresh directory so an existing Sybil installation can keep running. VS Code for the Web can inspect the code. Run Python in a local terminal or a configured development environment.

```sh
git clone --branch sybil/research-desk --single-branch https://github.com/akariba/Algo-RADAR.git sybil-research
cd sybil-research
python3 -m venv .venv
source .venv/bin/activate
python -m pip install 'Flask>=3,<4'
python run_desk.py
```

Open [the desk](http://127.0.0.1:5056/research/desk/) or [methods](http://127.0.0.1:5056/research/desk/#methodology). The separate runner uses loopback port 5056 and requires no account. In desktop VS Code open [Sybil.code-workspace](Sybil.code-workspace), select the virtual environment and use the Sybil research desk launch configuration. Extensions are suggestions only.

The full Flask app on this branch registers the same blueprint and links to it from the local radar at `/app`. The branch is based on the public Algo-RADAR code. When porting the module to a different checkout, keep its existing account and broker logic separate, register `sybil_research.create_blueprint()` once and provide a server-side `SYBIL_RESEARCH_AUTH` callback. The blueprint denies requests without a callback. Local access checks cannot protect a public reverse proxy. Keep the runner private.

## Follow one decision

1. **Start with your book.** Enter or paste weights for SPY, QQQ and TLT. Select one of 25 base currencies. Uninvested weight stays in cash in that currency. Use positive percentages up to 100% in total, one position per ticker. The initial weights are illustrative. No file or account is required.
2. **Choose the event and your own moves.** Direct ticker links appear first. Under **Show map** the 14:00 UTC replay has nine events and the 16:00 UTC replay has twelve after grouping duplicates. News tone never sets a shock. Enter an explicit move for each holding and the hedge. For a non-USD base, also enter the USD move in that base. A −2% USD move for a euro book means a dollar buys 2% fewer euros.
3. **Run a worked example.** The EUR example holds 50% SPY, 20% QQQ, 20% TLT and 10% cash. The respective moves of −4%, −6%, −5% and USD −2% produce a market effect of −4.200% and an FX effect of −1.716% including the interaction. The hypothetical USD derivative uses the same last held ratio as the replay. At five basis points of opening cost, its contribution is +2.602% of NAV. Total impact moves from −5.916% to −3.314%. Reversing all shocks produces +6.084% before the hedge and +3.307% after it. This is a scenario, with no price or profit forecast.
4. **Compare the downside.** For day t the rolling slope uses observations through t−2. Rebalance at the t−1 close. The overlay subtracts the slope times the proxy return and charges one-way costs on absolute ratio changes. Flat windows set the ratio to zero. The absolute cap is 1.5. Read peak-to-trough drawdown and daily historical 95% VaR and expected shortfall alongside annualised volatility. ES averages the worst 5% of loss mass with fractional boundary weight. Lower variance can still mean worse tail losses. Supplied files have different evaluation dates when the window changes. Match periods before comparing. Financing, borrow, weight drift and terminal closeout are omitted.

**Model boundaries.** The portfolio history rebalances to fixed weights daily on the same 252 simulated evaluation dates for each window. Historical FX is flat and cash earns zero. The overlay translates USD derivative P&L without exchanging principal. It incurs a fresh opening cost for each event scenario. The replay pays costs on consecutive hedge-ratio changes. The model omits the cost of restoring portfolio weights. A live portfolio would need historical positions, cash flows, calendars, FX, corporate actions and entitled price history.

### Advanced tools

- **Import track record** is optional for analysts who already have matched returns. The import is independent of the portfolio scenario. Load unquoted CSV with header `date,portfolio,SPY` and rows like `2026-03-02,0.004,-0.008`. The final column may also be QQQ or TLT. Use daily simple decimal returns with matching dates, closing basis, currency and adjustments. Supply at least the window length plus 41 dates, at most 5,000. Files are parsed in the browser. The return maps are sent to the local Flask server for calculation without persistence. Use authorised, anonymous returns.
- **Custom factor stress test** calculates both directions for signed USD exposures with user-entered betas and shocks. The interface provides three positions and two factors. The API accepts up to 100 positions and 20 factors. The hedge is separate and its cost enters once. No convexity, margin or liquidity repricing is assumed.

## Source selection and consistency

[Data Atlas](sybil_research/static/providers.html) contains 68 products and datasets, including different services from the same vendor. Search or compare up to three in the running app. [Structured directory](sybil_research/static/providers.json) includes a use case, limitation, acquisition trigger and primary source for each entry. Counts describe research coverage. Each live connection needs separate approval and verification.

| Need | First comparison | Decision rule |
| --- | --- | --- |
| US prices | [Massive raw bars](https://massive.com/docs/rest/stocks/aggregates/custom-bars) and [Alpaca SIP](https://docs.alpaca.markets/us/docs/historical-stock-data-1) | Match listing, USD, raw basis, one-minute UTC interval, consolidated coverage, session and observation time. Never substitute IEX for SIP. |
| Event evidence | [Massive News](https://massive.com/docs/rest/stocks/news) against the original filing, agency release or approved newswire | Require a reviewed article ID, approval time, exact publisher and host. Exclude blogs. Unknown tone stays missing. |
| Sentiment | Evaluate [RavenPack Edge](https://www.ravenpack.com/products/edge/) on a held-out, human-labelled set | Compare ticker attribution, duplicate rate, correction lag, neutral coverage and directional errors against the cheaper baseline before buying. |
| Macro and positioning | Start with the original release, vintage and revision history in the atlas | Preserve first availability. Never replay a later revision as the initial observation. |

### What the adapters do

- [bars.py](sybil_research/bars.py) normalises stored responses with caller-supplied feed metadata. [reconcile.py](sybil_research/reconcile.py) compares completed minutes for 17 of the public universe's 26 symbols. The host supplies a verified trading calendar, listing ID, session and corporate-action flags. The remaining instruments need their own price conventions and feeds.
- During evaluation, flag gaps above 1 basis point. Block when the gap exceeds both 5 basis points and USD 0.02. Missing primary, stale data and mismatches block use. Missing comparison data raises a warning. A disagreement never blends prices. These are provisional thresholds. Record both feeds over at least 30 sessions, including opens, closes and corporate actions, and review alerts per listing before setting operational limits.
- [news.py](sybil_research/news.py) parses stored, explicitly approved news. [events.py](sybil_research/events.py) requires enriched, geocoded, timestamped records. These modules stay separate. A publisher match alone cannot supply review, a location or an economic interpretation. The map uses fixtures until a licensed ingestion and review pipeline exists.

### Before external access

Confirm display, non-display, redistribution, derived-data, model and retention rights with each provider. Separate entitlements by user and use case. Test outages and corrections. Implement authenticated access, request limits, CSRF controls, protected secrets, tenant isolation, consent and audit logging before deployment. Review legacy app access independently. Keep credentials, account files and raw returns out of Git. No performance claim follows from the sample paths.

## Verify the code

From the checkout with the virtual environment active and a current Node.js installation, run the following. The full tests use more dependencies than the desk alone.

```sh
python -m pip install -r requirements.txt
python -B -m unittest discover -s tests
node --test tests/chart_units.js
```

For the optional browser journey, start the desk separately. Install Playwright in the same virtual environment, then run the checks.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser_smoke.py
```

Three manual Claude Code commands support local review. Use `/sybil-quant` for arithmetic and execution timing, `/sybil-data` for feed contracts and `/sybil-ui` for rendering and accessibility.

The existing backtester now marks from entry equity, checks stops on entry day and displays trade returns in percentage points once. Resampling with replacement illustrates independent trade paths. Serial dependence can materially change the tails. The [deflated Sharpe statistic](https://www.davidhbailey.com/dhbpapers/deflated-sharpe.pdf) is unavailable for single runs because the number and dispersion of independent strategy trials are unknown. The chart cone assumes zero arithmetic drift. Four-hour data require native bars.

Map geometry is derived from [Natural Earth](https://www.naturalearthdata.com/), public-domain 1:110m country boundaries. The map is illustrative.
