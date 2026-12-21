# Building the installed program

The app is an [Electron](https://www.electronjs.org/) window around `web/`, plus a helper (`tools/stetho_web.py`, made into one
program with PyInstaller) that reads the recordings and talks to the devices. The person who installs it needs no Python and
no browser.

    cd app
    npm install
    npm run dist        # or: npm run pack, for the program without an installer

Needs Node, Python 3.12 with numpy and PyInstaller. Result: `app/build/out/`. From source without building: `npm start`.

| System | Build | State |
|---|---|---|
| Windows 11 | `Termosonic Setup 0.8.2.exe` | Program tested 2026-12-19: opens recordings, saves video with sound, stops cleanly after a crash. The 0.8.2 installer ran in Windows Sandbox on 2026-12-20, with Smart App Control switched off there: it blocks unsigned installers |
| Mac | `.dmg`, to be built on a Mac | 0.7.8 was built and started on a Mac mini M1, macOS 27.2.1, 2026-12-20. Recording is written for it with the same code, not yet tried |
| Linux | `.AppImage`, to be built on Linux | UNVERIFIED. Replay only |

Each system needs its own build: PyInstaller's output
["is specific to the active operating system"](https://pyinstaller.org/en/stable/operating-mode.html) (checked 2026-12-19).

## On a Mac

The program is signed without a certificate (`"identity": "-"`), so it starts on the Mac that built it and no certificate of yours is used.
In a folder that iCloud keeps in step, such as Documents, signing can stop with "resource fork, Finder information, or similar
detritus not allowed". Then build elsewhere: `npm run dist -- -c.directories.output=/tmp/termosonic-build`.

## For the Microsoft Store

    npm run helper
    npx electron-builder --config store.config.js --publish never

Makes `app/build/store/Termosonic 1.0.N.appx`, where N is the number that the Android app also has: 0.8.1 gives 711. The Store signs it.
Name and publisher come from Partner Center, see `app/store.config.js`.

## Before giving it to others

- **Signing.** Not done, so Windows and Mac will warn or block.
  [Electron's guide](https://www.electronjs.org/docs/latest/tutorial/code-signing) (checked 2026-12-19): the Mac needs a paid Apple
  Developer membership and a check by Apple, Windows needs a signing certificate. Prices: unknown.
- **ffmpeg.** Only recording needs it. The app uses the one installed on the PC, or one beside the helper
  (`resources/helper/`). It is not included: the one on this PC contains GPL parts, and then
  [the GPL applies to all of it](https://ffmpeg.org/legal.html) (checked 2026-12-19). To include one, use a build without GPL
  parts and follow the list on that page.
- **Sound array.** Needs FTDI's driver (`ftd2xx.dll`), which Windows had on this PC. On a fresh PC: UNVERIFIED.

## Safety

The helper must outlive the window. If the window crashes during a recording, the helper still stops the sound array and
saves the files. Tested with a recording played back as if live, not yet with the device.
