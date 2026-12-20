"""Build the part that reads recordings and talks to the devices as one program, together with the pages of the app.

    python helper.py        needs PyInstaller and numpy. Build it on each system it is for.
"""
import os
from pathlib import Path

import PyInstaller.__main__

HERE = Path(__file__).resolve().parent
ROOT, OUT = HERE.parent, HERE / "build"
PyInstaller.__main__.run([
    str(ROOT / "tools" / "stetho_web.py"), "--name", "stetho-helper", "--noconfirm", "--clean", "--log-level", "WARN", "--onedir", "--console",
    "--paths", str(ROOT / "tools"), "--add-data", f"{ROOT / 'web'}{os.pathsep}web",
    "--distpath", str(OUT / "helper"), "--workpath", str(OUT / "work"), "--specpath", str(OUT),
    *[x for name in ("tkinter", "PIL", "scipy", "matplotlib", "pandas", "cv2", "IPython") for x in ("--exclude-module", name)],
])
