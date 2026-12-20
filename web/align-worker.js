// Finds where the heat picture lies on the camera picture, away from the page so that it stays smooth.
import { fitAlign } from "./analysis.js";
onmessage = ({ data: { sets, start, size } }) => {
  const all = sets.map(pairs => fitAlign(pairs, start, size));
  postMessage(all.find(x => x.overlap > 0.5) || all.sort((a, b) => b.overlap - a.overlap)[0]); // the sets come best first
};
