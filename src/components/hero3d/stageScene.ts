import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { placeCamera, storyLook } from "./choreography";
import { createDust, createSculpture } from "./sculpture";
import { createBackdrop, createFloorShader, createShaderUniforms } from "./shaders";
import { attachCallout } from "./calloutPins";
import { chapterMode, chapters, projectChapterIndex, unit } from "./story";
import type { ChapterIndex, SceneInput, StageStats, StoryFrame } from "./story";
import type { StageBox } from "./stageLayout";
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

function studioReflection(renderer: THREE.WebGLRenderer, coarse: MediaQueryList) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color("#0D131D");
  const softboxes = [
    { at: [-2.8, 6.2, 4.8], size: [9.2, 0.9], tint: "#F2F7FF", gain: 6.8 },
    { at: [5.4, 1.2, 3.8], size: [0.95, 7.2], tint: "#B8D9FF", gain: 4.8 },
    { at: [2.4, 4.4, -6.2], size: [6.8, 0.9], tint: "#FFE6C2", gain: 5.8 },
    { at: [-5.4, 0.2, -4.2], size: [1.1, 5.8], tint: "#D7E3F5", gain: 2.8 },
    { at: [4.2, -2.6, -2.2], size: [2.4, 3.2], tint: "#FF9A66", gain: 2.3 },
    { at: [0, -6, 1], size: [8.0, 4.0], tint: "#1D2736", gain: 0.7 },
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
    return pmrem.fromScene(studio, 0.02, 0.1, 70, { size: coarse.matches ? 128 : 256 });
  } finally {
    pmrem.dispose();
    disposeObjects(studio);
  }
}

