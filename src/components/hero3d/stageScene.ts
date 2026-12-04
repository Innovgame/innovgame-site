import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { placeCamera, storyLook } from "./choreography";
import { createDust, createSculpture } from "./sculpture";
import { createBackdrop, createFloorShader, createShaderUniforms } from "./shaders";
import { attachCallout } from "./calloutPins";
import { chapterMode, chapters, f3mfBench, mqltPresets, projectChapterIndex, unit } from "./story";
import type { ChapterIndex, DisplayMode, SceneInput, StageStats, StageTelemetry, StoryFrame } from "./story";
import type { StageBox } from "./stageLayout";
import type { StoryController } from "./storyScroll";
import { attachTurntable } from "./turntable";

type Callbacks = {
  ready(stats: StageStats): void;
  readout(azimuth: number, elevation: number): void;
  nextMode(): void;
  pickPart(mode: "3MF" | "MQLT", chunkIndex: number): void;
  telemetry(data: StageTelemetry): void;
  unavailable(): void;
};

export type StageController = {
  draw(frame: StoryFrame, input: SceneInput): void;
  resetView(): void;
  dispose(): void;
};

type WaveTiming = { stagger: number; firstWidth: number; secondStart: number; secondWidth: number };

// A lane services one chunk in each wave. The shader and readout share the
// same sample, even when the display skips a whole window or holds its end.
function createWaveSampler(count: number, timing: WaveTiming) {
  const values = Array<number>(count).fill(0);
  const windows = values.map((_, i) => ({
    lane: i % 4,
    start: i % 4 * timing.stagger + (i < 4 ? 0 : timing.secondStart),
    width: i < 4 ? timing.firstWidth : timing.secondWidth,
  }));
  const workers: StageTelemetry["f3mfWorkers"] = [false, false, false, false];
  const sample = { values, completed: 0, workers };
  let lastClock = -Infinity;
  return (clock: number) => {
    if (clock === lastClock) return sample;
    lastClock = clock;
    const busy: [boolean, boolean, boolean, boolean] = [false, false, false, false];
    sample.completed = 0;
    for (let i = 0; i < count; i++) {
      const { lane, start, width } = windows[i];
      values[i] = clock >= start + width - 1e-9 ? 1 : unit((clock - start) / width);
      busy[lane] ||= clock >= start && values[i] < 1;
      if (values[i] === 1) sample.completed++;
    }
    sample.workers = busy;
    return sample;
  };
}

