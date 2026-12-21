"""The part of the Android app that needs no phone. Left out where there is no Java."""
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).parent


@unittest.skipUnless(shutil.which("javac") and shutil.which("java"), "no Java")
class UsbPictures(unittest.TestCase):
    def test_pictures_of_a_usb_camera_come_out_whole(self):
        with tempfile.TemporaryDirectory() as d:
            subprocess.run([shutil.which("javac"), "-encoding", "utf-8", "-d", d, HERE.parent / "android/src/app/termosonic/Uvc.java", HERE / "UvcTest.java"], check=True)
            r = subprocess.run([shutil.which("java"), "-cp", d, "app.termosonic.UvcTest"], capture_output=True, text=True)
        self.assertEqual((r.stdout.strip(), r.stderr), ("ok", ""))


if __name__ == "__main__":
    unittest.main()
