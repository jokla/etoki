// Sensui 2.0, the movement. `pose(t)` is a pure function of the time, so it plays at any speed, forwards and
// backwards, and t = 0 is the icon exactly. Units: the icon is 100 wide, 0 is its middle, y points up, z to the viewer.
import { letters, hull, O, ball as BALL, closed, row, colours } from './shapes.mjs';
import { THREE, Piece, Ball, CentreLine, plate, ease, ramp, mix, rad, way, speed, flow } from './engine.js';

// ---- the numbers to play with --------------------------------------------------------------------
export const T = 3.3; // seconds to open
const LEAVE = .44, HIT = 1.36, GO = 1.5, LAND = 2.56; // the ball leaves, is in the porthole, the letters are called back, the ball lands
const LATE = { T: 0, E: .04, O: .06, K: .1, i: .12 }, GATHER = .84; // who is called when, and how long each takes
const OUT = { E: [-3, -20], T: [0, 16], K: [-34, 0], i: [22, 0] }; // how far each flies out, right and up
const BOW = { E: -4, T: 10, K: -20, i: -14 }, FRONT = { K: 48 }; // on the way back: a detour up or down, and in front of the hull
const THICK = 9, HULL = 15;

const ORDER = [...'ETOKi'], P = ([x, y]) => [x - 50, 50 - y], O0 = P(closed.O), B0 = P(closed.ball), FOOT = [O0[0], -41];
const sine = (x) => .5 - Math.cos(Math.PI * x) / 2;
const bump = (t, a, top, b, up = ease.out, down = ease.io) => ramp(t, a, top, up) * (1 - ramp(t, top, b, down));
const back = (t, k) => ramp(t, GO + LATE[k], GO + GATHER + LATE[k]);

/** Out with a push, and then on and on: the letters are still on their way when they are called back. */
const out = (t) => .8 * ramp(t, LEAVE, 1.05, ease.out) + .34 * ramp(t, .5, 2.2, sine);
/** The rocking at the end, in degrees: E, T, O, K and i one after another, like a wave. */
const settle = (t, k) => { const at = GO + .76 + ORDER.indexOf(k) * .06; return t < at ? 0 : 14 * Math.exp(-4.2 * (t - at)) * Math.sin(13 * (t - at)); };
/** Closed, it dives a little and comes up fast. */
const dive = (t) => ({ y: flow(t, [[0, 0], [.28, -9], [.5, 7], [.9, 0]]), turn: rad(flow(t, [[0, 0], [.18, -7], [.44, 8], [.85, 0]])) });
/** The hull rolls while it waits for the ball. */
const roll = (t) => flow(t, [[.4, 0], [.95, 14], [HIT, -10], [2.3, 0]]);
/** Each letter has a movement of its own. */
const own = {
  K: (t) => ({ rx: 720 * ramp(t, .02, GO + .9, (x) => 1 - (1 - x) ** 1.7) }), // the screw turns, from the very start
  T: (t) => ({ ry: 360 * ramp(t, .5, GO + .75, sine) }), // the periscope looks round
  E: (t) => ({ rz: flow(t, [[.45, 0], [.85, 13], [1.3, -11], [GO + .5, 0]]), y: flow(t, [[.45, 0], [.85, 2], [1.3, -3], [GO + .5, 0]]) }), // the keel rocks
  i: (t) => ({ rz: -360 * ramp(t, .5, GO + .8, sine), y: flow(t, [[.5, 0], [1, 7], [GO + .3, 0]]) }), // the i tumbles
};

// ---- the ball ------------------------------------------------------------------------------------
/** Where the porthole is when the ball goes through it: the hull has rolled a little by then. */
const HOLE = (() => { const a = rad(roll(HIT)), { x, y } = hull.hole; return [O0[0] + x * Math.cos(a) + y * Math.sin(a), O0[1] + x * Math.sin(a) - y * Math.cos(a)]; })();
const WAY = [[LEAVE, [30, 46, 0]], [.66, [47, 52, 30]], [.9, [50, 30, 72]], [1.13, [27, 3, 80]], [HIT, [...HOLE, 14]], [HIT + .15, [HOLE[0] + 1, HOLE[1], -42]], [HIT + .4, [42, 14, -46]]];
const ballAt = (t) => {
  const [end, from] = WAY.at(-1), rest = [row.ball.x, row.ball.up, 0];
  if (t < LEAVE) { // a bubble that rises, and moves with the closed picture
    const { y: down, turn: a } = dive(t), x = B0[0] + 2 * Math.sin(t * 14) - FOOT[0], y = B0[1] + 14 * ramp(t, 0, LEAVE, ease.in) - FOOT[1];
    return [FOOT[0] + x * Math.cos(a) - y * Math.sin(a), FOOT[1] + x * Math.sin(a) + y * Math.cos(a) + down, 0];
  }
  if (t < end) return way(t, WAY);
  if (t < LAND) { // it leaves its way at the speed it has, and comes down on the i
    const d = LAND - end, u = (t - end) / d, v = speed((q) => way(q, WAY), end - .009);
    return [0, 1, 2].map((c) => mix(from[c] + v[c] * d * u * (1 - u) ** 3, rest[c], ease.io(u)) + (c === 1 ? 14 * u * (1 - u) : 0));
  }
  return [rest[0], rest[1] + 5 * Math.abs(Math.sin(Math.PI * ramp(t, LAND + .05, LAND + .27, ease.lin))), 0];
};

