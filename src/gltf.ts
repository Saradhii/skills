import { REVISION } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

// The character and background are Draco-compressed (the character is 3.7 MB instead of 28 MB).
// The decoder is loaded from the CDN copy of the same three.js release that is installed.
const DRACO_DECODER = `https://unpkg.com/three@0.${REVISION}.0/examples/jsm/libs/draco/gltf/`;

export function createGltfLoader(): GLTFLoader {
  return new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(DRACO_DECODER));
}
