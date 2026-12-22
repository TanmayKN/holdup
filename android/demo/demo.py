#!/usr/bin/env python3
"""
Tests HoldUp on a pretend phone, the way app developers do.

    python3 demo.py          set up the pretend phone (first time only), then run the tests
    python3 demo.py --stop   switch the pretend phone off

The first run downloads Android from Google (a few GB) and asks you to accept Google's licences.
It only ever talks to the pretend phone, never to a real one that's plugged in.
Pictures and a video of the run are saved in the "results" folder next to this file.
"""
import json, os, re, shutil, struct, subprocess, sys, time
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
OUT = HERE / "results"
PHONE = "emulator-5580"                 # the pretend phone, by name, so a real one is never touched
HOLDUP, VIDTOWN = "com.tanmay.holdup", "com.tanmay.vidtown"
SERVICE = f"{HOLDUP}/{HOLDUP}.BlockService"
SPEED = float(os.environ.get("DEMO_SPEED", 1))  # only for testing this script

passed, failed = [], []
sleep = lambda s: time.sleep(s / SPEED)


def say(text): print(f"\n\033[1m{text}\033[0m", flush=True)


def stop(text):
    print(f"\n{text}")
    sys.exit(1)


# ---------- setting up the pretend phone ----------

def find_sdk():
    for p in (os.environ.get("ANDROID_HOME"), Path.home() / "Library/Android/sdk",
              "/opt/homebrew/share/android-commandlinetools", "/usr/local/share/android-commandlinetools"):
        if p and (Path(p) / "cmdline-tools/latest/bin/sdkmanager").exists():
            return Path(p)


def java_works():
    try:
        return subprocess.run(["java", "-version"], capture_output=True).returncode == 0
    except FileNotFoundError:
        return False


def set_up():
    if not java_works():
        for p in ("/opt/homebrew/opt/openjdk@21", "/usr/local/opt/openjdk@21"):
            if not Path(p).exists() and shutil.which("brew") and p.startswith("/opt"):
                say("Installing Java, which Google's tools need")
                subprocess.run(["brew", "install", "openjdk@21"], check=True)
            if Path(p).exists():
                os.environ["JAVA_HOME"] = p + "/libexec/openjdk.jdk/Contents/Home"
                os.environ["PATH"] = p + "/bin:" + os.environ["PATH"]
                break
    if not find_sdk():
        if not shutil.which("brew"):
            stop("I need Homebrew first: https://brew.sh")
        say("Installing Google's Android tools")
        subprocess.run(["brew", "install", "--cask", "android-commandlinetools"], check=True)
    sdk = find_sdk() or stop("I couldn't find the Android tools after installing them.")
    os.environ["ANDROID_HOME"] = os.environ["ANDROID_SDK_ROOT"] = str(sdk)
    tools = sdk / "cmdline-tools/latest/bin"

    chip = "arm64-v8a" if os.uname().machine == "arm64" else "x86_64"
    image = f"system-images;android-36;google_apis;{chip}"
    if not (sdk / "emulator/emulator").exists() or not (sdk / image.replace(";", "/")).exists():
        if shutil.disk_usage(Path.home()).free < 15e9:
            stop("You need about 15 GB of free space for the pretend phone.")
        say("Downloading the pretend phone. This is the slow part, and only happens once.")
        print("Google will show its licences. Read them, then type y if you accept.\n")
        subprocess.run([tools / "sdkmanager", "emulator", "platform-tools", image], check=True)
        if not (sdk / image.replace(";", "/")).exists():
            stop("The download didn't finish. Run me again, and accept the licence if you're happy with it.")
    avds = subprocess.run([sdk / "emulator/emulator", "-list-avds"], capture_output=True, text=True).stdout.split()
    if "holdup" not in avds:
        say("Making the pretend phone")
        subprocess.run([tools / "avdmanager", "create", "avd", "-n", "holdup", "-k", image, "-d", "pixel_7"],
                       input="no\n", text=True, check=True)
    return sdk


