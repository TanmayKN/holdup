#!/bin/bash
# Builds HoldUp.apk with free tools. On Ubuntu:
#   sudo apt install aapt zipalign apksigner dalvik-exchange libandroid-23-java default-jdk-headless nodejs npm
# The signing key (holdup.keystore) is made on the first build. Keep it private: updates need the same key.
set -euo pipefail
cd "$(dirname "$0")"
JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
ESBUILD=${ESBUILD:-npx --yes esbuild}
KEY=holdup.keystore; PASS=${KEY_PASS:-holdup}
rm -rf build; mkdir -p build/{assets,gen,classes}

# Web pages: the extension's own code, packed into one file each
page() { # name, css file
  $ESBUILD "web/$1.js" --bundle --format=iife --target=chrome100 --log-level=warning --outfile="build/$1.js"
  python3 - "$1" "$2" <<'PY'
import sys
name, css = sys.argv[1:]
js = open(f"build/{name}.js", encoding="utf-8").read().replace("</script", "<\\/script")
html = open(f"web/{name}.html", encoding="utf-8").read()
html = html.replace("/*CSS*/", open(css, encoding="utf-8").read()).replace("/*JS*/", js)
open(f"build/assets/{name}.html", "w", encoding="utf-8").write(html)
PY
}
page pause ../extension/pause.css
page app ../extension/panel.css

aapt package -f -m -J build/gen -M AndroidManifest.xml -S res -I "$JAR"
javac -nowarn -Xlint:-options -source 8 -target 8 -encoding UTF-8 -bootclasspath "$JAR" -d build/classes \
  $(find src build/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=build/classes.dex build/classes
aapt package -f -M AndroidManifest.xml -S res -A build/assets -I "$JAR" -0 arsc -F build/raw.apk
(cd build && aapt add raw.apk classes.dex >/dev/null)
zipalign -f 4 build/raw.apk build/aligned.apk
[ -f $KEY ] || keytool -genkeypair -keystore $KEY -storepass "$PASS" -keypass "$PASS" -alias holdup \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=HoldUp" 2>/dev/null
apksigner sign --ks $KEY --ks-pass "pass:$PASS" --out HoldUp.apk build/aligned.apk
apksigner verify --min-sdk-version 26 HoldUp.apk
ls -l HoldUp.apk
