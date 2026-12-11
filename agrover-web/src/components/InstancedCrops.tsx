import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CropPlant } from "../types/agrover";
import { sampleFarmElevation, TerrainSampleParams } from "../utils/soilTextures";

interface InstancedCropsProps {
  farmMode: boolean;
  farmCrops: CropPlant[];
  benchPlants: CropPlant[];
  terrainParams?: TerrainSampleParams;
}

function createCurvedLeafGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.054, 0.11, 4, 6);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, 0.055);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const t = z / 0.11;
    const widthScale = Math.sin(Math.pow(t, 0.65) * Math.PI);
    pos.setX(i, x * (0.35 + 0.92 * widthScale));
    const archY = Math.sin(t * Math.PI * 0.85) * 0.026 - t * t * 0.013;
    const midribFold = Math.abs(x) * 0.24;
    pos.setY(i, archY + midribFold);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildExtendedFieldPlants(corePlants: CropPlant[]): CropPlant[] {
  const all = [...corePlants];
  const extraRowZs = [-2.1, -3.15, 2.1, 3.15];
  const xs = [
    -4.4, -3.85, -3.3, -2.75, -2.2, -1.65, -1.1, -0.55, 0, 0.55, 1.1, 1.65,
    2.2, 2.75, 3.3, 3.85, 4.4,
  ];
  let id = 0;

  for (let r = 0; r < extraRowZs.length; r++) {
    const rz = extraRowZs[r];
    for (let c = 0; c < xs.length; c++) {
      const x = xs[c];
      const code = (r * 5 + c * 7) % 13;
      const kind: CropPlant["kind"] =
        code === 3 ? "weed" : code === 9 ? "dry" : "healthy";
      all.push({
        id: `bg_${id++}`,
        x,
        z: rz + (c % 2 === 0 ? 0.24 : -0.24),
        rowIdx: r + 3,
        kind,
        moisturePct: kind === "dry" ? 16 : 36,
        tempC: 24,
        scale: 0.88 + (c % 4) * 0.08,
      });
    }
  }
  return all;
}

/**
 * Attach 2D simplex-noise wind wave shader so realistic wind gusts ripple
 * organically across stems and backlit leaves while roots stay anchored.
 */
function attachSimplexWindShader(
  material: THREE.Material,
  timeUniform: { value: number },
  swayScale: number
): void {
  material.customProgramCacheKey = () => `agrover-simplex-wind-${swayScale}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uSway = { value: swayScale };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
         uniform float uTime;
         uniform float uSway;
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
         float hFactor = clamp(instWorld.y / 0.34, 0.0, 1.0);
         float bend = hFactor * hFactor * uSway;
         vec2 windCoord = instWorld.xz * 0.65 - vec2(uTime * 0.55, uTime * 0.25);
         float gust = snoise2d(windCoord);
         float flutter = snoise2d(instWorld.xz * 2.4 + vec2(uTime * 1.4, -uTime * 0.9)) * 0.35;
         transformed.x += bend * (gust * 0.032 + flutter * 0.012);
         transformed.z += bend * (gust * 0.021 - flutter * 0.009);`
      );
  };
}

