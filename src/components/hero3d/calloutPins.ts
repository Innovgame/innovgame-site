import * as THREE from "three";
import type { ProjectSceneMode } from "../../data/site";
import type { StageBox } from "./stageLayout";

const knee = 28 / Math.sqrt(2);
const gap = 7;

export function attachCallout(
  pin: HTMLElement, occluders: THREE.Mesh[], signalSurface: THREE.Mesh, signal: AbortSignal, invalidate: () => void,
) {
  const anchor = pin.querySelector<HTMLElement>(".callout-anchor")!;
  const label = pin.querySelector<HTMLElement>(".callout-label")!;
  const line = pin.querySelector<SVGPathElement>(".callout-line path")!;
  const pixel = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const direction = new THREE.Vector3();
  let currentLabel: string | undefined;
  let face = 1;
  let frame = 0;
  let labelWidth: number | undefined;
  let compactWidth: number | undefined;

  document.fonts.addEventListener("loadingdone", () => {
    labelWidth = compactWidth = undefined;
    invalidate();
  }, { signal });

  return {
    hide() {
      pin.removeAttribute("data-visible");
      frame = 0;
    },
    place(
      mode: ProjectSceneMode, text: string, point: THREE.Vector3, camera: THREE.Camera, slot: StageBox,
      width: number, height: number, reduced: boolean,
    ) {
      if (currentLabel !== text) {
        currentLabel = text;
        label.textContent = text;
        labelWidth = compactWidth = undefined;
        frame = 0;
      }

      pixel.copy(point).project(camera);
      const x = (.5 + .5 * pixel.x) * width;
      const y = (.5 - .5 * pixel.y) * height;
      const inside = pixel.z > -1 && pixel.z < 1 && x >= slot.left && x <= slot.right && y >= slot.top && y <= slot.bottom;
      pin.toggleAttribute("data-visible", inside);
      if (!inside) return;

      if (frame++ % 4 === 0 || reduced) {
        direction.subVectors(point, camera.position);
        ray.far = Math.max(0, direction.length() - .035);
        ray.set(camera.position, direction.normalize());
        const blocked = ray.intersectObjects(occluders, false)
          .some(({ object }) => object.visible && (mode === "3MF" || object !== signalSurface));
        pin.toggleAttribute("data-occluded", blocked);
      }

      const roomLeft = x - slot.left, roomRight = slot.right - x;
      if (labelWidth === undefined) {
        pin.removeAttribute("data-compact");
        labelWidth = label.offsetWidth;
      }
      const needed = knee + 56 + labelWidth + gap;
      const centerOffset = x - (slot.left + slot.right) / 2;
      if (face > 0 && centerOffset < -12 && roomLeft >= needed) face = -1;
      if (face < 0 && centerOffset > 12 && roomRight >= needed) face = 1;
      const room = face > 0 ? roomRight : roomLeft;
      const compact = width < 768 || height < 560 || room < needed;
      pin.toggleAttribute("data-compact", compact);
      anchor.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;

      if (compact) {
        compactWidth ??= label.offsetWidth;
        const center = (slot.left + slot.right - compactWidth) / 2;
        label.style.transform = `translate3d(${center.toFixed(2)}px,${(slot.bottom - 12).toFixed(2)}px,0)`;
        return;
      }

      const horizontal = Math.min(96, room - knee - labelWidth - gap);
      const dy = (y - slot.top >= knee + 8 ? -1 : 1) * knee;
      const dx = face * (knee + horizontal);
      line.setAttribute("d", `M0 0L${face * knee} ${dy}H${dx}`);
      const labelX = x + dx + face * gap - (face < 0 ? labelWidth : 0);
      label.style.transform = `translate3d(${labelX.toFixed(2)}px,${(y + dy - 6.5).toFixed(2)}px,0)`;
    },
  };
}
