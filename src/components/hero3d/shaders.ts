import * as THREE from "three";

const signal = new THREE.Color("#F26A2E");
const ember = new THREE.Color("#FF8A4C");

export function createShaderUniforms() {
  return {
    uTime: { value: 0 },
    uLight: { value: 0 },
    uScan: { value: 0 },
    uScanY: { value: 0 },
    uQuilt: { value: 0 },
    uWire: { value: 0 },
    uWipe: { value: 1 },
    uRoomFrom: { value: new THREE.Vector3() },
    uRoomTo: { value: new THREE.Vector3() },
    uViewport: { value: new THREE.Vector2(1, 1) },
    uPixelRatio: { value: 1 },
    uSignal: { value: signal },
    uEmber: { value: ember },
  };
}

type StageUniforms = ReturnType<typeof createShaderUniforms>;

const output = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const luminance = "vec3(0.2126, 0.7152, 0.0722)";

const sweep = `
  uniform float uWipe;

  float sweepDistance(vec2 screen) {
    return screen.y + 0.30 * (screen.x - 0.5) - mix(-0.28, 1.29, uWipe);
  }

  vec2 sweepLight(float distanceToWipe) {
    float gap = abs(distanceToWipe);
    float edge = 1.0 - smoothstep(0.001, 0.0022 + fwidth(distanceToWipe), gap);
    float glow = exp(-gap * 59.0);
    return vec2(edge, glow);
  }
`;

export function createAlloy(uniforms: StageUniforms, signalChunk: boolean) {
  const material = new THREE.MeshPhysicalMaterial({
    color: "#1C1F26",
    metalness: 0.85,
    roughness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.1,
  });

  material.customProgramCacheKey = () => "sculpture-alloy";
  material.onBeforeCompile = (shader) => {
    const { uLight, uScan, uScanY, uQuilt, uWire, uSignal, uEmber, uWipe, uViewport } = uniforms;
    Object.assign(shader.uniforms, { uLight, uScan, uScanY, uQuilt, uWire, uSignal, uEmber, uWipe, uViewport });
    shader.uniforms.uSignalChunk = { value: Number(signalChunk) };
    shader.vertexShader = `
      attribute vec3 barycentric;
      varying vec3 vBarycentric, vSculptWorld;
      varying vec2 vMachining;
    ` + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vBarycentric = barycentric;
      vMachining = uv;
      vSculptWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
    `);
    shader.fragmentShader = `
      uniform float uLight, uScan, uScanY, uQuilt, uWire, uSignalChunk;
      uniform vec3 uSignal, uEmber;
      uniform vec2 uViewport;
      varying vec3 vBarycentric, vSculptWorld;
      varying vec2 vMachining;
      ${sweep}

      float cut(float distanceToCut, float width) {
        return 1.0 - smoothstep(width, width + max(fwidth(distanceToCut), 0.001), abs(distanceToCut));
      }
    ` + shader.fragmentShader
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        float groove = abs(fract(vMachining.y * 3.0 + 0.28) - 0.5);
        float channel = cut(groove, 0.085);
        float plates = cut(sin(vMachining.x * 56.5487), 0.025);
        float brushed = 0.5 + 0.5 * sin(vMachining.x * 5500.0 + sin(vMachining.y * 68.0) * 0.4);
        brushed = mix(brushed, 0.5, smoothstep(0.00008, 0.0008, fwidth(vMachining.x)));
        float inlay = cut(vMachining.y - 0.25, 0.010);
        diffuseColor.rgb *= mix(1.85, 1.0, uLight) *
          (1.0 - channel * mix(0.67, 0.45, uLight)) *
          (1.0 - plates * mix(0.56, 0.38, uLight));
        diffuseColor.rgb *= mix(0.88, 1.1, brushed);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.61, 0.23, 0.09) * mix(0.65, 0.95, uLight), inlay * 0.73);
        diffuseColor.rgb = mix(diffuseColor.rgb, uSignal * 0.75, uSignalChunk * uQuilt * 0.78);
      `)
      .replace("#include <opaque_fragment>", `
        float slice = vSculptWorld.y - uScanY;
        float sectionEdge = cut(slice, 0.018) * uScan;
        float sectionHalo = exp(-abs(slice) * 13.0) * uScan;
        float traces = cut(groove - 0.085, 0.009) * smoothstep(-0.18, 0.1, sin(vMachining.x * 56.5487));
        float etched = traces * (0.10 + 0.75 * sectionHalo) + inlay * 0.07;
        vec3 edgeAA = smoothstep(vec3(0.0), max(fwidth(vBarycentric) * 1.22, vec3(0.001)), vBarycentric);
        float triangleLine = 1.0 - min(min(edgeAA.x, edgeAA.y), edgeAA.z);
        vec3 alloy = outgoingLight * min(1.0, 0.76 / max(dot(outgoingLight, HDR_LUMINANCE), 0.001));
        vec3 cad = mix(vec3(0.010, 0.017, 0.032), vec3(0.115, 0.147, 0.176), uLight);
        cad += alloy * 0.19 + triangleLine * mix(vec3(0.20, 0.31, 0.46), vec3(-0.095, -0.124, -0.142), uLight) + uEmber * traces * 0.35;
        outgoingLight = mix(alloy + etched * uEmber, cad, uWire);
        outgoingLight += uSignal * sectionHalo * 0.31 + uEmber * sectionEdge * 4.4;
        outgoingLight += uQuilt * (1.0 - uWire) * triangleLine * vec3(0.041, 0.070, 0.092);
        outgoingLight += uSignalChunk * uQuilt * uSignal * (0.33 + 0.16 * triangleLine);
        vec2 wipe = sweepLight(sweepDistance(gl_FragCoord.xy / uViewport));
        outgoingLight += uEmber * (wipe.x * 2.3 + wipe.y * 0.28);
        #include <opaque_fragment>
      `.replace("HDR_LUMINANCE", luminance));
  };

  return material;
}