# ---------- talking to it ----------

def adb(*args, **kw):
    return subprocess.run(["adb", "-s", PHONE, *args], capture_output=True, text=not kw.pop("raw", False), timeout=120, **kw)


def sh(command): return adb("shell", command).stdout.strip()


def wait_for(what, seconds, every=0.4):
    end = time.time() + seconds / SPEED
    while time.time() < end:
        if what(): return True
        sleep(every)
    return False


def switch_on(sdk):
    if sh("getprop sys.boot_completed") != "1":
        say("Switching on the pretend phone")
        log = open(HERE / "emulator.log", "w")
        subprocess.Popen([sdk / "emulator/emulator", "-avd", "holdup", "-port", PHONE.split("-")[1], "-no-snapshot", "-no-boot-anim"],
                         stdout=log, stderr=log, start_new_session=True)
        if not wait_for(lambda: sh("getprop sys.boot_completed") == "1", 300, 3):
            stop(f"The pretend phone didn't start. The reason should be in {HERE / 'emulator.log'}")
        sleep(8)  # let the home screen settle
    sh("svc power stayon true; input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard")


def install():
    say("Installing HoldUp and Vidtown, a pretend video app")
    for app, file in ((HOLDUP, "HoldUp.apk"), (VIDTOWN, "Vidtown.apk")):
        adb("uninstall", app)  # start fresh
        r = adb("install", str(HERE / file))
        if "Success" not in r.stdout: stop(f"Couldn't install {file}: {r.stdout}{r.stderr}")

    # Put Vidtown on the list with short timers, so the test doesn't take all day
    data = {"sites": [VIDTOWN], "settings": {"theme": "sunny", "screen": "bars", "wait": 5, "minutes": 1, "lock": 10, "extra": True}}
    xml = f"<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map><string name=\"data\">{escape(json.dumps(data))}</string></map>"
    (OUT / "holdup.xml").write_text(xml)
    adb("root"); adb("wait-for-device")
    wait_for(lambda: sh("id -u") == "0", 20)
    adb("push", str(OUT / "holdup.xml"), "/data/local/tmp/holdup.xml")
    home = f"/data/data/{HOLDUP}"
    sh(f"mkdir -p {home}/shared_prefs && cp /data/local/tmp/holdup.xml {home}/shared_prefs/holdup.xml && "
       f"chown -R $(stat -c %u:%g {home}) {home}/shared_prefs && chmod 771 {home}/shared_prefs && "
       f"chmod 660 {home}/shared_prefs/holdup.xml && restorecon -R {home}")
    (OUT / "holdup.xml").unlink()

    # Same as flipping the switch in Settings > Accessibility
    sh(f"am start -n {HOLDUP}/.MainActivity"); sleep(3)
    sh(f"settings put secure enabled_accessibility_services {SERVICE}; settings put secure accessibility_enabled 1")
    sleep(3)
    go_home()


def go_home(): sh("input keyevent KEYCODE_HOME"); sleep(1.5)
def open_vidtown(): sh(f"am start -n {VIDTOWN}/.MainActivity")


def covered():
    """Is HoldUp's wait screen on top of everything?"""
    windows = re.split(r"\n\s*Window #\d+", sh("dumpsys window windows"))
    return any(f"package={HOLDUP}" in w and "ACCESSIBILITY_OVERLAY" in w for w in windows)


def floating(): return "pinned" in sh("dumpsys activity activities | grep -i mode=pinned")


def picture(name):
    png = adb("exec-out", "screencap", "-p", raw=True).stdout
    (OUT / f"{name}.png").write_bytes(png)


