"""Offline regression fixtures for the real strategy simulator."""

import importlib.util
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import call, patch

import numpy as np


# Load just this checkout's backtest module, without importing Flask or a feed.
path = Path(__file__).resolve().parents[1] / "services" / "backtest.py"
spec = importlib.util.spec_from_file_location("_sybil_accounting_test_engine", path)
engine = importlib.util.module_from_spec(spec)
with patch.dict(sys.modules, {"yfinance": types.ModuleType("yfinance")}):
    spec.loader.exec_module(engine)


def simulate(
    opens, closes, signals, *, highs=None, lows=None, stop=30, target=30, volumes=None
):
    n = len(opens)
    return engine._simulate(
        np.array(closes, dtype=float),
        np.array(highs, dtype=float)
        if highs is not None
        else np.maximum(opens, closes),
        np.array(lows, dtype=float) if lows is not None else np.minimum(opens, closes),
        np.array(opens, dtype=float),
        [f"2025-01-{i + 6:02}" for i in range(n)],
        ["trending"] * n,
        np.array(signals),
        np.full(n, stop),
        np.full(n, target),
        volumes,
    )


class TradeAccounting(unittest.TestCase):
    def setUp(self):
        cost = patch.object(engine, "_cost_per_side", return_value=0.0)
        self.fee = cost.start()
        self.addCleanup(cost.stop)

    def test_long_and_short_liquidation_use_entry_equity_once(self):
        for side in (1, -1):
            with self.subTest(side=side):
                curve, trades = simulate(
                    [100, 100, 100, 110], [100, 100, 110, 110], [side, 0, 0, 0]
                )
                np.testing.assert_allclose(
                    curve, [1, 1, 1 + 0.1 * side, 1 + 0.1 * side]
                )
                self.assertEqual(len(trades), 1)
                self.assertEqual(trades[0]["exit_reason"], "end_of_period")
                self.assertEqual(trades[0]["return_pct"], side * 10)
                self.assertEqual(trades[0]["pnl"], side * 0.1)
                self.assertEqual(trades[0]["holding_days"], 2)

    def test_entry_close_and_nonterminal_exit(self):
        # The gap from the signal close to the next open is not earned.
        curve, trades = simulate(
            [90, 100, 105, 107, 111],
            [90, 105, 107, 111, 111],
            [1, 0, 0, 0, 0],
            target=10,
        )
        np.testing.assert_allclose(curve, [1, 1.05, 1.07, 1.10, 1.10])
        self.assertEqual(trades[0]["exit"], 110)
        self.assertEqual(trades[0]["exit_reason"], "target")

    def test_entry_day_stop_and_both_barriers_hit(self):
        for side, high, low, fill in (
            (1, 100, 91, 95),
            (1, 120, 91, 95),
            (-1, 109, 100, 105),
            (-1, 109, 80, 105),
        ):
            with self.subTest(side=side, high=high, low=low):
                curve, trades = simulate(
                    [100] * 3,
                    [100] * 3,
                    [side, 0, 0],
                    highs=[100, high, 100],
                    lows=[100, low, 100],
                    stop=5,
                    target=10,
                )
                np.testing.assert_allclose(curve, [1, 0.95, 0.95])
                self.assertEqual(len(trades), 1)
                self.assertEqual(trades[0]["date"], "2025-01-07")
                self.assertEqual(trades[0]["exit"], fill)
                self.assertEqual(trades[0]["holding_days"], 0)
                self.assertEqual(trades[0]["exit_reason"], "stop")

    def test_short_final_day_entry_hits_target_before_close(self):
        curve, trades = simulate(
            [100, 100], [100, 101], [-1, 0], lows=[100, 80], target=10
        )
        np.testing.assert_allclose(curve, [1, 1.1])
        self.assertEqual(trades[0]["exit_reason"], "target")
        self.assertEqual(trades[0]["exit"], 90)

    def test_gap_through_stop_fills_at_open(self):
        for side in (1, -1):
            opening = 100 - 15 * side
            curve, trades = simulate(
                [100, 100, opening], [100, 100, 100], [side, 0, 0], stop=5
            )
            np.testing.assert_allclose(curve, [1, 1, 0.85])
            self.assertEqual(trades[0]["exit_reason"], "stop_gap")
            self.assertEqual(trades[0]["exit"], opening)

    def test_open_reversal_precedes_later_intrabar_loss(self):
        curve, trades = simulate([100, 100, 102], [100, 103, 90], [1, -1, 0], stop=5)
        np.testing.assert_allclose(curve, [1, 1.03, 1.02])
        self.assertEqual(len(trades), 1)
        self.assertEqual(trades[0]["exit_reason"], "reversal")

    def test_charge_each_leg_once_using_only_known_volume(self):
        self.fee.side_effect = [0.001, 0.002]
        curve, trades = simulate(
            [100, 100, 100, 105],
            [100, 100, 105, 110],
            [1, 0, 0, 0],
            volumes=[20, 40, 60, 900],
        )
        self.assertEqual(self.fee.call_args_list, [call(100, 20), call(110, 40)])
        np.testing.assert_allclose(curve, [1, 0.999, 1.049, 1.097])
        self.assertEqual(trades[0]["return_pct"], 9.7)
        self.assertEqual(trades[0]["pnl"], 0.097)

    def test_consecutive_trades_use_prior_liquidation_equity(self):
        curve, trades = simulate([100, 100, 100], [100, 110, 95], [1, -1, 0], target=10)
        np.testing.assert_allclose(curve, [1, 1.1, 1.155])
        self.assertEqual([t["pnl"] for t in trades], [0.1, 0.055])
        self.assertAlmostEqual(curve[-1] - 1, sum(t["pnl"] for t in trades))

    def test_zero_signals_never_charge_fees(self):
        curve, trades = simulate([100, 105], [101, 80], [0, 0])
        np.testing.assert_allclose(curve, [1, 1])
        self.assertEqual(trades, [])
        self.fee.assert_not_called()


class MetricChecks(unittest.TestCase):
    def test_deflation_requires_trial_history(self):
        r = np.array([-0.01, 0.012] * 100)
        self.assertIsNone(engine._deflated_sharpe(r))
        self.assertIsNone(engine._deflated_sharpe(r, n_trials=4))

        def score(n):
            return engine._deflated_sharpe(r, n_trials=n, trial_sr_std=0.07)

        self.assertLess(score(20), score(4))
        self.assertGreater(score(4), 0.5)

    def test_break_even_does_not_create_zero_division(self):
        dist = engine._trade_stats(
            [{"return_pct": x, "holding_days": 1} for x in [5, 0]]
        )
        self.assertIsNone(dist["profit_factor"])
        self.assertEqual(dist["avg_win"], 5)
        self.assertEqual(dist["win_rate"], 0.5)

    def test_constant_downside_is_still_downside(self):
        levels = np.exp(np.r_[0, np.cumsum([0.02, -0.01] * 20)])
        m = engine._metrics_block(levels, range(len(levels)))
        self.assertAlmostEqual(m["sortino"], np.sqrt(126), places=3)
        self.assertIsNone(m["deflated_sharpe"])


if __name__ == "__main__":
    unittest.main()
