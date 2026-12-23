/** Pictures on the faces of Parts (Footage `on` a Part): a mesh over the face, showing a canvas that the picture is drawn into. */
import { CanvasTexture, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type Material } from 'three';
import type { SurfacePicture } from 'etoki';
import type { Face } from '../model.ts';

/** Pixels along the longer side of a face's canvas. */
const RESOLUTION = 1024;
/** How far in front of its face a picture is, in Assembly units, so that the face does not show through. */
const LIFT = 1e-3;
/** What a face shows where the picture leaves it uncovered, as a screen does around a picture that does not fill it. */
const UNLIT = '#000000';

export interface Screen {
  /** Over the face, in the Part's group: it moves, fades and xrays with the Part as a piece of it. */
  mesh: Mesh;
  /** Draw this picture on it, or hide it when there is none. */
  show(picture: SurfacePicture | undefined): void;
}

// It gives off its own light, like a screen, so lights hardly change its colours, and tone mapping not at all. A lit
// material all the same, so that a highlight makes it shine and xray thins it out as it does any piece.
function lifelike(texture: CanvasTexture): Material {
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return new MeshStandardMaterial({ color: '#000000', emissive: '#ffffff', emissiveMap: texture, roughness: 1, metalness: 0, toneMapped: false });
}

/** `materialOf` makes what it is drawn with from the picture. */
export function screen({ centre, normal, right, size: [width, height] }: Face, materialOf: (picture: CanvasTexture) => Material = lifelike): Screen {
  const canvas = document.createElement('canvas');
  const scale = RESOLUTION / Math.max(width, height);
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d')!;
  const texture = new CanvasTexture(canvas);
  const material = Object.assign(materialOf(texture), { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const mesh = new Mesh(new PlaneGeometry(width, height), material);
  const [n, r] = [new Vector3(...normal), new Vector3(...right)];
  // The plane's x is the face's right and its y the face's up, so the picture is upright and not mirrored.
  mesh.applyMatrix4(new Matrix4().makeBasis(r, new Vector3().crossVectors(n, r), n).setPosition(new Vector3(...centre).addScaledVector(n, LIFT)));
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  return {
    mesh,
    show(picture) {
      mesh.visible = picture !== undefined;
      if (picture === undefined) return;
      ctx.fillStyle = UNLIT;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      picture.draw(ctx, { x: 0, y: 0, width: canvas.width, height: canvas.height });
      texture.needsUpdate = true;
    },
  };
}
