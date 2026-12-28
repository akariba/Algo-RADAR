"""Contract tests for the point-in-time event map."""
import json
import unittest

from sybil_research.events import adapt_event, research_events


class EventTests(unittest.TestCase):
    def setUp(self):
        self.snapshot = research_events()
        self.event = self.snapshot["events"][0]

    def test_synthetic_is_explicit_and_stable(self):
        self.assertEqual(self.snapshot, research_events())
        self.assertTrue(self.snapshot["synthetic"])
        events = self.snapshot["events"]
        self.assertEqual(12, len(events))
        self.assertEqual(12, len({r["id"] for r in events}))
        self.assertGreaterEqual(len({r["region"] for r in events}), 6)
        self.assertTrue(all(r["synthetic"] and not r["url"] for r in events))
        json.dumps(self.snapshot, allow_nan=False)

    def test_cutoff_before_first_story_shows_empty_tape(self):
        s = research_events("2026-01-01T00:00:00Z")
        self.assertEqual([], s["events"])
        self.assertEqual(0, s["raw_count"])
        self.assertTrue(s["synthetic"])

    def test_explicit_empty_feed_never_falls_back_to_examples(self):
        snap = research_events(records=[])
        self.assertEqual([], snap["events"])
        self.assertFalse(snap["synthetic"])

    def test_available_at_boundary_and_time_zone(self):
        # Published 15:44 but not observed until 15:48 UTC.
        prior = research_events("2026-12-28T16:47:59.999999+01:00")
        current = research_events("2026-12-28T16:48:00+01:00")
        self.assertEqual(11, prior["raw_count"])
        self.assertEqual(12, current["raw_count"])
        self.assertEqual(self.event["id"], current["events"][0]["id"])
        self.assertEqual(0, current["events"][0]["duplicate_count"])
        self.assertEqual("2026-12-28T15:48:00Z", current["as_of"])

    def test_syndication_does_not_increase_confidence(self):
        self.assertEqual(1, self.snapshot["duplicate_count"])
        self.assertEqual(1, self.event["source_count"])
        self.assertEqual(1, self.event["duplicate_count"])
        self.assertEqual(13, self.snapshot["raw_count"])
        repost = dict(self.event, title="   " + self.event["title"].upper(),
                      available_at="2026-12-28T15:49:00Z", confidence=1.0, origin="Another origin")
        cases = [self.event, repost]
        a = research_events(self.snapshot["as_of"], cases)
        b = research_events(self.snapshot["as_of"], reversed(cases))
        self.assertEqual(a, b)
        self.assertEqual(2, a["events"][0]["source_count"])
        self.assertEqual(self.event["confidence"], a["events"][0]["confidence"])

    def test_separate_locations_not_grouped(self):
        stories = [self.event, dict(self.event, city="Boston", lat=42.36, lon=-71.06)]
        self.assertEqual(2, len(research_events(self.snapshot["as_of"], stories)["events"]))

    def test_correction_is_visible_only_when_observed(self):
        original = dict(self.event, event_id="auction")
        correction = dict(original, revision=1, title="Corrected auction",
                          available_at="2026-12-28T15:59:00Z")
        records = [correction, original]
        a = research_events("2026-12-28T15:58:00Z", records)
        b = research_events("2026-12-28T15:59:00Z", records)
        self.assertEqual(1, a["raw_count"])
        self.assertEqual(1, b["revised_count"])
        self.assertEqual(a["events"][0]["id"], b["events"][0]["id"])
        self.assertEqual(original["title"], a["events"][0]["title"])
        self.assertEqual(correction["title"], b["events"][0]["title"])
        self.assertEqual(0, b["duplicate_count"])

    def test_entity_specific_sentiment(self):
        self.assertLess(self.event["sentiment"], 0)
        self.assertGreater(self.event["sentiment_by_ticker"]["XLF"], 0)
        single = dict(self.event)
        single.pop("sentiment_by_ticker")
        self.assertEqual({"TLT": -.72}, adapt_event(single)["sentiment_by_ticker"])

    def test_invalid_numeric_data_rejected(self):
        for key, value in [("lat", 99), ("lon", float("nan")), ("severity", 2.5),
                           ("severity", True), ("confidence", float("inf")),
                           ("sentiment", -1.02), ("revision", 2)]:
            with self.subTest(field=key), self.assertRaises(ValueError):
                adapt_event(dict(self.event, **{key: value}))

    def test_invalid_timestamps_rejected(self):
        for val in ("now", "2026-01-15", "2026-01-15T12:00:00", "2026-12-28T15:40:00Z"):
            with self.subTest(val=val), self.assertRaises(ValueError):
                adapt_event(dict(self.event, available_at=val))
        with self.assertRaises(ValueError):
            research_events(as_of="2026-01-15")

    def test_unsafe_links_rejected(self):
        for val in ("javascript:alert(1)", "https://not-real.test@localhost/",
                    "http://example.test/", "https:///no-host", "https://ex ample.com"):
            with self.subTest(val=val), self.assertRaises(ValueError):
                adapt_event(dict(self.event, url=val))
        self.assertEqual("https://news.example/1",
                         adapt_event(dict(self.event, url="https://news.example/1"))["url"])

    def test_ticker_mapping_conflicts_rejected(self):
        for fields in ({"tickers": []}, {"tickers": ["TLT", "TLT"]},
                       {"sentiment_by_ticker": {"TLT": .11}},
                       {"sentiment_by_ticker": {"QQZ": .11}}):
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                adapt_event(dict(self.event, **fields))

    def test_mixed_feed_rejected(self):
        with self.assertRaises(ValueError):
            research_events(self.snapshot["as_of"], [self.event, dict(self.event, synthetic=False)])


if __name__ == "__main__":
    unittest.main()
