# New in 0.9

What changed since 0.9.0, up to 0.9.23. Each picture was taken on 2026-12-21. PC pictures: the page at 1440 × 860 in Edge. Phone
pictures: the Android app on an emulator (Android 16). Live on the PC was played back from files made from the built-in example; Live on the phone used the
emulator's own test camera and microphone. Nothing in them was measured.

## 0.9.23: places that go along with a moving platform

![A platform with two motors: the box stays on it while it moves and turns, and both circles stay on their motors](pictures/platform.png)

- Draw a box around a platform and turn on Move with it. Every point, line, box and circle inside rides along, so two motors on it cannot be mixed up. It follows sliding, turning and coming closer.
- It goes by the camera picture. Without one, or where the box is outside of it, by the heat picture. By sound only when there is nothing else, and only while one place is clearly the loudest.
- When the platform is out of sight, the box and all places on it are dashed and say "not seen". Their graphs have a gap and their alarms stay quiet. They go on when it is back.
- Moving or changing the box by hand counts from that moment on. If it was lost or is put on another place, what is inside goes with it. If only its edges change, the places inside stay where they are.
- It works in recordings and in Live, and goes on when Record is pressed.
- After Undo, a tap on a place in the list did nothing. Fixed.
- Two things that each move by themselves and meet are not handled yet: use one box for each and do not trust them after they met.
- The picture above is a computed recording. With real cameras: UNVERIFIED. The speed on a phone: UNVERIFIED.

## 0.9.22: saving

- "Could not save your changes: Failed to fetch" is fixed. On Windows it came when another program, such as a virus scanner, had the file open at that moment, or when two saves met. The app now waits and tries again by itself.
- If it still cannot save, the message says why and has Try again.

## 0.9.21: Places, each with its own marks and alarm

![Places: the whole picture, Pipe joint and Bearing, each with switches for Hot, Cold and Loud; under them every alarm that is set](pictures/places.png)

- Measure is called Places. The first line is the whole picture, then every point, line, box and circle, with what each measures now.
  Hot, Cold and Loud can be marked on the picture for each of them, in any combination.
- A tap on a name opens it: Hottest, Coldest, Average and Loudest, its name, go closer, delete, and Move with it (it was Follow).
- Each place has its own alarm: hotter than, colder than, and with a sound camera louder than the rest by. The whole picture has one too.
  The list shows all of them, red while they go off. Beep and Record each alarm (it was Record by itself) go for all.
- A recording made by an alarm says in its note which alarm it was.
- "Hottest and coldest point" and "No marks" are gone from Layers: they are Hot, Cold and Loud of the whole picture now.
- Recordings from before keep what they showed. An alarm that was set on one place is now the alarm of that place.

![One place open: four values, its alarm and Move with it](pictures/place.png)

![Places on the phone](pictures/phone-places.png)

## 0.9.20: the alarm bell, a menu around the place

- An alarm is a bell beside Undo, not a line of words: the number says how many times it was broken, and it is red while it is. A tap
  lists every time, the newest first; in a recording a line goes there. Alarm settings is the last line.
- On a phone, where the menu fits neither beside the place nor under it, what is made at the place goes over it and the rest under it,
  with the place free between them. Lines that belong together are kept apart from the rest by a thin line.
- With Layers, Show on, the hottest and coldest point are those of what is shown. With "Inside my boxes and circles" they are inside them.
- With no box or circle yet, it says so: the whole picture shows until there is one.
- After Live, OK says "Processing" while the recording is saved and opened.

## 0.9.19: menus with words

- Right click, or press and hold, now opens a list: each line has its icon and its words. The round menus of icons are gone. It opens
  beside the place, so the finger hides none of it, and never past the edge of the window.
- The bar of a selected shape (name, Hottest, Go closer, Delete) is in front of the side scales on phones.

## 0.9.18: emissivity, Automatic in Live, a calmer phone

- Measure, Surface: emissivity (0.6 to 1) and the reflected temperature. 1 leaves the camera's readings as they are. The app works out the
  surface temperature with the Stefan-Boltzmann law, fitted as a straight line over the temperatures of the recording (in Live 10 to 70 °C).
  Against the full law, the straight line is off by at most 0.1 °C at 0.95, 0.4 °C at 0.8 and 1.3 °C at 0.6, for readings from 20 to 60 °C
  with the room at 20 °C. The camera's own emissivity setting is unknown and is not changed. Still an estimate.
- Align, Automatic now works in Live too: it compares the last 12 s of heat and camera pictures. Move something warm, such as a hand.
- On a phone a tool opens and closes at once: the row of tools no longer slides under it.
- With nothing open the phone shows the row of tools, mostly greyed out, and an empty time line.

## 0.9.17: from the first test on the Pixel

- The Hot and Cold marks on the picture are off at first. Layers, Picture, "Hottest and coldest point" turns them on.
- On a phone a short upright line, not a flat one, sets UI apart from the other tools.
- Align: Lines is as tall as Resize and Distort. "See through" is now "Opacity".
- "Heat picture stands still" no longer blinks: short stops close together count as one, and only stops of 0.5 s or more are named.
- "The heat camera is busy" lies above everything, under the top row.
- Android: the heat camera gets 10 s, not 3 s, for its first picture, as it may be slow just after it is plugged in or let go by another app. The log names why it stopped.

## Live with the picture above the bar

![Live: camera, microphone and heat camera, with Record and From now in the bar](pictures/live.png)

Live opens a bar instead of the buttons below the picture. Each device has its own button in the bar: camera, microphones, sound camera, heat camera. One of them is
enough. Record keeps up to 60 s; From now can also keep the last 10, 30 or 60 s.

## Align in Live

![Align in Live: the heat picture with four corners over the camera picture, Cancel and OK at the top](pictures/live-align.png)

