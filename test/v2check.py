from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page(viewport={"width":1440,"height":900})
    errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
    pg.goto("http://127.0.0.1:8123/", wait_until="domcontentloaded")
    pg.wait_for_timeout(2500)
    print("status:", pg.locator("#status").inner_text())
    print("tracks:", pg.locator(".track").count())
    print("file input visible:", pg.locator("#midiFile").is_visible())
    print("errors:", errs)
    b.close()
