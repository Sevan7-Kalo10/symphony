"""M1 smoke test: add/drag/resize/delete notes, play, export wav and midi."""
import struct
import wave

from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8123/index.html"
OUT = r"D:/tool/kalo/work/symphony/test"
KEY_W, PPB, ROW_H, HIGH = 65, 56, 13, 96

errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", args=["--autoplay-policy=no-user-gesture-required"])
    page = browser.new_page(viewport={"width": 1400, "height": 900}, accept_downloads=True)
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL)
    page.evaluate("localStorage.clear()")
    page.reload()
    page.wait_for_function("document.getElementById('status').textContent === '就绪'", timeout=30000)
    print("samples loaded")

    box = page.query_selector("#roll").bounding_box()

    def pt(beat, pitch):
        return (box["x"] + KEY_W + beat * PPB, box["y"] + (HIGH - pitch) * ROW_H + 5)

    def click_note(beat, pitch):
        page.mouse.click(*pt(beat, pitch))

    for i, pitch in enumerate([72, 74, 76, 77]):
        x, y = pt(i, pitch)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 2, y + 2)
        page.mouse.up()
        page.wait_for_timeout(30)

    notes = page.evaluate("JSON.parse(localStorage.getItem('symphony-project-v1')).notes")
    print("after add:", notes)
    assert len(notes) == 4

    # 拖动第一个音符到第 4 拍
    x, y = pt(0.5, 72)
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 4 * PPB, y, steps=8)
    page.mouse.up()
    notes = page.evaluate("JSON.parse(localStorage.getItem('symphony-project-v1')).notes")
    moved = [n for n in notes if n["pitch"] == 72][0]
    print("after drag:", moved)
    assert abs(moved["start"] - 4) < 0.001, moved

    # 拉伸第二个音符到 2 拍长
    x, y = pt(1, 74)
    edge_x = box["x"] + KEY_W + 2 * PPB - 3
    page.mouse.move(edge_x, y)
    page.mouse.down()
    page.mouse.move(edge_x + PPB, y, steps=8)
    page.mouse.up()
    notes = page.evaluate("JSON.parse(localStorage.getItem('symphony-project-v1')).notes")
    resized = [n for n in notes if n["pitch"] == 74][0]
    print("after resize:", resized)
    assert abs(resized["dur"] - 2) < 0.001, resized

    # 右键删掉第三个音符
    click_note(2.5, 76)
    page.mouse.click(*pt(2.5, 76), button="right")
    notes = page.evaluate("JSON.parse(localStorage.getItem('symphony-project-v1')).notes")
    print("after delete:", notes)
    assert not any(n["pitch"] == 76 for n in notes)

    # Alt+点击叠音：在 3.5 拍的同音高处再放一个音
    page.keyboard.down("Alt")
    click_note(3.5, 77)
    page.keyboard.up("Alt")
    notes = page.evaluate("JSON.parse(localStorage.getItem('symphony-project-v1')).notes")
    same = [n for n in notes if n["pitch"] == 77]
    print("after alt-click:", same)
    assert len(same) == 2, "overlap note not added"

    # 播放
    page.click("#play")
    page.wait_for_timeout(1000)
    assert page.evaluate("document.getElementById('play').textContent") == "暂停", "play did not start"
    page.click("#stop")

    # 导出 wav 并检查有声音
    with page.expect_download(timeout=30000) as dl:
        page.click("#exportWav")
    dl.value.save_as(OUT + "/out.wav")
    with wave.open(OUT + "/out.wav") as w:
        frames = w.getnframes()
        rate = w.getframerate()
        raw = w.readframes(frames)
    samples = struct.unpack("<%dh" % (len(raw) // 2), raw)
    peak = max(abs(s) for s in samples)
    print("wav: %.2fs %dHz peak %d" % (frames / rate, rate, peak))
    assert frames / rate > 3
    assert peak > 1000, "wav is silent"

    # 导出 midi
    with page.expect_download(timeout=15000) as dl:
        page.click("#exportMidi")
    dl.value.save_as(OUT + "/out.mid")
    with open(OUT + "/out.mid", "rb") as f:
        assert f.read(4) == b"MThd"
    print("midi ok")

    # 刷新后项目还在
    saved = page.evaluate("JSON.parse(localStorage.getItem('symphony-project-v1')).notes")
    page.reload()
    page.wait_for_function("document.getElementById('status').textContent === '就绪'", timeout=30000)
    restored = page.evaluate("JSON.parse(localStorage.getItem('symphony-project-v1')).notes")
    print("restored notes:", len(restored))
    assert len(restored) == len(saved)

    # 行高改成 20，琴键跟着变宽
    h_before = page.evaluate("document.getElementById('roll').style.height")
    page.fill("#rowH", "20")
    page.dispatch_event("#rowH", "change")
    h_after = page.evaluate("document.getElementById('roll').style.height")
    print("canvas height:", h_before, "->", h_after)
    assert h_after != h_before
    saved_h = page.evaluate("JSON.parse(localStorage.getItem('symphony-project-v1')).rowHeight")
    assert saved_h == 20, saved_h

    page.screenshot(path=OUT + "/shot.png")
    browser.close()

print("console errors:", errors)
assert not errors
print("OK")
