# Features

Pictures of what is new since 0.9.0: [LATEST.md](LATEST.md).

One app, in `web/`. The 3D scene is the app; the tools stand at the left with their names: Analyse, Places, Layers, Colours, Graphs, Notes. Files and saving are behind the name of the recording. Recordings stay on this
computer. Recorded files are never changed: what you add lies beside them as `NAME.stetho.json`.

Installed program for Windows: see [BUILD.md](BUILD.md). From source: `python tools/stetho_web.py`, then http://localhost:8737.

## Works

Tested on Windows with recordings. Live was tested with both devices before the tools below existed; since then only with
recordings played back as if live. Other cameras and microphones: UNVERIFIED.

| Area | What it does |
|---|---|
| Example | Built in, last in the list of recordings, and open at the very first start. Slide it to the left, or press Delete, to hide it; Undo, or UI, Settings, brings it back. On a phone the same slide shows Delete behind a recording, with Undo until the app starts again. Every recording in the list has a small picture: from its camera, or else drawn from its heat, its sound places or the line of its microphone. A pump room with a hissing pipe joint and a knocking bearing, 12 s. `tools/example` renders its pictures. Computed, not measured, and it says so in the picture and in the report |
| Wall | Camera picture with sound (blue) and heat (warm) as a 3D relief, with lines 3 dB or 1 °C apart |
| Wave (the floor) | The last 8 s as a landscape. Sound: level by frequency. Heat: hottest pixel of every column |
| Views | Drag to turn, pinch or scroll to zoom, double tap to go closer. Front: positions are exact. Iso: picture and wave. Top: the wave from above, like a map. Keys 1, 2 and 3 |
| Sound, Mix, Heat | Tap a word, or drag from one to the other: only sound, both in full, only heat, or anything between. It rests softly at the three words. The nearer side is measured; in the middle that is heat, marks also give the sound, and both time lines show. While both are seen, both colour scales show. While you listen, the sound gets fainter towards heat, down to nothing. With one device only its own word can be chosen. Keys: X, Y, comma and full stop |
| Moments | Labels on the time line: hottest, coldest, loudest, loud, alarms, notes. Tap one to go there, or step through them. Key H goes close |
| Analyse | Sound: loudest, longest, repeating. Heat: hottest, coldest, warmed first, warmed fastest, cooled fastest. Or all places, or only those both loud and warm. Says what is doubtful |
| Places | The whole picture, points, lines, boxes and circles. Each measures heat and sound at the same place: hottest, coldest, average, loudest. Each has switches for what the picture shows of it, and its own alarm. The table also says how much of the time the loudest place was inside each one. A box or circle can go along with a thing that moves, and the places inside ride on it |
| Where the microphone was | With a microphone and no sound camera, Places has Microphone: tap the picture where it stood. The mark shows its loudness now, is kept with the recording and goes into pictures, videos and the report. Its sound still has no direction. |
| Alarm | Hotter, colder, or sound above the rest. With only a microphone: above the last 10 s. While live it can record by itself: from a few seconds before until 5 s after the alarm, at most 10 recordings until somebody looks. All are watched at once, whichever layer is in front. Red on the time line, with a beep |
| Layers | Camera and floor and how strongly they are seen, only a temperature range, only what differs from usual, only inside shapes, sharpen, compare with a moment or with an earlier recording. Highest or lowest so far: every place keeps its value from the start, so at the end the whole recording is one picture. Marks and graphs still measure the moment |
| Colours | 60 palettes and your own, two palettes at once, steps. Lock: same colours in every recording |
| Graphs | Over time, the difference of two marks, flat picture, table, along a line, share of each value. Each can be its own window |
| Video | A mode, in the list at the upper right. Presets: suggested, swing around one moment (a clip that can run round and round), slow motion, sound to heat, whole recording, empty. Output: what is shown, the shape, saving. Keyframes for time, view, layers and the way from sound to heat, captions, graph, scale. Saves MP4, also each layer alone, with the sound made audible |
| Track editor | A mode, in the list at the upper right. Every stream on a line of its own: videos, heat, sound camera, microphones. Add sound or video files, or drop them on the window. Move, trim, split, leave out, hide, choose which sound is heard. Files stay as they are. See below |
| Sizes | The grey handle over the play button makes the time line or the tracks higher. Double click: as at first. Graph windows are pulled at their lower right corner |
| Trim | Two handles under the time line. Playing, saving, graphs and labels keep to the part between them. Nothing is deleted. Double click a handle: all of it again |
| Alignment | Heat, camera and sound, each by hand: move, resize, turn, or pull each corner. Automatic: heat from something warm that moves, a video from what another video shows. Then OK or Cancel. In Live, heat can be moved by hand, and the recording keeps that place. Holds for one distance only |
| A busy device | When a camera or microphone gives nothing, most likely because another app has it, a screen says so, with Try again |
| Live | The button beside Play, or behind the name of the recording. A bar opens instead of the buttons below, with the live picture above it: choose a camera, up to four microphones, a sound camera, a heat camera. One of them is enough. If one does not work, its name is shown and the others go on. It ends by itself after 10 minutes, or after 2 hours while an alarm waits. What was open comes back when you close the bar |
| Record | In the same bar. Keeps up to 60 s on one clock, from now on or also the last 10, 30 or 60 s. Those wait only in memory, about 5 MB for each second with all devices. Nothing is written before Record is pressed. Known so far: Fotric TD2 Geek and HIKMICRO Mini2 V2 |
| Compare two | A mode, in the list at the upper right. A second recording with the same angle, one colour scale, the same measuring places and one time. A slider goes from the first to the second (C jumps between them). Between its ends both are seen: faded into each other, cut by a line that can be dragged, or side by side. Every measuring place then shows both values and the difference. The second can be moved in time alone. The table shows the difference. Each camera can be 2 °C off, and loudness only compares from the same distance |
| Report | What stands out with a close picture of each place, measurements, graphs, how far to trust them. Print it or save it as PDF |
| Save | All in one place, behind the name of the recording. Picture, values over time of heat and sound as CSV, all frames for MATLAB, pictures for a 3D model |
| Moving between modes | The picture glides to its new place in about 0.4 s, with the scales, zoom buttons and tool row. What a mode brings fades in. Reduced motion in the system: at once |
| Undo, redo | Buttons beside the name, or Ctrl+Z and Ctrl+Y. For shapes, alignment, notes, edit and video |

