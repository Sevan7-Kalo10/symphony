from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page(viewport={"width":1440,"height":900})
    pg.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://localhost:5180/", wait_until="domcontentloaded")
    pg.wait_for_timeout(4000)
    pg.screenshot(path="ob_home.png")
    txt=pg.evaluate("document.body.innerText")
    print(txt[:1500])
    print("===ERRORS", errs[:5])
    b.close()
