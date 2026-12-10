from playwright.sync_api import sync_playwright
FILES=[r"D:/tool/kalo/work/glass-samples/glass1_D#4_Fast_1_Decay.wav",
       r"D:/tool/kalo/work/glass-samples/glass2_F#4_Fast_1_Decay.wav",
       r"D:/tool/kalo/work/glass-samples/glass3_A#4_Fast_1_Decay.wav",
       r"D:/tool/kalo/work/glass-samples/glass4_D5_Fast_1_Decay.wav"]
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    pg=b.new_page(viewport={"width":1440,"height":900})
    pg.goto("http://localhost:5180/", wait_until="domcontentloaded")
    pg.wait_for_timeout(2500)
    pg.get_by_text("Enter the studio").click()
    pg.wait_for_timeout(2500)
    with pg.expect_file_chooser() as fc:
        pg.get_by_role("button", name="Sampler").click()
    fc.value.set_files(FILES)
    pg.wait_for_timeout(4000)
    pg.screenshot(path="ob_glass.png")
    txt=pg.evaluate("document.body.innerText")
    for line in txt.splitlines():
        if any(k in line for k in ("glass","Root","IMPORTED","Sampler")):
            print(line)
    b.close()