export function createCrystalShader(uniforms: StageUniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 vLocal, vNormalView, vView;
      void main() {
        vLocal = position;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vView = -view.xyz;
        vNormalView = normalMatrix * normal;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      uniform float uTime, uWire, uScan, uScanY;
      uniform vec3 uSignal, uEmber;
      varying vec3 vLocal, vNormalView, vView;

      float hash(vec3 p) {
        return fract(sin(dot(p, vec3(91.7, 191.3, 37.7))) * 43758.5453);
      }

      float smoothNoise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        vec4 lower = vec4(hash(i), hash(i + vec3(1, 0, 0)), hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)));
        vec4 upper = vec4(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)));
        vec4 corners = mix(lower, upper, f.z);
        return mix(mix(corners.x, corners.y, f.x), mix(corners.z, corners.w, f.x), f.y);
      }

      void main() {
        vec3 n = normalize(vNormalView);
        float rim = pow(1.0 - max(0.0, dot(n, normalize(vView))), 2.9);
        float turbulence = smoothNoise(vLocal * 5.7 + vec3(0.0, uTime * 0.62, 0.0));
        turbulence += 0.28 * smoothNoise(vLocal * 12.0 - vec3(0.0, uTime * 0.38, 0.0));
        float stripe = abs(fract(vLocal.y * 8.0 - uTime * 0.37 + turbulence * 1.46) - 0.5);
        float contour = 1.0 - smoothstep(0.045, 0.045 + max(fwidth(stripe), 0.014), stripe);
        float facet = max(0.0, dot(n, normalize(vec3(0.12, 0.84, 0.4))));
        float pulse = 0.88 + 0.12 * sin(uTime * 2.2);
        vec3 hot = mix(uSignal, uEmber, clamp(rim + contour, 0.0, 1.0));
        vec3 energy = hot * (0.43 + facet * 0.48 + 2.9 * rim + 1.7 * contour) * pulse;
        energy += uEmber * exp(-abs(vLocal.y - uScanY) * 27.0) * uScan * 1.2;
        gl_FragColor = vec4(energy * mix(1.0, 0.68, uWire), 1.0);
        ${output}
      }
    `,
  });
}

export function createScanShader(uniforms: StageUniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vPlane;
      void main() {
        vPlane = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uScan, uTime;
      uniform vec3 uSignal, uEmber;
      varying vec2 vPlane;
      void main() {
        float radius = length(vPlane);
        float a = atan(vPlane.y, vPlane.x);
        float ring = 1.0 - smoothstep(0.009, 0.018 + fwidth(radius), abs(radius - 2.77));
        float inner = 1.0 - smoothstep(0.004, 0.013 + fwidth(radius), abs(radius - 2.64));
        float divisions = step(0.66, cos(a * 72.0)) * smoothstep(2.63, 2.68, radius) * (1.0 - smoothstep(2.89, 2.92, radius));
        float tracer = pow(0.5 + 0.5 * cos(a - uTime * 1.25), 7.0);
        vec2 lines = abs(fract(vPlane * 3.2 - 0.5) - 0.5) / max(fwidth(vPlane * 3.2), vec2(0.001));
        float grid = (1.0 - clamp(min(lines.x, lines.y), 0.0, 1.0)) * (1.0 - smoothstep(1.4, 2.74, radius));
        float halo = exp(-abs(radius - 2.76) * 19.0);
        float alpha = (ring * 0.48 + inner * 0.16 + divisions * 0.2 + halo * 0.12 + grid * 0.055) * uScan;
        vec3 tint = mix(uSignal, uEmber, tracer) * (2.6 + tracer * 2.0);
        gl_FragColor = vec4(tint, min(alpha, 0.9));
        ${output}
      }
    `,
  });
}

