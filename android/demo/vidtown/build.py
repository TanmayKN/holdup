"""Builds Vidtown.apk with the same free tools and key as ../../build.sh (run that first)."""
import glob, os, struct, subprocess, zipfile
os.chdir(os.path.dirname(os.path.abspath(__file__)))
JAR = os.environ.get("ANDROID_JAR", "/usr/lib/android-sdk/platforms/android-23/android.jar")
run = lambda *a: subprocess.run(a, check=True, stdout=subprocess.DEVNULL)

subprocess.run("rm -rf build && mkdir -p build/gen build/classes", shell=True, check=True)
run("aapt", "package", "-f", "-m", "-J", "build/gen", "-M", "AndroidManifest.xml", "-S", "res", "-I", JAR)
run("javac", "-nowarn", "-Xlint:-options", "-source", "8", "-target", "8", "-bootclasspath", JAR, "-d", "build/classes",
    *glob.glob("src/**/*.java", recursive=True), *glob.glob("build/gen/**/*.java", recursive=True))
run("dalvik-exchange", "--dex", "--min-sdk-version=26", "--output=build/classes.dex", "build/classes")
run("aapt", "package", "-f", "-M", "AndroidManifest.xml", "-S", "res", "-I", JAR, "-0", "arsc", "-F", "build/raw.apk")

with zipfile.ZipFile("build/raw.apk") as old, zipfile.ZipFile("build/new.apk", "w") as new:
    for i in old.infolist():
        data = old.read(i)
        if i.filename == "AndroidManifest.xml":
            a, b = struct.pack("<I", 0x010104E0), struct.pack("<I", 0x010104F7)  # -> supportsPictureInPicture
            assert data.count(a) == 1
            data = data.replace(a, b)
        new.writestr(i.filename, data, i.compress_type)
    new.write("build/classes.dex", "classes.dex", zipfile.ZIP_DEFLATED)
run("zipalign", "-f", "4", "build/new.apk", "build/aligned.apk")
run("apksigner", "sign", "--ks", "../../holdup.keystore", "--ks-pass", "pass:" + os.environ.get("KEY_PASS", "holdup"),
    "--out", "Vidtown.apk", "build/aligned.apk")
run("apksigner", "verify", "Vidtown.apk")
print("Built Vidtown.apk")
