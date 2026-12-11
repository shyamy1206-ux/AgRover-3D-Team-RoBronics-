import * as THREE from "three";

export interface SoilPbrMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2d(xi, yi);
  const b = hash2d(xi + 1, yi);
  const c = hash2d(xi, yi + 1);
  const d = hash2d(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm(x: number, y: number): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    val += amp * valueNoise(x * freq, y * freq);
    freq *= 2.05;
    amp *= 0.5;
  }
  return val;
}

/**
 * Generate seamless procedural PBR maps (albedo, tangent-space normal,
 * bump/displacement, and roughness) for rich loamy agricultural soil.
 */
export function createSoilPbrMaps(resolution = 512): SoilPbrMaps {
  const size = resolution;
  const heightField = new Float32Array(size * size);

  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext("2d")!;
  const aImg = aCtx.createImageData(size, size);

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d")!;
  const bImg = bCtx.createImageData(size, size);

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext("2d")!;
  const rImg = rCtx.createImageData(size, size);

  const normCanvas = document.createElement("canvas");
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext("2d")!;
  const nImg = nCtx.createImageData(size, size);

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const v = py / size;
      const nMacro = fbm(u * 8, v * 8);
      const nClod = fbm(u * 26 + 4.1, v * 26 + 1.7);
      const nMicro = fbm(u * 64 + 9.2, v * 64 + 3.4);
      const nFine = hash2d(px * 0.7, py * 0.7);
      const streak = 0.5 + 0.5 * Math.sin(v * Math.PI * 24 + nMacro * 3.0);

      const height = Math.min(
        1,
        Math.max(0, 0.36 * nClod + 0.3 * nMacro + 0.16 * nMicro + 0.1 * streak + 0.08 * nFine)
      );
      heightField[py * size + px] = height;

      const dryMask = Math.max(0, (height - 0.56) * 2.2);
      const r = Math.round(48 + height * 46 + dryMask * 26);
      const g = Math.round(34 + height * 32 + dryMask * 20);
      const b = Math.round(23 + height * 20 + dryMask * 14);

      const roughVal = Math.round(218 + height * 28);
      const bumpVal = Math.round(height * 255);

      const idx = (py * size + px) * 4;
      aImg.data[idx] = Math.min(255, r);
      aImg.data[idx + 1] = Math.min(255, g);
      aImg.data[idx + 2] = Math.min(255, b);
      aImg.data[idx + 3] = 255;

      bImg.data[idx] = bumpVal;
      bImg.data[idx + 1] = bumpVal;
      bImg.data[idx + 2] = bumpVal;
      bImg.data[idx + 3] = 255;

      rImg.data[idx] = Math.min(255, roughVal);
      rImg.data[idx + 1] = Math.min(255, roughVal);
      rImg.data[idx + 2] = Math.min(255, roughVal);
      rImg.data[idx + 3] = 255;
    }
  }

  // Sobel tangent-space normal map from heightField
  const strength = 3.2;
  for (let py = 0; py < size; py++) {
    const ym = (py - 1 + size) % size;
    const yp = (py + 1) % size;
    for (let px = 0; px < size; px++) {
      const xm = (px - 1 + size) % size;
      const xp = (px + 1) % size;
      const dx = (heightField[py * size + xp] - heightField[py * size + xm]) * strength;
      const dy = (heightField[yp * size + px] - heightField[ym * size + px]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);

      const idx = (py * size + px) * 4;
      nImg.data[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);

  const configureTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(10, 10);
    tex.anisotropy = 8;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configureTex(albedoCanvas, true),
    normalMap: configureTex(normCanvas, false),
    bumpMap: configureTex(bumpCanvas, false),
    roughnessMap: configureTex(roughCanvas, false),
  };
}

export interface TerrainSampleParams {
  rowZs?: number[];
  sideSlopeDeg?: number;
  furrowRoughness?: number;
}

export function sampleFarmElevation(
  x: number,
  z: number,
  params?: TerrainSampleParams
): number {
  const rowZs = params?.rowZs ?? [-1.05, 0.0, 1.05];
  const slopeDeg = params?.sideSlopeDeg ?? 0;
  const roughness = params?.furrowRoughness ?? 0.35;

  let bedBoost = 0;
  const plotMaskX = Math.max(0, Math.min(1, (3.1 - Math.abs(x)) / 0.5));
  if (plotMaskX > 0) {
    for (const rz of rowZs) {
      const dz = z - rz;
      const leftShoulder = Math.exp(-Math.pow((dz - 0.24) / 0.13, 2));
      const rightShoulder = Math.exp(-Math.pow((dz + 0.24) / 0.13, 2));
      const furrowDip = Math.exp(-Math.pow(dz / 0.085, 2));
      bedBoost += (0.032 * (leftShoulder + rightShoulder) - 0.012 * furrowDip) * plotMaskX;
    }
  }

  const roughScale = 0.25 + roughness * 1.45;
  const outerDist = Math.max(0, Math.hypot(x * 0.65, z * 0.85) - 2.2);
  const undulation =
    (0.014 * Math.sin(x * 0.55) * Math.cos(z * 0.65) +
      0.011 * Math.sin(x * 2.1 + z * 1.6) * Math.cos(x * 1.3 - z * 2.2) * (0.25 + roughness) +
      0.008 * Math.sin(x * 1.4 + z * 1.1) * Math.min(1, outerDist * 0.5)) *
    roughScale;

  // True lateral side-slope across the active agricultural plot (clamped gently at outer horizon)
  const slopeTan = Math.tan((slopeDeg * Math.PI) / 180);
  const clampedZ = Math.max(-4.5, Math.min(4.5, z));
  const slopeOffset = -clampedZ * slopeTan * Math.max(0, Math.min(1, (7.0 - Math.abs(z)) / 2.5));

  return bedBoost + undulation + slopeOffset;
}
