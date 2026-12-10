import json, shutil
from playwright.sync_api import sync_playwright

# 16 小节 C 小调夜曲，速度 66
melody = [
 (75,0,2),(74,2,1),(75,3,1),
 (72,4,2),(70,6,1),(72,7,1),
 (70,8,2),(67,10,1),(70,11,1),
 (74,12,3),
 (75,16,2),(77,18,1),(75,19,1),
 (72,20,2),(70,22,2),
 (68,24,2),(67,26,1),(65,27,1),
 (67,28,4),
 (72,32,2),(75,34,1),(79,35,1),
 (80,36,2),(79,38,1),(75,39,1),
 (75,40,2),(74,42,1),(70,43,1),
 (74,44,2),(70,46,2),
 (75,48,2),(77,50,1),(75,51,1),
 (72,52,2),(70,54,2),
 (68,56,2),(71,58,1),(67,59,1),
 (72,60,4),
]
chords = [  # (root, third_interval, beats)
 (48,15,0),(56,16,4),(51,16,8),(46,16,12),
 (48,15,16),(56,16,20),(53,15,24),(55,16,28),
 (48,15,32),(56,16,36),(51,16,40),(46,16,44),
 (56,16,48),(53,15,52),(55,16,56),(48,15,60),
]
acc = []
for root, third, start in chords:
    pat = [0,7,12,third,12,7,12,third]
    for i, off in enumerate(pat):
        acc.append({"pitch": root+off, "start": start+i*0.5, "dur": 0.5, "vel": 0.55})
bass_notes = [
 (36,0),(44,4),(39,8),(46,12),
 (36,16),(44,20),(41,24),(43,28),
 (36,32),(44,36),(39,40),(46,44),
 (44,48),(41,52),(43,56),(36,60),
]
bass = [{"pitch": p, "start": s, "dur": 3.8, "vel": 0.7} for p, s in bass_notes]
mel = [{"pitch": p, "start": s, "dur": d, "vel": 0.9} for p, s, d in melody]

with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    pg.goto("http://127.0.0.1:8123/", wait_until="domcontentloaded")
    pg.evaluate("localStorage.clear()")
    pg.reload()
    pg.wait_for_timeout(1500)
    pg.evaluate("""(data) => {
      const s = window.symphony;
      s.setTempo(66);
      s.renameTrack(0, "旋律");
      s.setInstrument(0, "piano");
      s.setNotes(0, data.mel);
      s.addTrack("伴奏", "piano");
      s.setNotes(1, data.acc);
      s.addTrack("低音", "cello");
      s.setNotes(2, data.bass);
      s.setShowAll(true);
      s.selectTrack(0);
    }""", {"mel": mel, "acc": acc, "bass": bass})
    pg.wait_for_timeout(400)
    pg.screenshot(path="nocturne.png")
    with pg.expect_download(timeout=60000) as dl:
        pg.click("#exportWav")
    dl.value.save_as("nocturne.wav")
    with pg.expect_download(timeout=30000) as md:
        pg.click("#exportMidi")
    md.value.save_as("nocturne.mid")
    print("saved", pg.evaluate("document.getElementById('status').innerText"))
    b.close()

shutil.copy("nocturne.png", r"C:/Users/77181/Desktop/交响乐-验证/nocturne.png")
shutil.copy("nocturne.wav", r"C:/Users/77181/Desktop/交响乐-验证/C小调夜曲.wav")
shutil.copy("nocturne.mid", r"C:/Users/77181/Desktop/交响乐-验证/C小调夜曲.mid")
print("copied to Desktop")
