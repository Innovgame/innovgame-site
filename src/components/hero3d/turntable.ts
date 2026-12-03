export function attachTurntable(host: HTMLElement, canvas: HTMLCanvasElement, signal: AbortSignal, redraw: () => void) {
  const orbit = { yaw: 0, pitch: 0, x: 0, y: 0 };
  let pointer: { id: number; x: number; y: number; dragging: boolean } | undefined;

  canvas.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || pointer) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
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
      orbit.x = orbit.y = 0;
    }

    orbit.yaw -= dx * (touch ? 0.008 : 0.0065);
    orbit.pitch = Math.min(0.59, Math.max(-0.47, orbit.pitch - dy * 0.005));
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    redraw();
  }, { signal });

  function finish(event: PointerEvent) {
    if (!pointer || pointer.id !== event.pointerId) return;
    pointer = undefined;
    delete canvas.dataset.dragging;
  }
  canvas.addEventListener("pointerup", finish, { signal });
  canvas.addEventListener("pointercancel", finish, { signal });
  canvas.addEventListener("lostpointercapture", finish, { signal });

  window.addEventListener("pointermove", (event) => {
    if (pointer || event.pointerType !== "mouse") return;
    orbit.x = event.clientX / Math.max(1, host.clientWidth) * 2 - 1;
    orbit.y = event.clientY / Math.max(1, host.clientHeight) * 2 - 1;
  }, { signal, passive: true });

  document.documentElement.addEventListener("pointerleave", () => {
    orbit.x = orbit.y = 0;
  }, { signal });

  return {
    orbit,
    reset() {
      orbit.yaw = orbit.pitch = orbit.x = orbit.y = 0;
      redraw();
    },
  };
}
