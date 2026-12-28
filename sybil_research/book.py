"""One long-only book for a simulated hedge replay and two one-period shocks.

Weights, USD asset moves, the change in base currency per USD, and scenario
contributions are decimal fractions. A USD move of -0.02 means that one
dollar buys 2% less of the base currency. Cash stays in that base currency.
Risk statistics retain the percentage units in research_risk's *_pct fields.

No market data, FX rates or shocks are inferred from news or trading signals.
"""

from __future__ import annotations

import math

from . import risk

BASES = (
    "USD",
    "EUR",
    "GBP",
    "PLN",
    "CHF",
    "CAD",
    "AUD",
    "JPY",
    "HKD",
    "SGD",
    "INR",
    "MAD",
    "CNY",
    "BRL",
    "AED",
    "ZAR",
    "MXN",
    "SEK",
    "NOK",
    "DKK",
    "KRW",
    "NZD",
    "TRY",
    "ILS",
    "SAR",
)
_DAYS = 252


def _shock(value):
    # Limit both directions so neither would imply a nonpositive asset or FX rate.
    if type(value) not in (int, float) or not -1 < value < 1:
        raise ValueError("Supply each move as a decimal strictly between -1 and 1.")
    return float(value)


def _replay(weights, hedge, cost_bps, window):
    # The same dated factors are used across all instruments, including the
    # one hedged. Retain the same 252 comparison dates for every fit window.
    paths = {s: risk._fixture(s)[1] for s in set(weights) | {hedge}}
    dates = sorted(paths[hedge])[-(_DAYS + window + 1) :]
    portfolio = {
        day: math.fsum(w * paths[s][day] for s, w in weights.items()) for day in dates
    }
    result = risk.research_risk(
        hedge,
        window,
        cost_bps,
        portfolio_returns=portfolio,
        hedge_returns={day: paths[hedge][day] for day in dates},
    )
    result["mode"] = "simulated"
    result["notes"][0] = (
        "Simulated USD returns with constant daily weights, flat historical FX "
        "and zero cash yield. The final held ratio is reused in both shocks."
    )
    result["notes"].append(
        "Shocks translate USD derivative profit or loss into the base currency "
        "and charge the full one-way opening cost in either direction."
    )
    return result


def _evaluate(weights, moves, fx, hedge, ratio, cost, cash):
    # Allocate the interaction term to currency. A derivative contributes its
    # translated P&L only, with no USD principal outstanding on the overlay.
    market = math.fsum(w * moves[s] for s, w in weights.items())
    by_ccy = {s: w * (1 + moves[s]) * fx for s, w in weights.items()}
    currency = math.fsum(by_ccy.values())
    by_holding = {s: w * moves[s] + by_ccy[s] for s, w in weights.items()}
    unhedged = math.fsum(by_holding.values())
    overlay = -ratio * moves[hedge] * (1 + fx) - cost
    return {
        "cash": cash,
        "market": market,
        "currency": currency,
        "by_holding": by_holding,
        "unhedged": unhedged,
        "overlay": overlay,
        "net": unhedged + overlay,
    }


def connect(weights, moves, base, usd_move, hedge="SPY", cost_bps=5, window=60):
    """Apply the same simulated overlay to a shock and its sign reversal.

    Provide positive SPY, QQQ or TLT weights totaling at most one. Omit
    zero-weight rows. Set every holding and hedge move explicitly, including
    any unchanged leg. Only a USD base permits None for usd_move.
    """
    if not isinstance(weights, dict) or not weights or weights.keys() - risk.HEDGES:
        raise ValueError("Supply a nonempty book using SPY, QQQ or TLT.")
    if any(type(w) not in (int, float) or not 0 < w <= 1 for w in weights.values()):
        raise ValueError("Use positive decimal weights up to one. Omit empty rows.")
    cash = 1 - math.fsum(weights.values())
    if cash < 0:
        raise ValueError("Total invested weight cannot exceed one.")
    if hedge not in risk.HEDGES:
        raise ValueError("Hedge must be SPY, QQQ or TLT.")
    if not isinstance(moves, dict) or moves.keys() - risk.HEDGES:
        raise ValueError("Provide moves by supported ticker.")
    if (set(weights) | {hedge}) - moves.keys():
        raise ValueError(
            "Specify a move for every holding and the hedge, even if zero."
        )
    moves = {s: _shock(v) for s, v in moves.items()}
    if base not in BASES:
        raise ValueError("Unsupported base currency.")
    if base != "USD" and usd_move is None:
        raise ValueError("Specify the USD move against the base currency.")
    fx = 0.0 if usd_move is None else _shock(usd_move)
    if base == "USD" and fx != 0:
        raise ValueError("The USD move against a USD base must be zero.")
    if type(window) is not int or not 20 <= window <= risk.MAX_WINDOW:
        raise ValueError("Window must be an integer from 20 to 252.")
    if type(cost_bps) not in (int, float) or not 0 <= cost_bps <= 100:
        raise ValueError("Cost must be 0 to 100 basis points.")
    replay = _replay(weights, hedge, cost_bps, window)
    ratio = replay["hedge_ratio"]
    charge = abs(ratio) * cost_bps / 10_000
    result = _evaluate(weights, moves, fx, hedge, ratio, charge, cash)
    reverse = {s: -v for s, v in moves.items()}
    result["opposite"] = _evaluate(weights, reverse, -fx, hedge, ratio, charge, cash)
    result["risk"] = replay
    return result
