/**
 * A few pixels of an image sensor, very much enlarged: silicon with a well for each pixel, a red,
 * green or blue filter over each well, and a small lens on top. Made up, but in the order and the
 * pattern (Bayer: half of them green) of real ones. Millimetres stand for something like
 * micrometres; Y is up (the Model says `up: y`).
 */
import { drawRoundedRectangle, makeBox, makeCylinder, makeSphere, type Shape3D } from 'replicad';
import { defineParts, type CodePart } from 'etoki-3d';

const PITCH = 10;
const [COLUMNS, ROWS] = [8, 5];
/** Heights: of the silicon, of the filters' undersides and of the lenses' undersides. */
const [SILICON, FILTER, LENS] = [10, 10.4, 13];
/** The pixel that light falls on, a green one in the front row. */
const [LIT, FRONT] = [4, ROWS - 1];

const centre = (column: number, row: number) => [(column - (COLUMNS - 1) / 2) * PITCH, (row - (ROWS - 1) / 2) * PITCH] as const;
const colourOf = (column: number, row: number) => ((column + row) % 2 === 0 ? 'green' : row % 2 === 0 ? 'red' : 'blue');
const COLOURS = { red: '#e5383b', green: '#2fb866', blue: '#2f6fe0' };

export default defineParts(() => {
  const parts: CodePart[] = [];
  const [w, d] = [COLUMNS * PITCH, ROWS * PITCH];
  /** A plate of rounded corners, lying flat from `y` up. */
  const plate = (x: number, z: number, y: number, width: number, depth: number, height: number, r: number) =>
    (drawRoundedRectangle(width, depth, r).sketchOnPlane('XZ', 0).extrude(-height) as Shape3D).translate(x, y, z);

  let silicon = makeBox([-w / 2 - 2, 0, -d / 2 - 2], [w / 2 + 2, SILICON, d / 2 + 2]) as Shape3D;
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const [x, z] = centre(column, row);
      silicon = silicon.cut(plate(x, z, 4, 7.6, 7.6, 10, 1));
      const colour = colourOf(column, row);
      parts.push({ name: `filter/${colour}-${column}-${row}`, colour: COLOURS[colour], shape: plate(x, z, FILTER, 9.2, 9.2, 2.2, 1) });
      // A cap of a ball: 8.8 across and 2.4 high.
      const R = (4.4 ** 2 + 2.4 ** 2) / (2 * 2.4);
      parts.push({ name: `lens/${column}-${row}`, colour: '#dcefea', shape: makeSphere(R).translate(x, LENS + 2.4 - R, z).intersect(makeBox([x - 5, LENS, z - 5], [x + 5, LENS + 5, z + 5])) as Shape3D });
      // The charge that has gathered in the wells, more where more light fell.
      const full = 1 + 3.6 * (0.5 + 0.5 * Math.sin(column * 1.3 + row * 2.1));
      parts.push({ name: `charge/${column}-${row}`, colour: '#35c2ff', shape: plate(x, z, 4.05, 7.2, 7.2, column === LIT && row === FRONT ? 4.8 : full, 0.9) });
    }
  }
  parts.push({ name: 'silicon', colour: '#566173', shape: silicon });

  // Light on one green pixel, once all is open: red and blue end on the filter, green goes on into the well.
  const [x, z] = centre(LIT, FRONT);
  const beam = (dx: number, from: number, to: number) => makeCylinder(0.75, from - to, [x + dx, to, z], [0, 1, 0]) as Shape3D;
  const TOP = 74;
  parts.push({ name: 'light/red', colour: '#ff3b30', shape: beam(-2.6, TOP, OPEN_FILTER) });
  parts.push({ name: 'light/green', colour: '#30d158', shape: beam(0, TOP, 5) });
  parts.push({ name: 'light/blue', colour: '#3b82ff', shape: beam(2.6, TOP, OPEN_FILTER) });
  return parts;
});

/** Where the top of the filters is once the Assembly is open: ../models/pixels.yaml moves them up by 0.2 of its longest side. */
const OPEN_FILTER = FILTER + 2.2 + 0.2 * (COLUMNS * PITCH + 4);