export function mountStage(
  host: HTMLElement, pin: HTMLElement, story: Pick<StoryController, "invalidate">, callbacks: Callbacks,
): StageController | undefined {
  const canvas = document.createElement("canvas");
  const coarse = window.matchMedia("(pointer: coarse)");
  const options: WebGLContextAttributes = { alpha: true, premultipliedAlpha: false, antialias: !coarse.matches, powerPreference: "high-performance" };
  const context = canvas.getContext("webgl2", options);
  if (!context) {
    callbacks.unavailable();
    return;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.15, 75);
  const events = new AbortController();
  const { signal } = events;
  let renderer: THREE.WebGLRenderer | undefined;
  let environment: THREE.WebGLRenderTarget | undefined;
  let composer: EffectComposer | undefined;
  let bloom: UnrealBloomPass | undefined;
  const passes: (RenderPass | UnrealBloomPass | OutputPass)[] = [];
  let disposed = false;
  let observer: ResizeObserver | undefined;
  let themeObserver: MutationObserver | undefined;

  function disposeComposer() {
    for (const pass of passes.splice(0)) pass.dispose();
    composer?.dispose();
    composer = undefined;
    bloom = undefined;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    events.abort();
    observer?.disconnect();
    themeObserver?.disconnect();
    disposeObjects(scene);
    environment?.dispose();
    disposeComposer();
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
    host.append(canvas);

    const gl = context;
    const maxSamples = gl.getParameter(gl.MAX_SAMPLES) || 0;
    const msaaSamples = maxSamples > 0 ? Math.min(coarse.matches ? 2 : 4, maxSamples) : 0;
    const hdr = Boolean(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    let validateComposer = true;

    function restoreDirectRendering() {
      webgl.resetState();
      webgl.autoClear = true;
      webgl.setClearColor(0x000000, 0);
      webgl.setRenderTarget(null);
      while (gl.getError() !== gl.NO_ERROR) {
        // Clear errors left by the discarded HDR targets.
      }
    }

    function disableComposer() {
      disposeComposer();
      restoreDirectRendering();
    }

    if (hdr) {
      try {
        environment = studioReflection(webgl, coarse);
        if (gl.getError() !== gl.NO_ERROR) throw new Error("HDR environment target failed");
        scene.environment = environment.texture;
      } catch {
        environment?.dispose();
        environment = undefined;
        restoreDirectRendering();
      }
      let target: THREE.WebGLRenderTarget | undefined;
      try {
        target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: msaaSamples });
        composer = new EffectComposer(webgl, target);
        passes.push(new RenderPass(scene, camera));
        bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.34, 0.52, 1.12);
        passes.push(bloom);
        passes.push(new OutputPass());
        for (const pass of passes) composer.addPass(pass);
      } catch {
        if (!composer) target?.dispose();
        disableComposer();
      }
    }

    const uniforms = createShaderUniforms();
    const darkFog = new THREE.Color("#263549");
    const lightFog = new THREE.Color().setRGB(0.79, 0.81, 0.85, THREE.LinearSRGBColorSpace);
    const fog = new THREE.FogExp2(darkFog, 0.018);
    scene.fog = fog;
    const sculpture = createSculpture(uniforms);
    const { group, triangles, vertices, chunks, pickables } = sculpture;
    const backdrop = createBackdrop(uniforms);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 44).rotateX(-Math.PI / 2), createFloorShader(uniforms));
    const dust = createDust(uniforms);
    const key = new THREE.DirectionalLight("#E6F1FF", 3.0);
    const rim = new THREE.DirectionalLight("#FF8F57", 2.5);
    const fill = new THREE.HemisphereLight("#9EC4F0", "#2A3342", 0.68);
    rim.position.set(-3.1, 2.8, -5.5);
    const darkKey = key.color.clone();
    const lightKey = new THREE.Color("#FFFFFF");
    const darkRim = rim.color.clone();
    const lightRim = new THREE.Color("#F26A2E");
    const darkSky = fill.color.clone();
    const lightSky = new THREE.Color("#DCE6F2");
    const darkGround = fill.groundColor.clone();
    const lightGround = new THREE.Color("#8C867E");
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
    const smoothedBox: StageBox = { left: 0, right: 0, top: 0, bottom: 0 };
    let modeTransition: { start: number; scan: number; quilt: number; wire: number } | undefined;
    let pulseStart = -Infinity;
    let performanceLevel = 0;
    let averageDt = 1 / 60;
    let slowFor = 0;
    let theme = Number(document.documentElement.dataset.theme === "light");
    const callout = attachCallout(pin, pickables, sculpture.signalSurface, signal, story.invalidate);
    const hitTest = new THREE.Raycaster();
    const pixel = new THREE.Vector2();
    const pinWorld = new THREE.Vector3();
    const turntable = attachTurntable(host, canvas, signal, story.invalidate, (x, y) => {
      if (!ready || !group.visible) return;
      hitTest.setFromCamera(pixel.set(x / width * 2 - 1, 1 - y / height * 2), camera);
      if (hitTest.intersectObjects(pickables, false).some(({ object }) => object.visible)) {
        if (!still) pulseStart = performance.now();
        callbacks.nextMode();
      }
    });

    function resize() {
      const nextWidth = Math.max(1, host.clientWidth);
      const nextHeight = Math.max(1, host.clientHeight);
      const ratioCap = coarse.matches ? (msaaSamples === 0 ? 1.75 : 1.5) : 2;
      const nextRatio = Math.min(window.devicePixelRatio || 1, performanceLevel > 0 ? 1.25 : ratioCap);
      if (width === nextWidth && height === nextHeight && pixelRatio === nextRatio) return;
      width = nextWidth;
      height = nextHeight;
      uniforms.uPixelRatio.value = pixelRatio = nextRatio;
      backdrop.material.uniforms.uAspect.value = width / height;

      webgl.setPixelRatio(pixelRatio);
      webgl.setSize(width, height, false);
      if (composer) {
        try {
          composer.setPixelRatio(pixelRatio);
          composer.setSize(width, height);
          validateComposer = true;
        } catch {
          disableComposer();
        }
      }
      story.invalidate();
    }

    function resetFrameTiming() {
      averageDt = 1 / 60;
      slowFor = 0;
    }

    function adaptPerformance(dt: number) {
      if (still) {
        resetFrameTiming();
        return;
      }
      if (!ready || performanceLevel === 2) return;
      averageDt = THREE.MathUtils.lerp(averageDt, dt, 2 / (45 + 1));
      const threshold = performanceLevel === 0 ? 0.0265 : 0.033;
      slowFor = averageDt > threshold ? slowFor + dt : 0;
      if (slowFor <= 1.5) return;
      slowFor = 0;
      performanceLevel++;
      if (performanceLevel === 1) resize();
      else {
        if (bloom) bloom.enabled = false;
        dust.visible = false;
      }
    }

    function draw(frame: StoryFrame, input: SceneInput) {
      if (disposed || document.hidden) return;
      try {
        const { now, dt, progress, chapter, reduced } = frame;
        still = reduced;
        adaptPerformance(dt);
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
        webgl.toneMappingExposure = THREE.MathUtils.lerp(1.06, 0.98, theme);
        fog.color.copy(darkFog).lerp(lightFog, theme);
        fog.density = THREE.MathUtils.lerp(.018, .012, theme);
        if (bloom) {
          bloom.strength = THREE.MathUtils.lerp(.34, .06, theme);
          bloom.threshold = THREE.MathUtils.lerp(1.12, 1.85, theme);
          bloom.radius = THREE.MathUtils.lerp(.52, .35, theme);
        }
        // The scroll-driven channels are sampled directly from the shared clock.
        // Explicit mode changes remain responsive even when the document is stopped.
        if (modeTransition && !still) {
          const t = unit((now - modeTransition.start) / 340);
          const mix = 1 - (1 - t) ** 3;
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
        if (!still) time += dt;
        else pulseStart = -Infinity;
        uniforms.uTime.value = time;
        uniforms.uPulse.value = (1 - unit((now - pulseStart) / 180)) ** 2;
        uniforms.uScanY.value = still ? 0.12 : -2.28 + 4.56 * (0.5 - 0.5 * Math.cos(time * 1.17 + 0.88));

        const effectiveMode = input.project || input.mode === "AUTO"
          ? chapterMode(chapters[input.project ? drawerChapter : chapter])
          : input.mode;
        turntable.step(frame, effectiveMode);
        const { orbit } = turntable;
        const sculptureBox = frame.drawerBox ?? frame.box;
        smoothedBox.left = step(smoothedBox.left, sculptureBox.left, 10);
        smoothedBox.right = step(smoothedBox.right, sculptureBox.right, 10);
        smoothedBox.top = step(smoothedBox.top, sculptureBox.top, 10);
        smoothedBox.bottom = step(smoothedBox.bottom, sculptureBox.bottom, 10);
        const push = reduced ? 1 : THREE.MathUtils.lerp(1, .94, frame.hold);
        const framing = placeCamera(camera, look.pose, width, height, smoothedBox, orbit, frame.opening, push);
        backdrop.material.uniforms.uHotspot.value.set(framing.x, framing.y);
        // The opening uses one CSS light field. Chapters and active modes blend in the shader.
        const backdropOpacity = unit(Math.max(frame.coordinate, uniforms.uScan.value, uniforms.uQuilt.value, uniforms.uWire.value));
        backdrop.material.uniforms.uOpacity.value = backdropOpacity;
        backdrop.visible = backdropOpacity > 0;
        key.position.set(4.8 + orbit.x * 1.8, 4.8 - orbit.y * 1.3, 4.2);
        key.color.copy(darkKey).lerp(lightKey, theme);
        key.intensity = THREE.MathUtils.lerp(3.0, 3.2, theme);
        rim.color.copy(darkRim).lerp(lightRim, theme);
        rim.intensity = THREE.MathUtils.lerp(2.5, 2.1, theme);
        fill.color.copy(darkSky).lerp(lightSky, theme);
        fill.groundColor.copy(darkGround).lerp(lightGround, theme);
        fill.intensity = THREE.MathUtils.lerp(0.68, 0.60, theme);
        dust.position.set(-orbit.x * 0.18, orbit.y * 0.11, 0);
        const radius = sculpture.update(time, progress);
        const scale = Math.max(.0001, framing.maxModelRadius / radius * .91);
        group.visible = framing.maxModelRadius > .01;
        group.scale.setScalar(scale);
        uniforms.uScanWorldY.value = uniforms.uScanY.value * scale;
        group.updateMatrixWorld(true);
        sculpture.fadeNearChunks(camera);
        floor.position.y = -3.24 * scale;

        if (composer) {
          try {
            composer.render(dt);
            // WebGL reports unsupported MSAA/HalfFloat combinations through its error flag.
            if (validateComposer) {
              if (gl.getError() !== gl.NO_ERROR) throw new Error("HDR post-processing target failed");
              validateComposer = false;
            }
          } catch {
            disableComposer();
          }
        }
        if (!composer) webgl.render(scene, camera);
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
          callout.place(pinScene.mode, pinScene.calloutLabel, point, camera, smoothedBox, width, height, still);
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
    document.addEventListener("visibilitychange", resetFrameTiming, { signal });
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
