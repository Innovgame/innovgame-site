import * as THREE from "three";
import { site } from "../../data/site";
import { createWordShader } from "./shaders";
import type { createShaderUniforms } from "./shaders";
import { wordWidth } from "./stageLayout";
import type { StageBox } from "./stageLayout";

type Uniforms = ReturnType<typeof createShaderUniforms>;

export function createStageWord(uniforms: Uniforms) {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const context = canvas.getContext("2d");
  if (!context) return;

  const font = getComputedStyle(document.documentElement).getPropertyValue("--font-ui").trim();
  context.font = "900 960px " + font;
  const text = site.owner;
  const bounds = context.measureText(text);
  const left = bounds.actualBoundingBoxLeft, right = bounds.actualBoundingBoxRight;
  const ascent = bounds.actualBoundingBoxAscent, descent = bounds.actualBoundingBoxDescent;
  const scale = Math.min(1984 / Math.max(1, left + right), 960 / Math.max(1, ascent + descent));
  context.translate(canvas.width / 2, canvas.height / 2);
  context.scale(scale, scale);
  context.fillStyle = "#fff";
  context.fillText(text, (left - right) / 2, (ascent - descent) / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), createWordShader(uniforms, texture));
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  const center = new THREE.Vector3();

  return {
    mesh,
    texture,
    update(
      camera: THREE.PerspectiveCamera, box: StageBox, opacity: number,
      width: number, height: number, radius: number, parallax: { x: number; y: number },
    ) {
      mesh.visible = opacity > .002 && wordWidth(box) > 1;
      if (!mesh.visible) return;

      const exit = 1 - opacity;
      const initialWidth = width < 768 ? .96 : .93;
      const pixelWidth = wordWidth(box) * THREE.MathUtils.lerp(initialWidth, .985, exit);
      const distance = radius + 3.45 + exit * 1.65;
      const x = (box.left + box.right) / 2 - parallax.x * pixelWidth * .011;
      const y = (box.top + box.bottom) / 2 + parallax.y * pixelWidth * .008;
      center.set(x / width * 2 - 1, 1 - y / height * 2, 0).applyMatrix4(camera.projectionMatrixInverse);
      mesh.position.copy(center.multiplyScalar(-distance / center.z).applyMatrix4(camera.matrixWorld));
      mesh.quaternion.copy(camera.quaternion);
      const worldWidth = pixelWidth * distance * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / height;
      mesh.scale.set(worldWidth, worldWidth / 2, 1);
      mesh.material.uniforms.uWordOpacity.value = opacity;
    },
  };
}
