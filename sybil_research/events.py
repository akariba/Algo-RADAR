"""Offline, point-in-time event snapshots. No network, NLP or price calls.

research_events() loads explicitly authored examples. Pass records=[] to get
an empty external feed. An upstream provider supplies enriched records using
the same keys as an example event, without derived counts or id. 'available_at'
is when that exact version (including its annotations) became usable. Supply
'event_id' for cross-headline grouping and increment integer 'revision' when
correcting a story. Use 'origin' to identify syndicated copies of one wire.
Never assign the time of the original report to a later correction.
"""

from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
import math
import re
import unicodedata
from urllib.parse import urlsplit

UTC = timezone.utc
SNAPSHOT = datetime(2026, 12, 28, 16, tzinfo=UTC)
METHOD = (
    "Sentiment is an assigned directional interpretation for the first ticker "
    "from −1 to +1, not a return or trade signal. Severity 1–5 measures potential "
    "disruption. Confidence 0–1 measures evidence quality, not success probability. "
    "The map marks the event site, not every exposed market. Only information "
    "published and available by the cutoff is included. Matching headlines are "
    "grouped by UTC day, city, country, topic and lead ticker unless a common "
    "event ID is supplied. Distinct origins do not guarantee independent evidence."
)


def _utc(value):
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(
                value[:-1] + "+00:00" if value.endswith("Z") else value
            )
        except (ValueError, OverflowError):
            raise ValueError("Invalid ISO timestamp") from None
    if (
        not isinstance(value, datetime)
        or value.tzinfo is None
        or value.utcoffset() is None
    ):
        raise ValueError("Timestamps must include an explicit UTC offset")
    try:
        return value.astimezone(UTC)
    except OverflowError:
        raise ValueError("Timestamp out of range") from None


def _iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def _text(value, label, limit=500):
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ValueError(f"Invalid {label}")
    return " ".join(value.split())


def _score(value, lo, hi, name):
    if (
        type(value) not in (int, float)
        or not lo <= value <= hi
        or not math.isfinite(value)
    ):
        raise ValueError(f"Invalid {name}. Expected {lo} to {hi}")
    return float(value)


def _label(text):
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


def _url(value):
    if value is None:
        return None
    value = _text(value, "source URL", 2000)
    parsed = urlsplit(value)
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username is not None
        or "\\" in value
        or any(c.isspace() or ord(c) < 32 for c in value)
    ):
        raise ValueError("Expected HTTPS source URL without credentials")
    return value


