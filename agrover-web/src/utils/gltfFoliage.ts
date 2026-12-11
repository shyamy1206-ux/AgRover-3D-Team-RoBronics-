import * as THREE from "three";

/**
 * Extract a specific named node's geometry & cloned alpha-cutout PBR material
 * from a Poly Haven .glb scene, optionally attaching world-space wind sway.
 */
export function extractGltfAsset(
  scene: THREE.Object3D,
  nodeName: string,
  opts?: {
    alphaCutout?: boolean;
    windTimeUniform?: { value: number };
    swayScale?: number;
    localTopY?: number;
    cacheTag?: string;
  }
): { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial } {
  let foundMesh: THREE.Mesh | null = null;
  scene.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && obj.name === nodeName) {
      foundMesh = m;
    }
  });
  if (!foundMesh) {
    scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!foundMesh && m.isMesh) foundMesh = m;
    });
  }

  const mesh = foundMesh!;
  const origMat = (
    Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
  ) as THREE.MeshStandardMaterial;
  const mat = origMat.clone();

  if (opts?.alphaCutout) {
    mat.transparent = false;
    mat.alphaTest = 0.42;
    mat.depthWrite = true;
    mat.side = THREE.DoubleSide;
    mat.roughness = Math.max(mat.roughness ?? 0.65, 0.52);
  } else {
    mat.roughness = Math.max(mat.roughness ?? 0.85, 0.72);
  }

  if (opts?.windTimeUniform) {
    const timeUniform = opts.windTimeUniform;
    const swayScale = opts.swayScale ?? 0.9;
    const localTopY = opts.localTopY ?? 0.25;
    const tag = opts.cacheTag ?? nodeName;

    mat.customProgramCacheKey = () => `agrover-glb-wind-${tag}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform;
      shader.uniforms.uSway = { value: swayScale };
      shader.uniforms.uTopY = { value: localTopY };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
           uniform float uTime;
           uniform float uSway;
           uniform float uTopY;
           vec3 mod289_v3(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
           vec2 mod289_v2(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
           vec3 permute_v3(vec3 x) { return mod289_v3(((x * 34.0) + 1.0) * x); }
           float snoise2d(vec2 v) {
             const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
             vec2 i = floor(v + dot(v, C.yy));
             vec2 x0 = v - i + dot(i, C.xx);
             vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
             vec4 x12 = x0.xyxy + C.xxzz;
             x12.xy -= i1;
             i = mod289_v2(i);
             vec3 p = permute_v3(permute_v3(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
             vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
             m = m * m;
             m = m * m;
             vec3 x = 2.0 * fract(p * C.www) - 1.0;
             vec3 h = abs(x) - 0.5;
             vec3 ox = floor(x + 0.5);
             vec3 a0 = x - ox;
             m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
             vec3 g;
             g.x = a0.x * x0.x + h.x * x0.y;
             g.yz = a0.yz * x12.xz + h.yz * x12.yw;
             return 130.0 * dot(m, g);
           }`
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
           vec4 instWorld = vec4(transformed, 1.0);
           #ifdef USE_INSTANCING
             instWorld = instanceMatrix * instWorld;
           #endif
           float hFactor = clamp(transformed.y / max(0.05, uTopY), 0.0, 1.0);
           float bend = hFactor * hFactor * uSway;
           vec2 windCoord = instWorld.xz * 0.65 - vec2(uTime * 0.55, uTime * 0.25);
           float gust = snoise2d(windCoord);
           float flutter = snoise2d(instWorld.xz * 2.4 + vec2(uTime * 1.4, -uTime * 0.9)) * 0.35;
           transformed.x += bend * (gust * 0.024 + flutter * 0.01);
           transformed.z += bend * (gust * 0.016 - flutter * 0.008);`
        );
    };
  }
  mat.needsUpdate = true;
  return { geometry: mesh.geometry, material: mat };
}