def tap_button(rgb):
    """Finds a button by its colour and taps the middle of it."""
    raw = adb("exec-out", "screencap", raw=True).stdout
    w, h = struct.unpack("<II", raw[:8])
    px = raw[len(raw) - w * h * 4:]
    near = lambda i: all(abs(px[i + k] - rgb[k]) <= 4 for k in range(3))
    step, best = 4, (0, 0, 0)
    for y in range(h // 10, h * 9 // 10, 12):
        run = 0
        for x in range(0, w + step, step):
            if x < w and near((y * w + x) * 4): run += step; continue
            if run > best[0]: best = (run, x - run // 2, y)
            run = 0
    if best[0] < w // 4: return False
    # best is the first widest row, near the top edge of the button: go down a little to be inside it
    sh(f"input tap {best[1]} {best[2] + 24}")
    return True


DARK, LIGHT = (0x1F, 0x1D, 0x1A), (0xEB, 0xE8, 0xE0)  # the main button, and the one next to it, in the Sunny theme


# ---------- the tests ----------

def test(name, ok, shot=None):
    (passed if ok else failed).append(name)
    print(f"  {'✅' if ok else '❌'} {name}", flush=True)
    if shot or not ok: picture(shot or f"FAILED {len(failed)}")


def run_tests():
    say("Testing. Watch the pretend phone!")
    video = subprocess.Popen(["adb", "-s", PHONE, "shell", "screenrecord --time-limit 170 /sdcard/holdup.mp4"],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    sleep(1)
    test("The home screen isn't covered", not covered())

    open_vidtown()
    test("Opening Vidtown brings up the wait screen", wait_for(covered, 6)); sleep(1.5); picture("1 wait screen")
    tap_button(DARK)
    test("Never mind takes you home", wait_for(lambda: not covered(), 5)); sleep(2)
    test("The wait screen doesn't flash back", not covered(), "2 back home")

    open_vidtown(); wait_for(covered, 6)
    sleep(7)  # the wait is 5 seconds
    tap_button(LIGHT)
    test("After the wait you can go in", wait_for(lambda: not covered(), 5)); opened = time.time(); sleep(2)
    picture("3 inside Vidtown")

    go_home()
    is_floating = wait_for(floating, 5)
    test("Vidtown turns into a floating video", is_floating)
    test("The floating video doesn't cover the screen", not wait_for(covered, 5), "4 floating video")

    open_vidtown(); sleep(2)
    test("You can go back in while you have time left", not covered())
    print("  ⏳ Waiting for the 1 minute to run out...", flush=True)
    test("The time's up screen appears by itself", wait_for(covered, max(5, 70 - (time.time() - opened) * SPEED), 1))
    sleep(1.5); picture("5 time's up")

    tap_button(DARK); sleep(2); picture("6 locked")
    test("Locking keeps it covered", covered())
    go_home()
    test("You can still go home when it's locked", not covered())
    test("The floating video from a locked app doesn't cover it either", not wait_for(covered, 3))
    open_vidtown()
    test("Opening it again shows it's still locked", wait_for(covered, 6)); sleep(1.5)
    go_home()

    sh("pkill -INT screenrecord"); video.wait(timeout=30); sleep(2)
    adb("pull", "/sdcard/holdup.mp4", str(OUT / "HoldUp demo.mp4"))


def main():
    if "--stop" in sys.argv:
        adb("emu", "kill"); print("The pretend phone is off."); return
    if not shutil.which("adb"): stop("adb is missing. Run: brew install --cask android-platform-tools")
    shutil.rmtree(OUT, ignore_errors=True); OUT.mkdir()
    sdk = None if os.environ.get("DEMO_SPEED") else set_up()
    switch_on(sdk)
    install()
    if "BlockService" not in sh("dumpsys accessibility | grep -i 'bound services'"):
        stop("HoldUp's accessibility service didn't start on the pretend phone, so there's nothing to test yet.")
    run_tests()
    say(f"{len(passed)} passed, {len(failed)} failed")
    for f in failed: print(f"  ❌ {f}")
    print(f"\nPictures and a video are in {OUT}")
    print("The pretend phone is still on, so have a play. To switch it off: python3 demo.py --stop")
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
