"""Regression cases for the research overlay. All inputs are fictional."""
import json
import math
import unittest
from datetime import date, timedelta
from statistics import stdev

from sybil_research.risk import research_risk


def sample(n=101, beta=1.0):
    dates = [(date(2024, 1, 1) + timedelta(days=i)).isoformat() for i in range(n)]
    hedge = {day: (-1) ** i * 0.01 for i, day in enumerate(dates)}
    return {day: beta * value for day, value in hedge.items()}, hedge


def run(portfolio, factor, cost=0, window=20):
    return research_risk("SPY", window, cost, portfolio_returns=portfolio,
                         hedge_returns=factor)


class RiskTests(unittest.TestCase):
    def test_fixture_repeatability_and_comparable_horizons(self):
        base = research_risk()
        self.assertEqual(base, research_risk())
        self.assertEqual(base["mode"], "synthetic")
        self.assertEqual(base["observations"], 252)
        self.assertEqual(len(base["series"]), 253)
        self.assertEqual(base["series"][1]["date"], base["start"])
        self.assertEqual(base["series"][-1]["date"], base["end"])
        for hedge, window in [("QQQ", 20), ("TLT", 252)]:
            other = research_risk(hedge, window)
            self.assertEqual(base["unhedged"], other["unhedged"])
            self.assertEqual(base["start"], other["start"])
            self.assertNotEqual(base["hedged"], other["hedged"])
            json.dumps(other, allow_nan=False)

    def test_perfect_positive_and_inverse_hedges(self):
        for beta in (-0.5, 1):
            p, f = sample(beta=beta)
            result = run(p, f)
            self.assertEqual(result["mode"], "supplied")
            self.assertEqual(result["observations"], 80)
            self.assertAlmostEqual(result["hedge_ratio"], beta)
            self.assertAlmostEqual(result["variance_reduction_pct"], 100)
            self.assertAlmostEqual(result["hedged"]["return_pct"], 0)
            self.assertAlmostEqual(result["hedged"]["es95_pct"], 0)

    def test_lag_and_future_data_do_not_leak_into_fit(self):
        p, f = sample()
        old = run(p, f)["series"]
        day = list(p)[60]
        p[day] = -0.15
        f[day] = 0.08
        new = run(p, f)["series"]
        i = next(i for i, row in enumerate(new) if row["date"] == day)
        self.assertEqual(old[:i], new[:i])
        self.assertEqual(old[i]["ratio"], new[i]["ratio"])
        self.assertEqual(old[i+1]["ratio"], new[i+1]["ratio"])
        self.assertNotEqual(old[i+2]["ratio"], new[i+2]["ratio"])
        self.assertAlmostEqual(new[i]["hedged"], 77)
        self.assertLess(new[i]["hedged"], new[i]["unhedged"])

    def test_cost_is_one_way_turnover_including_entry(self):
        p, f = sample()
        result = run(p, f, cost=5)
        self.assertAlmostEqual(result["cost_pct"], 0.05)
        self.assertAlmostEqual(result["hedged"]["return_pct"], -0.05)
        self.assertAlmostEqual(result["hedged"]["drawdown_pct"], 0.05)
        self.assertAlmostEqual(result["series"][1]["cost_bps"], 5)
        self.assertEqual(result["series"][-1]["cost_bps"], 0)
        rows = research_risk("TLT", 40, 9.5)["series"]
        for before, after in zip(rows, rows[1:]):
            self.assertAlmostEqual(after["cost_bps"],
                                   9.5 * abs(after["ratio"] - before["ratio"]))

    def test_symmetric_bound_and_cost_sensitivity(self):
        for slope in (-3, 3):
            p, f = sample(beta=slope)
            r = run(p, f)
            self.assertAlmostEqual(r["hedge_ratio"], math.copysign(1.5, slope))
            self.assertEqual(r["capped_days"], r["observations"])
        self.assertLess(research_risk(cost_bps=70)["hedged"]["return_pct"],
                        research_risk(cost_bps=0)["hedged"]["return_pct"])

    def test_empirical_var_and_fractional_tail_es_with_ties(self):
        p, f = sample(62)  # 41 OOS returns, worst 2.05 observations.
        losses = [0.10, 0.08, 0.05, 0.05] + [0.0] * 37
        p.update(zip(list(p)[21:], [-x for x in losses]))
        r = run(p, dict.fromkeys(f, 0.0))["unhedged"]
        self.assertAlmostEqual(r["var95_pct"], 5)
        self.assertAlmostEqual(r["es95_pct"], (10 + 8 + 0.05 * 5) / 2.05)
        self.assertAlmostEqual(r["drawdown_pct"], 100 * (1 - 0.90 * 0.92 * 0.95**2))
        self.assertAlmostEqual(r["vol_pct"], 100 * stdev(losses) * math.sqrt(252))

    def test_integer_tail_mass_and_first_day_loss(self):
        p, f = sample(61)
        losses = [0.02, 0.01, 0.005] + [0.0] * 37
        p.update(zip(list(p)[21:], [-x for x in losses]))
        r = run(p, f)["unhedged"]
        self.assertAlmostEqual(r["var95_pct"], 0.5)
        self.assertAlmostEqual(r["es95_pct"], 1.5)

    def test_flat_inputs_are_explicit_and_json_serializable(self):
        p, f = sample()
        no_factor = run(p, dict.fromkeys(f, 0.002))
        self.assertEqual(no_factor["flat_days"], no_factor["observations"])
        self.assertEqual(no_factor["hedge_ratio"], 0)
        self.assertEqual(no_factor["unhedged"], no_factor["hedged"])
        no_portfolio = run(dict.fromkeys(p, 0), f)
        self.assertIsNone(no_portfolio["variance_reduction_pct"])
        json.dumps(no_portfolio, allow_nan=False)

    def test_calendar_order_missing_data_and_invalid_dates(self):
        p, f = sample()
        self.assertEqual(run(p, f), run(p, dict(reversed(list(f.items())))))
        for bad in (None, {}, dict(list(f.items())[:-1]), {**f, "2024-12-01": 0.01}):
            with self.assertRaises(ValueError):
                run(p, bad)
        for day in ("2024-02-31", "20240601", 101, None):
            with self.assertRaises(ValueError):
                run({**p, day: 0.0}, {**f, day: 0.0})
        with self.assertRaises(ValueError):
            run(*sample(60))

    def test_non_numeric_and_non_finite(self):
        p, f = sample()
        for bad in (None, True, "", "nan", float("nan"), -math.inf, math.inf, 10**400):
            with self.assertRaises(ValueError):
                run({**p, list(p)[0]: bad}, f)
            with self.assertRaises(ValueError):
                run(p, {**f, list(f)[-1]: bad})
            with self.assertRaises(ValueError):
                research_risk(cost_bps=bad)

    def test_parameter_validation(self):
        for window in (False, 19, 20.25, 253, "60", None):
            with self.assertRaises(ValueError):
                research_risk(window=window)
        for cost in (-0.01, 101):
            with self.assertRaises(ValueError):
                research_risk(cost_bps=cost)
        with self.assertRaises(ValueError):
            research_risk("UNKNOWN")

    def test_insolvency_refuses_misleading_index(self):
        p, f = sample()
        with self.assertRaises(ValueError):
            run({**p, list(p)[-1]: -1.0}, f)
        with self.assertRaisesRegex(ValueError, "exhausted"):
            run(p, {**f, list(f)[-1]: 1.5})


if __name__ == "__main__":
    unittest.main()