export function createPointShader(uniforms: StageUniforms, lattice: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uLattice: { value: Number(lattice) } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime, uPixelRatio, uLattice;
      attribute float aHeat, aSize;
      varying float vHeat, vDepth;
      void main() {
        vec3 p = position;
        vec3 drift = vec3(sin(p.y + uTime * 0.19), cos(p.x + uTime * 0.13), sin(p.z + uTime * 0.22));
        p += drift * (1.0 - uLattice) * 0.25;
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        vHeat = aHeat;
        vDepth = -view.z;
        gl_PointSize = uPixelRatio * clamp(aSize * 11.0 / max(vDepth, 1.9), 0.9, mix(5.0, 3.0, uLattice));
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: `
      uniform float uLight, uTime, uQuilt, uLattice;
      uniform vec3 uEmber;
      varying float vHeat, vDepth;
      void main() {
        float disc = length(gl_PointCoord - 0.5) * 2.0;
        float skirt = exp(-3.2 * disc * disc) * (1.0 - smoothstep(0.58, 1.0, disc));
        float spark = 0.76 + 0.24 * sin(vHeat * 23.0 + uTime * 1.65);
        vec3 silver = mix(vec3(0.48, 0.67, 0.88), vec3(0.13, 0.24, 0.35), uLight);
        vec3 tint = mix(silver, uEmber * (1.7 + uLattice), smoothstep(0.42, 0.79, vHeat));
        float dustFade = smoothstep(2.0, 6.0, vDepth) * (1.0 - smoothstep(13.0, 28.0, vDepth));
        float alpha = mix(dustFade * 0.68 * mix(1.0, 0.5, uLight), uQuilt * 0.92, uLattice);
        gl_FragColor = vec4(tint, alpha * skirt * spark);
        ${output}
      }
    `,
  });
}

