---
name: sybil-data
description: Check a proposed Sybil market or news feed against the source policy and offline comparison tests.
disable-model-invocation: true
---

1. Read RESEARCH_DESK.md and sybil_research/static/providers.json. Identify the precise product, instrument, venue, currency, feed, basis, timing and entitlement needed. Cite official documentation. Exclude blogs.
2. Reproduce the change with invented payloads only. Check bars.py and reconcile.py against a stale bar, an incomplete page, a wrong listing, IEX versus SIP, a revision and a corporate action. A failed comparison must never trigger automatic price substitution.
3. For news.py and events.py, test an approved publisher on a wrong host, a late approval, a duplicate and a later correction. Unknown tone stays missing. Record the original time of observation.
4. Update both the JSON directory and its HTML view if changing an entry. Explain which decision needs each new input and what would justify buying it.
5. Run python -B -m unittest discover -s tests. Report evidence, unlicensed uses and any blocked data separately.

Work locally in the selected checkout. Keep private files, credentials, broker sessions and paid APIs outside this workflow. Publishing and deployment are separate actions.
