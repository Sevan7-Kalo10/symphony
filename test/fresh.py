from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page(viewport={"width":1440,"height":900})
    pg.goto("http://127.0.0.1:8123/", wait_until="domcontentloaded")
    pg.wait_for_timeout(2000)
    print("import button:", pg.locator("#importMidi").count(), pg.locator("#importMidi").inner_text())
    print("trackbar:", pg.locator("#trackbar").count())
    b.close()
