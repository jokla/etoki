/** The shadows Parts throw on one another, in the key light. (The one on the floor is in floor.ts.) */
import { MeshDepthMaterial, type Mesh } from 'three';

/**
 * Let a piece throw a shadow. The function it returns sets how strong that is, 0..1, so that a Part's
 * shadow fades with it: some of its points then let the light through, in an even pattern that the blur of the shadow hides.
 */
export function throwShadow(piece: Mesh): (strength: number) => void {
  const strength = { value: 1 };
  const depth = new MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => {
    shader.uniforms['strength'] = strength;
    shader.fragmentShader = `uniform float strength;\n${shader.fragmentShader.replace(
      'void main() {',
      `void main() {
        ivec2 at = ivec2(gl_FragCoord.xy) & 1;
        ivec2 around = (ivec2(gl_FragCoord.xy) >> 1) & 1;
        float turn = float(4 * (at.x ^ at.y) * 2 + 4 * at.y + 2 * (around.x ^ around.y) + around.y) + 0.5;
        if (turn > strength * 16.0) discard;`,
    )}`;
  };
  depth.customProgramCacheKey = () => 'etoki-shadow';
  piece.customDepthMaterial = depth;
  piece.receiveShadow = true;
  return (value) => {
    strength.value = value;
    piece.castShadow = value > 0;
  };
}
