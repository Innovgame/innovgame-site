import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { placeCamera, storyLook } from "./choreography";
import { createDust, createSculpture } from "./sculpture";
import { createBackdrop, createFloorShader, createShaderUniforms } from "./shaders";
import { chapterIndex } from "./story";
import type { SceneInput } from "./story";
import { attachTurntable } from "./turntable";

type Callbacks = {
  ready(stats: { revision: string; triangles: number; vertices: number; chunks: number }): void;
  readout(label: string, azimuth: number, elevation: number): void;
  unavailable(): void;
};

export type StageController = {
  update(input: SceneInput): void;
  resetView(): void;
  dispose(): void;
};

function disposeObjects(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

function studioReflection(renderer: THREE.WebGLRenderer) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color("#223043");
  const softboxes = [
    { at: [-3, 6, 5], size: [7.2, 1.35], tint: "#ECF3FF", gain: 5.7 },
    { at: [5, 1, 4], size: [1.16, 6.4], tint: "#C3DDFF", gain: 4.0 },
    { at: [2, 4, -6], size: [5.9, 1.04], tint: "#FFF4DD", gain: 6.25 },
    { at: [-5, 0, -4], size: [1.35, 5.3], tint: "#E4EAF7", gain: 3.0 },
    { at: [4, -2, -2], size: [2.2, 3.5], tint: "#FFAD83", gain: 2.7 },
    { at: [0, -5, 2], size: [7.1, 3.2], tint: "#7288A4", gain: 1.6 },
  ];
  for (const { at, size, tint, gain } of softboxes) {
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(size[0], size[1]),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(gain), toneMapped: false }),
    );
    panel.position.set(at[0], at[1], at[2]);
    panel.lookAt(0, 0, 0);
    studio.add(panel);
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  try {
    return pmrem.fromScene(studio, 0.025, 0.1, 70, { size: 128 });
  } finally {
    pmrem.dispose();
    disposeObjects(studio);
  }
}