All keys: press `?`.

## Mouse and finger

Right click, or press and hold with a finger, opens a small ring of round icons for that place; the name of one shows while it
is pointed at. The finger can also slide to an icon and let go there. With more than six, the sixth is More. Nothing is only in the ring.

| Place | Ring | Double click |
|---|---|---|
| Picture | Point, line, box, circle, closer, compare and more. On a shape: closer, alarm only here, delete | Go closer |
| Spectrum | Around the strongest tone, 2 to 10, 10 to 20, 20 to 50 kHz, all, listen | Only the strongest tone within 5 kHz of that place |
| Heat scale | Fit to the recording or to this moment, lock, alarm above or below that temperature | Fit the recording |
| Sound scale | Colours for the loudest 6, 12, 20 or 30 dB, lock | The next of these |
| Time line | Note, compare, what warmed first from here, save picture | The nearest label |
| Video line | Add or update a keyframe, caption, delete, empty | Add a keyframe, or change a caption |
| Lock button | Lock, lock to the range of this recording | |

Checked 2026-12-20 with mouse input in Edge on Windows. Touch is UNVERIFIED.

## Track editor: more sound and video

- Add a file: `.wav`, `.mp3`, `.m4a`, `.mp4`, `.mov`, `.webm` and whatever else the browser can read. The app keeps it beside the recording as
  `NAME.a1.wav` (one channel, 48 kHz) or `NAME.v1.mjpeg` (up to 1280 pixels, 30 per second). At most 3 minutes around the recording.
