import * as THREE from "three";
import { chapters, modeLabels, smoothRange } from "./story";
import type { ChapterIndex, SceneInput, StoryFrame } from "./story";
import type { StageBox } from "./stageLayout";

type CameraPose = { radius: number; elevation: number; yaw: number; fov: number };
type Orbit = { yaw: number; pitch: number; x: number; y: number };

const intro = { radius: 10.4, elevation: 22, yaw: 18, fov: 36 };
const wire = { radius: 15.5, elevation: 58, yaw: -24, fov: 50 };
const cameraPath = [
  { at: 0, ...intro },
  { at: .18, ...intro },
  { at: .32, radius: 5.2, elevation: -4, yaw: -12, fov: 27 },
  { at: .45, radius: 5.2, elevation: 6, yaw: -23, fov: 27 },
  { at: .553, radius: 4.4, elevation: 11, yaw: -36, fov: 42 },
  { at: .59, radius: 6.2, elevation: 14, yaw: -45, fov: 44 },
  { at: .73, radius: 6.2, elevation: 14, yaw: -52, fov: 44 },
  { at: .87, ...wire },
  { at: 1, ...wire },
];

const lerp = THREE.MathUtils.lerp;
const radians = THREE.MathUtils.degToRad;
const origin = new THREE.Vector3();

function blendPose(from: CameraPose, to: CameraPose, mix: number): CameraPose {
  return {
    radius: lerp(from.radius, to.radius, mix),
    elevation: lerp(from.elevation, to.elevation, mix),
    yaw: lerp(from.yaw, to.yaw, mix),
    fov: lerp(from.fov, to.fov, mix),
  };
}

function samplePose(progress: number) {
  const next = cameraPath.findIndex(({ at }) => progress <= at);
  if (next <= 0) return cameraPath[0];
  const from = cameraPath[next - 1];
  const to = cameraPath[next];
  return blendPose(from, to, smoothRange(progress, from.at, to.at));
}

export function placeCamera(
  camera: THREE.PerspectiveCamera,
  pose: CameraPose,
  width: number,
  height: number,
  slot: StageBox,
  orbit: Orbit,
  opening: number,
) {
  const portrait = Math.min(1.45, Math.max(1, .95 * height / width));
  const restRadius = pose.radius * portrait;
  const radius = restRadius * lerp(1.22, 1, opening);
  const restFov = Math.min(58, pose.fov + 24 * (portrait - 1));
  camera.fov = Math.min(58, restFov + 6 * (1 - opening));
  const yaw = radians(pose.yaw - 8 * (1 - opening)) + orbit.yaw + orbit.x * .032;
  const elevation = radians(pose.elevation + 4 * (1 - opening)) + orbit.pitch - orbit.y * .021;
  const horizontal = radius * Math.cos(elevation);
  camera.position.set(horizontal * Math.sin(yaw), radius * Math.sin(elevation), horizontal * Math.cos(yaw));
  camera.lookAt(origin);

  const x = (slot.left + slot.right) / 2;
  const y = (slot.top + slot.bottom) / 2;
  camera.setViewOffset(width, height, width / 2 - x, height / 2 - y, width, height);
  camera.updateMatrixWorld();

  // The projection of a sphere subtends asin(bound / radius). Keep that
  // entire circle inside both axes of the DOM slot at every camera angle.
  const available = Math.max(0, Math.min(slot.right - slot.left, slot.bottom - slot.top) / 2);
  const focalLength = height / (2 * Math.tan(radians(restFov / 2)));
  const maxModelRadius = restRadius * available / Math.hypot(focalLength, available);
  return { x: x / width, y: 1 - y / height, radius, maxModelRadius };
}

export function storyLook(input: SceneInput, frame: StoryFrame, drawerChapter: ChapterIndex, drawerMix: number) {
  const scrub = frame.reduced ? chapters[frame.chapter].center : frame.progress;
  const jump = frame.jump;
  const mix = jump ? smoothRange(jump.mix, 0, 1) : 0;
  let pose = jump
    ? blendPose(samplePose(chapters[jump.from].center), samplePose(chapters[jump.to].center), mix)
    : samplePose(scrub);
  if (drawerMix > 0) pose = blendPose(pose, samplePose(chapters[drawerChapter].center), drawerMix);

  const previewChapter = input.preview === "f3mf" ? 1 : input.preview === "mqlt" ? 2 : -1;
  const project = input.project ?? (input.mode === "AUTO" && !jump && previewChapter === frame.chapter ? input.preview : null);
  const mode = project ? project === "f3mf" ? "3MF" : "MQLT" : input.mode;
  if (mode !== "AUTO") {
    return {
      pose, scan: Number(mode === "3MF"), quilt: Number(mode === "MQLT"), wire: Number(mode === "WIRE"),
      room: mode === "3MF" ? 1 : mode === "MQLT" ? 2 : 3, label: modeLabels[mode],
    };
  }

  const scan = (p: number) => (.22 + .78 * smoothRange(p, .15, .32)) * (1 - smoothRange(p, .45, .56));
  const quilt = (p: number) => smoothRange(p, .49, .59) * (1 - smoothRange(p, .73, .86));
  const wireAmount = (p: number) => smoothRange(p, .74, .87);
  const sample = (channel: (p: number) => number) => jump
    ? lerp(channel(chapters[jump.from].center), channel(chapters[jump.to].center), mix)
    : channel(scrub);
  const label = frame.chapter === 0 ? "TOPOLOGY CORE" : modeLabels[chapters[frame.chapter].label];
  return { pose, scan: sample(scan), quilt: sample(quilt), wire: sample(wireAmount), room: frame.chapter, label };
}
