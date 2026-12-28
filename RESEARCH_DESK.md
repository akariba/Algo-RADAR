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

1. **Event map.** Select the earlier cutoff at 14:00 UTC. Nine events are available. At 16:00 UTC twelve remain after grouping duplicates. Open a marker to see evidence, a counterargument, publication time and availability time. A marker indicates the event location. Tone belongs to each named instrument and can differ across them. It has no price unit and never sets a shock.
2. **Stress test.** Set signed USD market values and equity and oil betas. Choose **Use example**, run both directions and save the calculation. The three example positions and hedge produce a net loss of $750 in the original direction. The calculation sums signed value times factor beta times decimal shock. The screen takes percent shocks and the API takes decimals. Hedge cost applies once in each direction. The API accepts up to 100 positions and 20 factors. The interface exposes three positions and two factors. No convexity, margin or liquidity repricing is assumed.
3. **Hedge lab.** This is a separate historical experiment. To replace the simulated series, load unquoted CSV with header `date,portfolio,SPY` and rows like `2026-03-02,0.004,-0.008`. The final column may also be QQQ or TLT. Use daily simple decimal returns with matching dates, closing basis, currency and adjustments. Supply at least the window length plus 41 dates, at most 5,000. Files are parsed in the browser. The return maps are sent to the local Flask server for calculation without persistence. Use authorised, anonymous returns.
4. **Compare the downside.** For day t the rolling slope uses observations through t−2. Rebalance at the t−1 close. The overlay subtracts the slope times the proxy return and charges one-way costs on absolute ratio changes. Flat windows set the ratio to zero. The absolute cap is 1.5. Read peak-to-trough drawdown and daily historical 95% VaR and expected shortfall alongside annualised volatility. ES averages the worst 5% of loss mass with fractional boundary weight. Lower variance can still mean worse tail losses. Supplied files have different evaluation dates when the window changes. Match periods before comparing. Financing, borrow, weight drift and terminal closeout are omitted.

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