def adapt_event(row):
    """Validate a previously ingested, geocoded, annotated story. No guesses.

    An unannotated related ticker is left unscored. Sentiment is required only
    for the lead ticker. Confidence is supplied by the source pipeline, never
    increased solely because additional publishers repeated a story.
    """
    if not isinstance(row, dict):
        raise ValueError("Expected an event object")
    out = {
        k: _text(row.get(k), k)
        for k in (
            "title",
            "city",
            "country",
            "region",
            "topic",
            "market",
            "asset",
            "summary",
            "evidence",
            "impact",
            "uncertainty",
            "source",
        )
    }
    out["url"] = _url(row.get("url"))
    out["origin"] = _text(row.get("origin", out["source"]), "origin")
    out["lat"] = _score(row.get("lat"), -90, 90, "latitude")
    out["lon"] = _score(row.get("lon"), -180, 180, "longitude")
    out["severity"] = row.get("severity")
    if type(out["severity"]) is not int or out["severity"] not in range(1, 6):
        raise ValueError("Severity must be an integer from 1 to 5")
    out["confidence"] = _score(row.get("confidence"), 0, 1, "confidence")
    symbols = row.get("tickers")
    if (
        not isinstance(symbols, list)
        or not 1 <= len(symbols) <= 64
        or any(
            not isinstance(s, str) or not re.fullmatch(r"[A-Z0-9.^=/\-]{1,28}", s)
            for s in symbols
        )
        or len(set(symbols)) != len(symbols)
    ):
        raise ValueError("Expected distinct, uppercase instrument symbols")
    out["tickers"] = list(symbols)
    scores = row.get("sentiment_by_ticker", {})
    if not isinstance(scores, dict) or not set(scores).issubset(symbols):
        raise ValueError("Per-ticker sentiment must refer to the supplied instruments")
    out["sentiment"] = _score(
        row.get("sentiment", scores.get(symbols[0])), -1, 1, "sentiment"
    )
    scores = {k: _score(v, -1, 1, "sentiment") for k, v in scores.items()}
    if scores.setdefault(symbols[0], out["sentiment"]) != out["sentiment"]:
        raise ValueError("Lead sentiment conflicts with per-ticker annotation")
    out["sentiment_by_ticker"] = scores
    pub, seen = _utc(row.get("published_at")), _utc(row.get("available_at"))
    if pub > seen:
        raise ValueError("Availability cannot precede original publication")
    out.update(published_at=_iso(pub), available_at=_iso(seen))
    version = row.get("revision", 0)
    if type(version) is not int or version < 0:
        raise ValueError("Expected nonnegative integer revision")
    out["revision"] = version
    if "event_id" in row:
        group = ["curated", _text(row["event_id"], "event_id", 160)]
        out["event_id"] = group[1]
    elif version:
        raise ValueError("Corrections require a stable event_id")
    else:
        group = [
            "exact",
            pub.date().isoformat(),
            symbols[0],
            *(_label(out[k]) for k in ("title", "city", "country", "topic")),
        ]
    out["id"] = "evt-" + sha256(json.dumps(group).encode()).hexdigest()[:16]
    out["synthetic"] = row.get("synthetic", False)
    if type(out["synthetic"]) is not bool:
        raise ValueError("synthetic must be boolean")
    return out


def research_events(as_of=None, records=None):
    """Return one row per story, selecting only corrections known by as_of.

    Supplying ANY iterable disables example fallback. Validation errors are
    explicit, never replaced with examples. The provider should quarantine
    malformed records before calling this function for a production feed.
    """
    sample = records is None
    cutoff = (
        _utc(as_of)
        if as_of is not None
        else (SNAPSHOT if sample else datetime.now(UTC))
    )
    groups = {}
    seen_raw = 0
    modes = set()
    for raw in _examples() if sample else records:
        if not isinstance(raw, dict):
            raise ValueError("Expected an event object")
        if _utc(raw.get("available_at")) > cutoff:
            continue
        rec = adapt_event(raw)
        seen_raw += 1
        modes.add(rec["synthetic"])
        if len(modes) > 1:
            raise ValueError("Synthetic and external events cannot share a snapshot")
        groups.setdefault(rec["id"], []).append(rec)
    events = []
    copies = prior = 0
    for group in groups.values():
        latest = max(item["revision"] for item in group)
        current = [item for item in group if item["revision"] == latest]
        prior += len(group) - len(current)
        # Earliest usable version wins. Reposts cannot lift confidence.
        event = min(
            current,
            key=lambda x: (
                _utc(x["available_at"]),
                x["source"],
                json.dumps(x, sort_keys=True),
            ),
        ).copy()
        origins = {_label(item["origin"]) for item in current}
        event.update(
            source_count=len(origins),
            duplicate_count=len(current) - 1,
            revised_count=len(group) - len(current),
        )
        copies += event["duplicate_count"]
        events.append(event)
    events.sort(key=lambda x: (_utc(x["available_at"]), x["id"]), reverse=True)
    return dict(
        events=events,
        as_of=_iso(cutoff),
        synthetic=next(iter(modes), sample),
        raw_count=seen_raw,
        duplicate_count=copies,
        revised_count=prior,
        methodology=METHOD,
    )


