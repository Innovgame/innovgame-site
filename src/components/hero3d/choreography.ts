import * as THREE from "three";
import { chapterIndex, chapters, modeLabels } from "./story";
import type { SceneInput } from "./story";

const path = new THREE.CatmullRomCurve3([
  new THREE.Vector3(5.86, 4.24, 7.50),
  new THREE.Vector3(4.89, 3.26, 8.45),
  new THREE.Vector3(2.78, 2.12, 8.67),
  new THREE.Vector3(-0.56, 1.57, 8.61),
  new THREE.Vector3(-3.54, 0.61, 8.35),
  new THREE.Vector3(-6.80, 2.69, 6.40),
  new THREE.Vector3(-7.06, 4.75, 6.85),
  new THREE.Vector3(-5.11, 8.65, 7.70),
  new THREE.Vector3(-2.68, 12.59, 9.11),
]);

const lookPath = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(0.02, 0.09, -0.04),
  new THREE.Vector3(0.04, 0.13, 0.03),
  new THREE.Vector3(-0.05, -0.11, 0.32),
  new THREE.Vector3(-0.20, -0.23, 0.24),
  new THREE.Vector3(-0.12, 0.10, 0.04),
  new THREE.Vector3(0.04, -0.02, 0.08),
  new THREE.Vector3(0.02, -0.08, 0.07),
  new THREE.Vector3(0, -0.13, 0),
]);

// Off-axis projection keeps the sculpture opposite the copy through the orbit.
const framing = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0.177, 0.024, -0.150),
  new THREE.Vector3(0.183, 0.006, -0.154),
  new THREE.Vector3(0.189, -0.025, -0.165),
  new THREE.Vector3(0.191, -0.033, -0.169),
  new THREE.Vector3(0.023, -0.044, -0.176),
  new THREE.Vector3(-0.171, -0.039, -0.174),
  new THREE.Vector3(-0.162, -0.070, -0.178),
  new THREE.Vector3(-0.025, -0.158, -0.202),
  new THREE.Vector3(0, -0.189, -0.229),
]);

const look = new THREE.Vector3();
const screen = new THREE.Vector3();
const spherical = new THREE.Spherical();

type Orbit = { yaw: number; pitch: number; x: number; y: number };

export function placeCamera(
  camera: THREE.PerspectiveCamera, progress: number, width: number, height: number, orbit: Orbit, drawer: number,
) {
  const aspect = width / height;
  const compact = THREE.MathUtils.smoothstep(width, 660, 990);
  path.getPoint(progress, camera.position);
  lookPath.getPoint(progress, look);
  framing.getPoint(progress, screen);

  spherical.setFromVector3(camera.position.sub(look));
  spherical.theta += orbit.yaw + orbit.x * 0.042;
  spherical.phi = THREE.MathUtils.clamp(spherical.phi + orbit.pitch + orbit.y * 0.027, 0.28, 2.06);
  spherical.radius *= Math.max(1, 0.94 / aspect) * (1 + drawer * 0.12 * (1 - compact));
  camera.position.setFromSpherical(spherical).add(look);
  camera.lookAt(look);

  const x = screen.x * compact;
  const y = THREE.MathUtils.lerp(screen.z, screen.y, compact) - drawer * 0.038 * (1 - compact);
  camera.setViewOffset(width, height, -x * width, -y * height, width, height);

  return { x: 0.5 + x, y: 0.5 - y };
}

export function storyLook(input: SceneInput, progress: number, reduced: boolean) {
  const chapter = chapterIndex(progress);
  const project = input.project ?? (input.mode === "AUTO" ? input.preview : null);
  const mode = project ? project === "f3mf" ? "3MF" : "MQLT" : input.mode;
  const scrub = reduced ? chapters[chapter].pose : progress;
  const camera = input.project ? input.project === "f3mf" ? chapters[1].pose : chapters[2].pose : scrub;
  if (mode !== "AUTO") {
    return { camera, scan: Number(mode === "3MF"), quilt: Number(mode === "MQLT"), wire: Number(mode === "WIRE"), label: modeLabels[mode] };
  }

  const ramp = THREE.MathUtils.smoothstep;
  const scan = (0.26 + 0.74 * ramp(scrub, 0.12, 0.32)) * (1 - ramp(scrub, 0.45, 0.57));
  const quilt = ramp(scrub, 0.43, 0.63) * (1 - ramp(scrub, 0.73, 0.895));
  const wire = ramp(scrub, 0.76, 0.963);
  const label = chapter === 0 ? "TOPOLOGY CORE" : modeLabels[chapter === 1 ? "3MF" : chapter === 2 ? "MQLT" : "WIRE"];
  return { camera, scan, quilt, wire, label };
}
