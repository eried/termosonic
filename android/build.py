"""Builds the Android app from web/ with the tools of the Android SDK alone. Nothing is downloaded.

python android/build.py            app/build/android/Termosonic.apk
python android/build.py --debug    the same, and its page can be inspected from a PC
python android/build.py --release  Termosonic-VERSION.apk for others to install, signed with the upload key and not with the debug key
python android/build.py --bundle   Termosonic.aab for Google Play, signed with the upload key (see UPLOAD). Needs bundletool from the
                                   Gradle cache of this PC, or BUNDLETOOL with the path of a bundletool-all jar
"""
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT, OUT = HERE.parent, HERE.parent / "app" / "build" / "android"
SDK = Path(os.environ.get("ANDROID_HOME") or Path(os.environ.get("LOCALAPPDATA", "")) / "Android" / "Sdk")
KEY = Path.home() / ".android" / "debug.keystore"  # the key of this PC: an update must carry the same one


UPLOAD = Path.home() / ".android" / "termosonic-upload.jks"  # made once. Its password lies beside it in termosonic-upload.txt
CACHE = Path.home() / ".gradle" / "caches" / "modules-2" / "files-2.1"


def bundletool() -> str:
    """The Java class path of bundletool."""
    if os.environ.get("BUNDLETOOL"):
        return os.environ["BUNDLETOOL"]
    number = lambda p: ([int(n) for n in re.findall(r"\d+", p.parent.parent.name)], "jre" in p.name)
    jars = []
    for name in ("bundletool", "aapt2-proto", "auto-value-annotations", "protobuf-java-util", "protobuf-java", "guava", "failureaccess",
                 "dagger", "javax.inject", "jose4j", "slf4j-api", "gson"):
        found = [p for p in CACHE.glob(f"*/{name}/*/*/{name}-*.jar") if not re.search(r"sources|javadoc|android\.jar", p.name)]
        if not found:
            sys.exit(f"{name} is not in the Gradle cache. Set BUNDLETOOL to the path of a bundletool-all jar.")
        jars.append(str(max(found, key=number)))
    return os.pathsep.join(jars)


def bundle(work, done):
    """Packs the same parts as the APK in the form that Google Play takes."""
    module, (own, secret) = work / "base.zip", key()
    with zipfile.ZipFile(work / "raw.apk") as raw, zipfile.ZipFile(module, "w", zipfile.ZIP_DEFLATED) as z:
        for n in raw.namelist():
            z.writestr({"AndroidManifest.xml": "manifest/AndroidManifest.xml", "classes.dex": "dex/classes.dex"}.get(n, n), raw.read(n))
    done.unlink(missing_ok=True)
    subprocess.run(["java", "-cp", bundletool(), "com.android.tools.build.bundletool.BundleToolMain", "build-bundle", f"--modules={module}", f"--output={done}"], check=True)
    run("jarsigner", "-keystore", own, "-storepass:file", secret, done, "upload")


def key():
    """The own key and the file with its password, made the first time."""
    secret = UPLOAD.with_suffix(".txt")
    if not UPLOAD.exists():
        UPLOAD.parent.mkdir(exist_ok=True)
        secret.write_text(secrets.token_urlsafe(24), "utf-8")
        run("keytool", "-genkeypair", "-keystore", UPLOAD, "-storepass:file", secret, "-alias", "upload", "-keyalg", "RSA", "-keysize", "4096", "-validity", "10000", "-dname", "CN=Termosonic")
    return UPLOAD, secret


def newest(folder: Path) -> Path:
    numbers = lambda p: [int(n) for n in re.findall(r"\d+", p.name)]
    return max((p for p in folder.iterdir() if re.fullmatch(r"(android-)?[\d.]+", p.name)), key=numbers)


def run(tool, *args):
    tools = newest(SDK / "build-tools")
    path = next((tools / (tool + e) for e in (".exe", ".bat", "") if (tools / (tool + e)).exists()), tool)
    subprocess.run([str(path), *map(str, args)], check=True)


def main():
    debug, play, final, jar = "--debug" in sys.argv, "--bundle" in sys.argv, "--release" in sys.argv, newest(SDK / "platforms") / "android.jar"
    version = json.loads((ROOT / "app" / "package.json").read_text("utf-8"))["version"]
    name = "".join(json.loads(re.search(r"NAME = (\[.*?\])", (ROOT / "web" / "looks.js").read_text("utf-8")).group(1)))
    code = sum(int(n) * k for n, k in zip(version.split("."), (10000, 100, 1)))
    work, done = OUT / "work", OUT / f"{name}{'-debug' if debug else f'-{version}' if final else ''}.{'aab' if play else 'apk'}"
    shutil.rmtree(work, ignore_errors=True)
    for folder in ("res/values", "java", "dex"):
        (work / folder).mkdir(parents=True)
    (work / "res/values/name.xml").write_text(f'<resources><string name="app_name">{name}</string></resources>', "utf-8")
    run("aapt2", "compile", "--dir", HERE / "res", "-o", work / "own.zip")
    run("aapt2", "compile", "--dir", work / "res", "-o", work / "name.zip")
    run("aapt2", "link", "-o", work / "raw.apk", "-I", jar, "--manifest", HERE / "AndroidManifest.xml", "--java", work / "java",
        "--version-name", version, "--version-code", code, *(["--debug-mode"] if debug else []), *(["--proto-format"] if play else []), work / "own.zip", work / "name.zip")
    run("javac", "-nowarn", "-Xlint:-options", "-source", "11", "-target", "11", "-encoding", "utf-8", "-classpath", jar,
        "-d", work / "classes", *(work / "java").rglob("*.java"), *(HERE / "src").rglob("*.java"))
    run("d8", "--release", "--min-api", "29", "--lib", jar, "--output", work / "dex", *(work / "classes").rglob("*.class"))
    with zipfile.ZipFile(work / "raw.apk", "a", zipfile.ZIP_DEFLATED) as z:
        z.write(work / "dex" / "classes.dex", "classes.dex")
        for p in sorted(p for p in (ROOT / "web").rglob("*") if p.is_file()):
            z.write(p, f"assets/web/{p.relative_to(ROOT / 'web').as_posix()}")
    if play:
        bundle(work, done)
        shutil.rmtree(work)
        print(done, f"{done.stat().st_size / 1e6:.1f} MB, version {version}, number {code}")
        return
    run("zipalign", "-f", "4", work / "raw.apk", work / "flat.apk")
    if final:
        own, secret = key()
        run("apksigner", "sign", "--ks", own, "--ks-pass", f"file:{secret}", "--ks-key-alias", "upload", "--v4-signing-enabled", "false", "--out", done, work / "flat.apk")
        shutil.rmtree(work)
        print(done, f"{done.stat().st_size / 1e6:.1f} MB, version {version}, own key")
        return
    if not KEY.exists():
        KEY.parent.mkdir(exist_ok=True)
        run("keytool", "-genkeypair", "-keystore", KEY, "-storepass", "android", "-keypass", "android", "-alias", "androiddebugkey",
            "-keyalg", "RSA", "-validity", "10000", "-dname", "CN=Android Debug,O=Android,C=US")
    run("apksigner", "sign", "--ks", KEY, "--ks-pass", "pass:android", "--v4-signing-enabled", "false", "--out", done, work / "flat.apk")
    shutil.rmtree(work)
    print(done, f"{done.stat().st_size / 1e6:.1f} MB, version {version}")


if __name__ == "__main__":
    main()