def _examples():
    """A fixed fictional tape. Numbers, sources and annotations are invented."""

    def case(
        minutes,
        place,
        topic,
        asset,
        scores,
        severity,
        confidence,
        title,
        summary,
        evidence,
        impact,
        uncertainty,
    ):
        city, country, region, lat, lon = place
        stamp = SNAPSHOT - timedelta(minutes=minutes)
        return dict(
            synthetic=True,
            city=city,
            country=country,
            region=region,
            lat=lat,
            lon=lon,
            topic=topic,
            market=country,
            asset=asset,
            tickers=list(scores),
            severity=severity,
            confidence=confidence,
            sentiment_by_ticker=scores,
            title=title,
            summary=summary,
            evidence=evidence,
            impact=impact,
            uncertainty=uncertainty,
            source="Scenario desk · " + city,
            url=None,
            published_at=_iso(stamp - timedelta(minutes=4)),
            available_at=_iso(stamp),
        )

    rates = case(
        12,
        ("New York", "United States", "North America", 40.71, -74.01),
        "Rates",
        "Bonds",
        {"TLT": -0.72, "QQQ": -0.33, "XLF": 0.12},
        4,
        0.86,
        "Long yields climb after a weak auction",
        "A soft bond auction puts pressure on long-duration assets.",
        "The 30-year yield rose 14 bp. Bids covered the auction 2.1 times against 2.5 previously.",
        "Higher yields reduce long-bond prices and can compress growth stock multiples.",
        "A single auction may reflect temporary dealer balance-sheet limits.",
    )
    yield rates
    yield dict(
        rates,
        title=rates["title"].upper(),
        source="Scenario desk · Reprint",
        origin=rates["source"],
        available_at=_iso(SNAPSHOT - timedelta(minutes=5)),
    )
    yield case(
        39,
        ("Rotterdam", "Netherlands", "Europe", 51.92, 4.48),
        "Energy",
        "Commodities",
        {"BZ=F": -0.48, "XLE": -0.26},
        3,
        0.71,
        "Crude inventories rise as refinery runs slow",
        "More crude is sitting in storage near the port.",
        "Tank utilisation rose from 68% to 76% in seven days.",
        "Lower refinery intake could reduce near-term demand for North Sea barrels.",
        "Cargo timing or planned maintenance could explain the inventory build.",
    )
    yield case(
        85,
        ("Hsinchu", "Taiwan", "Asia", 24.81, 120.97),
        "Semiconductors",
        "Equities",
        {"SMH": 0.64, "NVDA": 0.49, "QQQ": 0.23},
        4,
        0.78,
        "New chip packaging lines clear qualification",
        "An advanced packaging supplier releases additional production slots.",
        "Certified production lines increased from eight to ten. Orders now ship in 12 weeks versus 16.",
        "Shorter lead times could ease delivery constraints for accelerator vendors.",
        "Qualification alone does not establish yields, demand or profit margins.",
    )
    yield case(
        141,
        ("São Paulo", "Brazil", "South America", -23.55, -46.63),
        "Credit",
        "Equities",
        {"EWZ": -0.44, "USDBRL=X": 0.29},
        3,
        0.67,
        "Consumer loan arrears increase",
        "Overdue balances rise for a second month across a lender sample.",
        "Loans more than 90 days past due reached 4.8% from 4.2% last month.",
        "Banks could increase provisions and tighten underwriting.",
        "The sample excludes secured loans and may overstate system-wide stress.",
    )
    yield case(
        216,
        ("Ras Tanura", "Saudi Arabia", "Middle East", 26.65, 50.16),
        "Energy",
        "Commodities",
        {"BZ=F": 0.79, "XLE": 0.46, "JETS": -0.54},
        5,
        0.47,
        "Terminal delays may interrupt crude exports",
        "Preliminary reports suggest a loading berth has paused operations.",
        "Two tanker departures slipped by 18 hours. No duration estimate is available.",
        "A prolonged halt could raise fuel costs for airlines while supporting crude prices.",
        "Alternative berths could absorb the entire backlog. Check departure records.",
    )
    yield case(
        345,
        ("Frankfurt", "Germany", "Europe", 50.11, 8.68),
        "Inflation",
        "FX",
        {"EURUSD=X": 0.31, "DX-Y.NYB": -0.19},
        3,
        0.82,
        "Service prices exceed the consensus estimate",
        "A sticky inflation reading challenges expectations for lower policy rates.",
        "Annual service inflation was 3.4% versus the 3.1% survey median.",
        "Reduced expectations for rate cuts could support the euro against the dollar.",
        "Currency moves depend on the US rate path and how much was priced in.",
    )
    yield case(
        455,
        ("Cape Town", "South Africa", "Africa", -33.92, 18.42),
        "Supply chains",
        "Commodities",
        {"GLD": 0.08, "GDX": -0.24},
        2,
        0.55,
        "Electricity curbs return to industrial sites",
        "Rolling power restrictions affect several industrial customers.",
        "The operating schedule limits peak electricity use by 8% for two days.",
        "Higher backup power costs could pressure local miners even if gold holds steady.",
        "Regional exposure varies. Large miners may have independent power supplies.",
    )
    yield case(
        630,
        ("Perth", "Australia", "Oceania", -31.95, 115.86),
        "Materials",
        "Equities",
        {"LIT": -0.26, "TSLA": 0.17},
        2,
        0.69,
        "Lithium supply expands faster than expected",
        "A mine expansion brings forward part of the next shipment cycle.",
        "The production estimate rose by 6% with no change in projected demand.",
        "Lower input prices could benefit battery buyers while reducing miners’ margins.",
        "Contract prices may adjust slowly. LIT holds both miners and battery producers.",
    )
    yield case(
        821,
        ("Tokyo", "Japan", "Asia", 35.68, 139.69),
        "Rates",
        "FX",
        {"USDJPY=X": -0.57, "EWJ": -0.16},
        4,
        0.63,
        "Wage deals lift rate expectations",
        "A stronger wage settlement brings an earlier policy move into focus.",
        "Negotiated wage growth reached 4.1% against a prior estimate of 3.5%.",
        "A narrower rate gap could support the yen, weighing on export earnings.",
        "The survey covers large employers and may miss smaller firms.",
    )
    yield case(
        1048,
        ("San Francisco", "United States", "North America", 37.77, -122.42),
        "Technology",
        "Equities",
        {"MSFT": 0.38, "XLK": 0.21},
        3,
        0.73,
        "Cloud bookings recover across resellers",
        "Enterprise customers are renewing larger compute contracts.",
        "Bookings in a sample of 30 resellers grew 9% year over year, up from 4%.",
        "Renewals may support cloud revenue if workloads follow commitments.",
        "Discounts and multi-year rebates may offset the higher volume.",
    )
    yield case(
        1512,
        ("London", "United Kingdom", "Europe", 51.51, -0.13),
        "Volatility",
        "Index",
        {"^VIX": 0.47, "SPY": -0.18},
        3,
        0.58,
        "Demand rises for short-dated index protection",
        "Dealers report increased demand for puts ahead of a policy meeting.",
        "The one-month put premium widened by 1.2 volatility points.",
        "A rise in hedging demand may support implied volatility.",
        "Skew is not the volatility index. Position rolls can distort the comparison.",
    )
    yield case(
        2350,
        ("Singapore", "Singapore", "Asia", 1.29, 103.85),
        "Supply chains",
        "Equities",
        {"AAPL": 0.0, "XLK": 0.0},
        1,
        0.77,
        "Container dwell times return to normal",
        "The shipping backlog clears, leaving the timing of deliveries unchanged.",
        "Median dwell time returned to 2.2 days, matching the quarterly average.",
        "Normal transit times remove a potential disruption without changing baseline costs.",
        "A port average can hide delays on individual routes.",
    )