export const InstancedCrops: React.FC<InstancedCropsProps> = ({
  farmMode,
  farmCrops,
  benchPlants,
  terrainParams,
}) => {
  const plants = useMemo(
    () => (farmMode ? buildExtendedFieldPlants(farmCrops) : benchPlants),
    [farmMode, farmCrops, benchPlants]
  );

  const timeUniform = useMemo(() => ({ value: 0 }), []);

  const stemGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.008, 0.017, 0.31, 8, 4);
    g.translate(0, 0.155, 0);
    return g;
  }, []);
  const leafGeo = useMemo(() => createCurvedLeafGeometry(), []);
  const markerGeo = useMemo(() => new THREE.OctahedronGeometry(0.022, 0), []);

  const stemMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.02 });
    attachSimplexWindShader(m, timeUniform, 0.7);
    return m;
  }, [timeUniform]);

  // MeshPhysicalMaterial for backlit leaf translucency / subsurface glow
  const leafMat = useMemo(() => {
    const m = new THREE.MeshPhysicalMaterial({
      roughness: 0.48,
      metalness: 0.02,
      sheen: 0.55,
      sheenRoughness: 0.45,
      sheenColor: new THREE.Color("#bef264"),
      transmission: 0.16,
      thickness: 0.014,
      ior: 1.4,
      emissive: new THREE.Color("#14532d"),
      emissiveIntensity: 0.12,
      side: THREE.DoubleSide,
    });
    attachSimplexWindShader(m, timeUniform, 1.2);
    return m;
  }, [timeUniform]);

  const markerMat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      roughness: 0.45,
      emissive: new THREE.Color("#7f1d1d"),
      emissiveIntensity: 0.3,
    });
    attachSimplexWindShader(m, timeUniform, 1.2);
    return m;
  }, [timeUniform]);

  const stemRef = useRef<THREE.InstancedMesh>(null);
  const midLeafRef = useRef<THREE.InstancedMesh>(null);
  const topLeafRef = useRef<THREE.InstancedMesh>(null);
  const markerRef = useRef<THREE.InstancedMesh>(null);

  const midLeavesPerPlant = 6;
  const topLeavesPerPlant = 4;
  const stressedCount = useMemo(
    () => plants.filter((p) => p.kind !== "healthy").length,
    [plants]
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const stems = stemRef.current;
    const midLeaves = midLeafRef.current;
    const topLeaves = topLeafRef.current;
    const markers = markerRef.current;
    if (!stems || !midLeaves || !topLeaves) return;

    let midIdx = 0;
    let topIdx = 0;
    let markIdx = 0;

    plants.forEach((p, idx) => {
      const groundY = farmMode ? sampleFarmElevation(p.x, p.z, terrainParams) : 0.02;
      const sc = p.scale;

      dummy.position.set(p.x, groundY, p.z);
      dummy.rotation.set(0, (idx * 1.1) % (Math.PI * 2), 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      stems.setMatrixAt(idx, dummy.matrix);

      if (p.kind === "healthy") color.set("#15803d");
      else if (p.kind === "weed") color.set("#65a30d");
      else color.set("#78350f");
      stems.setColorAt(idx, color);

      for (let l = 0; l < midLeavesPerPlant; l++) {
        const tierLow = l < 2;
        const h = (tierLow ? 0.068 + l * 0.022 : 0.165 + (l - 2) * 0.022) * sc;
        const ang = l * ((Math.PI * 2) / midLeavesPerPlant) + idx * 0.7;
        const leafScale = sc * (tierLow ? 0.72 : p.kind === "weed" ? 1.12 : 1.05);

        dummy.position.set(p.x, groundY + h, p.z);
        dummy.rotation.set(tierLow ? 0.35 : 0.25, ang, 0);
        dummy.scale.set(
          p.kind === "weed" ? leafScale * 0.65 : leafScale,
          leafScale,
          leafScale
        );
        dummy.updateMatrix();
        midLeaves.setMatrixAt(midIdx, dummy.matrix);

        if (p.kind === "healthy") color.set(tierLow ? "#16a34a" : "#22c55e");
        else if (p.kind === "weed") color.set("#eab308");
        else color.set("#a16207");
        midLeaves.setColorAt(midIdx, color);
        midIdx++;
      }

      for (let l = 0; l < topLeavesPerPlant; l++) {
        const h = (0.275 + (l % 2) * 0.025) * sc;
        const ang = l * ((Math.PI * 2) / topLeavesPerPlant) + 0.5 + idx * 0.4;
        const leafScale = sc * 0.92;

        dummy.position.set(p.x, groundY + h, p.z);
        dummy.rotation.set(0.18, ang, 0);
        dummy.scale.set(leafScale, leafScale, leafScale);
        dummy.updateMatrix();
        topLeaves.setMatrixAt(topIdx, dummy.matrix);

        if (p.kind === "healthy") color.set("#4ade80");
        else if (p.kind === "weed") color.set("#facc15");
        else color.set("#ca8a04");
        topLeaves.setColorAt(topIdx, color);
        topIdx++;
      }

      if (markers && p.kind !== "healthy") {
        dummy.position.set(
          p.x,
          groundY + (p.kind === "weed" ? 0.33 * sc : 0.2 * sc),
          p.z
        );
        dummy.rotation.set(0, idx, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        markers.setMatrixAt(markIdx, dummy.matrix);
        color.set(p.kind === "weed" ? "#ef4444" : "#f59e0b");
        markers.setColorAt(markIdx, color);
        markIdx++;
      }
    });

    stems.instanceMatrix.needsUpdate = true;
    if (stems.instanceColor) stems.instanceColor.needsUpdate = true;
    midLeaves.instanceMatrix.needsUpdate = true;
    if (midLeaves.instanceColor) midLeaves.instanceColor.needsUpdate = true;
    topLeaves.instanceMatrix.needsUpdate = true;
    if (topLeaves.instanceColor) topLeaves.instanceColor.needsUpdate = true;
    if (markers && stressedCount > 0) {
      markers.instanceMatrix.needsUpdate = true;
      if (markers.instanceColor) markers.instanceColor.needsUpdate = true;
    }
  }, [plants, farmMode, stressedCount, terrainParams]);

  useFrame((_, delta) => {
    timeUniform.value += Math.min(delta, 0.05);
  });

  return (
    <group>
      <instancedMesh
        ref={stemRef}
        key={`stems_${plants.length}`}
        args={[stemGeo, stemMat, plants.length]}
        castShadow
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={midLeafRef}
        key={`mid_${plants.length}`}
        args={[leafGeo, leafMat, plants.length * midLeavesPerPlant]}
        castShadow
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={topLeafRef}
        key={`top_${plants.length}`}
        args={[leafGeo, leafMat, plants.length * topLeavesPerPlant]}
        castShadow
        receiveShadow
        frustumCulled={false}
      />
      {stressedCount > 0 && (
        <instancedMesh
          ref={markerRef}
          key={`mark_${stressedCount}`}
          args={[markerGeo, markerMat, stressedCount]}
          castShadow
          frustumCulled={false}
        />
      )}
    </group>
  );
};
