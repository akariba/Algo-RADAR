"""Audit one minute of matching US raw consolidated bars. No provider fallback.

Use listings resolved as of the session, a trusted calendar and its exact session
type and closing instant, and previously normalised bars. Match a single target
minute, not just its date. Thresholds for liquid stocks are proposals for shadow
evaluation. 'ok' is an agreement result, never permission to display data.
"""

from datetime import timedelta
from decimal import Decimal
from .events import _utc

LISTINGS = frozenset(
    "SPY QQQ DIA IWM GLD SLV TLT XLE XLF XLK XLV SMH AAPL NVDA TSLA MSFT XOM".split()
)


def reconcile(
    primary,
    backup,
    *,
    symbol,
    start,
    session_type,
    session_open,
    session_close,
    cutoff,
    max_age_seconds=120,
):
    """Use only revisions known by cutoff. Inputs must also carry session_type
    and a stable listing_id resolved by the host for BOTH vendors. The host
    must reject unscheduled closures, bad calendars and unlicensed uses.
    """

    def result(status, reason, row=None, gap=None):
        return dict(
            status=status,
            reason=reason,
            primary=row,
            difference_bp=round(float(gap), 5) if gap is not None else None,
        )

    begin, end, stop, at = map(_utc, (session_open, session_close, start, cutoff))
    minute_end = stop + timedelta(minutes=1)
    if symbol not in LISTINGS:
        return result("block", "unverified_instrument")
    if (
        session_type not in ("regular", "early_close")
        or not begin <= stop < minute_end <= end
    ):
        return result("block", "outside_session")
    if (
        stop.second
        or stop.microsecond
        or type(max_age_seconds) is not int
        or max_age_seconds < 0
    ):
        raise ValueError("Specify a whole minute and nonnegative maximum age.")
    if at < minute_end or (at - minute_end).total_seconds() > max_age_seconds:
        return result("block", "incomplete_or_stale")

    def select(rows, vendor):
        accepted = {}
        for r in rows:
            seen = _utc(r["seen"])
            if seen > at:
                continue
            if (
                r["provider"] != vendor
                or r["symbol"] != symbol
                or r["currency"] != "USD"
                or r["basis"] != "raw"
                or r["feed"] != "sip"
                or r["session_type"] != session_type
                or _utc(r["start"]) != stop
                or _utc(r["end"]) != minute_end
                or seen < minute_end
                or not isinstance(r["listing_id"], str)
                or not r["listing_id"].strip()
                or r.get("action_conflict", False)
                or type(r["close"]) not in (int, float)
                or not 0 < r["close"] <= 1e9
            ):
                raise ValueError("metadata or price conflict")
            if seen in accepted and accepted[seen] != r:
                raise ValueError("ambiguous revision")
            accepted[seen] = r
        return (accepted[max(accepted)] if accepted else None), len(accepted) > 1

    try:
        p, changed_p = select(primary, "massive")
        b, changed_b = select(backup, "alpaca")
    except (TypeError, KeyError, ValueError, OverflowError):
        return result("block", "invalid_or_mismatched_input")
    if p is None:
        return result("block", "primary_missing")
    if b is None:
        return result("warn", "no_comparison", p)
    if p["listing_id"] != b["listing_id"]:
        return result("block", "listing_mismatch")
    price = Decimal(str(p["close"]))
    delta = abs(price - Decimal(str(b["close"])))
    gap = delta * 10000 / price
    if gap > 5 and delta > Decimal("0.02"):
        return result("block", "price_conflict", gap=gap)
    if gap > 1 or changed_p or changed_b:
        return result("warn", "price_review" if gap > 1 else "revision", p, gap)
    return result("ok", "matched", p, gap)
