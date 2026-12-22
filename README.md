# Termosonic

[![Version](https://img.shields.io/github/package-json/v/eried/termosonic?filename=app%2Fpackage.json&label=version)](docs/LATEST.md)
[![Status: alpha](https://img.shields.io/badge/Status-alpha-orange)](https://github.com/eried/termosonic/issues)
[![Build](https://img.shields.io/github/actions/workflow/status/eried/termosonic/build.yml?branch=main&label=build)](https://github.com/eried/termosonic/actions/workflows/build.yml)
[![License: Apache 2.0](https://img.shields.io/github/license/eried/termosonic)](LICENSE)
[![Donate](https://img.shields.io/badge/Donate-PayPal-00457C?logo=paypal&logoColor=white)](https://www.paypal.com/donate/?hosted_button_id=AEB2RPZHNRTKG)

**See heat and sound together.** Record, replay and measure.

![A hissing pipe joint and a knocking bearing, with the sound of the last seconds as a landscape](docs/pictures/sound.png)

| | Device | Status |
|---|---|---|
| Sound | Fotric TD2 Geek | Tested on Windows |
| Sound | [Fotric Sonic3](https://s.click.aliexpress.com/e/_c3Xj8poW) | Not tested. **Testers wanted** |
| Heat | HIKMICRO Mini2 V2 | Tested on Windows, briefly on Android |
| Heat | [HIKMICRO Mini3](https://s.click.aliexpress.com/e/_c4ehpGOO) | Not tested. **Testers wanted** |

Have one of these, or another? [Contribute](https://github.com/eried/termosonic/issues).


## Features 

- **Explore.** Navigate sound and heat easily.
- **Places.** Mark a spot, line or area, set alarms and metrics over them
- **Analyse.** Finds the loudest, hottest, coldest and repeating places
- **Compare, edit, share.** Two recordings together, extra videos and microphones, an MP4 or a report
- **Private.** No account, no cloud

<p>
  <img src="docs/pictures/places.png" width="40%" alt="Places, each with its own marks and alarm">
  <img src="docs/pictures/analyse.png" width="40%" alt="Analyse">
</p>

## Try it

With Python 3.12 and numpy:

    python tools/stetho_web.py

Then open http://localhost:8737. The example needs no device.

## More

[All functions](docs/FEATURES.md) · [What is new](docs/LATEST.md) · [Build it](docs/BUILD.md) · [Android](docs/ANDROID.md) · [Privacy](PRIVACY.md)
