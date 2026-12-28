"""Research-only, single-factor minimum-variance hedge experiment.

The return overlay is -beta times the hedge instrument's simple return.
On day t it uses a beta estimated through t-2, allowing execution at t-1
close. No orders, credentials, data fetches or persistent user data.

Method references:
https://www.sciencedirect.com/science/article/abs/pii/S1057521923001370
https://arxiv.org/abs/cond-mat/0104295
"""

from __future__ import annotations

import math
import random
from collections.abc import Mapping
from datetime import date, timedelta
from statistics import fmean, stdev

HEDGES = ("SPY", "QQQ", "TLT")
RATIO_CAP = 1.5
MAX_WINDOW = 252
_MAX_ROWS = 5000
_MIN_TEST = 40
_MIN_VAR = 1e-14


def _fixture(hedge):
    """Fixed scenario across choices. Labels are fictional weekday observations."""
    rng = random.Random(27317)
    day = date(2025, 12, 31)
    days = []
    while len(days) < MAX_WINDOW + 1 + 252:
        if day.weekday() < 5:
            days.append(day.isoformat())
        day -= timedelta(days=1)
    portfolio, factor = {}, {}
    for i, label in enumerate(reversed(days)):
        # Draw all shocks even when only one hedge is requested. This keeps
        # the portfolio identical across the three experiments.
        market, growth, bonds, residual = (rng.gauss(0, 1) for _ in range(4))
        stress = 340 <= i < 395
        equity = 0.00028 + market * (0.017 if stress else 0.009)
        if i in (352, 372):
            equity -= 0.045
        tech = 1.08 * equity + 0.007 * growth
        treasury = (0.25 if stress else -0.18) * equity + 0.005 * bonds
        portfolio[label] = (
            0.50 * equity + 0.35 * tech + 0.15 * treasury + 0.0055 * residual
        )
        factor[label] = {"SPY": equity, "QQQ": tech, "TLT": treasury}[hedge]
    return portfolio, factor


def _finite(x, name):
    if isinstance(x, bool) or not isinstance(x, (float, int)):
        raise ValueError(f"{name} must be a finite number.")
    try:
        x = float(x)
    except OverflowError as exc:
        raise ValueError(f"{name} is too large.") from exc
    if not math.isfinite(x):
        raise ValueError(f"{name} must be a finite number.")
    return x


def _align(portfolio, factor, window):
    if not isinstance(portfolio, Mapping) or not isinstance(factor, Mapping):
        raise ValueError("Supply both daily return series as date-to-number mappings.")
    if max(len(portfolio), len(factor)) > _MAX_ROWS:
        raise ValueError(f"At most {_MAX_ROWS} dates are allowed per series.")
    if portfolio.keys() != factor.keys():
        raise ValueError(
            "Return dates must match exactly. Check missing or extra observations."
        )
    if len(portfolio) < window + 1 + _MIN_TEST:
        raise ValueError(
            f"Need at least {window + 1 + _MIN_TEST} matched observations."
        )
    for day in portfolio:
        try:
            if not isinstance(day, str) or date.fromisoformat(day).isoformat() != day:
                raise ValueError
        except ValueError as exc:
            raise ValueError("Use valid ISO dates in YYYY-MM-DD format.") from exc
    dates = sorted(portfolio)

    def returns(data, name):
        values = [_finite(data[d], name) for d in dates]
        if any(not -1 < x <= 10 for x in values):
            raise ValueError(
                f"{name} must be decimal returns in (-1, 10]. Check units."
            )
        return values

    return dates, returns(portfolio, "Portfolio"), returns(factor, "Hedge")


def _estimate(p, f):
    """OLS slope with intercept. A flat hedge cannot remove variance."""
    pbar, fbar = fmean(p), fmean(f)
    denom = math.fsum((x - fbar) ** 2 for x in f)
    if denom <= _MIN_VAR * (len(f) - 1):
        return 0.0, True, False
    slope = math.fsum((x - fbar) * (y - pbar) for x, y in zip(f, p)) / denom
    return max(-RATIO_CAP, min(RATIO_CAP, slope)), False, abs(slope) > RATIO_CAP


def _metrics(returns, index):
    # Loss quantile F^-1(.95). ES integrates the worst 5% of empirical mass,
    # including a fractional boundary observation, even when losses are tied.
    losses = sorted((-r for r in returns), reverse=True)
    whole, rem = divmod(len(losses), 20)
    var = losses[whole]
    es = (20 * math.fsum(losses[:whole]) + rem * var) / len(losses)
    peak, worst = index[0], 0.0
    for level in index:
        peak = max(peak, level)
        worst = max(worst, 1 - level / peak)
    return {
        "return_pct": index[-1] - 100.0,
        "vol_pct": 100 * math.sqrt(252) * stdev(returns),
        "drawdown_pct": 100 * worst,
        "var95_pct": 100 * var,
        "es95_pct": 100 * es,
    }


