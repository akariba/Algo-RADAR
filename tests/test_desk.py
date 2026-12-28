"""Integration checks with no broker, network, database or API key."""

import unittest
from flask import Flask
from run_desk import make_app
from sybil_research import create_blueprint

BASE = "/research/desk/"


class DeskRoutes(unittest.TestCase):
    def setUp(self):
        self.client = make_app().test_client()

    def test_isolated_default_denies_assets_and_api(self):
        unconfigured = Flask("unconfigured")
        unconfigured.register_blueprint(create_blueprint())
        for path in ("", "api/events", "assets/providers.json"):
            self.assertEqual(
                unconfigured.test_client().get(BASE + path).status_code, 403
            )

    def test_local_only(self):
        self.assertEqual(
            self.client.get(BASE, headers={"Host": "external.invalid"}).status_code, 403
        )
        self.assertEqual(
            self.client.get(
                BASE, environ_overrides={"REMOTE_ADDR": "192.0.2.1"}
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(BASE, headers={"X-Forwarded-For": "192.0.2.1"}).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                BASE + "api/risk", json={}, headers={"Sec-Fetch-Site": "cross-site"}
            ).status_code,
            403,
        )

    def test_shell_and_headers(self):
        r = self.client.get("/", follow_redirects=True)
        self.assertEqual(r.status_code, 200)
        self.assertIn(b"Market events", r.data)
        self.assertIn("no-store", r.headers["Cache-Control"])
        self.assertIn("frame-ancestors 'none'", r.headers["Content-Security-Policy"])

    def test_linked_book_requires_fx_and_excludes_sentiment(self):
        path = BASE + "api/book"
        inputs = {
            "weights": {"SPY": 0.5},
            "moves": {"SPY": -0.04},
            "base": "PLN",
            "usd_move": -0.02,
        }
        out = self.client.post(path, json=inputs).json
        self.assertAlmostEqual(out["unhedged"], -0.0296)
        self.assertEqual(out["risk"]["mode"], "simulated")
        for extra in (
            {"usd_move": None},
            {"sentiment": -0.8},
            {"hedge": "QQQ"},
            {"base": "unknown"},
        ):
            self.assertEqual(
                self.client.post(path, json={**inputs, **extra}).status_code, 400
            )

    def test_catalogue(self):
        with self.client.get(BASE + "assets/providers.json") as r:
            values = r.json
        self.assertEqual(len(values), 68)
        self.assertTrue(all(item["url"].startswith("https://") for item in values))
        with self.client.get(BASE + "assets/providers.html") as html:
            self.assertEqual(html.data.count(b"<article"), len(values))

    def test_event_clock(self):
        res = self.client.get(BASE + "api/events").json
        self.assertTrue(res["synthetic"])
        self.assertEqual(len(res["events"]), 12)
        earlier = self.client.get(BASE + "api/events?as_of=2026-12-28T14:00:00Z").json
        self.assertEqual(len(earlier["events"]), 9)
        self.assertEqual(
            self.client.get(BASE + "api/events?as_of=tomorrow").status_code, 400
        )

    def test_scenario(self):
        result = self.client.post(
            BASE + "api/scenario",
            json={
                "positions": {"X": {"value": 1000, "betas": {"market": 1}}},
                "hedge": {"value": -500, "betas": {"market": 1}, "cost": 1},
                "shocks": {"market": -0.02},
            },
        ).json
        self.assertEqual(result["net_pnl"], -11)
        self.assertEqual(result["opposite"]["net_pnl"], 9)

    def test_no_accidental_fallback_to_simulation(self):
        path = BASE + "api/risk"
        for data in (
            {"portfolio_returns": None},
            {"hedge_returns": {}},
            {"window": True},
            {"unknown": 2},
        ):
            self.assertEqual(self.client.post(path, json=data).status_code, 400)
        res = self.client.post(path, json={}).json
        self.assertEqual(res["mode"], "synthetic")
        self.assertEqual(res["observations"], 252)

    def test_reject_ambiguous_or_oversized_requests(self):
        def send(body):
            return self.client.post(
                BASE + "api/risk", data=body, content_type="application/json"
            ).status_code

        self.assertEqual(send('{"window":20,"window":60}'), 400)
        self.assertEqual(send("[]"), 400)
        self.assertEqual(send('{"cost_bps":NaN}'), 400)
        self.assertEqual(send(" " * 500001), 413)
        self.assertEqual(
            self.client.post(BASE + "api/risk", data="{}").status_code, 415
        )
        self.assertEqual(self.client.post(BASE + "api/trade", json={}).status_code, 404)
