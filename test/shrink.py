from playwright.sync_api import sync_playwright
KEY_W,PPB,ROW_H,HIGH=65,56,13,96
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page(viewport={"width":1440,"height":900})
    pg.goto("http://127.0.0.1:8123/", wait_until="domcontentloaded")
    pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1500)
    pg.select_option("#snap","0.5")
    box=pg.query_selector("#roll").bounding_box()
    def pt(beat,pitch): return (box["x"]+KEY_W+beat*PPB, box["y"]+(HIGH-pitch)*ROW_H+5)
    pg.mouse.click(*pt(0,72))
    pg.wait_for_timeout(100)
    # 拖右边缘到 1 格、再试更小
    x,y=pt(1,72)
    pg.mouse.move(x-2,y); pg.mouse.down()
    for target in (0.5,0.25,0.2,0.12):
        pg.mouse.move(box["x"]+KEY_W+target*PPB, y, steps=5)
        pg.wait_for_timeout(50)
        dur=pg.evaluate("JSON.parse(localStorage.getItem('symphony-project-v2')).tracks[0].notes[0].dur")
        print("target",target,"-> dur",dur)
    pg.mouse.up()
    b.close()
