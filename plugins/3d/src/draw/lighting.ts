/** How an Assembly is lit. */
import { DirectionalLight, NeutralToneMapping, PMREMGenerator, type Scene, type WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/** Bright light keeps its colour instead of turning white, so products look the colour they are. The background is not affected. */
export function toneMap(renderer: WebGLRenderer): void {
  renderer.toneMapping = NeutralToneMapping;
}

/** A bright room that surfaces mirror, and a light from the upper right that sets the sides of a Part apart. */
export function light(renderer: WebGLRenderer, scene: Scene): void {
  const generator = new PMREMGenerator(renderer);
  scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  generator.dispose();
  const key = new DirectionalLight('#ffffff', 1.4);
  key.position.set(1, 2, 1.5);
  scene.add(key);
}
