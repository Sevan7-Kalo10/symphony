import base64
from playwright.sync_api import sync_playwright
OUT=r"D:/tool/kalo/work/symphony/test"
b64=base64.b64encode(open(OUT+"/m2.mid","rb").read()).decode()
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page(viewport={"width":1440,"height":900})
    errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://127.0.0.1:8123/", wait_until="domcontentloaded")
    pg.wait_for_timeout(1500)
    # 1) 点击路径
    with pg.expect_file_chooser() as fc:
        pg.click("#importMidi")
    fc.value.set_files(OUT+"/m2.mid")
    pg.wait_for_timeout(1200)
    st=pg.evaluate("JSON.parse(localStorage.getItem('symphony-project-v2'))")
    print("click import tracks:", len(st["tracks"]))
    # 清空
    pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(1500)
    # 2) 拖拽路径
    pg.evaluate("""(b64) => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const file = new File([bytes], "drop-test.mid", {type: "audio/midi"});
      const dt = new DataTransfer();
      dt.items.add(file);
      for (const type of ["dragenter", "dragover", "drop"]) {
        window.dispatchEvent(new DragEvent(type, {dataTransfer: dt, bubbles: true, cancelable: true}));
      }
    }""", b64)
    pg.wait_for_timeout(1200)
    st=pg.evaluate("JSON.parse(localStorage.getItem('symphony-project-v2'))")
    print("drop import tracks:", len(st["tracks"]), "status:", pg.locator("#status").inner_text())
    assert len(st["tracks"])==2
    print("errors:", errs)
    b.close()
print("OK")
