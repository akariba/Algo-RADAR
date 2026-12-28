"""Offline adapters for complete one-minute US stock bars in USD.

Input must be one decoded, successful REST response for a single listing.
Keep the original request settings and receipt timestamp with each response.
Only call this adapter if those records confirm USD, an exchange-listed US
stock, one-minute intervals, the stated feed and unadjusted prices. A response
alone cannot prove every request setting, the source, or the right to use it.

* Massive: /v2/aggs/ticker/{symbol}/range/1/minute/{from}/{to} with
  adjusted=false. Here "sip" means caller-confirmed consolidated coverage,
  not a query parameter or a promise of identical trades across vendors.
* Alpaca: /v2/stocks/bars with symbols={symbol}, timeframe=1Min, currency=USD,
  adjustment=raw and feed=sip or iex. Verify symbol mapping (asof) separately.
* Pass a half-open expected interval [start, end). Vendor end parameters are
  inclusive, so exclude the next minute when requesting the original data.
  Choose a contiguous run of trading minutes. Missing minutes can be legitimate
  inactivity, but fail this strict comparison. Never synthesize missing prices.

Example for a saved two-minute Alpaca response in the variable 'payload':

    rows = normalize_bars(
        "alpaca", payload, symbol="AAPL", feed="sip", basis="raw",
        expected_start="2025-11-03T14:30:00Z",
        expected_end="2025-11-03T14:32:00Z", seen="2025-11-03T14:32:10Z",
    )

"seen" is the original ingestion time, not the current replay time. Freshness
applies to the last close at ingestion. Recheck age before any live display.
The result is a chronological list of dictionaries. Each includes UTC start
(inclusive), end (exclusive), seen, provider, symbol, currency, feed, basis,
USD open/high/low/close and volume in shares. No network or broker calls.

References
https://massive.com/docs/rest/stocks/aggregates/custom-bars
https://massive.com/docs/rest/stocks/overview
https://docs.alpaca.markets/us/reference/stockbars.md
"""

from __future__ import annotations

import math
import re
from datetime import datetime, timedelta, timezone

_UTC = timezone.utc
_EPOCH = datetime(1970, 1, 1, tzinfo=_UTC)
_MINUTE = timedelta(minutes=1)
_FEEDS = {"massive": ("sip",), "alpaca": ("sip", "iex")}
_SYMBOL = re.compile(r"[A-Z][A-Z0-9]{0,9}(?:[.-][A-Z0-9]{1,4})?")
_STAMP = re.compile(
    r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-5][0-9]"
    r"(?::[0-5][0-9](?:\.([0-9]{1,9}))?)?"
    r"(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])"
)


def _utc(value, name):
    """Parse aware timestamps without silently truncating nanosecond offsets."""
    try:
        if isinstance(value, str):
            match = _STAMP.fullmatch(value)
            if not match or value.endswith("-00:00"):
                raise ValueError
            fraction = match[1] or ""
            if any(digit != "0" for digit in fraction[6:]):
                raise ValueError
            if fraction:
                value = value.replace("." + fraction, "." + fraction[:6].ljust(6, "0"))
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if not isinstance(value, datetime) or value.utcoffset() is None:
            raise ValueError
        return value.astimezone(_UTC)
    except (ValueError, OverflowError, TypeError) as exc:
        raise ValueError(
            f"{name} must be a timezone-aware ISO timestamp at microsecond precision."
        ) from exc


def _iso(instant):
    return instant.isoformat().replace("+00:00", "Z")


def _number(value, name):
    # Keep integer volumes as integers. Neither booleans nor numeric strings
    # are valid vendor numbers, even if float() would accept them.
    if type(value) not in (int, float):
        raise ValueError(f"Expected a finite number for {name}.")
    try:
        if math.isfinite(value):
            return value
    except OverflowError:
        pass
    raise ValueError(f"Expected a finite number for {name}.")


def _metadata(record, provider, symbol, feed):
    """Reject explicit contradictions even in enriched provider exports."""
    expected = {
        "symbol": symbol,
        "ticker": symbol,
        "S": symbol,
        "provider": provider,
        "feed": feed,
        "basis": "raw",
        "currency": "USD",
        "timespan": "minute",
        "timeframe": "1Min",
    }
    if any(key in record and record[key] != value for key, value in expected.items()):
        raise ValueError("Bar metadata conflicts with the confirmed request.")
    if record.get("adjusted", False) is not False or record.get(
        "adjustment", "raw"
    ) not in ("raw", ["raw"]):
        raise ValueError("Only confirmed unadjusted prices are supported.")
    if record.get("otc", False) is not False:
        raise ValueError("OTC bars cannot be used for this comparison.")
    if type(record.get("multiplier", 1)) is not int or record.get("multiplier", 1) != 1:
        raise ValueError("Only one-minute bars are supported.")


