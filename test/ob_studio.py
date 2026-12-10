from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page(viewport={"width":1440,"height":900})
    pg.goto("http://localhost:5180/", wait_until="domcontentloaded")
    pg.wait_for_timeout(2500)
    pg.get_by_text("Enter the studio").click()
    pg.wait_for_timeout(3000)
    pg.screenshot(path="ob_studio.png")
    btns = pg.evaluate("Array.from(document.querySelectorAll('button')).map(b=>b.innerText.trim()).filter(Boolean)")
    print("buttons:", btns[:60])
    b.close()
