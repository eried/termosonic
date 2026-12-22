# Termosonic

**See heat and sound together.** Termosonic lays the picture of a sound camera over the picture of a heat camera, in 3D and over time. Record, replay and measure.

![A hissing pipe joint and a knocking bearing, with the sound of the last seconds as a landscape](docs/pictures/sound.png)

*The pictures show the built-in example. It is computed, not measured.*

- **Explore.** Slide from sound to heat, and listen to sounds up to 100 kHz.
- **Places.** Mark a spot, line or area. See its heat and sound over time, and set an alarm.
- **Analyse.** Finds the loudest, hottest, coldest and repeating places.
- **Compare, edit, share.** Two recordings together, extra videos and microphones, an MP4 or a report.
- **Private.** No account, no cloud.

| | |
|---|---|
| ![Places, each with its own marks and alarm](docs/pictures/places.png) | ![Analyse](docs/pictures/analyse.png) |

## Try it

With Python 3.12 and numpy:

    python tools/stetho_web.py

Then open http://localhost:8737. The example needs no device.

**Alpha.** Recording is tested on Windows, and only briefly on Android. Recording on a Mac needs testers. Linux is untested.

## Devices

An ordinary camera and microphone are enough to start. For pictures of heat and sound:

| | Device | Status |
|---|---|---|
| Sound | Fotric TD2 Geek | Tested on Windows |
| Sound | [Fotric Sonic3](https://s.click.aliexpress.com/e/_c3Xj8poW) | Not tested. **Testers wanted** |
| Heat | HIKMICRO Mini2 V2 | Tested on Windows, briefly on Android |
| Heat | [HIKMICRO Mini3](https://s.click.aliexpress.com/e/_c4ehpGOO) | Not tested. **Testers wanted** |

Have one of these, or another? [Tell us what happens](https://github.com/eried/termosonic/issues). The shop links are affiliate links.

## More

[All functions](docs/FEATURES.md) · [What is new](docs/LATEST.md) · [Build it](docs/BUILD.md) · [Android](docs/ANDROID.md) · [Privacy](PRIVACY.md)