export function createBackdrop(uniforms: StageUniforms) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      uAspect: { value: 1 },
      uHotspot: { value: new THREE.Vector2(0.67, 0.51) },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 vScreen;
      void main() {
        vScreen = uv;
        gl_Position = vec4(position.xy, 0.9999, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec2 uHotspot;
      uniform float uLight, uAspect;
      uniform vec3 uEmber, uRoomFrom, uRoomTo;
      varying vec2 vScreen;
      ${sweep}
      void main() {
        vec2 p = (vScreen - uHotspot) * vec2(uAspect, 1.0);
        float halo = exp(-dot(p * vec2(1.04, 1.42), p) * 5.5);
        float wipeDistance = sweepDistance(vScreen);
        vec2 wipe = sweepLight(wipeDistance);
        vec3 room = mix(uRoomFrom, uRoomTo, 1.0 - smoothstep(-0.105, 0.012, wipeDistance));
        float horizon = exp(-abs(vScreen.y - mix(0.32, 0.43, room.z)) * 9.0);
        float falloff = smoothstep(0.28, 0.79, length((vScreen - 0.5) * vec2(1.0, 0.82)));
        float amberAir = exp(-4.0 * length(p - vec2(0.29, -0.27)));
        vec3 darkRoom = vec3(0.008, 0.009, 0.012) + halo * vec3(0.058, 0.064, 0.074);
        darkRoom += horizon * vec3(0.009, 0.012, 0.016);
        darkRoom += room.x * (amberAir * vec3(0.112, 0.032, 0.010) + halo * vec3(0.016, 0.001, -0.008));
        darkRoom += room.y * halo * vec3(-0.033, -0.014, 0.022);
        darkRoom += room.z * (0.55 * halo + 0.65 * horizon) * vec3(0.020, 0.034, 0.059);
        darkRoom *= 1.0 - falloff * 0.45;
        vec3 lightRoom = vec3(1.02, 1.05, 1.10) + halo * vec3(0.58, 0.57, 0.52);
        lightRoom += horizon * vec3(0.02, 0.02, 0.02) - falloff * 0.20;
        lightRoom += room.x * amberAir * vec3(0.11, 0.026, -0.045);
        lightRoom += room.y * halo * vec3(-0.092, -0.045, -0.009);
        lightRoom += room.z * horizon * vec3(-0.065, -0.016, 0.021);
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
        vec3 light = mix(darkRoom, lightRoom, uLight) + grain * mix(0.006, 0.008, uLight);
        light += uEmber * (wipe.x * mix(0.66, 2.12, uLight) + wipe.y * mix(0.21, 0.35, uLight));
        gl_FragColor = vec4(light, 1.0);
        ${output}
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  return mesh;
}

export function createWordShader(uniforms: StageUniforms, texture: THREE.CanvasTexture) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uWord: { value: texture }, uWordOpacity: { value: 1 } },
    // Blend in the opaque queue so the word draws between the backdrop and the sculpture.
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    depthWrite: false,
    vertexShader: `
      varying vec2 vWord;
      void main() {
        vWord = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uWord;
      uniform float uLight, uWordOpacity;
      uniform vec2 uViewport;
      uniform vec3 uEmber;
      varying vec2 vWord;
      ${sweep}
      void main() {
        float mask = texture2D(uWord, vWord).a;
        vec2 wipe = sweepLight(sweepDistance(gl_FragCoord.xy / uViewport));
        vec3 tint = mix(vec3(0.35, 0.40, 0.48), vec3(0.035, 0.048, 0.064), uLight);
        tint += uEmber * (wipe.x * 1.55 + wipe.y * 0.50);
        gl_FragColor = vec4(tint, mask * mix(0.19, 0.17, uLight) * uWordOpacity);
        ${output}
      }
    `,
  });
}

export function createFloorShader(uniforms: StageUniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vFloor;
      void main() {
        vFloor = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uLight, uScan, uWire;
      varying vec2 vFloor;
      float grid(float spacing) {
        vec2 scaled = vFloor / spacing;
        vec2 d = abs(fract(scaled - 0.5) - 0.5) / max(fwidth(scaled), vec2(0.0001));
        return 1.0 - min(min(d.x, d.y), 1.0);
      }
      void main() {
        float radius = length(vFloor);
        float extent = 1.0 - smoothstep(3.0, 18.0, radius);
        float floorMark = 1.0 - smoothstep(0.008, 0.018 + fwidth(radius), abs(radius - 3.74));
        float groundShadow = exp(-dot(vFloor, vFloor) * 0.22) * mix(0.3, 0.18, uLight);
        float etched = (grid(0.52) * 0.10 + grid(2.6) * 0.14 + floorMark * 0.17) * extent;
        etched *= mix(0.06 + 0.13 * uScan, 1.35, uWire);
        vec3 tint = mix(vec3(0.25, 0.43, 0.60), vec3(0.12, 0.23, 0.36), uLight);
        gl_FragColor = vec4(tint * etched / max(etched + groundShadow, 0.001), etched + groundShadow);
        ${output}
      }
    `,
  });
}