- Time is found from the sound in both, place from the picture in both. If nothing fits clearly, the app says so and the file is put by hand.
- An added video lies over the recorded one. To replace it for good, delete the file of the recorded one in its menu: on the PC it goes to the recycle bin.
- One line gives the time: the sound camera, or else heat. The others move against it.
- Without a sound camera the sound of a microphone has loudness and pitch, but no place.

Tested 2026-12-20 with a video cut out of a recording, cropped, brightened and saved as `.mp4`: time right to 0.001 s, size to 0.3 %, place to
0.3 % of the width. Two different cameras at the same scene, and two different microphones: UNVERIFIED.

## One file for a whole recording

Press the name of the recording, then Whole recording: sound, heat, camera and everything you added, as one .zip (30 s is about 107 MB). Open files reads it again, on another PC or in the Android app.

## UI

UI, at the lower left. Eight presets. Settings: hide or show the example, which camera, heat camera, sound camera and microphone Live takes first (the one chosen last goes on top), and Reset all settings. A reset keeps your recordings, what you drew in them, your own presets and the alignment, and Undo brings the settings back. Under Advanced, parts of them can be changed: colours, panels, corners, size, lettering, thickness and ends of the icon lines. The choice is kept for the next start. The app stays visible and changes at once. Ctrl+Z takes back each step, Reset goes back to the first look. Own presets can be saved, exported to a file and imported.

The time line shows icons: a speaker for loud, one with more lines for the loudest, a thermometer for hottest and coldest. The
value shows on hover or after a tap.

## Mix: sound and heat together

At first each keeps its own colours, sound over heat. Colours, "Sound and heat together", can make one picture of them instead.
`h` is how warm a place is and `s` how loud, each from 0 to 1 between the ends of its own colours. The choices:

| Mix | Formula |
|---|---|
| Two colours | warm orange, loud blue, both white |
| Warm and loud | √(h × s) |
| Warm or loud | max(h, s) |
| Average | (h + s) / 2 |
| Warm, not loud | h × (1 − s) |
| Loud, not warm | s × (1 − h) |
| Own formula | Typed, with h, s, numbers, + − * / ^ and min, max, sqrt, abs, pow, exp, log |

The slider in the top row weighs heat against sound. The small map at the right shows every place by how warm and how loud it is. A mix is a
way to look, not a measurement: °C and dB stay as recorded. It covers only the part that both pictures see.

## Automatic alignment

It compares what is warm with what moves in the camera picture. A corner is pulled only if that also helps on pictures that
were not used to find it. With made-up pictures of a known tilt the worst corner was off by 0.6 % of the width or less. With
the one joint recording: 64 % match, no corner pulled. It needs something warm that moves; a still scene is lined up by hand.

## What the app says about doubt

- The HIKMICRO stands still now and then: it repeats one picture, and afterwards the readings jump. Such times are hatched on
  the time line and marked on the picture.
- Analyse also says when a sound repeats at a steady rate (4 to 800 times a second). It uses one microphone, so it hears the whole
  room. Tested with made-up sounds; in 180 s of real recordings it reported two, neither checked.
- Analyse says when something was heard only briefly, can be an echo, or lies outside the heat picture.
- Temperatures are estimates, about 2 °C either way. Differences under 2 °C are not called warm or cold.
- It names places to look at. It never names a cause.

## Heat as a 3D model (Gaussian splat)

Possible later, as an experiment. Save, For other programs, **Pictures for a 3D model** writes up to 200 sharp heat pictures as 16-bit
PNG and the camera pictures of the same moments. °C = −100 + 0.01 × pixel, in every recording. Checked against the raw data:
largest difference 0.005 °C.

Sources, opened 2026-12-19:

