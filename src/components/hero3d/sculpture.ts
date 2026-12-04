import * as THREE from "three";
import type { DisplayMode, SceneInput } from "./story";
import { createAlloy, createChunkEdgesMaterial, createCrystalShader, createPointShader, createScanShader } from "./shaders";
import type { createShaderUniforms } from "./shaders";

type Uniforms = ReturnType<typeof createShaderUniforms>;
type Arc = readonly [start: number, end: number];
const turn = Math.PI * 2;
const lengthSteps = 216;
const crossSteps = 36;
const latticeStep = 0.275;
const quantizationStep = latticeStep / 1024;
const signal = new THREE.Color("#F26A2E");
const hot = new THREE.Color("#FF8A4C");
const minimumSize = new THREE.Vector3(0.0001, 0.0001, 0.0001);
const partColors = [
  ["#E85D26", "#C94814"],
  ["#3B7DD8", "#2B62B0"],
  ["#2A9D8F", "#1E7E72"],
  ["#E09F3E", "#B87A1E"],
  ["#8FA3B8", "#64788E"],
  ["#D96B52", "#B54C35"],
  ["#6366C2", "#4A4DA3"],
  ["#5E9E78", "#3E7C58"],
].map(([dark, light]) => [new THREE.Color(dark), new THREE.Color(light)]);

function knotPath(u: number) {
  const radius = 1.55 + 0.64 * Math.cos(3 * u);
  return new THREE.Vector3(radius * Math.cos(2 * u), 0.81 * Math.sin(3 * u), radius * Math.sin(2 * u));
}

function sculptedRing(index: number) {
  const u = index / lengthSteps * turn;
  const center = knotPath(u);
  const tangent = knotPath(u + 0.001).sub(knotPath(u - 0.001)).normalize();
  const normal = new THREE.Vector3(Math.cos(2 * u), 0, Math.sin(2 * u));
  normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
  const binormal = new THREE.Vector3().crossVectors(tangent, normal);
  const wide = 0.52 + 0.065 * Math.cos(6 * u + 0.4);
  const deep = 0.39 + 0.052 * Math.sin(3 * u + 0.9);
  const signedPow = (x: number, exp: number) => Math.sign(x) * Math.abs(x) ** exp;

  return Array.from({ length: crossSteps }, (_, side) => {
    const v = side / crossSteps * turn;
    const angle = v + u + 0.47 * Math.sin(3 * u);
    const panel = 1 - 0.06 * (0.5 + 0.5 * Math.cos(6 * v)) ** 6;
    const x = wide * signedPow(Math.cos(angle), 0.62);
    const y = deep * signedPow(Math.sin(angle), 0.67);
    return center.clone().addScaledVector(normal, x * panel).addScaledVector(binormal, y * panel);
  });
}

function addBarycentric(geometry: THREE.BufferGeometry) {
  const coordinates = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < coordinates.length; i += 9) coordinates[i] = coordinates[i + 4] = coordinates[i + 8] = 1;
  geometry.setAttribute("barycentric", new THREE.BufferAttribute(coordinates, 3));
}

