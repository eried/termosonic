# Termosonic

**See heat and sound together.** Termosonic puts the picture of a sound camera and of a heat camera on top of each other, in 3D and over time. Record, replay, measure, and make a video or a report of it.

![A hissing pipe joint and a knocking bearing, with the sound of the last seconds as a landscape](docs/pictures/sound.png)

*All pictures here show the built-in example. It is computed, not measured.*

> **Alpha.** Recording was tested on one Windows PC with the two devices below. Recording on Android was tested on an emulator. Other cameras and microphones, and recording on a Mac, are not tested yet. Expect changes.

## What it does

- **From sound to heat.** One slider: only sound, both, only heat, or anything between. Or both as one picture: warm in one colour, loud in another.
- **Analyse.** Finds the loudest, hottest, coldest and repeating places, and what warmed first or fastest. It also says what is doubtful.
- **Measure.** Points, lines, boxes and circles read heat and sound at the same place, over the whole recording.
- **Live or record.** Live only shows. Record keeps up to a minute, and the seconds before it too if you want. An alarm can press Record by itself.
- **Compare two.** A slider goes from one recording to the other, with one angle, one colour scale and one time. Faded, cut by a line, or side by side.
- **Listen.** Makes sound up to 100 kHz audible.
- **Track editor.** Add a phone video or the sound of another microphone. The app lines them up by what they hear and show. Move, trim and split them.
- **Video and report.** Keyframes, captions and graphs, saved as MP4. A report to print or keep as PDF.
- **Your files stay with you.** No account, no cloud. Recorded files are never changed.

| | |
|---|---|
| ![Analyse](docs/pictures/analyse.png) | ![Mix](docs/pictures/mix.png) |
| ![Track editor: every stream on a line of its own](docs/pictures/edit.png) | ![Video](docs/pictures/video.png) |
| ![Live, with the bar of devices](docs/pictures/live.png) | ![Compare two, cut by a line](docs/pictures/compare-line.png) |

What is new in 0.9, with pictures from the PC and a phone: [docs/LATEST.md](docs/LATEST.md).

## Try it

The first start opens **Example**, a computed pump room. It needs no device and no files.

From source, with Python 3.12 and numpy:

    python tools/stetho_web.py

Then open http://localhost:8737.

| System | Replay | Record |
|---|---|---|
| Windows 11 | yes | yes |
| Android 10 or newer | yes | the phone's camera and microphone: tested on an emulator. A heat camera on USB: not confirmed yet |
| Mac | yes | written, not tried yet. Needs ffmpeg |
| Linux | not tested yet | no |

How to build the programs: [docs/BUILD.md](docs/BUILD.md) and [docs/ANDROID.md](docs/ANDROID.md). All functions: [docs/FEATURES.md](docs/FEATURES.md).

## How it reads the devices

Recording takes any camera and up to four microphones of the PC, or the camera and microphone of the phone. Two special devices are known:

- **Fotric TD2 Geek**, a sound camera with many microphones. It is on USB as an FTDI chip. The program starts and stops the stream and sets the frequency band, then gets sound at 200 kHz and 25 sound pictures per second. It changes no setting that the device keeps.
- **HIKMICRO Mini2 V2**, a heat camera. To the PC it is an ordinary USB camera. Each frame also carries the raw heat picture, 256 × 192 points, which becomes °C with the camera's own readings.

Both are put on one clock. The details are in the source: [tools/stetho_live.py](tools/stetho_live.py) records on a PC, [Live.java](android/src/app/termosonic/Live.java) on a phone, [web/decode.js](web/decode.js) decodes.

This project is not connected to Fotric, HIKMICRO or FTDI. Their names belong to them.

## How far to trust it

Temperatures are estimates, about ±2 °C, not checked against a reference. Sound levels are relative. Heat and sound line up only at the distance they were aligned for. The program points at places to look at. It gives no diagnosis, and it is not a medical or safety device.

## Tests

    node --test tests/*.mjs
    python -m unittest discover -s tests -p "test_*.py"

## Licence

[Apache 2.0](LICENSE). Included from others: three.js (MIT) and fonts (SIL Open Font License), each with its licence in [web/vendor](web/vendor).