def _rows(provider, payload, symbol, feed):
    if not isinstance(payload, dict):
        raise ValueError("Expected a decoded response object.")
    if any(
        payload.get(k) is not None
        for k in ("next_url", "next_page_token", "page_token")
    ):
        raise ValueError("Paginated response. Request a smaller, complete interval.")
    if any(k in payload for k in ("error", "errors", "code", "message")):
        raise ValueError("The provider returned an error or warning.")
    _metadata(payload, provider, symbol, feed)
    if provider == "massive":
        if (
            payload.get("status") != "OK"
            or payload.get("ticker") != symbol
            or "bars" in payload
        ):
            raise ValueError(
                "Expected a successful Massive response for the requested ticker."
            )
        if payload.get("adjusted") is not False:
            raise ValueError("Massive must explicitly report adjusted=false.")
        rows = payload.get("results")
        if not isinstance(rows, list):
            raise ValueError("Missing Massive results array.")
        for count in ("resultsCount", "queryCount"):
            if type(payload.get(count)) is not int or payload[count] != len(rows):
                raise ValueError("Massive one-minute counts do not match the results.")
        return rows
    bars = payload.get("bars")
    if (
        not isinstance(bars, dict)
        or set(bars) != {symbol}
        or not isinstance(bars[symbol], list)
        or "results" in payload
        or payload.get("status", "OK") != "OK"
        or "next_page_token" not in payload
    ):
        raise ValueError("Expected one Alpaca symbol and next_page_token=null.")
    return bars[symbol]


def _bar_time(provider, stamp):
    if provider == "alpaca":
        if not isinstance(stamp, str):
            raise ValueError("Alpaca timestamps must be ISO strings.")
        start = _utc(stamp, "Alpaca bar start")
    else:
        if type(stamp) is not int:
            raise ValueError("Massive timestamps must be integer Unix milliseconds.")
        try:
            start = _EPOCH + timedelta(milliseconds=stamp)
        except OverflowError as exc:
            raise ValueError("Invalid Massive bar timestamp.") from exc
    if start.second or start.microsecond:
        raise ValueError("Bar start must be on a whole UTC minute.")
    return start


def _ohlcv(provider, row):
    o, h, low, c, volume = (_number(row.get(k), k) for k in "ohlcv")
    if not (0 < low <= min(o, c) <= max(o, c) <= h):
        raise ValueError("Invalid OHLC prices or range.")
    if volume <= 0 or (provider == "alpaca" and type(volume) is not int):
        raise ValueError("Invalid share volume.")
    if provider == "alpaca" or "n" in row:
        if type(row.get("n")) is not int or row["n"] <= 0:
            raise ValueError("Expected a positive integer trade count.")
    if provider == "alpaca" or "vw" in row:
        if _number(row.get("vw"), "VWAP") <= 0:
            raise ValueError("Invalid VWAP.")
    return {"open": o, "high": h, "low": low, "close": c, "volume": volume}


def normalize_bars(
    provider,
    payload,
    *,
    symbol,
    feed,
    basis,
    seen,
    expected_start,
    expected_end,
    max_age_seconds=120,
):
    """Validate a complete window or raise ValueError without partial output.

    provider is 'massive' or 'alpaca'. Use feed='sip' or, for Alpaca only,
    'iex'. Set basis='raw'. Input times accept offset-aware datetime objects
    or ISO strings with Z or a numeric offset. max_age_seconds constrains
    elapsed time from the final minute's end until receipt.
    """
    if not isinstance(provider, str) or provider not in _FEEDS:
        raise ValueError("Provider must be massive or alpaca.")
    if not isinstance(symbol, str) or not _SYMBOL.fullmatch(symbol):
        raise ValueError("Expected an uppercase US listing symbol.")
    if feed not in _FEEDS[provider] or basis != "raw":
        raise ValueError("Explicit supported feed and raw basis required.")
    age = _number(max_age_seconds, "max_age_seconds")
    if age < 0:
        raise ValueError("Age threshold must be nonnegative.")
    start, end = (
        _utc(expected_start, "expected_start"),
        _utc(expected_end, "expected_end"),
    )
    received = _utc(seen, "seen")
    if (
        start >= end
        or start.second
        or end.second
        or start.microsecond
        or end.microsecond
    ):
        raise ValueError("Expected an increasing window aligned to whole UTC minutes.")
    if received < end:
        raise ValueError("Window includes an incomplete or future minute.")
    if (received - end).total_seconds() > age:
        raise ValueError("Last bar was stale at ingestion.")

    rows = _rows(provider, payload, symbol, feed)
    if len(rows) != (end - start) // _MINUTE:
        raise ValueError("Response lacks the exact number of requested minutes.")
    by_start = {}
    common = {
        "provider": provider,
        "symbol": symbol,
        "currency": "USD",
        "feed": feed,
        "basis": basis,
        "seen": _iso(received),
    }
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Expected an object for each bar.")
        _metadata(row, provider, symbol, feed)
        t = _bar_time(provider, row.get("t"))
        if not start <= t < end or t in by_start:
            raise ValueError("Duplicate or unexpected bar timestamp.")
        by_start[t] = {
            **common,
            "start": _iso(t),
            "end": _iso(t + _MINUTE),
            **_ohlcv(provider, row),
        }
    # Aligned, unique timestamps within [start,end), with exact cardinality,
    # prove that every minute is present. Both vendor sort orders are valid.
    return [by_start[t] for t in sorted(by_start)]
