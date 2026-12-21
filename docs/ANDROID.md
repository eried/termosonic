# The Android app

Live, recording, replay, measuring, video and report on a phone, with the same pages as on the PC (`web/`).

## Build

    python android/build.py            # app/build/android/Termosonic.apk, about 2 MB
    python android/build.py --debug    # the same, and its page can be inspected from a PC
    python android/build.py --release  # Termosonic-VERSION.apk for others, signed with the upload key below
    python android/build.py --bundle   # Termosonic.aab, the form that Google Play takes

Uses the Android SDK and a JDK that are already on the PC and downloads nothing. The .apk is signed with this PC's debug key.

The bundle is signed with the upload key `~/.android/termosonic-upload.jks`, password in `termosonic-upload.txt` beside it. Both are made at the first bundle
and are never in the repository. Keep a copy of both: without them Google must reset the key before the next upload.
bundletool comes from the Gradle cache of the PC, or from `BUNDLETOOL` with the path of a bundletool-all jar.

## Google Play

Package `app.termosonic`, permanent. Created 2026-12-20, internal testing only.
Each upload needs a higher version in `app/package.json` (0.7.2 gives 702). Google requires target API 36 and adds its own installer check to the app it delivers,
so an app from Play and an .apk from this PC have different signatures: remove one before installing the other.

## Bring a recording to the phone

The first start opens Example. It is also in the list.

1. On the PC: open it, press its name at the top, Whole recording. That saves one .zip.
2. Copy the .zip to the phone.
3. In the app: Open files, or open or share the .zip from another app.

The app keeps its own copy with what you draw on it. The cross in the list removes that copy from the phone, with Undo. Removing the app removes all copies.

## How it works

- `Main.java`: one window that shows `web/` and answers its requests from inside the app. Pictures go to Pictures, videos to Movies, all else to Download, each with a Share button.
- `Recordings.java`: the same folders and rules as `tools/stetho_web.py`. From a .zip only `group/raw/name` with the known endings gets in.
- `web/phone.js`: what the pages do differently on a phone.
- `Live.java`: cameras, microphones and a heat camera on USB, shown and recorded on one clock. The same messages to the page as from `tools/stetho_live.py`.
- `Uvc.java`: puts the pictures of the heat camera together. Tested on a PC by `tests/UvcTest.java`.
- The app asks for the camera and the microphone when Live is opened, and for nothing else. It has no network permission. It reads only the files you pick.
- Needs Android 10 or newer and a current Android System WebView.

## Tested 2026-12-20

On an emulator (Android 15, WebView 124, graphics of the PC): start in 1.4 s the first time, copying a 30 s recording in about 4 s, play at 60 pictures per second,
hold for the ring menu, two-finger zoom, drawing with a finger, all save buttons, the report and the print page for it, video of 13 s at 720p in 6 s, UI presets, Back, upright and sideways,
changes kept after the app was forced to stop, remove and undo.

The same version built for API 36, on an emulator with Android 16: open, play, keyboard, Back, the report, sideways, no errors. Screen edges and camera notch stay free.

Version 0.9.0 on an emulator with Android 16: Live and Record with camera and microphone, 28 to 29 pictures per second, 8 s kept from before Record, refused and allowed permissions,
an alarm that records by itself, leaving the app and coming back.

Version 0.9.9 on an emulator with Android 16, 2026-12-21: the example with every tool, Track editor, Compare two, a 13 s video at 720p saved in 6 s (H.264 with sound,
checked frame by frame), Live and Record with camera and microphone for 27 and 31 s, the list, delete, picture, CSV and report, a whole-recording video in 17 s.
Two faults were found and fixed: the report of a recording without heat, and videos from the phone view that showed the scene too small. Pictures: [LATEST.md](LATEST.md).

Not tested: the app as Google Play delivers it, speed and memory on a real phone, real paper, a full phone.

## Recording on the phone

| Device | State |
|---|---|
| The phone's camera and microphone | Works on an emulator |
| HIKMICRO Mini2 V2 on USB | A short heat and camera recording on a Pixel 10 Pro (Android 17), 2026-12-20. Longer use: not yet tried. It gets the standard requests that start any USB camera, the same as from Windows: which picture, then go. Nothing that the device keeps is changed. It answers with room for 209,920 bytes per picture; the measuring picture has 176,128 |
| Fotric TD2 Geek | Not built. Its sound needs requests to its FTDI chip. Its camera sends in a way (isochronous) that Android's own USB functions do not offer |

Only with someone beside the devices.