const decodeDurationMs = 900;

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
    const { group, triangles, vertices, chunks, chunkTriangles, chunkMeshes, pickables } = sculpture;
    const triangleLabels = chunkTriangles.map((count) => count.toLocaleString("en-US"));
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
    let effectiveMode: DisplayMode = "AUTO";
    let scanStarted = 0;
    let decodeStarted = 0;
    let scanRun: number | undefined;
    let decodeRun: number | undefined;
    let engine: SceneInput["f3mf"]["engine"] | undefined;
    const sampleBuild = createWaveSampler(chunks, { stagger: .05, firstWidth: .31, secondStart: .42, secondWidth: .38 });
    const sampleDecode = createWaveSampler(chunks, { stagger: .06, firstWidth: .34, secondStart: .36, secondWidth: .36 });
    let lastTelemetry: StageTelemetry | undefined;
    let lastDecodeProgress = -1;
    let nextVisualSample = -Infinity;
    let visualTime = 0;
    const visualOrbit = { x: 0, y: 0, yaw: 0, pitch: 0 };
    let drawerChapter: ChapterIndex = 0;
    let lastReadout = -Infinity;
    let focused = 0;
    const smoothedBox: StageBox = { left: 0, right: 0, top: 0, bottom: 0 };
    let modeTransition: { start: number; scan: number; quilt: number; wire: number } | undefined;
    let pulseStart = -Infinity;
    let performanceLevel = 0;
    let lastFrameTime: number | undefined;
    let averageDt = 1 / 60;
    let slowFor = 0;
    let theme = Number(document.documentElement.dataset.theme === "light");
    const callout = attachCallout(pin, pickables, signal, story.invalidate);
    const hitTest = new THREE.Raycaster();
    const pixel = new THREE.Vector2();
    const pinWorld = new THREE.Vector3();
    const turntable = attachTurntable(host, canvas, signal, story.invalidate, (x, y) => {
      if (!ready || !group.visible) return;
      hitTest.setFromCamera(pixel.set(x / width * 2 - 1, 1 - y / height * 2), camera);
      if (effectiveMode === "3MF" || effectiveMode === "MQLT") {
        const picked = hitTest.intersectObjects(chunkMeshes, false).find(({ object }) =>
          sculpture.canPickChunk(object.userData.chunkIndex));
        if (picked) {
          pulseStart = performance.now();
          callbacks.pickPart(effectiveMode, picked.object.userData.chunkIndex);
        }
        return;
      }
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
      lastFrameTime = undefined;
      averageDt = 1 / 60;
      slowFor = 0;
    }

    function adaptPerformance(dt: number) {
      if (still) {
        resetFrameTiming();
        return;
      }
      if (!ready) return;
      averageDt = THREE.MathUtils.lerp(averageDt, dt, 2 / (45 + 1));
      if (performanceLevel === 2) return;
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
        const resumeMotion = still && !reduced;
        still = reduced;
        // StoryFrame.dt is capped for camera damping. Measure the actual
        // interval for FPS and quality, excluding time spent parked or hidden.
        const realDt = lastFrameTime === undefined ? dt : (now - lastFrameTime) / 1000;
        lastFrameTime = now;
        adaptPerformance(realDt);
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

        const previousEffectiveMode = effectiveMode;
        effectiveMode = input.project || input.mode === "AUTO"
          ? chapterMode(chapters[input.project ? drawerChapter : chapter])
          : input.mode;
        const { f3mf, mqlt } = input;
        const scanning = effectiveMode === "3MF";
        const decoding = effectiveMode === "MQLT";
        const entered = previousEffectiveMode !== effectiveMode || resumeMotion;
        const restartScan = scanning && (entered || engine !== f3mf.engine || scanRun !== f3mf.runId);
        if (restartScan) scanStarted = now;
        if (decoding && (entered || decodeRun !== mqlt.decodeRunId)) decodeStarted = now;
        engine = f3mf.engine;
        scanRun = f3mf.runId;
        decodeRun = mqlt.decodeRunId;

        const bench = f3mfBench[engine];
        const preset = mqltPresets[mqlt.bits];
        const scanProgress = !scanning ? 1 : still ? (f3mf.reducedStage === "mid" ? .62 : 1) : unit((now - scanStarted) / bench.durationMs);
        const domPending = scanning && engine === "dom" && scanProgress < .96;
        const domStallActive = !still && domPending;
        // DOM has only the empty and assembled poses. At zero only lane 0 is busy.
        const buildProgress = engine === "dom" ? Number(!domPending) : scanProgress;
        const scanWave = sampleBuild(buildProgress);
        const decodeProgress = decoding && !still ? unit((now - decodeStarted) / decodeDurationMs) : 1;
        const decodeWave = sampleDecode(decodeProgress * decodeDurationMs / 1000);
        const parsedParts = scanWave.completed;
        const elapsedSec = bench.benchSec * scanProgress;
        const memoryMb = engine === "dom"
          ? Math.round(THREE.MathUtils.lerp(58, bench.peakMb, unit(scanProgress / .96)))
          : scanProgress === 1 ? bench.peakMb : Math.round(58 + (bench.peakMb - 58) * ((scanProgress * chunks) % 1));
        uniforms.uVertexColor.value = step(uniforms.uVertexColor.value, Number(f3mf.shading === "vertex"), 10);
        uniforms.uQuantLevels.value = 2 ** mqlt.bits - 1;
        const quantMode = Number(mqlt.quantMode === "per-chunk");
        const quantMix = step(uniforms.uQuantMode.value, quantMode, 12);
        // Once settled, shared quantization uses the exact same grid for every chunk.
        uniforms.uQuantMode.value = Math.abs(quantMix - quantMode) < 0.0001 ? quantMode : quantMix;
        const split = unit(mqlt.split);
        const splitMix = step(uniforms.uSplit.value, split, 10);
        uniforms.uSplit.value = Math.abs(splitMix - split) < 0.0001 ? split : splitMix;
        turntable.step(frame, effectiveMode);
        const { orbit } = turntable;
        // Only the displayed pose is held. Input, benchmark time, and the
        // quality governor continue at the real frame cadence.
        if (!domStallActive || restartScan || now >= nextVisualSample) {
          visualTime = time;
          Object.assign(visualOrbit, orbit);
          nextVisualSample = domStallActive ? now + 1000 / 6 : -Infinity;
        }
        const sculptureBox = frame.drawerBox ?? frame.box;
        smoothedBox.left = step(smoothedBox.left, sculptureBox.left, 10);
        smoothedBox.right = step(smoothedBox.right, sculptureBox.right, 10);
        smoothedBox.top = step(smoothedBox.top, sculptureBox.top, 10);
        smoothedBox.bottom = step(smoothedBox.bottom, sculptureBox.bottom, 10);
        const push = reduced ? 1 : THREE.MathUtils.lerp(1, .94, frame.hold);
        const framing = placeCamera(camera, look.pose, width, height, smoothedBox, visualOrbit, frame.opening, push);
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
        const bound = sculpture.update(
          visualTime, progress, effectiveMode, input,
          { chunkBuilds: scanWave.values, domStall: domPending, scanProgress: buildProgress, decodeReveals: decodeWave.values },
          still || !ready ? 0 : dt,
        );
        const scale = Math.max(.0001, framing.maxModelRadius / bound * .91);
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
          callbacks.ready({ revision: THREE.REVISION, triangles, vertices, chunks, chunkTriangles });
        }

        const percent = scanProgress === 1 ? 100 : Math.floor(scanProgress * 100);
        const fps = domStallActive ? 6 : Math.round(1 / averageDt);
        const decodeMs = Math.round(preset.decodeMs * decodeProgress);
        if (!lastTelemetry || lastTelemetry.f3mfEngine !== engine || lastTelemetry.f3mfProgress !== scanProgress ||
            lastTelemetry.f3mfBlocked !== domStallActive || lastTelemetry.f3mfFps !== fps ||
            lastDecodeProgress !== decodeProgress || lastTelemetry.mqltElapsedMs !== decodeMs) {
          lastDecodeProgress = decodeProgress;
          lastTelemetry = {
            f3mfEngine: engine, f3mfProgress: scanProgress, f3mfPercent: percent, f3mfParsedParts: parsedParts,
            f3mfElapsedSec: elapsedSec, f3mfMemoryMb: memoryMb, f3mfFps: fps, f3mfBlocked: domStallActive,
            f3mfWorkers: scanWave.workers, mqltDecoding: decodeProgress < 1, mqltDecodedCount: decodeWave.completed,
            mqltElapsedMs: decodeMs, mqltWorkers: decodeWave.workers,
          };
          callbacks.telemetry(lastTelemetry);
        }

        if ((effectiveMode === "3MF" || effectiveMode === "MQLT") &&
            !frame.transition && !frame.mobile && group.visible && !input.project) {
          const index = effectiveMode === "3MF" ? f3mf.selectedPart : mqlt.selectedChunk;
          let label: string;
          if (effectiveMode === "MQLT") {
            const status = mqlt.quantMode === "shared" ? "WATERTIGHT" : mqlt.split <= 0.25 ? "SEAM CRACK" : "PER-CHUNK";
            const kb = Math.round(preset.sizeMb * 1024 * chunkTriangles[mqlt.selectedChunk] / triangles);
            label = `CHUNK 0${mqlt.selectedChunk + 1} · ${triangleLabels[mqlt.selectedChunk]} TRIS · ${kb} KB · ${status}`;
          } else if (index !== null) {
            const lane = engine === "sax" ? `W${index % 4 + 1}` : "MAIN";
            label = `PART 0${index + 1} · ${lane} · ${triangleLabels[index]} TRIS`;
          } else {
            const action = engine === "sax" ? (percent === 100 ? "COMPLETE" : `STREAM ${parsedParts}/8`)
              : domPending ? "MAIN BLOCKED" : percent === 100 ? "COMPLETE" : "ASSEMBLED";
            label = `${engine.toUpperCase()} ${action} · ${elapsedSec.toFixed(2)} s · ${memoryMb} MB`;
          }
          const dock = document.querySelector<HTMLElement>(".lab-dock:not([data-hidden])");
          const inset = dock ? Math.min(148, dock.offsetHeight + 12) : 0;
          const pinBox = dock?.dataset.placement === "hero-top-right"
            ? { ...smoothedBox, top: smoothedBox.top + inset }
            : { ...smoothedBox, bottom: smoothedBox.bottom - inset };
          const point = sculpture.pinPosition(index, pinWorld, visualTime);
          const ignoreSurface = chunkMeshes.find((mesh) => mesh.userData.chunkIndex === index) ?? null;
          callout.place(label, point, camera, pinBox, width, height, still, ignoreSurface);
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