export const sensui = {
  id: 'sensui', name: 'Sensui', colours, T,
  build(root) {
    const p = { body: new THREE.Group() }; root.add(p.body);
    for (const k in letters) p.body.add(p[k] = new Piece(plate(letters[k], THICK)));
    p.body.add(p.O = new Piece(plate(O, HULL)));
    root.add(p.ball = new Ball(BALL));
    p.lines = [[[-5, 72, 0], [-5, -70, 0]], [[-84, -7, 0], [60, -7, 0]], [[...HOLE, 84], [...HOLE, -74]]].map(([a, b]) => new CentreLine(a, b, 3.4));
    root.add(...p.lines);
    return p;
  },
  pose(t, p) {
    const { y: down, turn: a } = dive(t), far = out(t), away = Math.min(1, far);
    p.body.rotation.z = a; // the closed picture turns about its foot
    p.body.position.set(FOOT[0] - (FOOT[0] * Math.cos(a) - FOOT[1] * Math.sin(a)), FOOT[1] - (FOOT[0] * Math.sin(a) + FOOT[1] * Math.cos(a)) + down, 0);
    for (const k in letters) {
      const [, , deg, size] = closed[k], c = P(closed[k]), q = back(t, k), o = own[k](t), left = 1 - q, w = settle(t, k) * (k === 'K' ? .85 : .7), bow = Math.sin(Math.PI * q);
      const z = mix(-12 - ORDER.indexOf(k) * .05, k === 'i' ? -40 : -12, away);
      p[k].at([mix(c[0] + OUT[k][0] * far, row[k].x, q), mix(c[1] + OUT[k][1] * far + (o.y ?? 0), row[k].up, q) + BOW[k] * bow, mix(z, 0, q) + (FRONT[k] ?? 0) * bow],
        k === 'K' ? [o.rx, 180 * left, w] : [0, o.ry ?? 0, -deg * left + (o.rz ?? 0) + w], mix(size, 1, q));
    }
    const q = back(t, 'O'), gulp = bump(t, HIT - .04, HIT + .05, HIT + .3, ease.out, ease.spring), w = settle(t, 'O') * 2.2; // the O is round, so it rolls a little
    p.O.at([mix(O0[0], row.O.x, q) - rad(w) * hull.asLetter * .6, mix(O0[1], 0, q), 20 * away * (1 - q) - 12 * gulp], [0, 360 * ramp(t, HIT + .06, HIT + 1.02, sine), roll(t) + w], mix(1, hull.asLetter / hull.r, q) * (1 + .07 * gulp));
    const axes = ramp(t, .7, .95) * (1 - ramp(t, GO - .02, GO + .2)); p.lines.forEach((l) => l.show(axes));
    p.ball.put(ballAt(t), t > LEAVE && t < LAND + .3 ? speed(ballAt, t) : [0, 0, 0], .28 * bump(t, LAND - .01, LAND + .05, LAND + .16) + .2 * bump(t, LEAVE - .06, LEAVE - .01, LEAVE + .05));
    // the camera: how far the object is turned, where it is, and how much of it fits in the frame
    return {
      yaw: flow(t, [[.4, 0], [1, -33], [1.55, -42], [2.6, -13]]), pitch: flow(t, [[.4, 0], [1, 19], [1.55, 23], [2.6, 9]]),
      x: flow(t, [[.4, 0], [1, 6], [1.6, 6], [2.4, 0]]), y: flow(t, [[.4, 0], [1, 5], [1.6, 5], [2.4, 0]]),
      high: flow(t, [[.4, 128], [1, 160], [1.7, 160], [2.4, 104], [2.8, 92]]), wide: flow(t, [[.4, 128], [1, 208], [2.4, 188]]), open: ramp(t, .4, .7),
    };
  },
};
