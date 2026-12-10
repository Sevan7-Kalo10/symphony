from playwright.sync_api import sync_playwright
import json
urls = []
base = "http://127.0.0.1:8123/"
for inst, files in {
  "piano": ["C1","C2","C3","C4","C5","C6","C7","C8"],
  "violin": ["C4","C5","C6"],
  "cello": ["C3","G3","D4"],
  "flute": ["C3","C4","C5"],
  "clarinet": ["D3","F4","As4"],
  "bass": ["C1","E2","Gs2"],
  "guitar": ["A2","A3","A4"],
  "marimba": ["C2","C4","C6"],
}.items():
    for n in files: urls.append(f"samples/{inst}/{n}.mp3")
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page()
    pg.goto(base); pg.wait_for_timeout(1000)
    res = pg.evaluate("""async (urls) => {
      const ctx = new AudioContext();
      const out = [];
      for (const u of urls) {
        try {
          const r = await fetch(u);
          if (!r.ok) { out.push([u, "HTTP " + r.status]); continue; }
          const b = await ctx.decodeAudioData(await r.arrayBuffer());
          out.push([u, b.duration.toFixed(2)]);
        } catch (e) { out.push([u, "ERR " + e.message]); }
      }
      return out;
    }""", urls)
    bad=[r for r in res if r[1].startswith(("HTTP","ERR"))]
    print("total", len(res), "bad", bad)
    print("durations ok", len(res)-len(bad))
    b.close()
