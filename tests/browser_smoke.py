"""Optional Chromium journey. Start run_desk.py separately on localhost first."""

from playwright.sync_api import sync_playwright
from datetime import date, timedelta
from pathlib import Path
import json

base = "http://127.0.0.1:5056/research/desk/"
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for width, height in [(1500, 1000), (390, 844)]:
        p = b.new_page(viewport={"width": width, "height": height})
        p.set_default_timeout(5000)
        errs = []
        p.on("pageerror", lambda e: errs.append(str(e)))
        p.goto(base)
        p.wait_for_selector("#stress")
        assert p.locator(".pin").count() == 12
        print(width, p.title(), p.evaluate("document.documentElement.scrollWidth"))
        assert p.evaluate("document.documentElement.scrollWidth") <= width
        p.select_option("#when", index=1)
        p.get_by_text("9 mapped", exact=False).wait_for()
        p.fill("#filter", "energy")
        assert p.locator(".pin").count() >= 1
        p.locator(".story").last.click()
        p.click("#stress")
        p.click("#example")
        p.click("form .accent")
        p.wait_for_selector("#export")
        assert "-$750" in p.inner_text("#out"), p.inner_text("#out")
        assert p.evaluate("document.documentElement.scrollWidth") <= width
        with p.expect_download() as save:
            p.click("#export")
        assert (
            json.loads(Path(save.value.path()).read_text())["results"]["net_pnl"]
            == -750
        )
        p.click("button[data-show=hedge]")
        p.wait_for_selector("#risk svg")
        p.select_option("#proxy", value="TLT")
        p.wait_for_selector("#risk .warn:not(:empty)")
        assert p.evaluate("document.documentElement.scrollWidth") <= width
        p.set_input_files(
            "#csv",
            dict(
                name="test.csv",
                mimeType="text/csv",
                buffer=(
                    "date,portfolio,QQQ\n"
                    + "\n".join(
                        f"{date(2024, 1, 1) + timedelta(days=x)},{0.01 * (-1) ** x},{0.02 * (-1) ** x}"
                        for x in range(150)
                    )
                ).encode(),
            ),
        )
        p.get_by_text("SUPPLIED CSV", exact=False).wait_for()
        p.click("#clear")
        p.get_by_text("SIMULATED / 252", exact=False).wait_for()
        p.click("button[data-show=methodology]")
        assert p.locator("#methodology").is_visible()
        p.goto(base + "assets/providers.html")
        print(p.locator("article").count(), "catalogue items")
        assert p.locator("article").count() == 68
        p.fill("#q", "tiingo")
        assert p.locator("article:visible").count() == 2
        p.locator("article:visible input").first.check()
        p.click("#compare")
        assert p.locator("article:visible").count() == 1
        p.click("#reset")
        assert p.evaluate("document.documentElement.scrollWidth") <= width
        assert not errs, errs
        p.close()
    b.close()
