import json, urllib.request
from playwright.sync_api import sync_playwright

def post(cmds):
    req = urllib.request.Request("http://127.0.0.1:8123/api/commands",
        data=json.dumps(cmds).encode(), headers={"Content-Type": "application/json"})
    return urllib.request.urlopen(req).read().decode()

with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page(viewport={"width":1440,"height":900})
    errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://127.0.0.1:8123/", wait_until="domcontentloaded")
    pg.wait_for_timeout(1500)
    print(post([{"method":"setTempo","args":[93]},
                {"method":"addTrack","args":["远程轨","flute"]},
                {"method":"setNotes","args":[1,[{"pitch":72,"start":0,"dur":2},{"pitch":75,"start":2,"dur":2}]]}]))
    pg.wait_for_timeout(1200)
    st=pg.evaluate("window.symphony.getState()")
    print("tempo:", st["tempo"], "tracks:", [(t["name"],t["instrument"],len(t["notes"])) for t in st["tracks"]])
    print("errors:", errs)
    b.close()
