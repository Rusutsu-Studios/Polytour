// Runs inside Chromium for tools/pawns/build.ts: photographs the pieces in a small
// studio, and the lacquer and the metals in the light of the board.

import * as THREE from "three";

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;

/** A big soft light above left, a strip on the right, a warm floor. */
function studio() {
  const scene = new THREE.Scene();
  const panel = (width, height, at, color, power) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(power),
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(50, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: `
          varying vec3 at;
          void main() {
            at = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: `
          varying vec3 at;
          void main() {
            vec3 ground = vec3(0.24, 0.21, 0.25);
            vec3 middle = vec3(0.50, 0.52, 0.60);
            vec3 sky = vec3(0.42, 0.46, 0.56);
            gl_FragColor = vec4(
              at.y < 0.0
                ? mix(middle, ground, min(1.0, -at.y * 2.2))
                : mix(middle, sky, at.y),
              1.0
            );
          }`,
      }),
    ),
  );
  panel(16, 11, [-13, 17, 12], "#fff6e6", 7.5);
  panel(5, 22, [21, 7, 6], "#e9f1ff", 4.2);
  panel(20, 4, [0, 5, -23], "#ffffff", 2.4);
  panel(5, 9, [4, 24, -9], "#ffffff", 2.2);
  return new THREE.PMREMGenerator(renderer).fromScene(scene, 0.012).texture;
}
const surroundings = studio();

const lacquer = (color) =>
  new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    color,
    roughness: 0.42,
    clearcoat: 0.8,
    clearcoatRoughness: 0.12,
  });
const metal = ({ color, glow, strength }) =>
  new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    color,
    roughness: 0.3,
    metalness: 1,
    emissive: glow,
    emissiveIntensity: strength,
  });

const pieces = new Map();
window.addPiece = (name, meshes) => pieces.set(name, meshes);

function figure(name, paints, trims) {
  const group = new THREE.Group();
  for (const { slot, position, normal, light, index } of pieces.get(name)) {
    const geometry = new THREE.BufferGeometry();
    const attribute = (values, size) =>
      new THREE.Float32BufferAttribute(values, size);
    geometry.setAttribute("position", attribute(position, 3));
    geometry.setAttribute("normal", attribute(normal, 3));
    geometry.setAttribute(
      "color",
      attribute(
        light.flatMap((value) => [value, value, value]),
        3,
      ),
    );
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(
      geometry,
      slot === "gold" ? metal(trims) : lacquer(paints[slot]),
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** One piece on nothing, seen from slightly above; `yaw` turns it. */
function photograph({ name, paints, trims, yaw = 0, size, span }) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.setPixelRatio(1);
  renderer.setSize(size, size);
  renderer.setClearColor("#000000", 0);
  const scene = new THREE.Scene();
  scene.environment = surroundings;
  const piece = figure(name, paints, trims);
  piece.rotation.y = THREE.MathUtils.degToRad(yaw);
  scene.add(piece);
  const sun = new THREE.DirectionalLight("#fff3dc", 1.7);
  sun.position.set(-120, 210, 130);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.radius = 7;
  sun.shadow.blurSamples = 20;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.6;
  const reach = span * 0.75;
  Object.assign(sun.shadow.camera, {
    left: -reach,
    right: reach,
    top: reach,
    bottom: -reach,
    near: 1,
    far: 700,
  });
  scene.add(sun);
  const half = span / 2;
  const camera = new THREE.OrthographicCamera(
    -half,
    half,
    half,
    -half,
    1,
    2000,
  );
  const target = new THREE.Vector3(0, 39.5, 0);
  camera.position.set(0, 0.36, 1).setLength(600).add(target);
  camera.lookAt(target);
  renderer.render(scene, camera);
  piece.traverse((mesh) => {
    mesh.geometry?.dispose();
    mesh.material?.dispose();
  });
  sun.dispose();
  return renderer.domElement;
}

/** Cut close to the piece, on a square that stands on the foot of its base. */
window.portrait = (options, side) => {
  const picture = photograph(options);
  const { width, height } = picture;
  const copy = document.createElement("canvas");
  copy.width = width;
  copy.height = height;
  const pen = copy.getContext("2d", { willReadFrequently: true });
  pen.drawImage(picture, 0, 0);
  const { data } = pen.getImageData(0, 0, width, height);
  let [left, right, top, bottom] = [width, 0, height, 0];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > 20) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
  // Every piece keeps its size next to the others, unless it needs more room.
  const cut = Math.max(right - left, bottom - top, height * 0.72) + 6;
  const out = document.createElement("canvas");
  out.width = side;
  out.height = side;
  const brush = out.getContext("2d");
  brush.imageSmoothingQuality = "high";
  brush.drawImage(
    copy,
    (left + right) / 2 - cut / 2,
    bottom + 3 - cut,
    cut,
    cut,
    0,
    0,
    side,
    side,
  );
  return out.toDataURL("image/webp", 0.9);
};

window.look = (options) => photograph(options).toDataURL("image/png");

/**
 * What a surface sends to the board's camera at every angle, side by side: the
 * light of the paint alone, the shine over it, then the metals.
 */
window.reflections = ({ view, ambient, sun, strength, metals, ...stored }) => {
  const { side, round, brightest, curve } = stored;
  // A flat square whose every point faces like the same point of a ball.
  const facing = new THREE.PlaneGeometry(2 / round, 2 / round, 160, 160);
  const position = facing.getAttribute("position");
  const normal = facing.getAttribute("normal");
  for (let point = 0; point < position.count; point++) {
    const [x, y] = [position.getX(point), position.getY(point)];
    const far = Math.max(1, Math.hypot(x, y));
    const [nx, ny] = [x / far, y / far];
    normal.setXYZ(point, nx, ny, Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)));
  }
  facing.setAttribute(
    "color",
    new THREE.Float32BufferAttribute(new Array(position.count * 3).fill(1), 3),
  );
  const camera = new THREE.OrthographicCamera(
    -1 / round,
    1 / round,
    1 / round,
    -1 / round,
    0.1,
    100,
  );
  camera.position.set(...view);
  camera.lookAt(0, 0, 0);
  const target = new THREE.WebGLRenderTarget(side, side, {
    type: THREE.FloatType,
    samples: 0,
  });
  const lightOf = (material) => {
    const scene = new THREE.Scene();
    material.envMap = surroundings;
    material.envMapIntensity = strength;
    const mesh = new THREE.Mesh(facing, material);
    mesh.quaternion.copy(camera.quaternion);
    const day = new THREE.DirectionalLight(sun.color, sun.intensity);
    day.position.set(...sun.position);
    scene.add(
      mesh,
      day,
      new THREE.AmbientLight(ambient.color, ambient.intensity),
    );
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    const pixels = new Float32Array(side * side * 4);
    renderer.readRenderTargetPixels(target, 0, 0, side, side, pixels);
    renderer.setRenderTarget(null);
    return pixels;
  };
  const white = lightOf(lacquer("#ffffff"));
  const shine = lightOf(lacquer("#000000"));
  const tiles = [
    white.map((value, at) => value - shine[at]),
    shine,
    ...metals.map((of) => lightOf(metal(of))),
  ];
  const out = document.createElement("canvas");
  out.width = side * tiles.length;
  out.height = side;
  const pen = out.getContext("2d");
  for (const [at, tile] of tiles.entries()) {
    const picture = pen.createImageData(side, side);
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++)
        for (let channel = 0; channel < 4; channel++) {
          // Pixels are read from the bottom up.
          const value = tile[((side - 1 - y) * side + x) * 4 + channel];
          picture.data[(y * side + x) * 4 + channel] =
            channel === 3
              ? 255
              : Math.round(
                  255 *
                    Math.min(1, Math.max(0, value) / brightest) ** (1 / curve),
                );
        }
    pen.putImageData(picture, at * side, 0);
  }
  return out.toDataURL("image/png");
};