def _next_index(level, daily_return):
    result = level * (1 + daily_return)
    if not math.isfinite(result) or result <= 0:
        raise ValueError(
            "Path exhausted capital or exceeded numeric bounds. Check data and leverage."
        )
    return result


def research_risk(
    hedge="SPY", window=60, cost_bps=5, *, portfolio_returns=None, hedge_returns=None
):
    """Return a JSON-ready walk-forward comparison.

    Supply both mappings keyed by ISO date, in daily simple decimal returns
    on the same trading calendar, currency, close and adjustment basis.
    Callers must verify this basis and avoid forward filling missing prices.
    Omit both mappings for the seeded fictional example. For supplied inputs,
    evaluation starts after window+1 rows, so compare identical dates when
    comparing windows. Last ratio means the last OOS holding, not a forecast.
    """
    if hedge not in HEDGES:
        raise ValueError("Hedge must be SPY, QQQ or TLT.")
    if type(window) is not int or not 20 <= window <= MAX_WINDOW:
        raise ValueError("Window must be an integer from 20 to 252.")
    cost_bps = _finite(cost_bps, "Cost")
    if not 0 <= cost_bps <= 100:
        raise ValueError("Cost must be 0 to 100 basis points per unit of turnover.")
    synthetic = portfolio_returns is None and hedge_returns is None
    if synthetic:
        portfolio_returns, hedge_returns = _fixture(hedge)
    dates, portfolio, factor = _align(portfolio_returns, hedge_returns, window)
    start = (MAX_WINDOW if synthetic else window) + 1
    unhedged, hedged, costs = [], [], []
    raw_index, net_index = [100.0], [100.0]
    series = [
        {
            "date": dates[start - 1],
            "unhedged": 100.0,
            "hedged": 100.0,
            "ratio": 0.0,
            "cost_bps": 0.0,
        }
    ]
    flat_days = capped_days = 0
    previous = 0.0
    for t in range(start, len(dates)):
        fit = slice(t - 1 - window, t - 1)
        ratio, flat, capped = _estimate(portfolio[fit], factor[fit])
        flat_days += int(flat)
        capped_days += int(capped)
        cost = abs(ratio - previous) * cost_bps
        net = portfolio[t] - ratio * factor[t] - cost / 10_000
        raw_index.append(_next_index(raw_index[-1], portfolio[t]))
        net_index.append(_next_index(net_index[-1], net))
        unhedged.append(portfolio[t])
        hedged.append(net)
        costs.append(cost)
        series.append(
            {
                "date": dates[t],
                "unhedged": raw_index[-1],
                "hedged": net_index[-1],
                "ratio": ratio,
                "cost_bps": cost,
            }
        )
        previous = ratio

    raw = _metrics(unhedged, raw_index)
    net = _metrics(hedged, net_index)
    variance_reduction = None
    if stdev(unhedged) ** 2 > _MIN_VAR:
        variance_reduction = 100 * (1 - (net["vol_pct"] / raw["vol_pct"]) ** 2)
    notes = [
        (
            "Fictional weekday returns with a stress period. Tickers label simulated factors."
            if synthetic
            else "Supplied returns. Verify currency, trading calendar, timestamps and adjustments."
        ),
        "Fit through t−2 and rebalance at the t−1 close. Positive ratios short the hedge. Limit ±1.5×.",
        "Opening and ratio changes incur one-way costs. No final unwind, weight drift, financing, borrow or margin.",
        "Volatility uses 252 days. Drawdown is peak-to-trough loss. Daily VaR and ES use historical losses at 95%.",
        "Minimum variance does not guarantee lower tail losses. Research only.",
    ]
    if flat_days:
        notes.append(f"Set hedge to zero on {flat_days} near-constant hedge windows.")
    if capped_days:
        notes.append(f"Ratio reached the limit on {capped_days} dates.")
    if variance_reduction is None:
        notes.append("Unhedged variance is too small to report a percentage reduction.")
    if len(hedged) < 200:
        notes.append(
            "Fewer than ten full observations in the 5% tail. Treat ES cautiously."
        )
    return {
        "mode": "synthetic" if synthetic else "supplied",
        "hedge": hedge,
        "window": window,
        "cost_bps": cost_bps,
        "start": dates[start],
        "end": dates[-1],
        "observations": len(hedged),
        "hedge_ratio": previous,
        "cost_pct": math.fsum(costs) / 100,
        "variance_reduction_pct": variance_reduction,
        "unhedged": raw,
        "hedged": net,
        "series": series,
        "notes": notes,
        "ratio_cap": RATIO_CAP,
        "flat_days": flat_days,
        "capped_days": capped_days,
        "tail_mass_days": len(hedged) / 20,
    }
