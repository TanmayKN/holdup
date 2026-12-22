"""Runs the extension in a real Chromium against made-up local sites."""
import asyncio, http.server, json, shutil, tempfile, threading
from pathlib import Path
from playwright.async_api import async_playwright

REAL = str(Path(__file__).resolve().parent.parent / "extension")
SHOTS = Path(tempfile.gettempdir())
# A copy that may already run on the made-up sites, because a test can't press Allow in Chrome's own box
EXT = str(Path(tempfile.mkdtemp()) / "extension")
shutil.copytree(REAL, EXT)
_m = json.loads(Path(EXT, "manifest.json").read_text())
_m["host_permissions"] = ["*://*.fun.test/*"]
Path(EXT, "manifest.json").write_text(json.dumps(_m))


class Site(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("content-type", "text/html")
        self.end_headers()
        self.wfile.write(b"<h1>REAL SITE</h1>")

    def log_message(self, *a):
        pass


def ok(name, passed):
    print("PASS" if passed else "FAIL", name)
    assert passed, name


async def main():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://m.fun.test:{srv.server_port}/a?b=1&c=2"
    async with async_playwright() as p:
        c = await p.chromium.launch_persistent_context(
            tempfile.mkdtemp(), channel="chromium", headless=True, viewport={"width": 1280, "height": 900},
            args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}",
                  "--no-proxy-server", "--host-resolver-rules=MAP *.test 127.0.0.1"])
        sw = c.service_workers[0] if c.service_workers else await c.wait_for_event("serviceworker")
        base = sw.url.rsplit("/", 1)[0]
        errors = []
        c.on("weberror", lambda e: errors.append(str(e.error)))

        async def store(**v):
            await sw.evaluate("v => chrome.storage.local.set(v)", v)

        async def sets(**v):
            await store(settings={"wait": 3, "lock": 10, **v}, sessions={}, usage={"day": "", "counts": {}})

        async def shift(ms, extra=False):  # pretend the last use ended `ms` ago
            await sw.evaluate("""async ([ms, extraUsed]) => {
              await chrome.storage.local.set({sessions: {"fun.test": {until: Date.now() - ms, extraUsed}}});
              await chrome.alarms.create("end:fun.test", {when: Date.now() + 50}); }""", [ms, extra])

        pop = await c.new_page()
        await pop.goto(base + "/popup.html")
        await pop.fill("#site", "https://www.Fun.test/feed")
        await pop.click("#add button")
        await pop.wait_for_selector("#list li")
        g = await c.new_page()

        async def go():
            try:
                await g.goto(url)
            except Exception:
                pass  # the extension redirects mid-load
            await g.wait_for_timeout(500)

        ready = lambda: g.wait_for_selector(".go:enabled", timeout=15000)
        title = lambda: g.inner_text("h1")

        # the explainer, once, before the first wait
        await sets(minutes=7, lock=20); await go()
        words = await g.inner_text(".intro")
        ok("intro: explains the first time, with your settings", all(x in words for x in ("3 seconds", "fun.test", "7 minutes", "20 minutes")))
        ok("intro: nothing can open behind it", await g.locator(".go").count() == 0)
        await g.screenshot(path=SHOTS / "intro.png")
        await g.click(".intro button"); await g.wait_for_selector(".go")
        await go()
        ok("intro: only shows once", await g.locator(".intro").count() == 0 and await g.locator(".go").count() == 1)

        # every wait screen
        for name in ["bars", "breathe", "fade", "slide", "hold", "type", "maths", "dots"]:
            await sets(screen=name, phrase="I choose this")
            await go()
            ok(f"{name}: starts locked", await g.is_disabled(".go"))
            await g.wait_for_timeout(300)
            await g.screenshot(path=SHOTS / f"screen-{name}.png")
            if name == "slide":
                b = await g.locator(".slide input").bounding_box()
                y = b["y"] + b["height"] / 2
                await g.mouse.move(b["x"] + 17, y); await g.mouse.down()
                await g.mouse.move(b["x"] + b["width"] - 2, y)
                await g.wait_for_timeout(700)
                ok("slide: can't be rushed", await g.is_disabled(".go"))
                await g.mouse.up(); await g.wait_for_timeout(700)
                ok("slide: slips back", float(await g.input_value(".slide input")) < 50)
                await g.mouse.move(b["x"] + 17, y); await g.mouse.down()
                await g.mouse.move(b["x"] + b["width"] - 2, y)
                await ready(); await g.mouse.up()
            elif name == "hold":
                await g.hover(".hold"); await g.mouse.down(); await ready(); await g.mouse.up()
            elif name == "type":
                await g.fill(".task input", "i choose THIS")
            elif name == "maths":
                for _ in range(3):
                    q = await g.inner_text(".task strong")
                    await g.fill(".task input", str(eval(q.replace("×", "*"))))
            elif name == "dots":
                for _ in range(3):
                    await g.click(".dots button")
            await ready()
            ok(f"{name}: unlocks", True)

        # fixed time, extra minute, lock
        await sets(screen="bars", minutes=5)
        await go(); await ready()
        ok("fixed: button shows the set time", await g.inner_text(".go") == "Open for 5 min")
        await g.click(".go"); await g.wait_for_timeout(500)
        ok("opens the same page", g.url == url)
        await shift(0)
        await g.wait_for_url("**/pause.html*", timeout=60000)
        await g.wait_for_timeout(300)
        ok("time's up is shown", await title() == "Time's up.")
        await g.screenshot(path=SHOTS / "ended.png")
        await g.click(".go"); await g.wait_for_timeout(500)
        ok("1 more minute works", g.url == url)
        await shift(0, True)
        await g.wait_for_url("**/pause.html*", timeout=60000)
        await g.wait_for_timeout(300)
        ok("then it locks, no second extra", await title() == "fun.test is locked" and not await g.is_visible(".go"))
        await g.screenshot(path=SHOTS / "locked.png")
        await go()
        ok("still locked on reload", await title() == "fun.test is locked")
        await shift(10 * 60000 + 1, True); await go()
        ok("lock ends", await title() == "Do you need fun.test right now?")
        await shift(0); await go(); await g.click(".leave"); await g.wait_for_timeout(300)
        ok("Lock button locks straight away", await title() == "fun.test is locked")

        # lock off, slider, daily limit
        await sets(screen="bars", lock=0, extra=False)
        await shift(0); await go()
        ok("lock 0 goes back to waiting", await title() == "Do you need fun.test right now?")
        await sets(screen="bars", mode="slider", maxMinutes=30, opens=1)
        await go(); await ready()
        await g.fill(".pick input", "12")
        ok("slider picks the time", await g.inner_text(".go") == "Open for 12 min")
        await g.screenshot(path=SHOTS / "pick.png")
        await g.click(".go"); await g.wait_for_timeout(500)
        left = await sw.evaluate("async()=>(await chrome.storage.local.get('sessions')).sessions['fun.test'].until-Date.now()")
        ok("slider time is used", 11.8 * 60000 < left <= 12 * 60000)
        await store(sessions={}); await go()
        ok("daily limit", await title() == "That's all for fun.test today")

        # lock slider
        await sets(screen="bars", lockMode="slider", maxLock=60)
        await shift(0); await go()
        ok("lock slider: extra minute still offered", await g.is_visible(".go"))
        await g.fill(".pick input", "25")
        ok("lock slider: button shows it", await g.inner_text(".leave") == "Lock for 25 min")
        await g.screenshot(path=SHOTS / "lockpick.png")
        await g.click(".leave"); await g.wait_for_timeout(400)
        ok("lock slider: locks for that long", (await g.inner_text(".clock")) in ("25:00", "24:59"))
        await shift(0, True); await go()
        ok("lock slider: also after the extra minute", await g.is_visible(".pick") and not await g.is_visible(".go"))
        await shift(60001, True); await go()
        ok("lock slider: locks by itself", await title() == "fun.test is locked")

        # settings in the toolbar popup
        await sets()
        await pop.set_viewport_size({"width": 350, "height": 600})
        await pop.reload(); await pop.wait_for_selector("#list li")
        await pop.screenshot(path=SHOTS / "popup-sites.png")
        await pop.click("[data-tab=settings]")
        await pop.click("[data-row=wait] [data-step='5']"); await pop.wait_for_timeout(200)
        ok("popup: + steps to a round number", await pop.input_value("[data-key=wait]") == "5")
        await pop.click("label:has([name=lockMode][value=slider])"); await pop.wait_for_selector("[data-row=maxLock]")
        await pop.click("label[for=extra]"); await pop.wait_for_timeout(200)
        s = (await sw.evaluate("chrome.storage.local.get('settings')"))["settings"]
        ok("popup: settings save", (s["wait"], s["lockMode"], s["extra"]) == (5, "slider", False))
        await pop.screenshot(path=SHOTS / "popup-settings.png", full_page=True)

        # breaks
        await sets(screen="bars"); await go(); await ready(); await g.click(".go"); await g.wait_for_timeout(500)
        await pop.click("[data-tab=break]"); await pop.fill(".break [type=range]", "5")
        ok("break: slider shows 2 hours", await pop.inner_text(".idle .big") == "2 hours")
        await pop.screenshot(path=SHOTS / "break-idle.png")
        await pop.click(".start"); await g.wait_for_url("**/pause.html*", timeout=5000); await g.wait_for_timeout(300)
        ok("break: open site is locked at once", await title() == "You're on a break")
        ok("break: 2 hours on the clock", (await g.inner_text(".clock"))[:4] in ("2:00", "1:59"))
        await g.screenshot(path=SHOTS / "break-page.png"); await pop.screenshot(path=SHOTS / "break-busy.png")
        ok("break: can't remove sites", await pop.locator("#list button").first.is_disabled())
        await pop.click(".end"); await g.wait_for_url(url, timeout=5000)
        ok("break: undo brings the site back", True)
        await sw.evaluate("()=>chrome.storage.local.set({brk:{kind:'block',started:Date.now()-61000,until:Date.now()+3600000}})")
        await pop.reload(); await pop.click("[data-tab=break]")
        ok("break: no undo after a minute", not await pop.is_visible(".end"))
        await sw.evaluate("()=>chrome.storage.local.set({brk:{kind:'block',started:0,until:Date.now()+1500}})")
        await g.wait_for_timeout(2500)
        ok("break: ends by itself", g.url == url)
        await sets(screen="bars"); await store(brk=None); await go()
        await pop.reload(); await pop.click("[data-tab=break]")
        await pop.click("label:has([value=off])"); await pop.fill(".break [type=range]", "11"); await pop.click(".start")
        await g.wait_for_url(url, timeout=5000)
        ok("HoldUp off: site opens freely", True)
        await pop.click(".end"); await g.wait_for_url("**/pause.html*", timeout=5000)
        ok("HoldUp off: can turn back on", True)

        # power button
        await pop.click("[data-tab=sites]"); await pop.click(".power")
        ok("power: asks for how long", await pop.is_visible(".start") and await pop.is_checked("[value=off]"))
        await pop.screenshot(path=SHOTS / "power.png")
        await pop.click(".start"); await g.wait_for_url(url, timeout=5000)
        ok("power: off", await pop.get_attribute(".power", "aria-pressed") == "false")
        await pop.screenshot(path=SHOTS / "power-off.png")
        await pop.click(".power"); await g.wait_for_url("**/pause.html*", timeout=5000)
        ok("power: one tap turns it back on", await pop.get_attribute(".power", "aria-pressed") == "true")

        # time spent today
        await sets(screen="bars"); await store(spent={"day": "", "ms": {}}, seg=None)
        await g.bring_to_front(); await go(); await g.wait_for_timeout(400)
        ok("spent: starts at zero", await g.inner_text(".spent") == "Less than 1 min on fun.test today")
        await ready(); await g.click(".go"); await g.wait_for_timeout(4000)
        await shift(0); await g.wait_for_url("**/pause.html*", timeout=60000); await g.wait_for_timeout(1500)
        ms = await sw.evaluate("async()=>(await chrome.storage.local.get('spent')).spent.ms['fun.test']||0")
        ok(f"spent: counts the visit ({ms} ms)", 3500 < ms < 12000)
        day = await sw.evaluate("(()=>{const d=new Date();return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`})()")
        await store(spent={"day": day, "ms": {"fun.test": 65 * 60000}}); await g.wait_for_timeout(2300)
        ok("spent: hours and minutes", await g.inner_text(".spent") == "1 h 5 min on fun.test today")
        await store(spent={"day": "2020-1-1", "ms": {"fun.test": 65 * 60000}}); await g.wait_for_timeout(2300)
        ok("spent: resets each day", (await g.inner_text(".spent")).startswith("Less than"))
        b = await g.locator(".spent").bounding_box()
        ok("spent: visible at the bottom without scrolling", b["y"] + b["height"] <= g.viewport_size["height"])
        await g.set_viewport_size({"width": 1280, "height": 620}); await g.screenshot(path=SHOTS / "spent-short.png")

        # the timer on the site itself
        pill = "#holdup-timer b"
        far = {"until": await sw.evaluate("Date.now() + 3600000"), "extraUsed": False}
        await sets(); await store(sessions={"fun.test": far}, spent={"day": day, "ms": {"fun.test": 65 * 60000}})
        await g.goto(url); await g.wait_for_selector(pill)
        ok("timer: shows today's time on the site", await g.inner_text(pill) == "1 h 5 min on fun.test today")
        tb = await g.locator("#holdup-timer span").bounding_box()
        ok("timer: small, and at the bottom", tb["height"] < 45 and tb["width"] < 330 and g.viewport_size["height"] - 60 < tb["y"] + tb["height"] <= g.viewport_size["height"])
        ok("timer: clicks go through it", await g.evaluate("([x, y]) => document.elementFromPoint(x, y)?.id !== 'holdup-timer'", [tb["x"] + 20, tb["y"] + 10]))
        await g.screenshot(path=SHOTS / "timer.png")
        await store(spent={"day": day, "ms": {"fun.test": 80 * 60000}}); await g.wait_for_timeout(1300)
        ok("timer: keeps counting", await g.inner_text(pill) == "1 h 20 min on fun.test today")
        await pop.click("[data-tab=settings]")
        ok("timer: on from the start", await pop.is_checked("#showTime"))
        await pop.click("label[for=showTime]"); await g.wait_for_timeout(400)
        ok("timer: the switch hides it", await g.locator("#holdup-timer").count() == 0)
        await pop.click("label[for=showTime]"); await g.wait_for_selector(pill)
        await store(sites=[]); await g.wait_for_timeout(400)
        ok("timer: gone when the site is off your list", await g.locator("#holdup-timer").count() == 0)
        await store(sites=["fun.test", "reddit.com", "youtube.com"]); await pop.reload(); await pop.wait_for_selector("#allow:not([hidden])")
        ok("timer: offers a button only where Chrome needs your OK", await pop.inner_text("#allow") == "Show the timer on reddit.com")
        await store(sites=["fun.test"]); await sets(); await go()

        # feedback form
        await pop.reload(); await pop.wait_for_selector("#list li")
        ok("feedback: shows as soon as the popup opens", await pop.is_visible(".ask .go"))
        await pop.screenshot(path=SHOTS / "popup-open.png")
        link = await pop.get_attribute(".ask .go", "href")
        ok("feedback: opens the form with the version filled in", link.startswith("https://docs.google.com/forms/d/e/") and "entry.360952559=Chrome%203." in link)
        await pop.locator(".ask").scroll_into_view_if_needed(); await pop.screenshot(path=SHOTS / "ask.png")

        # YouTube switches, on a small copy of YouTube's page
        page = """<!doctype html><body><ytd-guide-entry-renderer id=menu><a title=Shorts>Shorts</a></ytd-guide-entry-renderer>
          <grid-shelf-view-model id=shelf><ytm-shorts-lockup-view-model><a href=/shorts/abc>x</a></ytm-shorts-lockup-view-model></grid-shelf-view-model>
          <ytd-video-renderer id=short><a href=/shorts/abc>s</a></ytd-video-renderer>
          <ytd-video-renderer id=video><ytd-thumbnail><a href=/watch?v=1><img id=pic src=data:, width=50 height=50></a></ytd-thumbnail><a id=title>Title</a></ytd-video-renderer>
          <button><div class=ytp-autonav-toggle-button aria-checked=true onclick="this.ariaChecked = this.ariaChecked === 'true' ? 'false' : 'true'">auto</div></button>"""
        await c.route("https://www.youtube.com/**", lambda r: r.fulfill(content_type="text/html", body=page))
        kept = (await sw.evaluate("chrome.storage.local.get('sites')"))["sites"]
        soon = await sw.evaluate("Date.now() + 3600000")
        away = {"until": soon, "extraUsed": False}
        await sets(); await store(sites=[])
        await pop.click("[data-tab=sites]")
        await pop.fill("#site", "youtube"); await pop.press("#site", "Enter"); await pop.wait_for_selector("#ytShorts")
        await pop.fill("#site", "insta"); await pop.press("#site", "Enter"); await pop.wait_for_selector("#igReels")
        await pop.fill("#site", "reddit"); await pop.press("#site", "Enter"); await pop.wait_for_timeout(200)
        got = (await sw.evaluate("chrome.storage.local.get('sites')"))["sites"]
        ok("sites: short names work", got == ["instagram.com", "reddit.com", "youtube.com"])
        ok("sites: settings icon only on YouTube and Instagram", await pop.locator(".gear").count() == 2)
        await pop.screenshot(path=SHOTS / "insta.png")
        await store(sessions={"youtube.com": away, "instagram.com": away})
        y = await c.new_page(); await y.goto("https://www.youtube.com/")
        hidden = lambda q: y.evaluate("q => getComputedStyle(document.querySelector(q)).display === 'none'", q)
        await y.wait_for_timeout(1300)
        auto = lambda: y.get_attribute(".ytp-autonav-toggle-button", "aria-checked")
        ok("youtube: untouched when off", not await hidden("#shelf") and await auto() == "true")
        await pop.click("[id='gear-youtube.com']")
        ok("sites: the icon opens that site's switches", await pop.is_visible("label[for=ytShorts]") and not await pop.is_visible("label[for=igReels]"))
        for k in ("ytShorts", "ytThumbs", "ytAutoplay"):
            await pop.click(f"label[for={k}]"); await pop.wait_for_timeout(150)
        await pop.locator("#ytThumbs").scroll_into_view_if_needed(); await pop.screenshot(path=SHOTS / "yt.png")
        await y.wait_for_timeout(1300)
        ok("youtube: Shorts hidden straight away", all([await hidden("#menu"), await hidden("#shelf"), await hidden("#short")]))
        ok("youtube: normal videos stay", not await hidden("#video") and await y.is_visible("#title"))
        ok("youtube: thumbnails hidden", not await y.is_visible("#pic"))
        ok("youtube: autoplay switched off, and stays off", await auto() == "false")
        await y.goto("https://www.youtube.com/shorts/abc_-1"); await y.wait_for_url("**/watch?v=abc_-1", timeout=5000)
        ok("youtube: a Shorts link opens as a video", True)
        await pop.click("label[for=ytShorts]"); await y.goto("https://www.youtube.com/"); await y.wait_for_timeout(500)
        ok("youtube: comes back when switched off", not await hidden("#shelf"))
        await pop.click("label[for=ytShorts]"); await y.wait_for_timeout(300)
        await store(sites=["instagram.com"]); await y.wait_for_timeout(300)
        ok("youtube: switches stop when it's off your list", not await hidden("#shelf"))

        # Hide Reels, on a small copy of Instagram's page
        insta = """<!doctype html><body><a id=menu href=/reels/>Reels</a><main>
          <article id=reel><a href=/reels/AbC123xyz/>r</a><a href=/p/AbC123xyz/>t</a></article><article id=photo><a href=/p/Pho123xyz/>p</a></article>
          <div role=tablist><a id=tab href=/someone/reels/>r</a><a id=tagged href=/someone/tagged/>t</a></div>
          <a id=tile href=/someone/reel/AbC123xyz/>x</a><a id=exreel href=/p/AbC123xyz/><video></video>x</a><a id=exphoto href=/p/Pho123xyz/>x</a></main>"""
        await c.route("https://www.instagram.com/**", lambda r: r.fulfill(content_type="text/html", body=insta))
        await y.goto("https://www.instagram.com/"); await y.wait_for_timeout(300)
        seen = lambda *q: y.evaluate("q => q.map(x => document.querySelector(x).checkVisibility({visibilityProperty: true}))", list(q))
        reels, rest = ("#menu", "#reel", "#tab", "#tile", "#exreel"), ("#photo", "#tagged", "#exphoto")
        ok("instagram: untouched when off", all(await seen(*reels, *rest)))
        await pop.click("[id='gear-instagram.com']"); await pop.click("label[for=igReels]"); await y.wait_for_timeout(400)
        ok("instagram: Reels hidden straight away", not any(await seen(*reels)))
        ok("instagram: photos and the rest stay", all(await seen(*rest)))
        await y.goto("https://www.instagram.com/reels/AbC123xyz/"); await y.wait_for_url("**/p/AbC123xyz/", timeout=5000)
        await y.goto("https://www.instagram.com/someone/reel/AbC123xyz/"); await y.wait_for_url("**/p/AbC123xyz/", timeout=5000)
        ok("instagram: a Reel link opens as one post", True)
        await y.goto("https://www.instagram.com/reels/"); await y.wait_for_url("https://www.instagram.com/", timeout=5000)
        ok("instagram: the Reels feed goes to the home page", True)
        await store(sites=kept); await sets(); await y.close()

        # downtime
        await sets(); await pop.click("[data-tab=break]")
        ok("downtime: off from the start, times hidden", not await pop.is_checked("#down") and not await pop.is_visible("#downFrom"))
        await pop.click("label[for=down]"); await pop.wait_for_selector("#downFrom")
        ok("downtime: starts as 10 PM to 7 AM", await pop.input_value("#downFrom") == "22:00" and await pop.input_value("#downTo") == "07:00")
        end = lambda h, m, f, t: pop.evaluate("""async ([h, m, f, t]) => { const r = await import("./rules.js"), at = new Date(2026, 5, 10, h, m);
          const e = r.downtimeEnd({ down: true, downFrom: f, downTo: t }, +at); return e ? new Date(e).toString().slice(8, 10) + " " + new Date(e).toTimeString().slice(0, 5) : "" }""", [h, m, f, t])
        ok("downtime: works past midnight", [await end(21, 59, "22:00", "07:00"), await end(22, 0, "22:00", "07:00"), await end(3, 0, "22:00", "07:00"), await end(7, 0, "22:00", "07:00")] == ["", "11 07:00", "10 07:00", ""])
        ok("downtime: works in the daytime", [await end(8, 0, "09:00", "15:30"), await end(9, 0, "09:00", "15:30"), await end(15, 30, "09:00", "15:30"), await end(12, 0, "12:00", "12:00")] == ["", "10 15:30", "", ""])
        clk = lambda mins: sw.evaluate("m => new Date(Date.now() + m * 60000).toTimeString().slice(0, 5)", mins)
        await sets(); await store(sessions={"fun.test": {"until": await sw.evaluate("Date.now() + 3600000"), "extraUsed": False}}); await go()
        ok("downtime: site is open before it starts", "REAL SITE" in await g.content())
        await pop.reload(); await pop.click("[data-tab=break]"); await pop.click("label[for=down]"); await pop.wait_for_selector("#downFrom")
        await pop.fill("#downFrom", await clk(-2)); await pop.fill("#downTo", await clk(130))
        await g.wait_for_selector(".clock")
        ok("downtime: locks a site you already have open", await title() == "It's downtime" and "open again at" in await g.inner_text(".note"))
        ok("downtime: the popup says it's on", "On now, until" in await pop.inner_text("label[for=down]"))
        await g.screenshot(path=SHOTS / "down.png"); await pop.screenshot(path=SHOTS / "down-panel.png")
        ok("downtime: set to start again tomorrow", 20 * 3600000 < await sw.evaluate("async () => (await chrome.alarms.get('down')).scheduledTime - Date.now()") < 25 * 3600000)
        await pop.click("label[for=down]"); await g.wait_for_timeout(900)
        ok("downtime: switching it off lets you back in", await g.locator(".clock").count() == 0)
        await sets(); await go()

        # themes
        await sets(); await pop.click("[data-tab=settings]")
        for th in ("sunny", "sunset", "forest", "night", "mist"):
            await pop.click(f"label:has([name=theme][value={th}])"); await pop.wait_for_timeout(150)
            await sw.evaluate("async () => { const s = (await chrome.storage.local.get('settings')).settings; s.screen = 'breathe'; s.wait = 30; await chrome.storage.local.set({settings: s}) }")
            await go(); await g.wait_for_timeout(3000)
            ok(f"theme: {th} is used on the wait page and the popup", await g.get_attribute(".pause", "data-theme") == th and await pop.get_attribute(".panel", "data-theme") == th)
            await g.screenshot(path=SHOTS / f"theme-{th}.png")
        await pop.evaluate("scrollTo(0,0)"); await pop.screenshot(path=SHOTS / "theme-panel.png")

        # settings page
        await sets()
        o = await c.new_page()
        await o.goto(base + "/options.html")
        await o.click("label:has([value=breathe])"); await o.wait_for_selector(".breathe")
        await o.fill("[data-key=wait]", "45"); await o.press("[data-key=wait]", "Tab"); await o.wait_for_timeout(300)
        await o.click("label:has([name=mode][value=slider])"); await o.wait_for_timeout(300)
        s = (await sw.evaluate("chrome.storage.local.get('settings')"))["settings"]
        ok("settings save", (s["screen"], s["wait"], s["mode"]) == ("breathe", 45, "slider"))
        await o.wait_for_timeout(1500)
        await o.screenshot(path=SHOTS / "options.png")
        ok(f"no page errors {errors}", not errors)
        await c.close()


asyncio.run(main())
