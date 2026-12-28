"""One portfolio must drive both the simulated hedge fit and both stress legs."""

import json
import math
import unittest
from unittest.mock import patch

from sybil_research.book import BASES, connect
from sybil_research.risk import _fixture


WEIGHTS = {"SPY": 0.50, "QQQ": 0.20, "TLT": 0.20}
MOVES = {"SPY": -0.04, "QQQ": -0.06, "TLT": -0.05}


def example(**changes):
    defaults = dict(weights=WEIGHTS, moves=MOVES, base="EUR", usd_move=-0.02)
    return connect(**{**defaults, **changes})


class BookTests(unittest.TestCase):
    def test_euro_reference(self):
        r = example()
        self.assertAlmostEqual(r["cash"], 0.1)
        self.assertAlmostEqual(r["market"], -0.042)
        self.assertAlmostEqual(r["currency"], -0.01716)
        self.assertAlmostEqual(r["unhedged"], -0.05916)
        self.assertAlmostEqual(r["risk"]["hedge_ratio"], 0.6723940583816259)
        self.assertAlmostEqual(r["overlay"], 0.026021650059368923)
        self.assertAlmostEqual(r["net"], -0.033138349940631084)
        self.assertAlmostEqual(r["opposite"]["unhedged"], 0.06084)
        self.assertAlmostEqual(r["opposite"]["net"], 0.033070125388838856)
        self.assertEqual(r["risk"]["mode"], "simulated")
        self.assertNotIn("Supplied", " ".join(r["risk"]["notes"]))
        json.dumps(r, allow_nan=False)

    def test_reconciles_translated_positions_and_opposite_costs(self):
        r = example()
        ratio = r["risk"]["hedge_ratio"]
        for sign, leg in [(1, r), (-1, r["opposite"])]:
            fx = -0.02 * sign
            for symbol, weight in WEIGHTS.items():
                expected = weight * ((1 + sign * MOVES[symbol]) * (1 + fx) - 1)
                self.assertAlmostEqual(leg["by_holding"][symbol], expected)
            self.assertAlmostEqual(sum(leg["by_holding"].values()), leg["unhedged"])
            self.assertAlmostEqual(leg["market"] + leg["currency"], leg["unhedged"])
            self.assertAlmostEqual(
                leg["overlay"],
                -ratio * sign * MOVES["SPY"] * (1 + fx) - abs(ratio) * 0.0005,
            )
            self.assertAlmostEqual(leg["unhedged"] + leg["overlay"], leg["net"])
        self.assertNotAlmostEqual(r["net"], -r["opposite"]["net"])

    def test_same_sample_different_fits_and_fx_independence(self):
        runs = [example(window=w)["risk"] for w in (20, 60, 252)]
        self.assertTrue(all(r["observations"] == 252 for r in runs))
        self.assertEqual(len({(r["start"], r["end"]) for r in runs}), 1)
        self.assertEqual(runs[0]["unhedged"], runs[2]["unhedged"])
        self.assertNotEqual(runs[0]["hedge_ratio"], runs[2]["hedge_ratio"])
        self.assertEqual(runs[1], example(usd_move=0.07, base="MAD")["risk"])

    def test_no_future_or_execution_bar_in_last_fit(self):
        def late_shock(symbol):
            _, factor = _fixture(symbol)
            for day in sorted(factor)[-2:]:
                factor[day] = 0.22 if symbol == "QQQ" else -0.04
            return {}, factor

        original = example()
        with patch("sybil_research.book.risk._fixture", side_effect=late_shock):
            changed = example()
        self.assertEqual(
            original["risk"]["hedge_ratio"], changed["risk"]["hedge_ratio"]
        )
        self.assertNotEqual(original["risk"]["unhedged"], changed["risk"]["unhedged"])
        self.assertEqual(original["net"], changed["net"])

    def test_base_cash_and_single_asset(self):
        r = connect({"SPY": 0.4}, {"SPY": -0.1}, "USD", None, cost_bps=0)
        self.assertAlmostEqual(r["risk"]["hedge_ratio"], 0.4)
        self.assertAlmostEqual(r["net"], 0)
        self.assertAlmostEqual(r["cash"], 0.6)
        fx_only = connect({"SPY": 0.4}, {"SPY": 0}, "PLN", 0.05, cost_bps=0)
        self.assertAlmostEqual(fx_only["net"], 0.02)
        self.assertAlmostEqual(fx_only["overlay"], 0)
        self.assertEqual(len(BASES), len(set(BASES)))
        self.assertEqual(len(BASES), 25)

    def test_independent_hedge_and_signed_cost(self):
        r = connect({"TLT": 1}, {"SPY": 0, "TLT": -0.01}, "USD", 0)
        self.assertEqual(r["cash"], 0)
        self.assertLess(r["risk"]["hedge_ratio"], 0)
        self.assertLess(r["overlay"], 0)
        self.assertEqual(r["overlay"], r["opposite"]["overlay"])

    def test_reject_incomplete_or_invalid_inputs(self):
        for invalid in (
            {"weights": {}},
            {"weights": []},
            {"weights": {"AAPL": 1}},
            {"weights": {"SPY": 0}},
            {"weights": {"SPY": -0.2}},
            {"weights": {"SPY": 0.5, "TLT": 0.51}},
            {"moves": {"SPY": 0}},
            {"moves": {**MOVES, "AAPL": 0}},
            {"weights": {"QQQ": 1}, "moves": {"QQQ": 0}, "hedge": "SPY"},
            {"base": "USD", "usd_move": -0.01},
            {"base": "XYZ"},
            {"usd_move": None},
            {"hedge": "UNKNOWN"},
            {"window": 19},
            {"window": 60.0},
            {"window": 253},
            {"cost_bps": -1},
            {"cost_bps": 101},
            {"usd_move": -1},
            {"moves": {**MOVES, "QQQ": 1}},
        ):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                example(**invalid)
        for value in (True, False, "0.5", None, math.inf, math.nan, -(10**400)):
            for change in (
                {"weights": {"SPY": value}},
                {"moves": {**MOVES, "TLT": value}},
                {"cost_bps": value},
                {"window": value},
                {"usd_move": value},
            ):
                with self.subTest(change=change), self.assertRaises(ValueError):
                    example(**change)


if __name__ == "__main__":
    unittest.main()
