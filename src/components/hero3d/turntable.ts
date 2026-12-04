import { chapterMode, chapters } from "./story";
import type { StoryFrame } from "./story";

const degrees = Math.PI / 180;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function attachTurntable(
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  invalidate: () => void,
  pick: (x: number, y: number) => void,
) {
  const orbit = { yaw: 0, pitch: 0, x: 0, y: 0 };
  const parallax = { x: 0, y: 0 };
  let pointer: { id: number; x: number; y: number; time: number; dragging: boolean } | undefined;
  let yawVelocity = 0;
  let pitchVelocity = 0;
  let releasedAt = -Infinity;
  let yawLimit = 40 * degrees;

  canvas.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || pointer) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, dragging: false };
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

    const yaw = clamp(orbit.yaw - dx * (touch ? .007 : .0055), -yawLimit, yawLimit);
    const pitch = clamp(orbit.pitch + dy * .0045, -10 * degrees, 14 * degrees);
    const elapsed = Math.max(.012, (event.timeStamp - pointer.time) / 1000);
    yawVelocity = clamp((yaw - orbit.yaw) / elapsed, -1.7, 1.7);
    pitchVelocity = clamp((pitch - orbit.pitch) / elapsed, -.8, .8);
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
    if (pointer || event.pointerType !== "mouse") return;
    parallax.x = event.clientX / Math.max(1, host.clientWidth) * 2 - 1;
    parallax.y = event.clientY / Math.max(1, host.clientHeight) * 2 - 1;
    invalidate();
  }, { signal, passive: true });

  document.documentElement.addEventListener("pointerleave", () => {
    parallax.x = parallax.y = 0;
    invalidate();
  }, { signal });

  return {
    orbit,
    step({ now, dt, delta, chapter, reduced }: StoryFrame) {
      yawLimit = (chapterMode(chapters[chapter]) === "3MF" ? 25 : 40) * degrees;
      if (reduced) {
        orbit.x = orbit.y = yawVelocity = pitchVelocity = 0;
      } else {
        const pointerDamping = 1 - Math.exp(-3 * dt);
        orbit.x += (parallax.x - orbit.x) * pointerDamping;
        orbit.y += (parallax.y - orbit.y) * pointerDamping;
        if (!pointer) {
          const decay = Math.exp(-4 * dt);
          const travel = (1 - decay) / 4;
          orbit.yaw += yawVelocity * travel;
          orbit.pitch += pitchVelocity * travel;
          yawVelocity *= decay;
          pitchVelocity *= decay;

          if (now - releasedAt > 300 && Math.abs(delta) > .002) {
            const speed = Math.abs(delta) / dt;
            orbit.yaw *= Math.exp(-Math.min(5, 2.6 + speed) * dt);
            orbit.pitch *= Math.exp(-Math.min(5, 3.4 + speed) * dt);
          }
        }
      }
      orbit.yaw = clamp(orbit.yaw, -yawLimit, yawLimit);
      orbit.pitch = clamp(orbit.pitch, -10 * degrees, 14 * degrees);
    },
    reset() {
      orbit.yaw = orbit.pitch = orbit.x = orbit.y = 0;
      parallax.x = parallax.y = yawVelocity = pitchVelocity = 0;
      invalidate();
    },
  };
}
