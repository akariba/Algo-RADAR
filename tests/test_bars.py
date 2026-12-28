"""Offline stock aggregate contract tests with fictional prices."""
import copy
import json
import math
import unittest
from datetime import datetime, timezone

from sybil_research.bars import normalize_bars


_PARAMETERS = dict(symbol="AAPL", feed="sip", basis="raw",
                   expected_start="2025-11-03T14:30:00Z",
                   expected_end="2025-11-03T14:32:00Z",
                   seen="2025-11-03T14:32:10Z")


def _response(provider):
    bars = [
        {"o": 104, "h": 105, "l": 103, "c": 104.5, "v": 2100, "n": 123, "vw": 104.21},
        {"o": 104.5, "h": 108, "l": 104, "c": 107, "v": 4001, "n": 34, "vw": 105},
    ]
    if provider == "massive":
        for i, row in enumerate(bars):
            row["t"] = 1762180200000 + 60_000 * i
        return {"ticker": "AAPL", "status": "OK", "adjusted": False, "request_id": "test",
                "queryCount": 2, "resultsCount": 2, "results": bars}
    bars[0]["t"] = "2025-11-03T09:30:00-05:00"
    bars[1]["t"] = "2025-11-03T14:31:00.000000000Z"
    return {"bars": {"AAPL": bars}, "next_page_token": None, "currency": "USD"}


def _parse(provider, payload=None, **changes):
    return normalize_bars(provider, _response(provider) if payload is None else payload,
                          **{**_PARAMETERS, **changes})