- Positions should come from the visible camera. [ThermalGaussian](https://arxiv.org/html/2409.07200v1) (240×180 heat camera,
  48 to 273 views) failed in 6 of 10 scenes with heat alone. [ThermalNeRF](https://arxiv.org/html/2407.15337v1) moves the
  positions of the visible camera to the heat camera by a measured offset.
- One scale for all pictures is needed. The
  [ThermoNeRF guide](https://github.com/Schindler-EPFL-Lab/thermo-nerf/blob/main/thermo_scenes/docs/Collect_new_dataset.md)
  scales by the lowest and highest temperature of the whole set.

How to record: a still thing with warm edges, no shiny metal, one slow full circle, moving sideways and not only turning.

Missing: lens calibration of both cameras and the distance between them. This needs an attended session. Sound maps (32×24)
are too coarse for a 3D model; no paper found that does it.

## One fixed scale

With the colours locked, nothing about the scale adjusts itself any more:

- **Heat.** The sensor's raw counts drift: in the first joint recording one wall "fell" by 2 °C in 30 s. The camera corrects
  this in its own hot and cold readings. Each frame takes that correction (26.45 counts per °C, offset from the calm
  readings 2 s around it). Before, one average was fitted to each recording and could be 1 °C off. Now the coldest spot
  agrees with the camera's reading: middle error 0.05 °C, 95 % under 0.21 °C, two recordings. This is agreement with the
  camera, not with a reference.
- **Sound.** 0 dB and the range below it are the same for all recordings. "Hide unclear" in Layers still hides the sound
  picture while no place stands out. Whether the Fotric adjusts its own gain: unknown.
- **Left over.** Readings from before the heat camera's first standstill can be 2 °C too high. The app marks the standstill
  and does not repair the readings.

Other apps: HIKMICRO's [manual](https://webassets.hikmicrotech.com/global/asset/f12c9b09afc1433186d2c8cc3092f3f9.pdf)
describes a manual range. In use, automatic modes were seen to act on it all the same.

## Before and after

Layers, Compare with: choose an earlier recording of the same place. Its average becomes zero, so only what got warmer or colder since then stands out. Heat only.
The edges of both pictures are laid on each other first. A camera that moved up to 8 pixels is corrected, in whole pixels, not turned or resized. If the edges do not
fit (under 0.5 on a scale to 1, a choice from a few recordings), the app says the differences may mean nothing. Each recording can be about 2 °C off on its own.
Tested with a recording that was moved by 4 pixels and made 2.5 °C warmer in one place by computer: it shows +2.5 °C there. Not yet tested with a real before and after.

## Next

1. Recording on a Mac, tried with the devices.
2. The heat camera on a phone, used for longer than a few seconds. Live on a phone checked for smoothness.
3. The installed program on Linux, tried on a Linux PC.

Not to be built: fault names or health scores, leak size, fever check, invented heat detail, absolute dB without a reference.

## Where it runs

| Where | Replay | Record |
|---|---|---|
| Windows | Yes, installed program or browser | Yes, needs ffmpeg |
| Mac | Yes, started on a Mac mini M1 | The same code as on Windows, with ffmpeg's names for a Mac. UNVERIFIED. The Fotric also needs FTDI's D2XX library there |
| Linux | An AppImage, built for 0.9.14 under Ubuntu 24.04 (WSL). Not tried | The same code as on Windows. Not tried |
| Android | Yes, see `docs/ANDROID.md` | The phone's camera and microphone: tried on an emulator. The heat camera over USB: a short recording on a Pixel 10 Pro, 2026-12-20. The sound camera: not built |
| iPhone | Same page, UNVERIFIED | No (no WebUSB in Safari, UNVERIFIED) |

Test recording without a device:
`python tools/stetho_web.py --port 8738 --folder EMPTY_FOLDER --pretend SOUND.bin --pretend-heat HEAT.raw --pretend-camera FILM.mkv --pretend-mic VOICE.wav`

## Open questions

- Steady weak sources with nobody near (tones near 16.8, 18.5, 27.2, 39.8 and 40.5 kHz). Not identified.
- dB values are relative. No sound level reference yet.
- Delay between sound and picture: not measured.
- The °C estimate has not been checked against a reference.
