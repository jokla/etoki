// The movement of Sensui, refined. `pose(t)` depends on nothing but the time: it gives the place, the turn and the
// size of every Part, so that a page can draw it and a file can hold samples of it. Units: the icon is 100 wide, 0 is
// its middle, y points up, z to the viewer. A Part's own origin is that of its outline in logo/src/shapes.mjs.
import { letters, hull, closed, row, ball as BALL } from '../../../../../logo/src/shapes.mjs';
import { ease, ramp, mix, rad, bump, flow, way, speed, after, turned, towards } from './timing.mjs';

export const THICK = { letters: 9, hull: 15 };
export const PARTS = ['E', 'T', 'O', 'K', 'i', 'ball'];

// ---- the numbers to play with --------------------------------------------------------------------
const T = 3.3; // seconds to open
const LEAVE = .44, HIT = 1.36, LAND = 2.56, ROCK = 2.26; // the ball leaves, is in the porthole, lands; the letters begin to rock
const OUT = { E: [-3, -20], T: [0, 16], K: [-34, 0], i: [22, 0] }; // how far each flies out, right and up
const { sine } = ease, CALL = { K: [1.34, 2.4, sine], i: [1.36, 2.46, sine], T: [1.48, 2.32], E: [1.5, 2.34], O: [1.56, 2.4] }; // on the way into the word, from and to. The K has the longest way and leaves first
const BOW = { E: [0, -4], T: [0, 10], K: [0, -8], i: [12, -20] }, BEHIND = -58; // on that way: a detour right and up, and the K behind the hull

const ORDER = [...'ETOKi'], P = ([x, y]) => [x - 50, 50 - y], O0 = P(closed.O), B0 = P(closed.ball), FOOT = [O0[0], -41];

/** Out with a push, and then on and on: the letters are still on their way when they are called back. */
const out = (t) => .8 * ramp(t, LEAVE, 1.05, ease.out) + .34 * ramp(t, .5, 2.2, sine);
/** Closed, it dives a little and comes up fast. */
const dive = (t) => ({ y: flow(t, [[0, 0], [.28, -9], [.5, 7], [.9, 0]]), turn: flow(t, [[0, 0], [.18, -7], [.44, 8], [.85, 0]]) });
/** A place in the closed picture, which turns about its foot as it dives. */
const dived = ([x, y, z], { y: down, turn }) => { const a = rad(turn), u = x - FOOT[0], v = y - FOOT[1]; return [FOOT[0] + u * Math.cos(a) - v * Math.sin(a), FOOT[1] + u * Math.sin(a) + v * Math.cos(a) + down, z]; };
/** The hull rolls while it waits for the ball. */
const roll = (t) => flow(t, [[.4, 0], [.95, 14], [HIT, -10], [2.3, 0]]);
/** Where the porthole is when the ball goes through it: the hull has rolled a little by then. */
const HOLE = (() => { const a = rad(roll(HIT)), { x, y } = hull.hole; return [O0[0] + x * Math.cos(a) + y * Math.sin(a), O0[1] + x * Math.sin(a) - y * Math.cos(a)]; })();

// ---- the ball --------------------------------------------------------------------------------------
/** As a bubble it rises beside the hull. It is loose, so it leans only a little with the closed picture. */
const LOOSE = .35;
const bubble = (t) => { const { y, turn } = dive(t); return dived([B0[0] + 2 * Math.sin(t * 14), B0[1] + 14 * ramp(t, 0, LEAVE, ease.in), 0], { y, turn: turn * LOOSE }); };
/** It leaves from where the bubble is, and at the speed that has: in the first movement it jumped here. */
const START = bubble(LEAVE), PUSH = START.map((x, c) => (x - bubble(LEAVE - .004)[c]) / .004);
const WAY = [[LEAVE, START], [.68, [45, 53, 28]], [.9, [50, 30, 72]], [1.13, [27, 3, 80]], [HIT, [...HOLE, 14]], [HIT + .15, [HOLE[0] + 1, HOLE[1], -42]], [HIT + .4, [42, 14, -46]]];
const [WAY_END, WAY_LAST] = WAY.at(-1), onWay = (t) => way(t, WAY, PUSH), WAY_SPEED = speed(onWay, WAY_END - .009);
const ballAt = (t) => {
  const rest = [row.ball.x, row.ball.up, 0];
  if (t < LEAVE) return bubble(t);
  if (t < WAY_END) return onWay(t);
  if (t < LAND) { // it leaves its way at the speed it has, and comes down on the i
    const d = LAND - WAY_END, u = (t - WAY_END) / d;
    return [0, 1, 2].map((c) => mix(WAY_LAST[c] + WAY_SPEED[c] * d * u * (1 - u) ** 3, rest[c], ease.io(u)) + (c === 1 ? 14 * u * (1 - u) : 0));
  }
  return [rest[0], rest[1] + 5 * Math.abs(Math.sin(Math.PI * ramp(t, LAND + .05, LAND + .27, ease.lin))), 0];
};
/**
 * As a bubble it is round. From then on its x axis points along its way, so that it can stretch along it, and flatten
 * when it lands straight down, by size alone and without skewing. It is still round when that turn begins, so it cannot be seen.
 */
