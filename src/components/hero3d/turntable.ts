import { MathUtils } from "three";
import type { DisplayMode, StoryFrame } from "./story";

const degrees = Math.PI / 180;
const { clamp, damp, lerp } = MathUtils;
const pitchMin = -10 * degrees;
const pitchMax = 14 * degrees;
const overshootLimit = 12 * degrees;
const resistance = 4.5;
const rawLimit = overshootLimit / (1 - overshootLimit * resistance);

function rubberBand(value: number, min: number, max: number) {
  const boundary = clamp(value, min, max);
  const excess = value - boundary;
  return boundary + excess / (1 + Math.abs(excess) * resistance);
}

function unband(value: number, min: number, max: number) {
  const boundary = clamp(value, min, max);
  const excess = clamp(value - boundary, -overshootLimit, overshootLimit);
  return boundary + excess / (1 - Math.abs(excess) * resistance);
}

function release(value: number, travel: number, min: number, max: number, dt: number) {
  const boundary = clamp(value, min, max);
  if (Math.abs(value - boundary) < 0.0001) return clamp(value + travel, min, max);
  return damp(value, boundary, 7.5, dt);
}

export function attachTurntable(
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  invalidate: () => void,
  pick: (x: number, y: number) => void,
) {
  const orbit = { yaw: 0, pitch: 0, x: 0, y: 0 };
  const parallax = { x: 0, y: 0 };
  let pointer: { id: number; x: number; y: number; time: number; dragging: boolean; yaw: number; pitch: number } | undefined;
  let yawVelocity = 0;
  let pitchVelocity = 0;
  let releasedAt = -Infinity;
  let yawLimit = 40 * degrees;
  let reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let resetting = false;

  canvas.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || pointer) return;
    resetting = false;
    pointer = {
      id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, dragging: false,
      yaw: unband(orbit.yaw, -yawLimit, yawLimit), pitch: unband(orbit.pitch, pitchMin, pitchMax),
    };
    yawVelocity = pitchVelocity = 0;
    if (event.pointerType !== "touch") canvas.setPointerCapture(event.pointerId);
  }, { signal });

  canvas.addEventListener("pointermove", (event) => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    const touch = event.pointerType === "touch";
    if (!pointer.dragging) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < (touch ? 7 : 3)) return;
      if (touch && Math.abs(dx) < Math.abs(dy) * 1.2) {
        pointer = undefined;
        return;
      }
      pointer.dragging = true;
      canvas.setPointerCapture(event.pointerId);
      canvas.dataset.dragging = "";
      parallax.x = parallax.y = 0;
    }

    const extra = reduced ? 0 : rawLimit;
    pointer.yaw = clamp(pointer.yaw - dx * (touch ? .007 : .0055), -yawLimit - extra, yawLimit + extra);
    pointer.pitch = clamp(pointer.pitch + dy * .0045, pitchMin - extra, pitchMax + extra);
    const yaw = rubberBand(pointer.yaw, -yawLimit, yawLimit);
    const pitch = rubberBand(pointer.pitch, pitchMin, pitchMax);
    const elapsed = Math.max(.012, (event.timeStamp - pointer.time) / 1000);
    yawVelocity = lerp(yawVelocity, clamp((yaw - orbit.yaw) / elapsed, -2.2, 2.2), .35);
    pitchVelocity = lerp(pitchVelocity, clamp((pitch - orbit.pitch) / elapsed, -2.2, 2.2), .35);
    orbit.yaw = yaw;
    orbit.pitch = pitch;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.time = event.timeStamp;
    invalidate();
  }, { signal });

  function finish(event: PointerEvent) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const drag = pointer.dragging;
    if (event.type !== "pointerup" || event.timeStamp - pointer.time > 80) yawVelocity = pitchVelocity = 0;
    pointer = undefined;
    delete canvas.dataset.dragging;
    if (drag) releasedAt = performance.now();
    else if (event.type === "pointerup") pick(event.clientX, event.clientY);
    invalidate();
  }
  canvas.addEventListener("pointerup", finish, { signal });
  canvas.addEventListener("pointercancel", finish, { signal });
  canvas.addEventListener("lostpointercapture", finish, { signal });

  window.addEventListener("pointermove", (event) => {
    if (reduced || resetting || pointer || event.pointerType !== "mouse") return;
    parallax.x = event.clientX / Math.max(1, host.clientWidth) * 2 - 1;
    parallax.y = event.clientY / Math.max(1, host.clientHeight) * 2 - 1;
    invalidate();
  }, { signal, passive: true });

  document.documentElement.addEventListener("pointerleave", () => {
    if (!parallax.x && !parallax.y) return;
    parallax.x = parallax.y = 0;
    invalidate();
  }, { signal });

  return {
    orbit,
    step({ now, dt, delta, reduced: still }: StoryFrame, mode: DisplayMode) {
      reduced = still;
      yawLimit = (mode === "3MF" ? 25 : 40) * degrees;
      if (reduced) {
        orbit.x = orbit.y = yawVelocity = pitchVelocity = 0;
        orbit.yaw = resetting ? 0 : clamp(orbit.yaw, -yawLimit, yawLimit);
        orbit.pitch = resetting ? 0 : clamp(orbit.pitch, pitchMin, pitchMax);
        resetting = false;
        return;
      }
      if (resetting) {
        orbit.yaw = damp(orbit.yaw, 0, 8, dt);
        orbit.pitch = damp(orbit.pitch, 0, 8, dt);
        orbit.x = damp(orbit.x, 0, 8, dt);
        orbit.y = damp(orbit.y, 0, 8, dt);
        if (Math.max(Math.abs(orbit.yaw), Math.abs(orbit.pitch), Math.abs(orbit.x), Math.abs(orbit.y)) < .0001) {
          orbit.yaw = orbit.pitch = orbit.x = orbit.y = 0;
          resetting = false;
        }
        return;
      }

      orbit.x = damp(orbit.x, parallax.x, 3, dt);
      orbit.y = damp(orbit.y, parallax.y, 3, dt);
      if (pointer) {
        orbit.yaw = clamp(orbit.yaw, -yawLimit - overshootLimit, yawLimit + overshootLimit);
        return;
      }

      const decay = Math.exp(-4 * dt);
      const travel = (1 - decay) / 4;
      const yawInBounds = Math.abs(orbit.yaw) <= yawLimit;
      const pitchInBounds = orbit.pitch >= pitchMin && orbit.pitch <= pitchMax;
      orbit.yaw = release(orbit.yaw, yawVelocity * travel, -yawLimit, yawLimit, dt);
      orbit.pitch = release(orbit.pitch, pitchVelocity * travel, pitchMin, pitchMax, dt);
      yawVelocity = yawInBounds ? yawVelocity * decay : 0;
      pitchVelocity = pitchInBounds ? pitchVelocity * decay : 0;
      if (now - releasedAt > 300 && Math.abs(delta) > .002) {
        const speed = Math.abs(delta) / dt;
        if (yawInBounds) orbit.yaw *= Math.exp(-Math.min(5, 2.6 + speed) * dt);
        if (pitchInBounds) orbit.pitch *= Math.exp(-Math.min(5, 3.4 + speed) * dt);
      }
    },
    reset() {
      parallax.x = parallax.y = yawVelocity = pitchVelocity = 0;
      resetting = !reduced;
      if (reduced) orbit.yaw = orbit.pitch = orbit.x = orbit.y = 0;
      invalidate();
    },
  };
}
