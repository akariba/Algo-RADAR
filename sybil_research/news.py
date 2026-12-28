"""Review one stored Massive GET /v2/reference/news response, entirely offline.

    inbox = massive_inbox(payload, observed_at="2026-01-03T11:00:00Z",
                           as_of="2026-01-03T14:00:00Z",
                           approved_ids={"story-7": "2026-01-03T11:02:00Z"},
                           approved_publishers={"Example Wire": {"news.example"}})

The caller supplies a trusted, snapshot-specific human review ledger (positive
article ID -> approval time) and an exact publisher name -> allowed hostnames
map, separately from the response. Include both article and homepage hosts.
Never reuse approval for a changed snapshot. observed_at is the trusted receipt
time of this page, not a time chosen by its publisher. Use RFC3339 timestamps.
Malformed policies/envelopes raise ValueError. Invalid stories are withheld.
Render fields as text only. Never fetch these URLs automatically. Neither blog
detection nor a domain match can replace a human review of the original source.

Schema and example: https://massive.com/docs/rest/stocks/news
"""

from datetime import datetime, timezone
import re
from urllib.parse import urlsplit


def _time(value):
    # Reject naive times, unknown offsets and precision we cannot represent.
    if (
        not isinstance(value, str)
        or value.endswith("-00:00")
        or not re.fullmatch(
            r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}"
            r"(?:\.[0-9]{1,6})?(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])",
            value,
        )
    ):
        raise ValueError("Expected an RFC3339 time with an explicit offset")
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt.astimezone(timezone.utc)
    except (ValueError, OverflowError):
        raise ValueError("Invalid date or time") from None


def _iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


def _text(value, limit=500):
    if (
        not isinstance(value, str)
        or not value.strip()
        or len(value) > limit
        or not value.isprintable()
        or value != value.strip()
    ):
        raise ValueError("Invalid text field")
    return value


def _id(value):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", _text(value, 160)):
        raise ValueError("Invalid article ID")
    return value


def _host(host):
    host = _text(host, 253).lower()
    if (
        not re.fullmatch(
            r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", host
        )
        or "blog" in host
        or "xn--" in host
        or host.endswith((".medium.com", ".wordpress.com", ".substack.com"))
        or host in {"medium.com", "wordpress.com", "substack.com"}
    ):
        raise ValueError("Invalid publisher domain")
    return host


def _url(value, hosts, article=False):
    # Conservative canonical links only. Query, encoded and redirect links are
    # withheld for review instead of silently rewritten into a different URL.
    url = _text(value, 2048)
    if not re.fullmatch(r"https://[A-Za-z0-9.-]+(?:/[A-Za-z0-9./_~-]*)?", url):
        raise ValueError("Expected canonical HTTPS publisher link")
    parts = urlsplit(url)
    if (
        _host(parts.netloc) not in hosts
        or "blog" in url.lower()
        or any(p in {".", ".."} for p in parts.path.split("/"))
        or "//" in parts.path
        or (article and not parts.path.strip("/"))
    ):
        raise ValueError("Source not permitted")
    return url


def _entities(row):
    tickers = row.get("tickers")
    if (
        not isinstance(tickers, list)
        or not 1 <= len(tickers) <= 256
        or any(
            not isinstance(t, str) or not re.fullmatch(r"[A-Z0-9.\-/]{1,32}", t)
            for t in tickers
        )
        or len(tickers) != len(set(tickers))
    ):
        raise ValueError("Invalid tickers")
    entities = {t: {"sentiment": "unknown", "reasoning": None} for t in tickers}
    insights = row.get("insights", [])
    if not isinstance(insights, list):
        raise ValueError("Invalid insights")
    seen = set()
    for insight in insights:
        if not isinstance(insight, dict):
            raise ValueError("Invalid insight")
        ticker = _text(insight.get("ticker"), 32)
        if ticker not in entities or ticker in seen:
            raise ValueError("Unmatched or ambiguous ticker insight")
        seen.add(ticker)
        label = insight.get("sentiment")
        if label not in ("positive", "negative", "neutral"):
            continue  # Missing or unrecognised is never presumed neutral.
        reason = insight.get("sentiment_reasoning")
        entities[ticker] = {
            "sentiment": label,
            "reasoning": _text(reason, 4000) if reason is not None else None,
        }
    return entities


def _story(row, hosts_by_name, received, reviewed):
    published = _time(row.get("published_utc"))
    publisher = row.get("publisher")
    if published > received or not isinstance(publisher, dict):
        raise ValueError("Invalid publication time or publisher")
    name = _text(publisher.get("name"), 160)
    hosts = hosts_by_name.get(name)
    if not hosts:
        raise ValueError("Publisher not approved")
    homepage = _url(publisher.get("homepage_url"), hosts)
    url = _url(row.get("article_url"), hosts, article=True)
    return dict(
        id=row["id"],
        title=_text(row.get("title"), 1000),
        publisher=name,
        homepage_url=homepage,
        article_url=url,
        published_utc=_iso(published),
        approved_at=_iso(reviewed),
        entities=_entities(row),
    )


def massive_inbox(payload, *, approved_ids, approved_publishers, observed_at, as_of):
    """Return reviewed metadata, never locations, impact scores or scenarios."""
    received, cutoff = _time(observed_at), _time(as_of)
    if not isinstance(approved_ids, dict) or not isinstance(approved_publishers, dict):
        raise ValueError("Explicit human approvals and publisher policies required")
    approvals = {_id(key): _time(stamp) for key, stamp in approved_ids.items()}
    policy = {}
    for name, hosts in approved_publishers.items():
        name = _text(name, 160)
        if (
            not isinstance(hosts, (set, frozenset, list, tuple))
            or not hosts
            or name.casefold() in {"unknown", "anonymous", "n/a", "other"}
            or "blog" in name.casefold()
        ):
            raise ValueError("Invalid publisher policy")
        policy[name] = {_host(host) for host in hosts}
    if (
        not isinstance(payload, dict)
        or payload.get("status") != "OK"
        or not isinstance(payload.get("results"), list)
    ):
        raise ValueError("Expected one successful Massive News response")
    result = dict(
        provider="Massive",
        as_of=_iso(cutoff),
        observed_at=None,
        request_id=None,
        articles=[],
        rejected_count=0,
        duplicate_count=0,
    )
    if received > cutoff:
        return result
    result["observed_at"] = _iso(received)
    if payload.get("request_id") is not None:
        result["request_id"] = _text(payload["request_id"], 160)
    grouped = {}
    for row in payload["results"]:
        if not isinstance(row, dict) or not isinstance(row.get("id"), str):
            result["rejected_count"] += 1
            continue
        grouped.setdefault(row["id"], []).append(row)
    for key, rows in grouped.items():
        reviewed = approvals.get(key)
        # Quarantine conflicting versions instead of approving one arbitrarily.
        if (
            reviewed is None
            or not received <= reviewed <= cutoff
            or any(row != rows[0] for row in rows[1:])
        ):
            result["rejected_count"] += len(rows)
            continue
        try:
            story = _story(rows[0], policy, received, reviewed)
        except ValueError:
            result["rejected_count"] += len(rows)
            continue
        result["articles"].append(story)
        result["duplicate_count"] += len(rows) - 1
    result["articles"].sort(
        key=lambda s: (_time(s["published_utc"]), s["id"]), reverse=True
    )
    return result