const ballPose = (t) => {
  const p = ballAt(t), leaves = t >= LEAVE;
  const flat = .28 * bump(t, LAND - .01, LAND + .05, LAND + .16), wide = 1 + flat * .55;
  const long = 1 + Math.min(.42, Math.hypot(...speed(ballAt, t)) / 1500) * ramp(t, LEAVE, LEAVE + .3) * (1 - ramp(t, LAND - .12, LAND - .02)), thin = 1 / Math.sqrt(long);
  return {
    place: [p[0], p[1] - flat * BALL, p[2]],
    turn: leaves ? towards(t < LAND - .01 ? speed(ballAt, t) : [0, -1, 0]) : [0, 0, 0, 1],
    size: flat ? [1 - flat, wide, wide] : [long, thin, thin],
  };
};

/** The camera, apart from the Parts: how far the object is turned, where it is, and how much of it fits in the frame. */
const view = (t) => ({
  yaw: flow(t, [[.4, 0], [1, -33], [1.55, -42], [2.6, -13]]), pitch: flow(t, [[.4, 0], [1, 19], [1.55, 23], [2.6, 9]]),
  x: flow(t, [[.4, 0], [1, 6], [1.6, 6], [2.4, 0]]), y: flow(t, [[.4, 0], [1, 5], [1.6, 5], [2.4, 0]]),
  high: flow(t, [[.4, 128], [1, 160], [1.7, 160], [2.4, 104], [2.8, 92]]), wide: flow(t, [[.4, 128], [1, 208], [2.4, 188]]), open: ramp(t, .4, .7),
});

/** The centre lines, 0 to 1. They are drawing, not Parts: each from and to a place, and how clearly they are seen. */
export const LINES = [[[-5, 72, 0], [-5, -70, 0]], [[-84, -7, 0], [60, -7, 0]], [[...HOLE, 84], [...HOLE, -74]]];
const lines = (t) => ramp(t, .7, .95) * (1 - ramp(t, 1.48, 1.7));

const back = (t, k) => ramp(t, ...CALL[k]);
/** The rocking at the end, in degrees: E, T, O, K and i one after another, like a wave. At T it is over, and the word is straight. */
const settle = (t, k) => { const at = ROCK + ORDER.indexOf(k) * .06; return t < at ? 0 : 14 * Math.exp(-4.2 * (t - at)) * Math.sin(13 * (t - at)) * (1 - ramp(t, T - .5, T)); };
/** Each letter has a movement of its own. */
const own = {
  K: (t) => ({ rx: 720 * ramp(t, .02, CALL.K[1], (x) => 1 - (1 - x) ** 1.7) }), // the screw turns, from the very start until it is in the word
  T: (t) => ({ ry: 360 * ramp(t, .5, 2.25, sine) }), // the periscope looks round
  E: (t) => ({ rz: flow(t, [[.45, 0], [.85, 13], [1.3, -11], [2, 0]]), y: flow(t, [[.45, 0], [.85, 2], [1.3, -3], [2, 0]]) }), // the keel rocks
  i: (t) => ({ rz: -360 * ramp(t, .5, 2.3, sine), y: flow(t, [[.5, 0], [1, 7], [1.8, 0]]) }), // the i tumbles
};

const pose = (t) => {
  const d = dive(t), lean = turned(0, 0, d.turn), far = out(t), away = Math.min(1, far), parts = {};
  const put = (k, place, turn, size) => { parts[k] = { place: dived(place, d), turn: after(lean, turn), size: [size, size, size] }; };
  for (const k in letters) {
    const [, , deg, size] = closed[k], c = P(closed[k]), q = back(t, k), o = own[k](t), left = 1 - q, w = settle(t, k) * (k === 'K' ? .85 : .7), arc = Math.sin(Math.PI * q);
    const z = mix(-12 - ORDER.indexOf(k) * .05, k === 'i' ? -40 : -12, away);
    put(k, [mix(c[0] + OUT[k][0] * far, row[k].x, q) + BOW[k][0] * arc, mix(c[1] + OUT[k][1] * far + (o.y ?? 0), row[k].up, q) + BOW[k][1] * arc, mix(z, 0, q) + (k === 'K' ? BEHIND * arc : 0)],
      k === 'K' ? turned(o.rx, 180 * left, w) : turned(0, o.ry ?? 0, -deg * left + (o.rz ?? 0) + w), mix(size, 1, q));
  }
  const q = back(t, 'O'), gulp = bump(t, HIT - .04, HIT + .05, HIT + .3, ease.out, ease.spring), w = settle(t, 'O') * 2.2; // the O is round, so it rolls a little
  put('O', [mix(O0[0], row.O.x, q) - rad(w) * hull.asLetter * .6, mix(O0[1], 0, q), 20 * away * (1 - q) - 12 * gulp], turned(0, 360 * ramp(t, HIT + .06, HIT + 1.02, sine), roll(t) + w), mix(1, hull.asLetter / hull.r, q) * (1 + .07 * gulp));
  parts.ball = ballPose(t);
  return parts;
};

export const refined = {
  id: 'refined', name: 'Refined', T, called: Math.min(...Object.values(CALL).map(([from]) => from)), pose, view, lines,
  note: 'The K goes behind the hull instead of in front of it, and comes out on the other side, at its place. The i swings a little wider to make room for it. The rest is as in First, with the word spaced by eye.',
};
