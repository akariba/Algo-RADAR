"""Regression cases for signed USD attribution and the mirrored event scenario."""
from copy import deepcopy
import json
import math
import random
import unittest

from sybil_research.scenario import event_loss

BOOK = {
    "AIR": {"value": 100000, "betas": {"equity": 1.2, "oil": -0.3}},
    "OIL": {"value": 50000, "betas": {"equity": 0.4, "oil": 0.9}},
    "BANK": {"value": -40000, "betas": {"equity": 1.1}},
}
SHOCKS = {"equity": -0.1, "oil": 0.2}
HEDGE = {"value": -60000, "betas": {"equity": 1.0}, "cost": 150}


def single(value=100, beta=1, name="A", factor="eq"):
    return {name: {"value": value, "betas": {factor: beta}}}


class ScenarioTests(unittest.TestCase):
    def test_exact_book_both_directions(self):
        actual = event_loss(BOOK, SHOCKS, HEDGE)
        self.assertEqual(actual, {
            "kind": "user_scenario",
            "by_position": {"AIR": -18000, "OIL": 7000, "BANK": 4400},
            "by_factor": {"equity": -9600, "oil": 3000},
            "unhedged_pnl": -6600, "hedge_pnl": 5850,
            "net_pnl": -750, "net_loss": 750,
            "opposite": {
                "kind": "user_scenario",
                "by_position": {"AIR": 18000, "OIL": -7000, "BANK": -4400},
                "by_factor": {"equity": 9600, "oil": -3000},
                "unhedged_pnl": 6600, "hedge_pnl": -6150,
                "net_pnl": 450, "net_loss": 0,
            },
        })
        self.assertEqual(actual, json.loads(json.dumps(actual, allow_nan=False)))

    def test_equity_rally(self):
        actual = event_loss(BOOK, {"equity": 0.1, "oil": 0}, HEDGE)
        self.assertEqual(actual["unhedged_pnl"], 9600)
        self.assertEqual(actual["net_pnl"], 3450)
        self.assertEqual(actual["net_loss"], 0)
        self.assertEqual(actual["opposite"]["net_loss"], 3750)

    def test_no_hedge_and_no_mutation(self):
        p, s = deepcopy(BOOK), SHOCKS.copy()
        actual = event_loss(p, s)
        self.assertEqual((p, s), (BOOK, SHOCKS))
        self.assertEqual(actual["hedge_pnl"], 0)
        self.assertEqual(actual["net_loss"], 6600)
        self.assertEqual(actual["opposite"]["net_pnl"], 6600)

    def test_only_hedge_exposed_to_factor_and_zero_shock_cost(self):
        actual = event_loss(single(factor="oil"), {"equity": .1, "oil": 0}, HEDGE)
        self.assertEqual(actual["by_factor"], {"equity": 0, "oil": 0})
        self.assertEqual(actual["net_loss"], 6150)
        actual = event_loss(BOOK, {"equity": 0, "oil": 0}, HEDGE)
        self.assertEqual(actual["net_loss"], 150)
        self.assertEqual(actual["opposite"]["net_loss"], 150)

    def test_reject_invalid_numbers_in_every_field(self):
        for x in (None, float("nan"), math.inf, -math.inf, True, False, [], "0.5", 10 ** 400):
            with self.assertRaises(ValueError):
                event_loss(single(value=x), {"eq": .1})
            with self.assertRaises(ValueError):
                event_loss(single(beta=x), {"eq": .1})
            with self.assertRaises(ValueError):
                event_loss(single(), {"eq": x})
            with self.assertRaises(ValueError):
                event_loss(BOOK, SHOCKS, dict(HEDGE, cost=x))

    def test_reject_extra_missing_or_nonfinancial_fields(self):
        for p, s, h in (
            ({}, SHOCKS, None), ([], SHOCKS, None), (BOOK, {}, None),
            (BOOK, {"equity": -.1}, HEDGE), (BOOK, dict(SHOCKS, unused=.05), None),
            (BOOK, dict(SHOCKS, tone=.05), HEDGE),
            (single(factor="tone"), {"tone": 0}, None),
            ({"A": {"betas": {"eq": 1}}}, {"eq": .1}, None),
            ({"A": {"value": 10, "betas": {}}}, {"eq": .1}, None),
            ({"A": dict(BOOK["AIR"], tone=1)}, SHOCKS, None),
            ({"A": HEDGE}, {"equity": .1}, None),
            (BOOK, SHOCKS, dict(HEDGE, tone=-1)),
            (BOOK, SHOCKS, dict(HEDGE, cost=-.01)),
            (BOOK, SHOCKS, dict(HEDGE, betas={"other": -.2})),
            (BOOK, SHOCKS, {"value": -1, "betas": {"oil": 1}}),
            (BOOK, SHOCKS, False),
        ):
            with self.assertRaises(ValueError):
                event_loss(p, s, h)

    def test_bounds_and_json_safe_names(self):
        for name in ("", "a" * 33, " a", "<b>A", "__proto__", "constructor", "a\n", 12):
            with self.assertRaises(ValueError):
                event_loss(single(name=name), {"eq": .2})
            with self.assertRaises(ValueError):
                event_loss(single(factor=name), {name: .2})
        for row in (single(value=1e12 + 1), single(value=-1e12 - 1), single(beta=-101)):
            with self.assertRaises(ValueError):
                event_loss(row, {"eq": 0})
        with self.assertRaises(ValueError):
            event_loss({str(i): single()["A"] for i in range(101)}, {"eq": 0})
        with self.assertRaises(ValueError):
            event_loss(single(), {str(i): 0 for i in range(21)})
        with self.assertRaises(ValueError):
            event_loss(BOOK, SHOCKS, dict(HEDGE, cost=1e12 + 1))
        json.dumps(event_loss(single(name="BRK.B", value=1e12), {"eq": -1}), allow_nan=False)

    def test_exposure_floor_in_both_directions(self):
        self.assertEqual(event_loss(single(), {"eq": -1})["net_loss"], 100)
        for shock in (-1.01, 1.01):
            with self.assertRaises(ValueError):
                event_loss(single(beta=0), {"eq": shock})
        for shock in (-.6, .6):
            with self.assertRaises(ValueError):
                event_loss(single(beta=2), {"eq": shock})
            with self.assertRaises(ValueError):
                event_loss(single(), {"eq": shock},
                           {"value": -100, "betas": {"eq": 2}, "cost": 0})

    def test_ten_thousand_books_against_integer_oracle(self):
        rng = random.Random(20261228)
        # Exact integer arithmetic in microdollars. Betas in hundredths,
        # shocks in basis points and position values in whole dollars.
        for _ in range(10_000):
            shock_bp = {f: rng.randint(-1000, 1000) for f in ("a", "b", "c")}
            book, row_totals = {}, {}
            factor_totals = dict.fromkeys(shock_bp, 0)
            for i in range(rng.randint(1, 6)):
                key, value = f"P{i}", rng.randint(-1000000, 1000000)
                units = {f: rng.randint(-200, 200) for f in shock_bp}
                book[key] = {"value": value, "betas": {f: b / 100 for f, b in units.items()}}
                row_totals[key] = 0
                for f, b in units.items():
                    amount = value * b * shock_bp[f]
                    row_totals[key] += amount
                    factor_totals[f] += amount
            cost = rng.randint(0, 1000)
            overlay = dict(HEDGE, betas={"a": 1}, cost=cost)
            hedge_micro = overlay["value"] * 100 * shock_bp["a"]
            result = event_loss(book, {f: bp / 10000 for f, bp in shock_bp.items()}, overlay)
            for direction, case in ((1, result), (-1, result["opposite"])):
                total = direction * sum(row_totals.values()) / 1e6
                for key, reference in (("by_position", row_totals), ("by_factor", factor_totals)):
                    self.assertAlmostEqual(math.fsum(case[key].values()), total, delta=1e-6)
                    for k, expected in reference.items():
                        self.assertAlmostEqual(case[key][k], direction * expected / 1e6, delta=1e-6)
                net = total + direction * hedge_micro / 1e6 - cost
                self.assertAlmostEqual(case["unhedged_pnl"], total, delta=1e-6)
                self.assertAlmostEqual(case["net_pnl"], net, delta=1e-6)
                self.assertAlmostEqual(case["net_loss"], max(0, -net), delta=1e-6)


if __name__ == "__main__":
    unittest.main()
