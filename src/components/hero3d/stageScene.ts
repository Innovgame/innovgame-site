import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { placeCamera, storyLook } from "./choreography";
import { createDust, createSculpture } from "./sculpture";
import { createBackdrop, createFloorShader, createShaderUniforms } from "./shaders";
import { attachCallout } from "./calloutPins";
import { chapters, projectChapterIndex, unit } from "./story";
import type { ChapterIndex, SceneInput, StageStats, StoryFrame } from "./story";
import type { StoryController } from "./storyScroll";
import { attachTurntable } from "./turntable";

type Callbacks = {
  ready(stats: StageStats): void;
  readout(azimuth: number, elevation: number): void;
  nextMode(): void;
  unavailable(): void;
};

export type StageController = {
  draw(frame: StoryFrame, input: SceneInput): void;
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

export function mountStage(
  host: HTMLElement, pin: HTMLElement, story: Pick<StoryController, "invalidate">, callbacks: Callbacks,
): StageController | undefined {
  const canvas = document.createElement("canvas");
  const options: WebGLContextAttributes = { alpha: false, antialias: false, powerPreference: "high-performance" };
  const context = canvas.getContext("webgl2", options);
  if (!context) {
    callbacks.unavailable();
    return;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.15, 75);
  const events = new AbortController();
  const { signal } = events;
  const coarse = window.matchMedia("(pointer: coarse)");
  let renderer: THREE.WebGLRenderer | undefined;
  let environment: THREE.WebGLRenderTarget | undefined;
  let composer: EffectComposer | undefined;
  let bloom: UnrealBloomPass | undefined;
  const passes: (RenderPass | UnrealBloomPass | OutputPass)[] = [];
  let disposed = false;
  let observer: ResizeObserver | undefined;
  let themeObserver: MutationObserver | undefined;

  function dispose() {
    if (disposed) return;
    disposed = true;
    events.abort();
    observer?.disconnect();
    themeObserver?.disconnect();
    disposeObjects(scene);
    environment?.dispose();
    for (const pass of passes) pass.dispose();
    composer?.dispose();
    pin.removeAttribute("data-visible");
    canvas.remove();
    renderer?.dispose();
    if (!context?.isContextLost()) context?.getExtension("WEBGL_lose_context")?.loseContext();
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
      bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.4, 0.85);
      passes.push(
        new RenderPass(scene, camera),
        bloom,
        new OutputPass(),
      );
      for (const pass of passes) composer.addPass(pass);
    }

    const uniforms = createShaderUniforms();
    const darkFog = new THREE.Color("#263549");
    const lightFog = new THREE.Color().setRGB(0.73, 0.81, 0.94, THREE.LinearSRGBColorSpace);
    const fog = new THREE.FogExp2(darkFog, 0.018);
    scene.fog = fog;
    const sculpture = createSculpture(uniforms);
    const { group, triangles, vertices, chunks, pickables } = sculpture;
    const backdrop = createBackdrop(uniforms);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 44).rotateX(-Math.PI / 2), createFloorShader(uniforms));
    const dust = createDust(uniforms);
    const key = new THREE.DirectionalLight("#E1EFFF", 3.1);
    const rim = new THREE.DirectionalLight("#FF9B6A", 2.25);
    const fill = new THREE.HemisphereLight("#BEDBFF", "#566073", 0.86);
    rim.position.set(-3.1, 2.8, -5.5);
    const darkKey = key.color.clone();
    const lightKey = new THREE.Color("#F6F8FF");
    const darkRim = rim.color.clone();
    const lightRim = new THREE.Color("#FF8A4C");
    const darkSky = fill.color.clone();
    const lightSky = new THREE.Color("#E2EAF4");
    const darkGround = fill.groundColor.clone();
    const lightGround = new THREE.Color("#7D7268");
    scene.add(backdrop, floor, group, dust, key, rim, fill);

    let width = 0;
    let height = 0;
    let pixelRatio = 0;
    let time = 0;
    let ready = false;
    let still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let previousChapter: ChapterIndex | undefined;
    let previousMode: SceneInput["mode"] | undefined;
    let previousProject: SceneInput["project"] = null;
    let drawerChapter: ChapterIndex = 0;
    let lastReadout = -Infinity;
    let focused = 0;
    let modeTransition: { start: number; scan: number; quilt: number; wire: number } | undefined;
    let theme = Number(document.documentElement.dataset.theme === "light");
    const room = new THREE.Vector3();
    const callout = attachCallout(pin, pickables, sculpture.signalSurface);
    const hitTest = new THREE.Raycaster();
    const pixel = new THREE.Vector2();
    const pinWorld = new THREE.Vector3();
    const turntable = attachTurntable(host, canvas, signal, story.invalidate, (x, y) => {
      if (!ready || !group.visible) return;
      hitTest.setFromCamera(pixel.set(x / width * 2 - 1, 1 - y / height * 2), camera);
      if (hitTest.intersectObjects(pickables, false).some(({ object }) => object.visible)) callbacks.nextMode();
    });

    function resize() {
      const nextWidth = Math.max(1, host.clientWidth);
      const nextHeight = Math.max(1, host.clientHeight);
      const nextRatio = Math.min(window.devicePixelRatio || 1, coarse.matches ? 1.5 : 2);
      if (width === nextWidth && height === nextHeight && pixelRatio === nextRatio) return;
      width = nextWidth;
      height = nextHeight;
      uniforms.uPixelRatio.value = pixelRatio = nextRatio;
      backdrop.material.uniforms.uAspect.value = width / height;

      webgl.setPixelRatio(pixelRatio);
      webgl.setSize(width, height, false);
      webgl.getDrawingBufferSize(uniforms.uViewport.value);
      composer?.setSize(width, height);
      composer?.setPixelRatio(pixelRatio);
      story.invalidate();
    }

    function draw(frame: StoryFrame, input: SceneInput) {
      if (disposed || document.hidden) return;
      try {
        const { now, dt, progress, chapter, reduced } = frame;
        still = reduced;
        const step = (value: number, goal: number, speed: number) => still || !ready ? goal : THREE.MathUtils.damp(value, goal, speed, dt);
        if (input.project) drawerChapter = projectChapterIndex(input.project);
        focused = step(focused, Number(input.project !== null), 9);
        const look = storyLook(input, frame, drawerChapter, focused);
        const modeChanged = input.mode !== previousMode || input.project !== previousProject;
        const changed = chapter !== previousChapter || modeChanged;
        if (modeChanged && !still && ready) {
          modeTransition = { start: now, scan: uniforms.uScan.value, quilt: uniforms.uQuilt.value, wire: uniforms.uWire.value };
        }
        previousChapter = chapter;
        previousMode = input.mode;
        previousProject = input.project;

        theme = step(theme, Number(document.documentElement.dataset.theme === "light"), 8.5);
        uniforms.uLight.value = theme;
        // The light sweep follows the same scroll-sampled transition as the camera.
        uniforms.uWipe.value = frame.transition?.mix ?? 1;
        fog.color.copy(darkFog).lerp(lightFog, theme);
        fog.density = THREE.MathUtils.lerp(.018, .016, theme);
        if (bloom) {
          bloom.strength = THREE.MathUtils.lerp(.55, .08, theme);
          bloom.threshold = THREE.MathUtils.lerp(.85, 2.2, theme);
        }
        // The scroll-driven channels are sampled directly from the shared clock.
        // Explicit mode changes remain responsive even when the document is stopped.
        if (modeTransition && !still) {
          const t = unit((now - modeTransition.start) / 240);
          const mix = 1 - (1 - t) ** 2;
          uniforms.uScan.value = THREE.MathUtils.lerp(modeTransition.scan, look.scan, mix);
          uniforms.uQuilt.value = THREE.MathUtils.lerp(modeTransition.quilt, look.quilt, mix);
          uniforms.uWire.value = THREE.MathUtils.lerp(modeTransition.wire, look.wire, mix);
          if (t === 1) modeTransition = undefined;
        } else {
          uniforms.uScan.value = look.scan;
          uniforms.uQuilt.value = look.quilt;
          uniforms.uWire.value = look.wire;
          modeTransition = undefined;
        }
        room.set(uniforms.uScan.value, uniforms.uQuilt.value, uniforms.uWire.value);
        uniforms.uRoomFrom.value.copy(room);
        uniforms.uRoomTo.value.copy(room);
        if (!still) time += dt;
        uniforms.uTime.value = time;
        uniforms.uScanY.value = still ? 0.12 : -2.28 + 4.56 * (0.5 - 0.5 * Math.cos(time * 1.17 + 0.88));

        turntable.step(frame);
        const { orbit } = turntable;
        const sculptureBox = frame.drawerBox ?? frame.box;
        const push = reduced ? 1 : THREE.MathUtils.lerp(1, .94, frame.hold);
        const framing = placeCamera(camera, look.pose, width, height, sculptureBox, orbit, frame.opening, push);
        backdrop.material.uniforms.uHotspot.value.set(framing.x, framing.y);
        key.position.set(4.8 + orbit.x * 1.8, 4.8 - orbit.y * 1.3, 4.2);
        key.color.copy(darkKey).lerp(lightKey, theme);
        key.intensity = THREE.MathUtils.lerp(3.1, 3.6, theme);
        rim.color.copy(darkRim).lerp(lightRim, theme);
        rim.intensity = THREE.MathUtils.lerp(2.25, 2.8, theme);
        fill.color.copy(darkSky).lerp(lightSky, theme);
        fill.groundColor.copy(darkGround).lerp(lightGround, theme);
        fill.intensity = THREE.MathUtils.lerp(0.86, 0.50, theme);
        dust.position.set(-orbit.x * 0.18, orbit.y * 0.11, 0);
        const radius = sculpture.update(time, progress);
        const scale = Math.max(.0001, framing.maxModelRadius / radius * .91);
        group.visible = framing.maxModelRadius > .01;
        group.scale.setScalar(scale);
        group.updateMatrixWorld(true);
        sculpture.fadeNearChunks(camera);
        floor.position.y = -3.24 * scale;

        if (composer) composer.render(dt);
        else webgl.render(scene, camera);
        if (!ready) {
          ready = true;
          callbacks.ready({ revision: THREE.REVISION, triangles, vertices, chunks });
        }

        const current = chapters[chapter];
        const pinScene = current.kind === "project" ? current.project.scene : undefined;
        const strengths = { "3MF": uniforms.uScan.value, MQLT: uniforms.uQuilt.value, WIRE: uniforms.uWire.value };
        if (pinScene?.calloutLabel && strengths[pinScene.mode] > .40 &&
            !frame.transition && !frame.mobile && group.visible && !input.project) {
          const point = sculpture.pinPosition(pinScene.mode, pinWorld, time);
          callout.place(pinScene.mode, pinScene.calloutLabel, point, camera, sculptureBox, width, height, still);
        } else {
          callout.hide();
        }

        if (now - lastReadout > 81 || still || changed) {
          const azimuth = (Math.round(THREE.MathUtils.radToDeg(Math.atan2(camera.position.x, camera.position.z))) + 360) % 360;
          const elevation = Math.round(THREE.MathUtils.radToDeg(Math.atan2(camera.position.y, Math.hypot(camera.position.x, camera.position.z))));
          callbacks.readout(azimuth, elevation);
          lastReadout = now;
        }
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
    coarse.addEventListener("change", resize, { signal });
    window.addEventListener("resize", resize, { signal });

    observer = new ResizeObserver(resize);
    observer.observe(host);
    themeObserver = new MutationObserver(story.invalidate);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    resize();

    return {
      draw,
      resetView: turntable.reset,
      dispose,
    };
  } catch {
    dispose();
    callbacks.unavailable();
  }
}
