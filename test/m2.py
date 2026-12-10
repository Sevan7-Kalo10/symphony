from playwright.sync_api import sync_playwright
from music21 import converter

URL="http://127.0.0.1:8123/index.html"
OUT=r"D:/tool/kalo/work/symphony/test"
KEY_W, PPB, ROW_H, HIGH = 65, 56, 13, 96
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge", args=["--autoplay-policy=no-user-gesture-required"])
    pg=b.new_page(viewport={"width":1440,"height":900}, accept_downloads=True)
    pg.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL)
    pg.evaluate("localStorage.clear()")
    pg.reload()
    pg.wait_for_function("document.getElementById('status').textContent === '就绪'", timeout=30000)
    box=pg.query_selector("#roll").bounding_box()
    def pt(beat,pitch): return (box["x"]+KEY_W+beat*PPB, box["y"]+(HIGH-pitch)*ROW_H+5)
    def click_note(beat,pitch): pg.mouse.click(*pt(beat,pitch))

    for i,pi in enumerate([72,74,76]): click_note(i,pi)
    pg.click("#addTrack")
    pg.wait_for_timeout(200)
    pg.locator(".track select").nth(1).select_option("violin")
    box=pg.query_selector("#roll").bounding_box()
    def pt(beat,pitch): return (box["x"]+KEY_W+beat*PPB, box["y"]+(HIGH-pitch)*ROW_H+5)
    for i,pi in enumerate([48,50]): pg.mouse.click(*pt(i,pi))
    pg.wait_for_timeout(200)

    st=pg.evaluate("JSON.parse(localStorage.getItem('symphony-project-v2'))")
    print("tracks:", [(t["name"], t["instrument"], len(t["notes"])) for t in st["tracks"]])
    assert len(st["tracks"])==2 and st["tracks"][1]["instrument"]=="violin"

    pg.click("#play"); pg.wait_for_timeout(800)
    assert pg.evaluate("document.getElementById('play').textContent")=="暂停"
    pg.click("#stop")

    with pg.expect_download(timeout=20000) as dl: pg.click("#exportMidi")
    dl.value.save_as(OUT+"/m2.mid")
    s=converter.parse(OUT+"/m2.mid")
    print("exported midi parts:", len(s.parts), [len(list(p.recurse().notes)) for p in s.parts])
    assert len(s.parts)==2 and sorted(len(list(p.recurse().notes)) for p in s.parts)==[2,3]

    with pg.expect_download(timeout=30000) as dl: pg.click("#exportWav")
    dl.value.save_as(OUT+"/m2.wav")
    import wave, struct
    with wave.open(OUT+"/m2.wav") as w:
        raw=w.readframes(w.getnframes()); rate=w.getframerate()
    peak=max(abs(x) for x in struct.unpack("<%dh"%(len(raw)//2), raw))
    print("wav peak", peak); assert peak>1000

    # 导入刚才导出的 MIDI
    with pg.expect_file_chooser() as fc:
        pg.click("#importMidi")
    fc.value.set_files(OUT+"/m2.mid")
    pg.wait_for_timeout(1500)
    st=pg.evaluate("JSON.parse(localStorage.getItem('symphony-project-v2'))")
    print("after import:", [(t["name"], t["instrument"], len(t["notes"])) for t in st["tracks"]])
    assert len(st["tracks"])==2
    pg.screenshot(path=OUT+"/m2.png")
    b.close()
print("errors:", errs)
assert not errs
print("OK")