Layers, Align, while Live is open. Move, resize or pull each corner of the heat picture over the camera picture, then OK. The recording keeps that place.
With Resize a corner makes the picture bigger or smaller; with Distort it moves alone. Opacity sets how strong the heat picture is, Lines shows the edges of both.

## The list with pictures

![The list: a new recording with a picture from its camera, and the example](pictures/library.png)

Every recording in the list has a small picture: from its camera, or else drawn from its heat, its sound places or the line of its microphone. Beside the list: what
can be saved of the open recording.

## Compare two

| Cut by a line | Side by side |
|---|---|
| ![Compare two, cut by a line that can be dragged](pictures/compare-line.png) | ![Compare two, side by side](pictures/compare-apart.png) |

A mode, in the list at the upper right. The slider goes from the first recording to the second. In between, both are seen: faded into each other, cut by a line, or
side by side. Every measuring place shows both values and the difference. Each camera can be 2 °C off.

## A device that another app has

![The camera is busy. Another app is using it. Try again](pictures/busy.png)

When a camera, heat camera or microphone gives nothing, most likely because another app has it, this screen says which one. Try again looks once more.
The rest of the bar keeps working.

## Which device Live takes first

![UI, Settings: Used first in Live, with the camera, heat camera and microphone and arrows to move them up](pictures/settings.png)

UI, Settings, Used first in Live. The device chosen last goes on top; the arrow moves one up, the cross forgets it.

## Moving between modes

![Four moments of the switch to Video maker: the picture shrinks into the video frame](pictures/glide.png)

Switching between Explore, Track editor, Video maker and Compare two no longer jumps. The picture glides to its new place in about 0.4 s, together with the scales at
the sides, the zoom buttons and the tool row. What the new mode brings fades in. With reduced motion turned on in the system, it switches at once.

## On the phone

| Live | Recording | A tool open | Video, whole recording |
|---|---|---|---|
| ![Live on the phone](pictures/phone-live.png) | ![Recording on the phone, with a red frame](pictures/phone-recording.png) | ![Places (then called Measure) open: it covers the time line](pictures/phone-sheet.png) | ![Video maker: the whole recording fills the 16:9 frame](pictures/phone-video.png) |

| The list | Slide to the left | Report |
|---|---|---|
| ![The list with a picture for each recording](pictures/phone-library.png) | ![A recording slid to the left, with a red Delete behind it](pictures/phone-delete.png) | ![The report of a recording with sound and camera](pictures/phone-report.png) |

- Live on a phone shows a picture that waited more than 0.25 s only if no newer one is there. The recording keeps every picture.
- An open tool covers the time line, so the picture keeps its size.
- Slide a recording to the left: Delete shows behind it. The recording goes from this phone only, and Undo brings it back until the app starts again.
- The report also works for a recording without heat (fixed in 0.9.9).
- A video made from the view on a phone fills the video frame as the picture filled the screen (fixed in 0.9.9). It used to stay as far away as on the tall screen.

## Since 0.9.9: from the review of every screen

### The menu at a place

![The menu at a place on the picture: Measure here, Line here, Box here, Circle here, Go closer here, and what goes for the whole picture and the moment](pictures/menu.png)

Right click on the PC, or hold on a phone. A list opens beside the place, each line with its icon and its words; a ring marks the place. On a phone the finger can slide to a line and let go there. The arrow keys, Home, End and Escape work in it. Before 0.9.19 this was a ring of icons.

### Where the microphone stood

![Places (then called Measure) with the Microphone button; a microphone mark on the picture shows its loudness now](pictures/mic.png)

With a microphone and no sound camera, Places has Microphone: tap the picture where it stood. The mark shows its loudness at this moment and is kept with the recording. It goes into pictures, videos and the report, and the report says that its sound has no direction.

### The top row and the mode menu

![The mode menu: Explore view, Track editor and Compare two, then a line, then Video maker](pictures/modes.png)

Front, Iso and Top have icons, like Sound, Mix and Heat. Video maker is last in the mode menu, behind a line, because it makes something.

### On the phone

| Views at both sides | The menu at a place | The track editor | Microphone | UI in the tool row |
|---|---|---|---|---|
| ![Sound, Mix and Heat at the left, Front, Iso and Top at the right](pictures/phone-top.png) | ![The menu at a place, beside the finger](pictures/phone-menu.png) | ![The track editor with icons only](pictures/phone-tracks.png) | ![A microphone mark on a camera recording](pictures/phone-mic.png) | ![UI open from the tool row: presets](pictures/phone-ui.png) |

- UI (presets and settings) is at the end of the tool row. Before 0.9.10 a phone had no way to open it.
- A tapped button no longer stays lit as if it were chosen.
- The track editor shows icons, not names. Rename in a track's menu opens its name.
- The list has no buttons beside the recordings any more, so every row looks the same (0.9.16). Slide one to the left for Delete, or Hide on the example; both offer Undo. The example also comes back under UI, Settings.

## Done and not done

| Thing | State |
|---|---|
| Everything above | Built. Tested on the PC page and on an Android emulator, 2026-12-21 |
| Heat camera (HIKMICRO Mini2 V2) on a phone | Recorded on a Pixel 10 Pro, 2026-12-20, a short recording. Longer use: not yet tried |
| Live on a phone, smoothness | 0.9.8 leaves out late pictures. Not yet checked on the Pixel |
| Sound camera (Fotric TD2 Geek) on a phone | Not built. It needs requests to its FTDI chip, only with someone beside it |
| Recording on a Mac | Written, not tried with the devices |
| The place of a separate microphone on the picture | Built in 0.9.12 |
| Installed program on Linux | Built as an AppImage (0.9.14) under Ubuntu 24.04 in WSL. Not tried |
