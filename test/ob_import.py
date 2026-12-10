from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page(viewport={"width":1440,"height":900})
    pg.goto("http://localhost:5180/", wait_until="domcontentloaded")
    pg.wait_for_timeout(2500)
    pg.get_by_text("Enter the studio").click()
    pg.wait_for_timeout(2500)
    with pg.expect_file_chooser() as fc:
        pg.get_by_role("button", name="Sampler").click()
    fc.value.set_files(r"D:/tool/kalo/work/symphony/test/a4.wav")
    pg.wait_for_timeout(3000)
    pg.screenshot(path="ob_imported.png")
    txt=pg.evaluate("document.body.innerText")
    print("a4 in page:", "a4" in txt)
    import re
    for line in txt.splitlines():
        if re.search(r"a4|Imported|root|A4", line, re.I):
            print("line:", line)
    b.close()
