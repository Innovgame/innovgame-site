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

  float sweepDistance(vec2 screen, float phase) {
    return screen.y + 0.30 * (screen.x - 0.5) - mix(-0.28, 1.29, phase);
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
          (1.0 - channel * mix(0.67, 0.72, uLight)) *
          (1.0 - plates * mix(0.56, 0.55, uLight));
        diffuseColor.rgb *= mix(mix(0.88, 1.1, brushed), mix(0.84, 1.12, brushed), uLight);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.61, 0.23, 0.09) * 0.65, vec3(0.70, 0.24, 0.08), uLight), inlay * 0.73);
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
        vec3 alloy = outgoingLight * min(1.0, mix(0.76, 2.2, uLight) / max(dot(outgoingLight, HDR_LUMINANCE), 0.001));
        vec3 cadDark = vec3(0.010, 0.017, 0.032) +
          (alloy * 0.19 + triangleLine * vec3(0.20, 0.31, 0.46) + uEmber * traces * 0.35);
        vec3 ceramic = vec3(0.50, 0.54, 0.59) + alloy * 0.12;
        vec3 cadLight = mix(ceramic, vec3(0.018, 0.062, 0.140), triangleLine * 0.92) + uSignal * traces * 0.30;
        vec3 cad = mix(cadDark, cadLight, uLight);
        outgoingLight = mix(alloy + etched * uEmber, cad, uWire);
        outgoingLight += uSignal * sectionHalo * 0.31 + mix(uEmber * 4.4, uSignal * 2.2, uLight) * sectionEdge;
        outgoingLight += uQuilt * (1.0 - uWire) * triangleLine * vec3(0.041, 0.070, 0.092);
        outgoingLight += uSignalChunk * uQuilt * uSignal * (0.33 + 0.16 * triangleLine);
        vec2 screen = gl_FragCoord.xy / uViewport;
        vec2 wipe = sweepLight(sweepDistance(screen, uWipe));
        vec2 parkedWipe = sweepLight(sweepDistance(screen, 1.0));
        outgoingLight += mix(uEmber * (parkedWipe.x * 2.3 + parkedWipe.y * 0.28), uSignal * (wipe.x * 1.4 + wipe.y * 0.16), uLight);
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
      uniform float uTime, uWire, uScan, uScanY, uLight;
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
        vec3 body = mix(hot, uSignal * vec3(0.92, 0.62, 0.55), uLight);
        float gain = mix(1.0, 0.46, uLight);
        vec3 energy = body * (0.43 + facet * 0.48 + mix(2.9, 1.6, uLight) * rim + mix(1.7, 2.2, uLight) * contour) * pulse * gain;
        energy += mix(uEmber * 1.2, uSignal * 0.8, uLight) * exp(-abs(vLocal.y - uScanY) * 27.0) * uScan;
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
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `
      varying vec2 vPlane;
      void main() {
        vPlane = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uScan, uTime, uLight;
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
        float alpha = (ring * mix(0.48, 0.78, uLight) + inner * mix(0.16, 0.34, uLight) +
          divisions * mix(0.20, 0.42, uLight) + halo * mix(0.12, 0.05, uLight) +
          grid * mix(0.055, 0.09, uLight)) * uScan;
        float aDark = min(alpha, 0.9);
        float aLight = min(alpha * 1.35, 0.92);
        vec3 glow = mix(uSignal, uEmber, tracer) * (2.6 + tracer * 2.0);
        vec3 ink = mix(vec3(0.381, 0.045, 0.006), uSignal, tracer);
        // Convert before premultiplying, including when rendering directly without the HDR composer.
        #ifdef TONE_MAPPING
          glow = toneMapping(glow);
          ink = toneMapping(ink);
        #endif
        glow = linearToOutputTexel(vec4(glow, 1.0)).rgb;
        ink = linearToOutputTexel(vec4(ink, 1.0)).rgb;
        gl_FragColor = vec4(mix(glow * aDark, ink * aLight, uLight), aLight * uLight);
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
      uniform vec3 uSignal, uEmber;
      varying float vHeat, vDepth;
      void main() {
        float disc = length(gl_PointCoord - 0.5) * 2.0;
        float skirt = exp(-3.2 * disc * disc) * (1.0 - smoothstep(0.58, 1.0, disc));
        float spark = 0.76 + 0.24 * sin(vHeat * 23.0 + uTime * 1.65);
        vec3 silver = mix(vec3(0.48, 0.67, 0.88), vec3(0.13, 0.24, 0.35), uLight);
        vec3 warm = mix(uEmber * (1.7 + uLattice), uSignal * (0.95 + 0.25 * uLattice), uLight);
        vec3 tint = mix(silver, warm, smoothstep(0.42, 0.79, vHeat));
        float dustFade = smoothstep(2.0, 6.0, vDepth) * (1.0 - smoothstep(13.0, 28.0, vDepth));
        float alpha = mix(dustFade * 0.68 * mix(1.0, 0.6, uLight), uQuilt * 0.92, uLattice);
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
      uniform vec3 uSignal, uEmber, uRoomFrom, uRoomTo;
      varying vec2 vScreen;
      ${sweep}
      void main() {
        vec2 p = (vScreen - uHotspot) * vec2(uAspect, 1.0);
        float halo = exp(-dot(p * vec2(1.04, 1.42), p) * 5.5);
        float wipeDistance = sweepDistance(vScreen, uWipe);
        vec2 wipe = sweepLight(wipeDistance);
        vec2 parkedWipe = sweepLight(sweepDistance(vScreen, 1.0));
        vec3 room = mix(uRoomFrom, uRoomTo, 1.0 - smoothstep(-0.105, 0.012, wipeDistance));
        float horizon = exp(-abs(vScreen.y - mix(0.32, 0.43, room.z)) * 9.0);
        // The weighted screen corners are at radius .65, where the light vignette reaches full strength.
        float falloff = smoothstep(0.28, mix(0.79, 0.65, uLight), length((vScreen - 0.5) * vec2(1.0, 0.82)));
        float amberAir = exp(-4.0 * length(p - vec2(0.29, -0.27)));
        vec3 darkRoom = vec3(0.008, 0.009, 0.012) + halo * vec3(0.058, 0.064, 0.074);
        darkRoom += horizon * vec3(0.009, 0.012, 0.016);
        darkRoom += room.x * (amberAir * vec3(0.112, 0.032, 0.010) + halo * vec3(0.016, 0.001, -0.008));
        darkRoom += room.y * halo * vec3(-0.033, -0.014, 0.022);
        darkRoom += room.z * (0.55 * halo + 0.65 * horizon) * vec3(0.020, 0.034, 0.059);
        darkRoom *= 1.0 - falloff * 0.45;
        vec3 lightRoom = vec3(0.73, 0.81, 0.94);
        lightRoom += halo * vec3(0.72, 0.79, 0.74);
        lightRoom += horizon * vec3(0.030, 0.030, 0.026);
        lightRoom += room.x * (amberAir * vec3(0.16, 0.05, -0.06) + vec3(0.02, 0.0, -0.03));
        lightRoom += room.y * (halo * vec3(-0.10, -0.03, 0.02) + vec3(-0.03, -0.01, 0.0));
        lightRoom += room.z * (vec3(-0.06, -0.03, 0.02) + horizon * vec3(-0.05, -0.01, 0.03));
        lightRoom *= 1.0 - falloff * 0.34;
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
        vec3 light = mix(darkRoom, lightRoom, uLight) + grain * mix(0.006, 0.012, uLight);
        light += uEmber * (parkedWipe.x * 0.66 + parkedWipe.y * 0.21) * (1.0 - uLight);
        light = mix(light, uSignal * 0.85, uLight * (wipe.x * 0.9 + wipe.y * 0.18));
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
        float r2 = dot(vFloor, vFloor);
        float groundShadow = mix(exp(-r2 * 0.22) * 0.30,
          (exp(-r2 * 0.55) * 0.62 + exp(-r2 * 0.16) * 0.38) * 0.44, uLight);
        float etched = (grid(0.52) * 0.10 + grid(2.6) * 0.14 + floorMark * 0.17) * extent;
        etched *= mix(0.06 + 0.13 * uScan, 1.35, uWire) * mix(1.0, 1.7, uLight);
        vec3 tint = mix(vec3(0.25, 0.43, 0.60), vec3(0.045, 0.10, 0.19), uLight);
        vec3 shadowInk = mix(vec3(0.0), vec3(0.030, 0.042, 0.060), uLight);
        float a = etched + groundShadow;
        gl_FragColor = vec4((tint * etched + shadowInk * groundShadow) / max(a, 0.001), min(a, 0.85));
        ${output}
      }
    `,
  });
}
