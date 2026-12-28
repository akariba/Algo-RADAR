---
name: sybil-quant
description: Review Sybil research math, execution timing and units with deterministic examples.
disable-model-invocation: true
---

1. Trace the requested change from services/backtest.py or sybil_research/risk.py and scenario.py through the JSON response to its JS renderer. Document units at each boundary.
2. Before editing, reproduce the error with a small deterministic regression. For a frictionless 100 to 110 move, require 1.10 long and 0.90 short from one unit of capital. An entry stop at 95 must exit that day when the low crosses 95.
3. For hedge changes, perturb observations after the estimation cutoff. Earlier fitted ratios must remain identical. Include flat proxies, fractional 5% tail mass, transaction costs and adverse tail behavior.
4. For scenario changes, independently sum position and factor P&L. Reverse shocks while retaining one hedge cost. Keep tone out of shocks.
5. Run python -B -m unittest discover -s tests and node --test tests/chart_units.js. Report the exact failing and corrected values, remaining assumptions and validation gaps.

Work locally in the selected checkout. Keep private files, credentials, broker sessions and paid APIs outside this workflow. Publishing and deployment are separate actions.
