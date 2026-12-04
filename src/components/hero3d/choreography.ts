import * as THREE from "three";
import type { ProjectCameraPreset as CameraPose } from "../../data/site";
import { chapterMode, chapters } from "./story";
import type { ChapterIndex, SceneInput, StoryFrame } from "./story";
import type { StageBox } from "./stageLayout";

type Orbit = { yaw: number; pitch: number; x: number; y: number };

const cameraPath: CameraPose[] = chapters.map((chapter) => {
  if (chapter.kind === "project") return chapter.project.scene.camera;
  return chapter.kind === "hero"
    ? { radius: 10.4, elevation: 22, yaw: 18, fov: 36 }
    : { radius: 15.5, elevation: 58, yaw: -24, fov: 50 };
});
const chapterModes = chapters.map(chapterMode);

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

function samplePose(frame: StoryFrame): CameraPose {
  const progress = frame.coordinate;
  const index = Math.floor(progress);
  const next = Math.min(index + 1, cameraPath.length - 1);
  let pose: CameraPose;
  const weights = frame.jumpWeights;
  if (!weights) {
    pose = blendPose(cameraPath[index], cameraPath[next], progress - index);
  } else {
    pose = { radius: 0, elevation: 0, yaw: 0, fov: 0 };
    cameraPath.forEach((camera, chapter) => {
      const weight = weights[chapter];
      pose.radius += camera.radius * weight;
      pose.elevation += camera.elevation * weight;
      pose.yaw += camera.yaw * weight;
      pose.fov += camera.fov * weight;
    });
  }
  if (!frame.reduced) pose.yaw += lerp(-6, 6, frame.hold);
  return pose;
}

export function placeCamera(
  camera: THREE.PerspectiveCamera,
  pose: CameraPose,
  width: number,
  height: number,
  slot: StageBox,
  orbit: Orbit,
  opening: number,
  push: number,
) {
  const portrait = Math.min(1.45, Math.max(1, .95 * height / width));
  const restRadius = pose.radius * portrait;
  const radius = restRadius * lerp(1.22, 1, opening) * push;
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
  return { x: x / width, y: 1 - y / height, maxModelRadius };
}

export function storyLook(input: SceneInput, frame: StoryFrame, drawerChapter: ChapterIndex, drawerMix: number) {
  let pose = samplePose(frame);
  if (drawerMix > 0) pose = blendPose(pose, cameraPath[drawerChapter], drawerMix);
  const mode = input.project ? chapterModes[drawerChapter] : input.mode;
  if (mode !== "AUTO") {
    return {
      pose, scan: Number(mode === "3MF"), quilt: Number(mode === "MQLT"), wire: Number(mode === "WIRE"),
    };
  }

  const look = { pose, scan: 0, quilt: 0, wire: 0 };
  chapterModes.forEach((chapter, index) => {
    const weight = frame.jumpWeights?.[index] ?? Math.max(0, 1 - Math.abs(frame.coordinate - index));
    if (chapter === "3MF") look.scan += weight;
    if (chapter === "MQLT") look.quilt += weight;
    if (chapter === "WIRE") look.wire += weight;
  });
  return look;
}
