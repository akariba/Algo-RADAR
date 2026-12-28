"""Network-free regressions for the native interval contract."""
import importlib.util
import sys
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import numpy  # Load before patch.dict restores sys.modules.

SOURCE = Path(__file__).resolve().parents[1] / "services" / "signals.py"


class ChartUnits(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location("signals_under_test", SOURCE)
        self.signals = importlib.util.module_from_spec(spec)
        self.vendor = Mock()
        with patch.dict(sys.modules, yfinance=self.vendor):
            spec.loader.exec_module(self.signals)

    def test_no_hourly_fallback_for_four_hours(self):
        for interval in ("4h", "unknown"):
            self.assertIsNone(self.signals.fetch_signals("SPY", "Index", interval))
        self.vendor.Ticker.assert_not_called()

    def test_supported_intervals_preserve_vendor_granularity(self):
        history = self.vendor.Ticker.return_value.history
        history.return_value = None
        for tf, vendor_tf in [("1h", "1h"), ("5m", "5m"), ("1d", "1d"), ("1w", "1wk")]:
            self.signals.fetch_signals("SPY", "Index", tf)
            self.assertEqual(history.call_args.kwargs["interval"], vendor_tf)

    def test_native_four_hour_series_remains_available(self):
        bars = [SimpleNamespace(date=datetime(2026, 1, 1) + timedelta(hours=4*i),
                                open=100+i, low=99+i, high=102+i, close=101+i, volume=10)
                for i in range(30)]
        result = self.signals.fetch_signals_from_bars(bars, "SPY", "Index", "4h")
        self.assertEqual(result["data_source"], "ibkr")
        self.assertEqual(result["timeframe"], "4h")
        self.assertEqual(result["chart"]["dates"][1], "2026-01-01T04:00:00")


if __name__ == "__main__":
    unittest.main()
