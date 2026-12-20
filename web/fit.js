// How far the camera must stand back to have the whole scene in the picture. No DOM use, so it runs in Node tests too.
export const FOV = 36, DEPTH = 4.2; // degrees from bottom to top, and the length of the floor

// Where the whole scene is best looked at: the middle between the wall and the near end of the floor.
export const middle = high => [0, high * 0.34, 2.1];

// look: where the camera looks, from: the way from there to the camera, of any length. aspect: the shape of the picture,
// wide, high: the size of the wall, which the floor lies before.
export function needs({ look, from }, aspect, { wide = 4, high = 3 } = {}) {
  const size = Math.hypot(...from), [x, y, z] = from.map(v => v / size), flat = Math.hypot(x, z) || 1e-9, t = Math.tan(FOV * Math.PI / 360);
  const right = [z / flat, 0, -x / flat], up = [-y * x / flat, flat, -y * z / flat], points = [];
  for (const side of [-1, 1]) {
    for (const h of [0, high]) points.push([side * wide / 2, h, 0]);
    for (const deep of [0.05, DEPTH + 0.05]) for (const h of [0, 0.6]) points.push([side * 2, h, deep]); // the floor with its hills
  }
  return Math.max(...points.map(p => {
    const q = p.map((v, i) => v - look[i]), along = a => q[0] * a[0] + q[1] * a[1] + q[2] * a[2];
    return along([x, y, z]) + Math.max(Math.abs(along(right)) / (t * aspect), Math.abs(along(up)) / t);
  }));
}
