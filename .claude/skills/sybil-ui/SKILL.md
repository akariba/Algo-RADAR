---
name: sybil-ui
description: Check the Sybil event, scenario and hedge journey on desktop and mobile.
disable-model-invocation: true
---

1. Inspect sybil_research/templates/sybil_desk.html, static/desk.css and static/desk.js inside that module. Reproduce the requested task on a local copy with sample data.
2. Run python run_desk.py bound to loopback. Use python tests/browser_smoke.py with a local Playwright Chromium install and node --test tests/chart_units.js. Stop only the server you started.
3. Check keyboard navigation, focus visibility, 390 px and 1500 px layouts, unavailable routes and empty searches. Preserve timestamps, source status, simulated labels and dissenting evidence at both widths.
4. Follow a replay through the stress form and compare the exported JSON with the amount on screen. Exercise file reset, an invalid CSV and switching proxies. Confirm the atlas can filter and compare entries.
5. Report visible results and exact commands. Never paste portfolio data into a prompt or include real accounts in screenshots.

Work locally in the selected checkout. Keep private files, credentials, broker sessions and paid APIs outside this workflow. Publishing and deployment are separate actions.
