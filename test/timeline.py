from playwright.sync_api import sync_playwright
KEY_W,PPB,ROW_H,HIGH=65,56,13,96
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page(viewport={"width":1440,"height":900})
    errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://127.0.0.1:8123/", wait_until="domcontentloaded")
    pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1500)
    pg.evaluate("""() => { const s=window.symphony; s.setNotes(0, Array.from({length:16},(_,i)=>({pitch:60+i%5,start:i,dur:1}))); }""")
    box=pg.query_selector("#timeline").bounding_box()
    pg.mouse.click(box["x"]+box["width"]*0.5, box["y"]+box["height"]/2)
    pg.wait_for_timeout(200)
    st=pg.evaluate("window.symphony.getState()")
    print("playFrom after 50% click:", st["playFrom"], "song end 16")
    pg.click("#play"); pg.wait_for_timeout(500)
    left=pg.evaluate("parseFloat(document.getElementById('tHead').style.left)")
    print("tHead during play:", left)
    pg.click("#stop")
    st=pg.evaluate("window.symphony.getState()")
    print("playFrom after stop:", round(st["playFrom"],2))
    print("errors:", errs)
    b.close()
