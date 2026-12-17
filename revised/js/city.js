// Albuquerque at city scale. The original Central Avenue strip (x −95…95) is
// stretched along the avenue: every landmark block keeps its own size and the
// open stretches between them grow, so Los Pollos, Saul's office, the motel,
// Madrigal and the Salamanca tire shop end up blocks apart. z is unchanged.
// cx() maps an x written for the old strip to the new city.

// Each side of Central stretches on its own, so the restaurants on the north
// side and the warehouses on the south side can sit in different blocks.
const NORTH = [
  [-95, -350], [-82, -282], [-62, -262],   // Gas 'N Go
  [-50, -150], [-12, -112],                // Los Pollos and its lot
  [-2, 28], [42, 72],                      // Navajo Trading Post, Saul
  [44, 200], [82, 238], [95, 350],         // The Crossroads | east end
];
const SOUTH = [
  [-95, -350], [-82, -282], [-38, -238],   // Madrigal
  [-32, -82], [-2, -52],                   // UNM
  [6, 36], [40, 70],                       // Desert Sands Motel
  [44, 200], [90, 246], [95, 350],         // Llantera El Tío | east end
];
function lerpTable(T, x) {
  if (x <= T[0][0]) return T[0][1] + (x - T[0][0]);
  for (let i = 1; i < T.length; i++) {
    const [a0, b0] = T[i - 1], [a1, b1] = T[i];
    if (x <= a1) return b0 + ((x - a0) / (a1 - a0)) * (b1 - b0);
  }
  const [a, b] = T[T.length - 1];
  return b + (x - a);
}
export const cx = (x, z = 0) => lerpTable(z >= 0 ? NORTH : SOUTH, x);
// A box keeps its width unless it was a big area (then both edges move).
export function cxRange(minX, maxX, z = 0) {
  if (maxX - minX <= 30) { const c = cx((minX + maxX) / 2, z), h = (maxX - minX) / 2; return [c - h, c + h]; }
  return [cx(minX, z), cx(maxX, z)];
}

// ---------------------------------------------------------------- the new city
export const CITY = {
  bounds: { minX: -370, maxX: 370, minZ: -305, maxZ: 305 },
  // north–south streets (x) and east–west streets (z) besides Central (z = 0)
  avenuesX: [-320, -200, -27, 140, 300],
  streetsZ: [-250, -130, 130, 250],
  names: {
    x: { '-320': 'Atrisco Dr', '-200': 'Rio Grande Blvd', '-27': 'University Blvd', 140: 'San Mateo Blvd', 300: 'Wyoming Blvd' },
    z: { '-250': 'Gibson Blvd', '-130': 'Lead Ave', 130: 'Menaul Blvd', 250: 'Montgomery Blvd' },
  },
  // Del Norte Auto Salvage — the chop shop
  chop: { x: 222, z: -190, w: 30, d: 22, bay: { x: 222, z: -172.5 }, contact: { x: 213.5, z: -167.5 } },
  // Madrigal loading dock for supply runs (the warehouse sits on Central)
  dock: { x: cx(-58, -1), z: -9.5 },
  // where supply runs end
  drops: [
    { x: -240, z: 196, place: 'a stash house on Menaul' },
    { x: 70, z: 202, place: 'a garage off Montgomery' },
    { x: 262, z: 96, place: 'the Wyoming car wash' },
    { x: -100, z: -196, place: 'a duplex on Gibson' },
    { x: 92, z: -92, place: 'the San Mateo storage units' },
    { x: -338, z: -60, place: 'the Atrisco arroyo' },
  ],
};

// Paint jobs for city traffic (names are used by the chop shop's wanted list).
export const TRAFFIC_COLORS = [['red', '#8a2a2a'], ['white', '#e8e4d8'], ['blue', '#2a4a7a'], ['green', '#2a5a3a'],
  ['black', '#1a1a1e'], ['gold', '#c8a83a'], ['silver', '#a8acb0'], ['brown', '#5a4a3a']];
