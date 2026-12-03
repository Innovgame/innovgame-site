import { gsap } from "gsap";
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { placeCamera, storyLook } from "./choreography";
import { createDust, createSculpture } from "./sculpture";
import { createBackdrop, createFloorShader, createShaderUniforms } from "./shaders";
import { attachCallout } from "./calloutPins";
import { createStageLayout } from "./stageLayout";
import { createStageWord } from "./stageWord";
import type { ChapterIndex, SceneInput, StoryFrame } from "./story";
import type { StoryController } from "./storyScroll";
import { attachTurntable } from "./turntable";

type Callbacks = {
  ready(stats: { revision: string; triangles: number; vertices: number; chunks: number }): void;
  readout(label: string, azimuth: number, elevation: number): void;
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

const rooms = [
  new THREE.Vector3(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1),
];

export function mountStage(
  host: HTMLElement, pin: HTMLElement, story: Pick<StoryController, "root" | "invalidate">, callbacks: Callbacks,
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
  const effects = gsap.context(() => {}, host);
  let renderer: THREE.WebGLRenderer | undefined;
  let environment: THREE.WebGLRenderTarget | undefined;
  let composer: EffectComposer | undefined;
  let bloom: UnrealBloomPass | undefined;
  let word: ReturnType<typeof createStageWord>;
  const passes: (RenderPass | UnrealBloomPass | OutputPass)[] = [];
  let disposed = false;
  let observer: ResizeObserver | undefined;
  let themeObserver: MutationObserver | undefined;

  function dispose() {
    if (disposed) return;
    disposed = true;
    events.abort();
    effects.revert();
    observer?.disconnect();
    themeObserver?.disconnect();
    disposeObjects(scene);
    word?.texture.dispose();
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
    const lightFog = new THREE.Color().setRGB(.98, 1.01, 1.06, THREE.LinearSRGBColorSpace);
    const fog = new THREE.FogExp2(darkFog, 0.018);
    scene.fog = fog;
    const sculpture = createSculpture(uniforms);
    const { group, triangles, vertices, chunks, pickables } = sculpture;
    const backdrop = createBackdrop(uniforms);
    word = createStageWord(uniforms);
    if (word) scene.add(word.mesh);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 44).rotateX(-Math.PI / 2), createFloorShader(uniforms));
    const dust = createDust(uniforms);
    const key = new THREE.DirectionalLight("#E1EFFF", 3.1);
    const rim = new THREE.DirectionalLight("#FF9B6A", 2.25);
    const fill = new THREE.HemisphereLight("#BEDBFF", "#566073", 0.86);
    rim.position.set(-3.1, 2.8, -5.5);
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
    let drawerChapter: ChapterIndex = 1;
    let lastReadout = -Infinity;
    let focused = 0;
    let theme = Number(document.documentElement.dataset.theme === "light");
    const spring = { yaw: 0, roll: 0, scale: 1 };
    let kick: gsap.core.Timeline;
    let wipe: gsap.core.Tween;
    effects.add(() => {
      kick = gsap.timeline({ paused: true })
        .to(spring, { yaw: .19, roll: -.055, scale: 1.035, duration: .066, ease: "power2.out" })
        .to(spring, { yaw: 0, roll: 0, scale: 1, duration: .484, ease: "elastic.out(1, 0.55)" });
      wipe = gsap.fromTo(uniforms.uWipe, { value: 0 }, {
        value: 1, duration: .81, ease: "power2.inOut", paused: true, immediateRender: false,
      });
    });

    const frameSlots = createStageLayout(story.root);
    const callout = attachCallout(pin, pickables, sculpture.signalSurface);
    const hitTest = new THREE.Raycaster();
    const pixel = new THREE.Vector2();
    const pinWorld = new THREE.Vector3();
    const turntable = attachTurntable(host, canvas, signal, story.invalidate, (x, y) => {
      if (still || !ready || !group.visible) return;
      hitTest.setFromCamera(pixel.set(x / width * 2 - 1, 1 - y / height * 2), camera);
      if (hitTest.intersectObjects(pickables, false).some(({ object }) => object.visible)) kick.invalidate().restart();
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
        if (input.project) drawerChapter = input.project === "f3mf" ? 1 : 2;
        focused = step(focused, Number(input.project !== null), 9);
        const look = storyLook(input, frame, drawerChapter, focused);
        const room = rooms[look.room];
        const changed = chapter !== previousChapter || input.mode !== previousMode || input.project !== previousProject;
        if (!ready || still) {
          kick.pause(0);
          spring.yaw = spring.roll = 0;
          spring.scale = 1;
          wipe.pause();
          uniforms.uWipe.value = 1;
          uniforms.uRoomFrom.value.copy(room);
          uniforms.uRoomTo.value.copy(room);
        } else if (changed) {
          const swept = THREE.MathUtils.smoothstep(uniforms.uWipe.value, .26, .73);
          uniforms.uRoomFrom.value.lerp(uniforms.uRoomTo.value, swept);
          uniforms.uRoomTo.value.copy(room);
          uniforms.uWipe.value = 0;
          kick.invalidate().restart();
          wipe.restart();
        } else {
          uniforms.uRoomTo.value.lerp(room, 1 - Math.exp(-5 * dt));
        }
        previousChapter = chapter;
        previousMode = input.mode;
        previousProject = input.project;

        theme = step(theme, Number(document.documentElement.dataset.theme === "light"), 8.5);
        uniforms.uLight.value = theme;
        fog.color.copy(darkFog).lerp(lightFog, theme);
        fog.density = THREE.MathUtils.lerp(.018, .012, theme);
        if (bloom) {
          bloom.strength = THREE.MathUtils.lerp(.55, .12, theme);
          bloom.threshold = THREE.MathUtils.lerp(.85, 2.4, theme);
        }
        uniforms.uScan.value = step(uniforms.uScan.value, look.scan, 7.4);
        uniforms.uQuilt.value = step(uniforms.uQuilt.value, look.quilt, 6.3);
        uniforms.uWire.value = step(uniforms.uWire.value, look.wire, 7.4);
        if (!still) time += dt;
        uniforms.uTime.value = time;
        uniforms.uScanY.value = still ? 0.12 : -2.28 + 4.56 * (0.5 - 0.5 * Math.cos(time * 1.17 + 0.88));

        turntable.step(frame);
        const { orbit } = turntable;
        const slots = frameSlots(frame, input.project);
        const framing = placeCamera(camera, look.pose, width, height, slots.sculpture, orbit, frame.opening);
        backdrop.material.uniforms.uHotspot.value.set(framing.x, framing.y);
        key.position.set(4.8 + orbit.x * 1.8, 4.8 - orbit.y * 1.3, 4.2);
        key.intensity = THREE.MathUtils.lerp(3.1, 2.05, theme);
        rim.intensity = THREE.MathUtils.lerp(2.25, 0.85, theme);
        fill.intensity = THREE.MathUtils.lerp(0.86, 1.38, theme);
        dust.position.set(-orbit.x * 0.18, orbit.y * 0.11, 0);
        const radius = sculpture.update(time, progress);
        const scale = Math.max(.0001, framing.maxModelRadius / radius * .91);
        group.visible = framing.maxModelRadius > .01;
        group.scale.setScalar(scale * spring.scale);
        group.rotation.set(0, spring.yaw, spring.roll);
        group.updateMatrixWorld(true);
        sculpture.fadeNearChunks(camera);
        floor.position.y = -3.24 * scale;
        word?.update(camera, slots.word, slots.wordOpacity, width, height, framing.radius, orbit);

        if (composer) composer.render(dt);
        else webgl.render(scene, camera);
        if (!ready) {
          ready = true;
          callbacks.ready({ revision: THREE.REVISION, triangles, vertices, chunks });
        }

        const pinStrength = [0, uniforms.uScan.value, uniforms.uQuilt.value, uniforms.uWire.value][chapter];
        if (chapter !== 0 && pinStrength > .40 && group.visible && !input.project) {
          const point = sculpture.pinPosition(chapter, pinWorld, time);
          callout.place(chapter, point, camera, slots.sculpture, width, height, still);
        } else {
          callout.hide();
        }

        if (now - lastReadout > 81 || still || changed) {
          const azimuth = (Math.round(THREE.MathUtils.radToDeg(Math.atan2(camera.position.x, camera.position.z))) + 360) % 360;
          const elevation = Math.round(THREE.MathUtils.radToDeg(Math.atan2(camera.position.y, Math.hypot(camera.position.x, camera.position.z))));
          callbacks.readout(look.label, azimuth, elevation);
          lastReadout = now;
        }
        if (!still) story.invalidate();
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
