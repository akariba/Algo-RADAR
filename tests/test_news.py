"""Offline inbox tests with synthetic publisher, symbols and wire metadata."""
import unittest
from unittest.mock import patch

from sybil_research.news import massive_inbox


class NewsTests(unittest.TestCase):
    def setUp(self):
        self.row = dict(id="story-7", author="Example desk", title="A and B revise contracts",
                        article_url="https://desk.example/news/story-7",
                        published_utc="2026-01-03T10:59:00Z",
                        publisher=dict(name="Example Wire", homepage_url="https://www.desk.example/"),
                        tickers=["A", "B", "C", "D"],
                        insights=[dict(ticker="A", sentiment="positive", sentiment_reasoning="Costs fell."),
                                  dict(ticker="B", sentiment="negative", sentiment_reasoning="Revenue fell."),
                                  dict(ticker="D", sentiment="neutral")])
        self.options = dict(approved_ids={"story-7": "2026-01-03T11:02:00Z"},
                            approved_publishers={"Example Wire": {"desk.example", "www.desk.example"}},
                            observed_at="2026-01-03T11:00:00Z", as_of="2026-01-03T11:02:00Z")

    def ingest(self, *rows, **options):
        return massive_inbox(dict(status="OK", request_id="ref-1", results=list(rows),
                                  next_url="https://ignored.invalid"), **{**self.options, **options})

    @patch("socket.socket", side_effect=AssertionError("Network call"))
    def test_trace_and_per_ticker_labels(self, _socket):
        inbox = self.ingest(dict(self.row, lat=42, exposure=99))
        self.assertEqual(inbox["request_id"], "ref-1")
        self.assertEqual(inbox["observed_at"], self.options["observed_at"])
        story, = inbox["articles"]
        self.assertEqual(story["id"], "story-7")
        self.assertEqual(story["publisher"], "Example Wire")
        self.assertEqual(story["article_url"], self.row["article_url"])
        self.assertEqual(story["entities"]["A"]["reasoning"], "Costs fell.")
        self.assertEqual(story["entities"]["B"]["sentiment"], "negative")
        self.assertEqual(story["entities"]["C"], dict(sentiment="unknown", reasoning=None))
        self.assertEqual(story["entities"]["D"]["sentiment"], "neutral")
        self.assertNotIn("lat", story)
        self.assertNotIn("exposure", story)
        self.assertNotIn("next_url", inbox)

    def test_missing_or_unrecognized_labels_never_imply_neutral(self):
        row = dict(self.row)
        row.pop("insights")
        for example in (row, dict(row, insights=[dict(ticker="A", sentiment="unclear")])):
            item, = self.ingest(example)["articles"]
            self.assertTrue(all(i["sentiment"] == "unknown" for i in item["entities"].values()))

    def test_duplicate_or_unknown_insights_withheld(self):
        for ticker in ("A", "OTHER"):
            bad = dict(self.row, insights=self.row["insights"] + [dict(ticker=ticker)])
            self.assertFalse(self.ingest(bad)["articles"])

    def test_requires_human_approval_and_publisher(self):
        for settings in (dict(approved_ids={}), dict(approved_publishers={}),
                         dict(approved_ids={"different": "2026-01-03T11:00:00Z"})):
            result = self.ingest(dict(self.row, approved=True), **settings)
            self.assertEqual(result["articles"], [])
            self.assertEqual(result["rejected_count"], 1)

    def test_source_and_both_domains_checked(self):
        for fields in (dict(name="Unknown"), dict(name="Other Wire"),
                       dict(homepage_url="https://unknown.example/"),
                       dict(homepage_url="https://www.desk.example/blog/")):
            item = dict(self.row, publisher={**self.row["publisher"], **fields})
            self.assertFalse(self.ingest(item)["articles"])

    def test_links_fail_closed(self):
        for url in ("http://desk.example/post", "https://desk.example.evil.test/post",
                    "https://desk.example@evil.test/post", "https://desk.example/bLoGs/post",
                    "https://desk.example/news/liveblog-story", "https://desk.example/%62log/story",
                    "https://blog.desk.example/post", "https://desk.example/go?url=blog",
                    "https://desk.example", "https://desk.example/../news", "javascript:alert(1)"):
            with self.subTest(url=url):
                self.assertEqual([], self.ingest(dict(self.row, article_url=url))["articles"])

    def test_blog_policy_cannot_grant_access(self):
        for host in ("blog.desk.example", "medium.com", "news.substack.com", "*", "desk.example:8080"):
            with self.subTest(host=host), self.assertRaises(ValueError):
                self.ingest(self.row, approved_publishers={"Example Wire": {host}})

    def test_deduplicate_exact_copies_only(self):
        result = self.ingest(self.row, dict(self.row))
        self.assertEqual(1, len(result["articles"]))
        self.assertEqual(1, result["duplicate_count"])
        self.assertEqual(0, result["rejected_count"])
        changed = dict(self.row, title="Replacement")
        conflict = self.ingest(self.row, changed)
        self.assertEqual(2, conflict["rejected_count"])
        self.assertFalse(conflict["articles"])
        self.assertEqual(conflict, self.ingest(changed, self.row))

    def test_snapshot_receipt_after_cutoff_hides_metadata(self):
        result = self.ingest(self.row, as_of="2026-01-03T10:59:59Z")
        self.assertIsNone(result["request_id"])
        self.assertIsNone(result["observed_at"])
        self.assertFalse(result["articles"])

    def test_review_after_cutoff_or_before_receipt_withheld(self):
        for time in ("2026-01-03T11:02:00.001Z", "2026-01-03T10:59:59Z"):
            self.assertFalse(self.ingest(self.row, approved_ids={"story-7": time})["articles"])

    def test_publication_not_later_than_receipt(self):
        for stamp in ("2026-01-03T11:00:01Z", "2026-01-03T10:30:00", "2026-01-03T09:30:00-00:00"):
            self.assertFalse(self.ingest(dict(self.row, published_utc=stamp))["articles"])
        row = dict(self.row, published_utc="2026-01-03T12:00:00+01:00")
        self.assertEqual(self.ingest(row)["articles"][0]["published_utc"], self.options["observed_at"])

    def test_policy_shape_and_envelope_required(self):
        for malformed in (None, {}, {"results": []}, {"status": "ERROR", "results": []}):
            with self.assertRaises(ValueError):
                massive_inbox(malformed, **self.options)
        for setting in (dict(approved_ids=["story-7"]), dict(approved_ids={"story-7": True}),
                        dict(approved_publishers={"Example Wire": "desk.example"}),
                        dict(as_of="2026-01-03"), dict(observed_at=None)):
            with self.assertRaises(ValueError):
                self.ingest(self.row, **setting)

    def test_malformed_record_does_not_remove_other_approved_story(self):
        result = self.ingest(None, {"id": 8}, {}, self.row)
        self.assertEqual(3, result["rejected_count"])
        self.assertEqual(1, len(result["articles"]))


if __name__ == "__main__":
    unittest.main()