function createChunks(uniforms: Uniforms) {
  const positions = Array.from({ length: lengthSteps }, (_, index) => sculptedRing(index));
  const next = (i: number, size: number) => (i + 1) % size;
  const previous = (i: number, size: number) => (i + size - 1) % size;
  const along = new THREE.Vector3();
  const across = new THREE.Vector3();
  const normals = positions.map((slice, i) => slice.map((_, j) => {
    along.subVectors(positions[next(i, lengthSteps)][j], positions[previous(i, lengthSteps)][j]);
    across.subVectors(slice[next(j, crossSteps)], slice[previous(j, crossSteps)]);
    return new THREE.Vector3().crossVectors(across, along).normalize();
  }));
  // Snap the shared surface before emitting separate vertex buffers for the octants.
  const snap = (value: number) => Math.round(value / quantizationStep) * quantizationStep;
  for (const slice of positions) {
    for (const point of slice) point.set(snap(point.x), snap(point.y), snap(point.z));
  }
  const vertexMask = new Uint8Array(lengthSteps * crossSteps);
  const buckets = Array.from({ length: 8 }, () => ({
    positions: [] as number[],
    normals: [] as number[],
    uvs: [] as number[],
    vertices: [] as number[],
    centroid: new THREE.Vector3(),
    area: 0,
  }));
  const midpoint = new THREE.Vector3();
  const side = new THREE.Vector3();
  type Vertex = readonly [number, number];

  function triangle(v0: Vertex, v1: Vertex, v2: Vertex) {
    const at = ([i, j]: Vertex) => positions[i % lengthSteps][j % crossSteps];
    const p0 = at(v0);
    const p1 = at(v1);
    const p2 = at(v2);
    midpoint.copy(p0).add(p1).add(p2).multiplyScalar(1 / 3);
    const region = Number(midpoint.x > 0) | (Number(midpoint.y > 0) << 1) | (Number(midpoint.z > 0) << 2);
    const chunk = buckets[region];
    const area = side.subVectors(p1, p0).cross(across.subVectors(p2, p0)).length() / 2;
    chunk.centroid.addScaledVector(midpoint, area);
    chunk.area += area;
    for (const [i, j] of [v0, v1, v2]) {
      const ring = i % lengthSteps;
      const side = j % crossSteps;
      const p = positions[ring][side];
      const n = normals[ring][side];
      const vertex = ring * crossSteps + side;
      vertexMask[vertex] |= 1 << region;
      chunk.vertices.push(vertex);
      chunk.positions.push(p.x, p.y, p.z);
      chunk.normals.push(n.x, n.y, n.z);
      chunk.uvs.push(i / lengthSteps, j / crossSteps);
    }
  }

  for (let i = 0; i < lengthSteps; i++) {
    for (let j = 0; j < crossSteps; j++) {
      triangle([i, j], [i, j + 1], [i + 1, j + 1]);
      triangle([i, j], [i + 1, j + 1], [i + 1, j]);
    }
  }

  const globalBounds = new THREE.Box3();
  for (const ring of positions) {
    for (const point of ring) globalBounds.expandByPoint(point);
  }
  uniforms.uGlobalMin.value.copy(globalBounds.min);
  globalBounds.getSize(uniforms.uGlobalSize.value).max(minimumSize);

  const chunks = buckets.flatMap((bucket, index) => {
    if (!bucket.area) return [];
    const centroid = bucket.centroid.divideScalar(bucket.area);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(bucket.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(bucket.normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(bucket.uvs, 2));
    addBarycentric(geometry);
    geometry.setAttribute("aShellPos", geometry.attributes.position.clone());
    const seam = bucket.vertices.map((vertex) => {
      const mask = vertexMask[vertex];
      return Number((mask & (mask - 1)) !== 0);
    });
    geometry.setAttribute("aSeam", new THREE.Float32BufferAttribute(seam, 1));
    const edgesGeo = new THREE.EdgesGeometry(geometry, 27);
    edgesGeo.setAttribute("aShellPos", edgesGeo.attributes.position.clone());
    geometry.computeBoundingBox();
    const shellBounds = geometry.boundingBox!;
    const chunkUniforms = {
      uChunkBuild: { value: 1 },
      uDecodeReveal: { value: 1 },
      uChunkMin: { value: shellBounds.min.clone() },
      uChunkSize: { value: shellBounds.getSize(new THREE.Vector3()).max(minimumSize) },
      uChunkCentroid: { value: centroid },
    };
    geometry.translate(-centroid.x, -centroid.y, -centroid.z);
    edgesGeo.translate(-centroid.x, -centroid.y, -centroid.z);
    geometry.computeBoundingSphere();
    const bounds = geometry.boundingBox!;
    const size = bounds.getSize(new THREE.Vector3()).addScalar(0.044);
    const box = new THREE.BoxGeometry(size.x, size.y, size.z);
    const cage = new THREE.LineSegments(new THREE.EdgesGeometry(box),
      new THREE.LineBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    box.dispose();
    cage.position.copy(bounds.getCenter(new THREE.Vector3()));
    const edges = new THREE.LineSegments(edgesGeo, createChunkEdgesMaterial(uniforms, chunkUniforms));
    const part = new THREE.Group();
    const { material, uNearFade, uPartColor, uSignalChunk } = createAlloy(uniforms, chunkUniforms);
    const surface = new THREE.Mesh(geometry, material);
    surface.userData.chunkIndex = index;
    part.position.copy(centroid);
    part.add(surface, edges, cage);
    return [{
      index, part, surface, material, uNearFade, uPartColor, uSignalChunk,
      uChunkBuild: chunkUniforms.uChunkBuild, uDecodeReveal: chunkUniforms.uDecodeReveal,
      centroid, direction: centroid.clone().normalize(), cage, edges,
      radius: geometry.boundingSphere!.radius + geometry.boundingSphere!.center.length(),
      cageRadius: bounds.getCenter(new THREE.Vector3()).length() + size.length() / 2,
    }];
  });

  const chunkTriangles = buckets.map((bucket) => bucket.positions.length / 9);
  const triangles = chunkTriangles.reduce((total, count) => total + count, 0);
  return { chunks, triangles, chunkTriangles, vertices: lengthSteps * crossSteps };
}

function machinedArc(radius: number, thickness: number, depth: number, arcs: readonly Arc[]) {
  const profile = [
    [-0.5, -0.3], [-0.5, 0.3], [-0.32, 0.5], [0.31, 0.5],
    [0.5, 0.26], [0.5, -0.26], [0.29, -0.5], [-0.31, -0.5],
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const [start, end] of arcs) {
    const segments = Math.max(2, Math.ceil((end - start) * 16));
    const ringSize = profile.length;
    // Each profile edge has its own normal, rotated smoothly around the arc.
    for (let j = 0; j < ringSize; j++) {
      const [radial, axial] = profile[j];
      const [nextRadial, nextAxial] = profile[(j + 1) % ringSize];
      const dr = (nextRadial - radial) * thickness;
      const dy = (nextAxial - axial) * depth;
      const length = Math.hypot(dr, dy);
      const first = positions.length / 3;
      for (let i = 0; i <= segments; i++) {
        const angle = THREE.MathUtils.lerp(start, end, i / segments);
        const cos = Math.cos(angle), sin = Math.sin(angle);
        const r = radius + radial * thickness, nextR = radius + nextRadial * thickness;
        positions.push(r * cos, axial * depth, r * sin, nextR * cos, nextAxial * depth, nextR * sin);
        normals.push(-dy * cos / length, dr / length, -dy * sin / length, -dy * cos / length, dr / length, -dy * sin / length);
      }
      for (let i = 0; i < segments; i++) {
        const row = first + i * 2;
        indices.push(row, row + 2, row + 3, row, row + 3, row + 1);
      }
    }
    if (end - start < turn - 0.001) {
      for (const [angle, side] of [[start, -1], [end, 1]]) {
        const first = positions.length / 3;
        const cos = Math.cos(angle), sin = Math.sin(angle);
        for (const [radial, axial] of profile) {
          const r = radius + radial * thickness;
          positions.push(r * cos, axial * depth, r * sin);
          normals.push(-sin * side, 0, cos * side);
        }
        for (let j = 1; j < ringSize - 1; j++) {
          if (side < 0) indices.push(first, first + j, first + j + 1);
          else indices.push(first, first + j + 1, first + j);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

function radialSegments(radius: number, steps: number, tick: (index: number) => number) {
  const points: number[] = [];
  for (let index = 0; index < steps; index++) {
    const angle = index / steps * turn;
    const inner = radius - tick(index);
    points.push(
      inner * Math.cos(angle), 0.008, inner * Math.sin(angle),
      radius * Math.cos(angle), 0.008, radius * Math.sin(angle),
    );
  }
  return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
}

function traceArcs(radius: number, arcs: readonly Arc[]) {
  const points: number[] = [];
  for (const [start, end] of arcs) {
    const steps = Math.max(2, Math.ceil((end - start) * 32));
    for (let i = 0; i < steps; i++) {
      for (const offset of [i, i + 1]) {
        const a = THREE.MathUtils.lerp(start, end, offset / steps);
        points.push(radius * Math.cos(a), 0.008, radius * Math.sin(a));
      }
    }
  }
  return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
}

function createGimbals(uniforms: Uniforms) {
  const metals = [[ "#4E6075", "#7F8B9A" ], [ "#3A495C", "#697786" ]].map(([darkColor, lightColor]) => {
    const material = new THREE.MeshPhysicalMaterial({ color: darkColor, metalness: 0.8, roughness: 0.29, clearcoat: 0.65, envMapIntensity: 0.61 });
    material.customProgramCacheKey = () => "gimbal-metal";
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uLight = uniforms.uLight;
      shader.fragmentShader = "uniform float uLight;\n" + shader.fragmentShader.replace("#include <opaque_fragment>", [
        "outgoingLight *= min(1.0, mix(1.15, 1.8, uLight) / max(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)), 0.001));",
        "#include <opaque_fragment>",
      ].join("\n"));
    };
    return { material, dark: material.color.clone(), light: new THREE.Color(lightColor) };
  });
  const ticks = new THREE.LineBasicMaterial({ color: "#9DACC0", transparent: true, opacity: 0.66, depthWrite: false });
  const tracer = new THREE.LineBasicMaterial({ color: hot.clone().multiplyScalar(3.1), transparent: true, opacity: 0.76, depthWrite: false });
  const marker = new THREE.MeshBasicMaterial({ color: hot.clone().multiplyScalar(3.7) });
  const primary = new THREE.Group();
  const secondary = new THREE.Group();
  const tertiary = new THREE.Group();

  primary.add(
    new THREE.Mesh(machinedArc(3.14, 0.092, 0.082, [[0.06, 0.88], [1.02, 2.53], [2.73, 4.42], [4.59, 6.14]]), metals[0].material),
    new THREE.LineSegments(radialSegments(3.09, 72, (index) => index % 6 === 0 ? 0.25 : index % 3 === 0 ? 0.16 : 0.087), ticks),
    new THREE.LineSegments(traceArcs(2.8, [[0.17, 1.49], [1.65, 3.29], [3.49, 5.96]]), ticks),
    new THREE.LineSegments(traceArcs(3.205, [[0.85, 1.01], [2.18, 2.51], [4.59, 5.63]]), tracer),
    new THREE.Mesh(machinedArc(3.14, 0.021, 0.098, [[4.94, 5.29]]), marker),
  );
  secondary.add(
    new THREE.Mesh(machinedArc(3.02, 0.055, 0.053, [[0.12, 1.28], [1.53, 2.72], [2.91, 4.1], [4.28, 6.16]]), metals[1].material),
    new THREE.LineSegments(traceArcs(3.09, [[0.13, 1.05], [1.2, 2.78], [3.0, 4.38], [4.56, 5.88]]), ticks),
    new THREE.LineSegments(traceArcs(3.13, [[1.28, 1.47], [4.52, 4.7], [5.73, 6.14]]), tracer),
  );
  tertiary.add(
    new THREE.LineSegments(traceArcs(3.45, [[0.1, 0.67], [0.76, 1.52], [1.73, 2.9], [3.13, 4.1], [4.22, 5.36], [5.53, 6.21]]), ticks),
    new THREE.LineSegments(radialSegments(3.47, 36, (index) => index % 3 === 0 ? 0.1 : 0.045), ticks),
  );

  const axesMaterial = new THREE.LineBasicMaterial({ color: "#9AC3E2", transparent: true, opacity: 0, depthWrite: false });
  const axes = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position",
    new THREE.Float32BufferAttribute([
      -3.55, 0, 0, 3.55, 0, 0,
      0, -2.85, 0, 0, 2.85, 0,
      0, 0, -3.55, 0, 0, 3.55,
    ], 3),
  ), axesMaterial);

  return { primary, secondary, tertiary, metals, ticks, tracer, marker, axes, axesMaterial };
}

function pointGeometry(points: number[], heat: number[], sizes: number[]) {
  return new THREE.BufferGeometry()
    .setAttribute("position", new THREE.Float32BufferAttribute(points, 3))
    .setAttribute("aHeat", new THREE.Float32BufferAttribute(heat, 1))
    .setAttribute("aSize", new THREE.Float32BufferAttribute(sizes, 1));
}

function latticeGeometry() {
  const points = [], heat = [], sizes = [];
  for (let x = -6; x <= 6; x++) {
    for (let y = -6; y <= 6; y++) {
      for (let z = -6; z <= 6; z++) {
        const distance = Math.hypot(x, y, z);
        if (Math.abs(x) + Math.abs(y) + Math.abs(z) > 13 || distance < 2.3) continue;
        points.push(x * latticeStep, y * latticeStep, z * latticeStep);
        heat.push(1 - THREE.MathUtils.smoothstep(distance, 3.1, 6.35));
        sizes.push(distance < 4.4 ? 3.3 : 2.65);
      }
    }
  }
  return pointGeometry(points, heat, sizes);
}

export function createDust(uniforms: Uniforms) {
  let seed = 1093;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const points = [], heat = [], sizes = [];
  for (let i = 0; i < 470; i++) {
    const close = i < 140;
    const radius = close ? 3.45 + random() * 2.6 : 5 + random() * 22;
    const angle = random() * turn;
    points.push(Math.cos(angle) * radius, (random() - 0.5) * (close ? 6 : 13), Math.sin(angle) * radius);
    heat.push(close ? random() * 1.03 : random() * 0.79);
    sizes.push(0.8 + random() * (close ? 2.5 : 2));
  }
  return new THREE.Points(pointGeometry(points, heat, sizes), createPointShader(uniforms, false));
}

export function createSculpture(uniforms: Uniforms) {
  const group = new THREE.Group();
  const shell = new THREE.Group();
  const { chunks, triangles, chunkTriangles, vertices } = createChunks(uniforms);
  shell.add(...chunks.map(({ part }) => part));
  group.add(shell);

  const crystal = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 1).scale(0.79, 1.17, 0.79), createCrystalShader(uniforms));
  crystal.geometry.computeVertexNormals();
  addBarycentric(crystal.geometry);
  const carrier = new THREE.Group();
  carrier.add(crystal);
  const coronaMaterial = new THREE.MeshBasicMaterial({ color: signal.clone().multiplyScalar(3.5) });
  const corona = new THREE.Mesh(new THREE.TorusGeometry(0.94, 0.014, 5, 76, turn - 0.9), coronaMaterial);
  const innerCorona = new THREE.Mesh(new THREE.TorusGeometry(0.79, 0.017, 5, 64, turn - 1.4), coronaMaterial);
  corona.rotation.x = 1.08;
  innerCorona.rotation.y = 1.19;
  carrier.add(corona, innerCorona);
  group.add(carrier);

  const gimbal = createGimbals(uniforms);
  group.add(gimbal.primary, gimbal.secondary, gimbal.tertiary, gimbal.axes);
  const lattice = new THREE.Points(latticeGeometry(), createPointShader(uniforms, true));
  group.add(lattice);
  const scan = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 6.2).rotateX(-Math.PI / 2), createScanShader(uniforms));
  group.add(scan);

  const darkAlloy = new THREE.Color("#1C1F26");
  const lightAlloy = new THREE.Color("#5E6875");
  const darkTicks = new THREE.Color("#A6BDD2");
  const lightTicks = new THREE.Color("#2B3D50");
  const cadTicks = new THREE.Color("#E0EFFB");
  const lightCadTicks = new THREE.Color("#1D4F78");
  const lightTickBlend = new THREE.Color();
  const darkCage = new THREE.Color("#87A4AF");
  const lightCage = new THREE.Color("#426B7B");
  const lightSignalCage = new THREE.Color("#B64513");
  const darkAxes = gimbal.axesMaterial.color.clone();
  const lightAxes = new THREE.Color("#2F5B80");
  const darkTracer = gimbal.tracer.color.clone();
  const lightTracer = signal.clone().multiplyScalar(1.10);
  const darkMarker = gimbal.marker.color.clone();
  const lightMarker = signal.clone().multiplyScalar(1.25);
  const darkCorona = coronaMaterial.color.clone();
  const lightCorona = signal.clone().multiplyScalar(1.20);
  const chunkMeshes = chunks.map(({ surface }) => surface);
  const chunkByIndex = new Map(chunks.map((chunk) => [chunk.index, chunk]));
  let effectiveMode: DisplayMode = "AUTO";
  const pickables: THREE.Mesh[] = [];
  group.traverse((part) => {
    part.renderOrder = 2;
    if (part instanceof THREE.Mesh && part !== scan) pickables.push(part);
  });

  function update(
    time: number, progress: number, mode: DisplayMode, { f3mf, mqlt }: SceneInput,
    { chunkBuilds, domStall, scanProgress, decodeReveals }: {
      chunkBuilds: readonly number[]; domStall: boolean; scanProgress: number; decodeReveals: readonly number[];
    }, dt: number,
  ) {
    effectiveMode = mode;
    const { lerp } = THREE.MathUtils;
    const { uLight, uQuilt, uWire, uScan, uScanY, uSplit, uVertexColor } = uniforms;
    const light = uLight.value, quilt = uQuilt.value, wire = uWire.value, scanAmount = uScan.value;
    const splitMix = uSplit.value;
    const vertexColor = scanAmount * uVertexColor.value;
    uniforms.uDomStall.value = Number(domStall);
    uScanY.value = lerp(-2.9, 2.9, scanProgress);
    scan.visible = !domStall && scanAmount > 0.015 && scanProgress > 0.005 && scanProgress < 0.995;
    scan.material.uniforms.uScanOpacity.value = 1 - THREE.MathUtils.smoothstep(scanProgress, .95, .995);
    shell.rotation.set(1.03 - quilt * 0.20, -0.34 + time * 0.108 + progress * 0.42, -0.29 + quilt * 0.24);
    const quiltSep = quilt * splitMix * 2.0;
    const selectedChunk = chunkByIndex.get(mqlt.selectedChunk);
    const selectedPart = mode === "MQLT" ? mqlt.selectedChunk : mode === "3MF" ? f3mf.selectedPart : null;
    let bound = Math.max(3.59, scan.visible ? Math.hypot(2.92, uScanY.value) : 0);
    for (const chunk of chunks) {
      const { index, part, material, uPartColor, uSignalChunk, centroid, direction, cage, edges, radius, cageRadius } = chunk;
      const [darkPart, lightPart] = partColors[index];
      uPartColor.value.copy(darkPart).lerp(lightPart, light);
      const signalTarget = index === selectedPart ? mode === "MQLT" ? 1 : .45 : 0;
      uSignalChunk.value = dt ? THREE.MathUtils.damp(uSignalChunk.value, signalTarget, 12, dt) : signalTarget;
      material.color.copy(darkAlloy).lerp(lightAlloy, light);
      material.metalness = lerp(lerp(.85, .88, light), lerp(.28, .22, light), vertexColor);
      material.roughness = lerp(lerp(.22, .24, light), lerp(.38, .42, light), vertexColor);
      material.clearcoatRoughness = lerp(.12, .07, light);
      material.envMapIntensity = lerp(1.1, 1.40, light);
      chunk.uChunkBuild.value = chunkBuilds[index];
      const reveal = chunk.uDecodeReveal.value = decodeReveals[index];
      const ease = 1 - (1 - reveal) ** 3;
      const burstOffset = quilt * (1 - ease) * 0.42;
      part.position.copy(centroid).addScaledVector(direction, quiltSep + burstOffset);
      part.rotation.set(
        direction.z * quiltSep * 0.14,
        direction.x * quiltSep * 0.18,
        -direction.y * quiltSep * 0.17,
      );
      const pending = quilt > 0.05 && reveal <= 0.01;
      chunk.surface.visible = !pending;
      const selected = chunk === selectedChunk;
      cage.material.color.copy(selected ? hot : darkCage).lerp(selected ? lightSignalCage : lightCage, light);
      const opacity = selected ? lerp(.65, .80, splitMix) : lerp(.10, .34, splitMix);
      cage.material.opacity = quilt * lerp(.10, opacity, reveal);
      cage.visible = quilt > 0.02;
      edges.visible = !pending && quilt + wire > 0.02;
      bound = Math.max(bound, part.position.length() + (cage.visible ? cageRadius : radius));
    }
    if (selectedChunk) uniforms.uHighlightPos.value.copy(selectedChunk.part.position);
    for (const { material, dark, light: pale } of gimbal.metals) {
      material.color.copy(dark).lerp(pale, light);
      material.metalness = lerp(.80, .90, light);
      material.roughness = lerp(.29, .22, light);
      material.envMapIntensity = lerp(.61, 1.20, light);
    }
    lightTickBlend.copy(lightTicks).lerp(lightCadTicks, wire * 0.6);
    gimbal.ticks.color.copy(darkTicks).lerp(cadTicks, wire * 0.6).lerp(lightTickBlend, light);
    gimbal.ticks.opacity = lerp(.54, .62, light) + wire * 0.38;
    gimbal.primary.rotation.set(0.32 - wire * 0.20, -0.32 + time * 0.13, -0.52 + wire * 0.29);
    gimbal.secondary.rotation.set(1.02 + quilt * 0.17, 0.24 - time * 0.083, 0.51);
    gimbal.tertiary.rotation.set(0.07, 0.13 + time * 0.047, -0.03);
    gimbal.axes.visible = wire > 0.02;
    gimbal.axesMaterial.opacity = wire * lerp(.33, .50, light);
    gimbal.axesMaterial.color.copy(darkAxes).lerp(lightAxes, light);
    gimbal.tracer.opacity = 0.70 + wire * 0.18;
    gimbal.tracer.color.copy(darkTracer).lerp(lightTracer, light);
    gimbal.marker.color.copy(darkMarker).lerp(lightMarker, light);
    coronaMaterial.color.copy(darkCorona).lerp(lightCorona, light);
    corona.rotation.z = time * 0.45;
    innerCorona.rotation.z = -time * 0.62;
    lattice.rotation.copy(shell.rotation);
    lattice.visible = quilt > 0.015;
    carrier.rotation.set(-0.15, time * -0.35, 0.28);
    crystal.scale.setScalar(1 + Math.sin(time * 2.2) * 0.045 + quilt * splitMix * 0.22);
    scan.position.y = uScanY.value;
    return bound;
  }

  const world = new THREE.Vector3();
  function fadeNearChunks(camera: THREE.PerspectiveCamera) {
    const separating = uniforms.uQuilt.value * uniforms.uSplit.value > .025;
    for (const { part, surface, uNearFade, radius, cage, edges } of chunks) {
      world.setFromMatrixPosition(part.matrixWorld);
      const nearest = world.distanceTo(camera.position) - radius * group.scale.x;
      const alpha = separating ? THREE.MathUtils.smoothstep(nearest, 0.8, 1.8) : 1;
      uNearFade.value = alpha;
      surface.visible &&= alpha > .002;
      cage.visible &&= alpha > .5;
      edges.visible &&= alpha > .5;
    }
  }

  function pinPosition(index: number | null, target: THREE.Vector3, time: number) {
    const chunk = index === null ? undefined : chunkByIndex.get(index);
    if (chunk) return target.setFromMatrixPosition(chunk.part.matrixWorld);
    if (!scan.visible) return target.setFromMatrixPosition(group.matrixWorld);
    const angle = time * 1.25;
    return scan.localToWorld(target.set(2.77 * Math.cos(angle), 0, 2.77 * Math.sin(angle)));
  }

  return {
    group, triangles, vertices, chunks: chunks.length, chunkTriangles, chunkMeshes, update, fadeNearChunks, pinPosition, pickables,
    canPickChunk(index: number) {
      const chunk = chunkByIndex.get(index);
      return !!chunk && chunk.surface.visible && chunk.uNearFade.value >= .15 &&
        (effectiveMode !== "MQLT" || chunk.uDecodeReveal.value >= .2);
    },
  };
}
