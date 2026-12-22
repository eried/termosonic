# Test sheet for 0.9.0

For each system: write yes, no, or what went wrong.

## All three

1. Start the app. The first time Example is open, later choose it in the list. It opens at Mix, at 7 s. Press play. Tap Sound, Mix and Heat. Drag the marked word slowly to the other side: the picture changes smoothly and rests at the three words. Front, Iso and Top work.
2. Draw a box, undo it, add a note. Close the app, start it again: what you added is still there.
3. Open the 30 s recording (the .zip from Whole recording on the PC).
4. Save a picture, the measurements, a video and the report. Each file opens.
5. Listen: you hear the knocking and the hiss. Slide to Heat: it fades to silence.
6. Layers, Compare with: choose another heat recording. Same place: only what changed stands out. Another place: it warns.
7. Graphs, Difference of two marks: choose two marks, then swap them.
8. Layers, Heat shown, Highest so far: go to the end, every place that was ever hot shows.
9. Video, Swing around this moment: play it, change the shape to 9:16, and save it. Nothing is cut off at the sides.
10. Open a recording with only heat: Sound and Mix are grey.

11. Tracks: press Add, choose a video of your phone made at the same time. It says by what it was lined up. Check a clap: it must be at the same place in both sound lines.
12. Tracks: split a part (C), move it, leave it out, undo all of it.
13. Drag the two handles under the time line. Play keeps between them, and a saved video is only that long.

## Windows

1. Run `Termosonic Setup 0.9.0.exe`. Windows will warn: it is not signed.
2. With both devices connected and you present: Live, beside Play. The picture is there before anything is kept. Choose + 10 s before, wait 10 s, Record 20 s, also with the microphone of the laptop. Stop: it is saved and opens, with a note where Record was pressed.
   Then one with only the laptop's camera, and one with only its microphone.
   Pull out the heat camera while live: the others go on. Plug it in: it comes back.
   Places, Whole picture, Louder by: 10 dB. Then Alarm, Record each alarm: knock on the table. It records and goes on being live.
3. Remove the program. Your recordings must still be there.

## Android

1. Install from the Google Play test link. Open a .zip from the file app.
2. Turn the phone, use Back, lock it for a minute.
3. Live: allow the camera and the microphone, record 20 s. Plug in the heat camera while live: Android asks, then heat is there too.
4. Is playing smooth? Does the phone get hot? Write down the model.

## Mac

Replay first, recording only with the owner present. Step 1 needs Python 3.12 with numpy (`pip3 install numpy`). Step 2 also needs Node and PyInstaller.

1. Unpack `termosonic-0.9.0-source.zip`. In its folder: `python3 tools/stetho_web.py`, then open http://localhost:8737 in Chrome. This tests the pages alone.
2. In `app`: `npm install`, then `npm run dist`. The .dmg is in `app/build/out`.
3. Open the .dmg and start the app. macOS will block it the first time: it is not signed.
4. The window buttons do not cover the app's own, Cmd+Q closes it, Cmd+C and Cmd+V work in a note.
