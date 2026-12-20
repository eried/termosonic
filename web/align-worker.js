// Finds where the heat picture lies on the camera picture, away from the page so that it stays smooth.
import * as A from "./analysis.js";
import { matchPicture } from "./tracks.js";
onmessage = ({ data: { sets, start, size, pictures } }) => {
  if (pictures) { postMessage(matchPicture(pictures, A)); return; } // two videos
  const all = sets.map(pairs => A.fitAlign(pairs, start, size));
  postMessage(all.find(x => x.overlap > 0.5) || all.sort((a, b) => b.overlap - a.overlap)[0]); // the sets come best first
};