class StockBarTests(unittest.TestCase):
    def test_normalization_and_non_mutation(self):
        for provider in ("massive", "alpaca"):
            payload = _response(provider)
            rows = payload["results"] if provider == "massive" else payload["bars"]["AAPL"]
            rows.reverse()
            untouched = copy.deepcopy(payload)
            result = _parse(provider, payload)
            self.assertEqual(payload, untouched)
            self.assertEqual(result[0], {
                "provider": provider, "symbol": "AAPL", "currency": "USD",
                "feed": "sip", "basis": "raw", "start": "2025-11-03T14:30:00Z",
                "end": "2025-11-03T14:31:00Z", "seen": _PARAMETERS["seen"],
                "open": 104, "high": 105, "low": 103, "close": 104.5, "volume": 2100})
            self.assertEqual(result[1]["start"], result[0]["end"])
            self.assertEqual(result[1]["end"], _PARAMETERS["expected_end"])
            self.assertEqual(result[1]["volume"], 4001)
            json.dumps(result, allow_nan=False)

    def test_receipt_offsets_and_alpaca_feed(self):
        rows = _parse("alpaca", feed="iex", seen="2025-11-03T15:32:03.123456+01:00",
                      expected_start=datetime(2025, 11, 3, 14, 30, tzinfo=timezone.utc))
        self.assertEqual(rows[1]["seen"], "2025-11-03T14:32:03.123456Z")
        self.assertEqual(rows[0]["feed"], "iex")

    def test_unconfirmed_or_inconsistent_metadata(self):
        for field in ("symbol", "feed", "basis", "seen", "expected_start", "expected_end"):
            params = _PARAMETERS.copy()
            del params[field]
            with self.assertRaises(TypeError):
                normalize_bars("alpaca", _response("alpaca"), **params)
        for provider in ("massive", "alpaca"):
            for options in ({"symbol": "MSFT"}, {"symbol": "aapl"}, {"basis": "split"},
                            {"basis": None}, {"feed": "otc"}, {"feed": ""}):
                with self.assertRaises(ValueError):
                    _parse(provider, **options)
            for meta in ({"symbol": "TSLA"}, {"currency": "CAD"}, {"basis": "adjusted"},
                         {"adjustment": ["split"]}, {"feed": "iex"}, {"adjusted": True},
                         {"timeframe": "5Min"}, {"timespan": "day"}, {"multiplier": 2},
                         {"error": "failure"}, {"status": "DELAYED"}, {"message": "throttled"}):
                with self.assertRaises(ValueError):
                    _parse(provider, {**_response(provider), **meta})
        with self.assertRaises(ValueError):
            _parse("massive", feed="iex")
        with self.assertRaises(ValueError):
            _parse("unknown")

    def test_reject_mixed_symbols_bad_counts_and_pagination(self):
        p = _response("alpaca")
        p["bars"]["TSLA"] = []
        with self.assertRaises(ValueError):
            _parse("alpaca", p)
        for provider, key in (("massive", "next_url"), ("alpaca", "next_page_token")):
            for marker in ("more", "", 0, False):
                with self.assertRaises(ValueError):
                    _parse(provider, {**_response(provider), key: marker})
        for provider, key in (("alpaca", "next_page_token"), ("alpaca", "bars"),
                              ("massive", "resultsCount"), ("massive", "queryCount"),
                              ("massive", "status"), ("massive", "adjusted")):
            p = _response(provider)
            del p[key]
            with self.assertRaises(ValueError):
                _parse(provider, p)
        for key in ("resultsCount", "queryCount"):
            for count in (1, "2", 2.0, False):
                with self.assertRaises(ValueError):
                    _parse("massive", {**_response("massive"), key: count})
        for invalid in (False, [], {"bars": []}, {}, 4):
            with self.assertRaises(ValueError):
                _parse("alpaca", invalid)

    def test_timezones_and_alignment(self):
        for stamp in ("2025-11-03", "2025-11-03T14:32:00", "2025-11-03T14:32:00-00:00",
                      "2025-11-03T14:32:00+00:60", datetime(2025, 11, 3, 14, 32), None,
                      "2025-11-03T14:32:00.000000001Z", "0001-01-01T00:00:00+01:00"):
            with self.assertRaises(ValueError):
                _parse("massive", seen=stamp)
        for start in ("2025-11-03T14:30:01Z", "2025-11-03T14:32Z", "2025-11-03T14:34Z"):
            with self.assertRaises(ValueError):
                _parse("alpaca", expected_start=start)

    def test_final_bar_completion_and_age_boundary(self):
        _parse("massive", max_age_seconds=10)
        _parse("alpaca", max_age_seconds=0, seen=_PARAMETERS["expected_end"])
        for seen in ("2025-11-03T14:31:59.999999Z", "2025-11-03T14:34:00.000001Z"):
            with self.assertRaises(ValueError):
                _parse("massive", seen=seen)
        for age in (-1, 9.99, False, float("nan"), math.inf, None, "10"):
            with self.assertRaises(ValueError):
                _parse("alpaca", max_age_seconds=age)

    def test_sparse_duplicate_incomplete_or_wrong_window(self):
        for provider in ("massive", "alpaca"):
            p = _response(provider)
            rows = p["results"] if provider == "massive" else p["bars"]["AAPL"]
            rows[1]["t"] = rows[0]["t"]
            with self.assertRaises(ValueError):
                _parse(provider, p)
            rows.pop()
            if provider == "massive":
                p.update(queryCount=1, resultsCount=1)
            with self.assertRaises(ValueError):
                _parse(provider, p)
            with self.assertRaises(ValueError):
                _parse(provider, expected_start="2025-11-03T14:29Z",
                       expected_end="2025-11-03T14:31Z")

    def test_invalid_bar_timestamp_units_and_precision(self):
        for value in (True, 1762180200, 1762180200000.0, 1762180200001, 10**400):
            p = _response("massive")
            p["results"][0]["t"] = value
            with self.assertRaises(ValueError):
                _parse("massive", p)
        for value in (1762180200000, "2025-11-03T14:30:01Z", "2025-11-03T14:30:00.000000001Z",
                      "2025-11-03T14:30:00", "2025-13-03T14:30:00Z"):
            p = _response("alpaca")
            p["bars"]["AAPL"][0]["t"] = value
            with self.assertRaises(ValueError):
                _parse("alpaca", p)

    def test_required_fields_and_missing_values(self):
        for provider in ("alpaca", "massive"):
            for key in ["t", "o", "h", "l", "c", "v", "n", "vw"]:
                p = _response(provider)
                rows = p["bars"]["AAPL"] if provider == "alpaca" else p["results"]
                del rows[0][key]
                if provider == "massive" and key in ("n", "vw"):
                    _parse(provider, p)
                else:
                    with self.assertRaises(ValueError):
                        _parse(provider, p)

    def test_malformed_prices_volume_and_identity(self):
        for provider in ("massive", "alpaca"):
            for key, value in (("l", 105), ("h", 103), ("o", 108.5), ("c", 1), ("l", 0),
                               ("o", "104"), ("c", math.nan), ("h", math.inf), ("l", -math.inf),
                               ("v", 10**500), ("v", 0), ("v", False), ("v", -1), ("v", None),
                               ("n", False), ("n", 0), ("vw", 0), ("otc", True), ("S", "TSLA")):
                p = _response(provider)
                rows = p["results"] if provider == "massive" else p["bars"]["AAPL"]
                rows[1][key] = value
                with self.assertRaises(ValueError):
                    _parse(provider, p)
        p = _response("alpaca")
        p["bars"]["AAPL"][0]["v"] = 7.5
        with self.assertRaises(ValueError):
            _parse("alpaca", p)
        p = _response("massive")
        p["results"][0]["v"] = 7.5
        self.assertEqual(_parse("massive", p)[0]["volume"], 7.5)


if __name__ == "__main__":
    unittest.main()
