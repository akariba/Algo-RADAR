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
        p.wait_for_selector("#linked")
        assert p.locator("#portfolio").is_visible()
        assert not p.locator("#csv").is_visible()
        assert not p.input_value("#move-SPY")
        assert p.locator("#base option").count() == 25
        p.click("#calculate")
        assert "Needs input" in p.inner_text("#book-error")
        p.click("#worked")
        p.wait_for_selector("#history svg")
        assert "-3.31%" in p.inner_text("#result")
        assert "-5.92%" in p.inner_text("#result")
        assert "252 DAYS" in p.inner_text("#history")
        assert p.evaluate("document.documentElement.scrollWidth") <= width
        with p.expect_download() as save:
            p.click("#save-book")
        export = json.loads(Path(save.value.path()).read_text())
        assert abs(export["results"]["unhedged"] + 0.05916) < 1e-10
        assert export["history"] == "simulated"
        p.fill("#move-USD", "")
        assert not p.locator("#history").is_visible()
        p.click("#calculate")
        assert "USD" in p.inner_text("#book-error")
        p.select_option("#base", value="USD")
        assert not p.locator("#move-USD").count()
        p.click("#calculate")
        p.wait_for_selector("#history svg")
        assert "-4.20%" in p.inner_text("#result")
        p.click("#paste-toggle")
        p.fill("#paste", "SPY 50%\nSPY 10%")
        p.click("#apply")
        assert "once" in p.inner_text("#paste-msg")
        p.fill("#paste", "SPY 65,5%\nTLT 25%")
        p.click("#apply")
        assert "9.50%" in p.inner_text("#cash")
        p.click("#add-holding")
        assert p.locator("#weights input").count() == 3
        p.click("#show-map")
        p.wait_for_selector("#stress")
        assert p.locator(".pin").count() == 12
        assert p.evaluate("document.documentElement.scrollWidth") <= width
        p.select_option("#when", index=1)
        p.get_by_text("9 mapped", exact=False).wait_for()
        p.fill("#filter", "energy")
        assert p.locator(".pin").count() >= 1
        p.locator(".story").last.click()
        p.click("#stress")
        p.wait_for_selector("#portfolio")
        assert "No direct link" in p.inner_text("#connections")
        p.click("button[data-show=advanced]")
        assert p.locator("#csv").is_visible()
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
        assert not p.locator("#risk svg").count()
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
