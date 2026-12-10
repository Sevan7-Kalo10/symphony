from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page(viewport={"width":1440,"height":900})
    errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://127.0.0.1:8123/", wait_until="domcontentloaded")
    pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1500)
    pg.evaluate("""() => {
      const s = window.symphony;
      s.setTempo(108);
      s.renameTrack(0, "旋律");
      s.setNotes(0, [
        {pitch:77,start:0,dur:1},{pitch:74,start:1,dur:1},{pitch:72,start:2,dur:1},{pitch:70,start:3,dur:1},
        {pitch:77,start:4,dur:1},{pitch:75,start:5,dur:1},{pitch:74,start:6,dur:1},{pitch:72,start:7,dur:2}
      ]);
      s.addTrack("低音", "cello");
      s.setNotes(1, [
        {pitch:41,start:0,dur:2},{pitch:38,start:2,dur:2},{pitch:41,start:4,dur:2},{pitch:36,start:6,dur:2}
      ]);
      s.setShowAll(true);
      s.selectTrack(0);
    }""")
    pg.wait_for_timeout(500)
    st=pg.evaluate("window.symphony.getState()")
    print("tempo", st["tempo"], "tracks", [(t["name"],t["instrument"],len(t["notes"])) for t in st["tracks"]])
    pg.screenshot(path="api.png")
    print("errors:", errs)
    b.close()
