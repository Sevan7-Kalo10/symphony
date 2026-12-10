from playwright.sync_api import sync_playwright
KEY_W,PPB,ROW_H,HIGH=65,56,13,96
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page(viewport={"width":1440,"height":900})
    errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://127.0.0.1:8123/", wait_until="domcontentloaded")
    pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(2000)
    box=pg.query_selector("#roll").bounding_box()
    def click(beat,pitch): pg.mouse.click(box["x"]+KEY_W+beat*PPB, box["y"]+(HIGH-pitch)*ROW_H+5)
    for i,pi in enumerate([72,74,76,77]): click(i,pi)
    pg.click("#addTrack"); pg.wait_for_timeout(200)
    pg.locator(".track select").nth(1).select_option("cello")
    box=pg.query_selector("#roll").bounding_box()
    for i,pi in enumerate([48,50,52,53]): click(i,pi)
    pg.click("#showAll")
    pg.wait_for_timeout(400)
    pg.screenshot(path="merge.png")
    st=pg.evaluate("JSON.parse(localStorage.getItem('symphony-project-v2'))")
    print("showAll:", st["showAll"], "tracks:", len(st["tracks"]))
    print("errors:", errs)
    b.close()
