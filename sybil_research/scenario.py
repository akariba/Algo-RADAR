"""One-period linear factor scenarios. No news-derived or inferred shocks.

Each position is a signed USD market value and a map of dimensionless betas.
A shock of -0.10 is a 10% fall in that factor. An omitted beta is zero, but
every declared beta needs an explicit shock. Costs are nonnegative USD, once
per scenario. Position and factor attributions both exclude the hedge.

These are hypothetical sensitivities, with no nonlinear repricing, margin,
financing or path dependence. Neither direction is a probability forecast.
"""

from __future__ import annotations

import math
import re

MAX_POSITIONS = 100
MAX_FACTORS = 20
MAX_USD = 1_000_000_000_000
MAX_BETA = 100
_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,31}")
_RESERVED = {"tone", "sentiment", "constructor", "prototype"}


def _mapping(data, label, limit):
    if not isinstance(data, dict) or not 1 <= len(data) <= limit:
        raise ValueError(f"{label} must contain 1 to {limit} entries.")
    for key in data:
        if (
            not isinstance(key, str)
            or not _NAME.fullmatch(key)
            or key.lower() in _RESERVED
        ):
            raise ValueError(
                f"Invalid {label} identifier. Use 1–32 letters or digits, "
                "with periods, underscores or hyphens after the first character."
            )


def _number(value, label, low, high):
    # Compare before casting so arbitrarily large JSON integers fail cleanly.
    if type(value) not in (int, float) or not low <= value <= high:
        raise ValueError(f"{label} must be a finite number from {low} to {high}.")
    return float(value)


def _row(row, factors, *, is_hedge=False):
    fields = {"value", "betas", "cost"} if is_hedge else {"value", "betas"}
    if not isinstance(row, dict) or row.keys() != fields:
        raise ValueError(
            "Expected exactly these fields — " + ", ".join(sorted(fields)) + "."
        )
    value = _number(row["value"], "Signed USD value", -MAX_USD, MAX_USD)
    _mapping(row["betas"], "betas", MAX_FACTORS)
    if row["betas"].keys() - factors.keys():
        raise ValueError(
            "Every beta needs a factor shock. Use zero for an unchanged factor."
        )
    betas = {
        k: _number(b, "Factor beta", -MAX_BETA, MAX_BETA)
        for k, b in row["betas"].items()
    }
    return value, betas


def _pnl(value, betas, shocks):
    move = math.fsum(beta * shocks[k] for k, beta in betas.items())
    if move < -1:
        raise ValueError(
            "A position or hedge would move below −100% in one scenario. "
            "Reduce the shocks or reprice that exposure separately."
        )
    return value * move


def _usd(amount):
    # Suppress floating point noise in the response only. Never round a leg
    # to cents before aggregation, particularly across offsetting exposures.
    return round(amount, 8) or 0.0


def _evaluate(book, shocks, overlay, cost):
    position_pnl = {
        name: _pnl(value, betas, shocks) for name, (value, betas) in book.items()
    }
    factor_pnl = {
        k: math.fsum(
            value * (betas.get(k, 0.0) * shock) for value, betas in book.values()
        )
        for k, shock in shocks.items()
    }
    gross = math.fsum(position_pnl.values())
    hedge_move = _pnl(*overlay, shocks) if overlay is not None else 0.0
    net = math.fsum((gross, hedge_move, -cost))
    return {
        "kind": "user_scenario",
        "by_position": {k: _usd(v) for k, v in position_pnl.items()},
        "by_factor": {k: _usd(v) for k, v in factor_pnl.items()},
        "unhedged_pnl": _usd(gross),
        "hedge_pnl": _usd(math.fsum((hedge_move, -cost))),
        "net_pnl": _usd(net),
        "net_loss": _usd(max(0.0, -net)),
    }


def event_loss(positions, shocks, hedge=None):
    """Return original and sign-reversed scenarios, or reject both as invalid.

    The hedge, if supplied, requires value, betas and an explicit USD cost.
    See MAX_* for bounds. Both factor and implied asset returns must be at
    least −100% in both directions. Identifiers are case-sensitive.
    """
    _mapping(positions, "positions", MAX_POSITIONS)
    _mapping(shocks, "shocks", MAX_FACTORS)
    factors = {k: _number(s, "Decimal shock", -1, 1) for k, s in shocks.items()}
    book = {name: _row(row, factors) for name, row in positions.items()}
    overlay, cost = None, 0.0
    used = {k for _, betas in book.values() for k in betas}
    if hedge is not None:
        overlay = _row(hedge, factors, is_hedge=True)
        cost = _number(hedge["cost"], "Hedge cost in USD", 0, MAX_USD)
        used.update(overlay[1])
    if factors.keys() - used:
        raise ValueError(
            "Each factor shock must have a matching position or hedge beta."
        )
    result = _evaluate(book, factors, overlay, cost)
    result["opposite"] = _evaluate(
        book, {k: -s for k, s in factors.items()}, overlay, cost
    )
    return result