export function mountStage(host: HTMLElement, initial: SceneInput, callbacks: Callbacks): StageController | undefined {
  const canvas = document.createElement("canvas");
  const options: WebGLContextAttributes = { alpha: false, antialias: true, powerPreference: "high-performance" };
  const context = canvas.getContext("webgl2", options);
  if (!context) {
    callbacks.unavailable();
    return;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.15, 75);
  const events = new AbortController();
  const { signal } = events;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const coarse = window.matchMedia("(pointer: coarse)");
  let renderer: THREE.WebGLRenderer | undefined;
  let environment: THREE.WebGLRenderTarget | undefined;
  let composer: EffectComposer | undefined;
  const passes: (RenderPass | UnrealBloomPass | OutputPass)[] = [];
  let frame: number | undefined;
  let lastTime = 0;
  let disposed = false;
  let observer: ResizeObserver | undefined;
  let themeObserver: MutationObserver | undefined;

  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    lastTime = 0;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    events.abort();
    observer?.disconnect();
    themeObserver?.disconnect();
    disposeObjects(scene);
    environment?.dispose();
    for (const pass of passes) pass.dispose();
    composer?.dispose();
    renderer?.dispose();
    if (!context?.isContextLost()) renderer?.forceContextLoss();
    canvas.remove();
  }

  try {
    const webgl = new THREE.WebGLRenderer({ canvas, context, ...options });
    renderer = webgl;
    webgl.outputColorSpace = THREE.SRGBColorSpace;
    webgl.toneMapping = THREE.ACESFilmicToneMapping;
    webgl.toneMappingExposure = 1.05;
    host.append(canvas);

    const hdr = !!context.getExtension("EXT_color_buffer_float");
    // Half-float bloom is optional on WebGL2 implementations without color-buffer float.
    if (hdr) {
      environment = studioReflection(webgl);
      scene.environment = environment.texture;
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      composer = new EffectComposer(webgl, target);
      passes.push(
        new RenderPass(scene, camera),
        new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.4, 0.85),
        new OutputPass(),
      );
      for (const pass of passes) composer.addPass(pass);
    }

    const uniforms = createShaderUniforms();
    const darkFog = new THREE.Color("#263549");
    const lightFog = new THREE.Color("#C7D2DE");
    const fog = new THREE.FogExp2(darkFog, 0.018);
    scene.fog = fog;
    const { group, triangles, vertices, chunks, update: updateSculpture } = createSculpture(uniforms);
    const backdrop = createBackdrop(uniforms);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 44).rotateX(-Math.PI / 2), createFloorShader(uniforms));
    floor.position.y = -3.24;
    const dust = createDust(uniforms);
    const key = new THREE.DirectionalLight("#E1EFFF", 3.1);
    const rim = new THREE.DirectionalLight("#FF9B6A", 2.25);
    const fill = new THREE.HemisphereLight("#BEDBFF", "#566073", 0.86);
    rim.position.set(-3.1, 2.8, -5.5);
    scene.add(backdrop, floor, group, dust, key, rim, fill);

    let width = 0;
    let height = 0;
    let pixelRatio = 0;
    let target = { ...initial };
    let progress = initial.progress;
    let progressCamera = storyLook(initial, progress, reduced.matches).camera;
    let time = 0;
    let ready = false;
    let lastReadout = -Infinity;
    let focused = Number(initial.project !== null);
    let theme = Number(document.documentElement.dataset.theme === "light");
    const motion = { yaw: 0, pitch: 0, x: 0, y: 0 };
    const { orbit, reset } = attachTurntable(host, canvas, signal, queue);

    function resize() {
      const nextWidth = Math.max(1, host.clientWidth);
      const nextHeight = Math.max(1, host.clientHeight);
      const nextRatio = Math.min(window.devicePixelRatio || 1, coarse.matches ? 1.5 : 2);
      if (width === nextWidth && height === nextHeight && pixelRatio === nextRatio) return;
      width = nextWidth;
      height = nextHeight;
      uniforms.uPixelRatio.value = pixelRatio = nextRatio;
      backdrop.material.uniforms.uAspect.value = width / height;

      // Set the composer resolution before its pixel ratio to avoid an oversized first allocation.
      webgl.setPixelRatio(pixelRatio);
      webgl.setSize(width, height, false);
      composer?.setSize(width, height);
      composer?.setPixelRatio(pixelRatio);
      queue();
    }

    function queue() {
      if (frame === undefined && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
    }

    function draw(now: number) {
      frame = undefined;
      if (disposed || document.hidden) return;
      try {
        const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.055) : 1 / 60;
        lastTime = now;
        const still = reduced.matches;
        const step = (value: number, goal: number, speed: number) => still || !ready ? goal : THREE.MathUtils.damp(value, goal, speed, dt);
        progress = step(progress, target.progress, 9.6);
        const look = storyLook(target, progress, still);
        progressCamera = step(progressCamera, look.camera, 8.9);
        focused = step(focused, Number(target.project !== null), 7.5);
        theme = step(theme, Number(document.documentElement.dataset.theme === "light"), 8.5);
        uniforms.uLight.value = theme;
        fog.color.copy(darkFog).lerp(lightFog, theme);
        fog.density = THREE.MathUtils.lerp(0.018, 0.016, theme);
        uniforms.uScan.value = step(uniforms.uScan.value, look.scan, 7.4);
        uniforms.uQuilt.value = step(uniforms.uQuilt.value, look.quilt, 6.3);
        uniforms.uWire.value = step(uniforms.uWire.value, look.wire, 7.4);
        time = still ? 0 : time + dt;
        uniforms.uTime.value = time;
        uniforms.uScanY.value = still ? 0.12 : -2.28 + 4.56 * (0.5 - 0.5 * Math.cos(time * 1.17 + 0.88));

        motion.yaw = step(motion.yaw, orbit.yaw, 15);
        motion.pitch = step(motion.pitch, orbit.pitch, 15);
        motion.x = step(motion.x, still ? 0 : orbit.x, 3);
        motion.y = step(motion.y, still ? 0 : orbit.y, 3);
        const framing = placeCamera(camera, progressCamera, width, height, motion, focused);
        backdrop.material.uniforms.uHotspot.value.set(framing.x, framing.y);
        key.position.set(4.8 + motion.x * 1.8, 4.8 - motion.y * 1.3, 4.2);
        key.intensity = THREE.MathUtils.lerp(3.1, 2.05, theme);
        rim.intensity = THREE.MathUtils.lerp(2.25, 0.85, theme);
        fill.intensity = THREE.MathUtils.lerp(0.86, 1.38, theme);
        dust.position.set(-motion.x * 0.18, motion.y * 0.11, 0);
        updateSculpture(time, progressCamera);

        if (composer) composer.render(dt);
        else webgl.render(scene, camera);
        if (!ready) {
          ready = true;
          callbacks.ready({ revision: THREE.REVISION, triangles, vertices, chunks });
        }

        if (now - lastReadout > 81 || still) {
          const azimuth = (Math.round(THREE.MathUtils.radToDeg(Math.atan2(camera.position.x, camera.position.z))) + 360) % 360;
          const elevation = Math.round(THREE.MathUtils.radToDeg(Math.atan2(camera.position.y, Math.hypot(camera.position.x, camera.position.z))));
          callbacks.readout(look.label, azimuth, elevation);
          lastReadout = now;
        }
        if (!still) queue();
      } catch {
        dispose();
        callbacks.unavailable();
      }
    }

    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      dispose();
      callbacks.unavailable();
    }, { signal });
    reduced.addEventListener("change", queue, { signal });
    coarse.addEventListener("change", resize, { signal });
    window.addEventListener("resize", resize, { signal });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stop();
      else queue();
    }, { signal });

    observer = new ResizeObserver(resize);
    observer.observe(host);
    themeObserver = new MutationObserver(queue);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    resize();

    return {
      update(input) {
        const changed = input.mode !== target.mode || input.project !== target.project || input.preview !== target.preview ||
          chapterIndex(input.progress) !== chapterIndex(target.progress);
        target = { ...input };
        if (changed || !reduced.matches) queue();
      },
      resetView: reset,
      dispose,
    };
  } catch {
    dispose();
    callbacks.unavailable();
  }
}
