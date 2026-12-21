# New in 0.9

What changed since the pictures in the README (0.9.0), up to 0.9.9. Each picture was taken on 2026-12-21. PC pictures: the page at 1440 × 860 in Edge. Phone
pictures: the Android app on an emulator (Android 16). Live on the PC was played back from files made from the built-in example; Live on the phone used the
emulator's own test camera and microphone. Nothing in them was measured.

## Live with the picture above the bar

![Live: camera, microphone and heat camera, with Record and From now in the bar](pictures/live.png)

Live opens a bar instead of the buttons below the picture. Each device has its own button in the bar: camera, microphones, sound camera, heat camera. One of them is
enough. Record keeps up to 60 s; From now can also keep the last 10, 30 or 60 s.

## Align in Live

![Align in Live: the heat picture with four corners over the camera picture, Cancel and OK at the top](pictures/live-align.png)

Layers, Align, while Live is open. Move, resize or pull each corner of the heat picture over the camera picture, then OK. The recording keeps that place.
With Resize a corner makes the picture bigger or smaller; with Distort it moves alone. See through fades the heat picture, Lines shows the edges of both.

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
| ![Live on the phone](pictures/phone-live.png) | ![Recording on the phone, with a red frame](pictures/phone-recording.png) | ![Measure open: it covers the time line](pictures/phone-sheet.png) | ![Video maker: the whole recording fills the 16:9 frame](pictures/phone-video.png) |

| The list | Delete | Report |
|---|---|---|
| ![The list with a picture for each recording](pictures/phone-library.png) | ![Delete 20261221-030831? Keep or Delete](pictures/phone-delete.png) | ![The report of a recording with sound and camera](pictures/phone-report.png) |

- Live on a phone shows a picture that waited more than 0.25 s only if no newer one is there. The recording keeps every picture.
- An open tool covers the time line, so the picture keeps its size.
- Delete asks first. The recording goes from this phone only.
- The report also works for a recording without heat (fixed in 0.9.9).
- A video made from the view on a phone fills the video frame as the picture filled the screen (fixed in 0.9.9). It used to stay as far away as on the tall screen.

## Done and not done

| Thing | State |
|---|---|
| Everything above | Built. Tested on the PC page and on an Android emulator, 2026-12-21 |
| Heat camera (HIKMICRO Mini2 V2) on a phone | Recorded on a Pixel 10 Pro, 2026-12-20, a short recording. Longer use: not yet tried |
| Live on a phone, smoothness | 0.9.8 leaves out late pictures. Not yet checked on the Pixel |
| Sound camera (Fotric TD2 Geek) on a phone | Not built. It needs requests to its FTDI chip, only with someone beside it |
| Recording on a Mac | Written, not tried with the devices |
| The place of a separate microphone on the picture | Not built |
| Installed program on Linux | Not built |
