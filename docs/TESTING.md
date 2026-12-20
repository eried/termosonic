# Test sheet for 0.7.8

For each system: write yes, no, or what went wrong.

## All three

1. Start the app, choose Example. It opens in the middle, at Mix, and plays. Tap Sound, Mix and Heat. Drag the marked word slowly to the other side: the picture changes smoothly and rests at the three words. Front and 3D work.
2. Draw a box, undo it, add a note. Close the app, start it again: what you added is still there.
3. Open the 30 s recording (the .zip from Whole recording on the PC).
4. Save a picture, the measurements, a video and the report. Each file opens.
5. Listen: you hear the knocking and the hiss. Slide to Heat: it fades to silence.
6. Layers, Compare with: choose another heat recording. Same place: only what changed stands out. Another place: it warns.
7. Graphs, Difference of two marks: choose two marks, then swap them.
8. Layers, Heat shown, Highest so far: go to the end, every place that was ever hot shows.
9. Video, Swing around this moment: play it, change the shape to 9:16, and save it. Nothing is cut off at the sides.
10. Open a recording with only heat: Sound and Mix are grey.

## Windows

1. Run `Termosonic Setup 0.7.8.exe`. Windows will warn: it is not signed.
2. With both devices connected and you present: New recording, 20 s. It stops, is saved and opens.
3. Remove the program. Your recordings must still be there.

## Android

1. Install from the Google Play test link. Open a .zip from the file app.
2. Turn the phone, use Back, lock it for a minute.
3. Is playing smooth? Does the phone get hot? Write down the model.

## Mac

Replay only. Step 1 needs Python 3.12 with numpy (`pip3 install numpy`). Step 2 also needs Node and PyInstaller.

1. Unpack `termosonic-0.7.8-source.zip`. In its folder: `python3 tools/stetho_web.py`, then open http://localhost:8737 in Chrome. This tests the pages alone.
2. In `app`: `npm install`, then `npm run dist`. The .dmg is in `app/build/out`.
3. Open the .dmg and start the app. macOS will block it the first time: it is not signed.
4. The window buttons do not cover the app's own, Cmd+Q closes it, Cmd+C and Cmd+V work in a note.
