import React, { useMemo } from "react";
import { useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { GraphicsQuality } from "../types/agrover";
import { sampleFarmElevation, TerrainSampleParams } from "../utils/soilTextures";

interface FarmPerimeterProps {
  quality: GraphicsQuality;
  terrainParams: TerrainSampleParams;
}

const TREE_PLACEMENTS: Array<{
  x: number;
  z: number;
  yaw: number;
  scale: number;
}> = [
  { x: -6.8, z: -5.4, yaw: 0.4, scale: 1.35 },
  { x: -2.2, z: -6.2, yaw: 1.7, scale: 1.48 },
  { x: 2.9, z: -5.8, yaw: 2.6, scale: 1.25 },
  { x: 6.9, z: -4.9, yaw: 0.9, scale: 1.42 },
  { x: 7.8, z: -0.6, yaw: 3.8, scale: 1.52 },
  { x: 7.2, z: 4.1, yaw: 5.1, scale: 1.3 },
  { x: 3.4, z: 5.9, yaw: 2.2, scale: 1.45 },
  { x: -1.8, z: 6.3, yaw: 4.4, scale: 1.22 },
  { x: -6.4, z: 5.1, yaw: 1.1, scale: 1.38 },
  { x: -7.9, z: 1.8, yaw: 3.2, scale: 1.46 },
  { x: -8.2, z: -2.4, yaw: 5.7, scale: 1.28 },
  { x: 9.8, z: -7.4, yaw: 1.5, scale: 1.65 },
  { x: -9.6, z: -8.1, yaw: 4.1, scale: 1.6 },
  { x: 9.4, z: 7.6, yaw: 2.9, scale: 1.58 },
];

export const FarmPerimeter: React.FC<FarmPerimeterProps> = ({
  quality,
  terrainParams,
}) => {
  const treeGltf = useGLTF("./models/environment/perimeter_tree.glb");
  const fenceMaps = useTexture({
    map: "./textures/wood/fence_diff_1k.jpg",
    normalMap: "./textures/wood/fence_nor_gl_1k.jpg",
    roughnessMap: "./textures/wood/fence_rough_1k.jpg",
  });

  useMemo(() => {
    for (const tex of [fenceMaps.map, fenceMaps.normalMap, fenceMaps.roughnessMap]) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1, 2);
      tex.anisotropy = 4;
    }
    fenceMaps.map.colorSpace = THREE.SRGBColorSpace;
  }, [fenceMaps]);

  const preparedTreeProto = useMemo(() => {
    const clone = treeGltf.scene.clone(true);
    clone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std) continue;
        if (std.name.includes("leaves")) {
          std.transparent = false;
          std.alphaTest = 0.42;
          std.depthWrite = true;
          std.side = THREE.DoubleSide;
          std.roughness = Math.max(std.roughness ?? 0.65, 0.58);
        } else {
          std.roughness = Math.max(std.roughness ?? 0.85, 0.78);
        }
        std.needsUpdate = true;
      }
    });
    return clone;
  }, [treeGltf.scene]);

  const visibleTrees = useMemo(() => {
    const count = quality === "ultra" ? TREE_PLACEMENTS.length : quality === "high" ? 10 : 6;
    return TREE_PLACEMENTS.slice(0, count).map((t, i) => ({
      ...t,
      y: sampleFarmElevation(t.x, t.z, terrainParams) - 0.04,
      instanceObj: preparedTreeProto.clone(true),
      key: `tree_${i}`,
    }));
  }, [quality, terrainParams, preparedTreeProto]);

  // Weathered timber fence border around the active agricultural plot (leaves -X entry gate open)
  const fencePosts = useMemo(() => {
    const pts: [number, number][] = [];
    const xs = [-4.2, -2.8, -1.4, 0.0, 1.4, 2.8, 4.2];
    for (const x of xs) {
      pts.push([x, -3.2], [x, 3.2]);
    }
    const zsSide = [-1.6, 0.0, 1.6];
    for (const z of zsSide) {
      pts.push([4.2, z]);
    }
    pts.push([-4.2, -1.6], [-4.2, 1.6]); // gate flanks
    return pts.map(([x, z], idx) => ({
      id: idx,
      x,
      z,
      y: sampleFarmElevation(x, z, terrainParams),
      tiltX: Math.sin(idx * 2.1) * 0.025,
      tiltZ: Math.cos(idx * 1.7) * 0.025,
    }));
  }, [terrainParams]);

  const fenceRails = useMemo(() => {
    const segs: Array<{
      mx: number;
      my: number;
      mz: number;
      len: number;
      yaw: number;
      pitch: number;
    }> = [];
    const addSpan = (x1: number, z1: number, x2: number, z2: number) => {
      const y1 = sampleFarmElevation(x1, z1, terrainParams);
      const y2 = sampleFarmElevation(x2, z2, terrainParams);
      const len = Math.hypot(x2 - x1, z2 - z1);
      const yaw = -Math.atan2(z2 - z1, x2 - x1);
      const pitch = Math.atan2(y2 - y1, len);
      for (const h of [0.32, 0.62]) {
        segs.push({
          mx: (x1 + x2) / 2,
          my: (y1 + y2) / 2 + h,
          mz: (z1 + z2) / 2,
          len,
          yaw,
          pitch,
        });
      }
    };
    const xs = [-4.2, -2.8, -1.4, 0.0, 1.4, 2.8, 4.2];
    for (let i = 0; i < xs.length - 1; i++) {
      addSpan(xs[i], -3.2, xs[i + 1], -3.2);
      addSpan(xs[i], 3.2, xs[i + 1], 3.2);
    }
    const eastZs = [-3.2, -1.6, 0.0, 1.6, 3.2];
    for (let i = 0; i < eastZs.length - 1; i++) {
      addSpan(4.2, eastZs[i], 4.2, eastZs[i + 1]);
    }
    addSpan(-4.2, -3.2, -4.2, -1.6);
    addSpan(-4.2, 1.6, -4.2, 3.2);
    return segs;
  }, [terrainParams]);

  return (
    <group>
      {visibleTrees.map((tr) => (
        <primitive
          key={tr.key}
          object={tr.instanceObj}
          position={[tr.x, tr.y, tr.z]}
          rotation={[0, tr.yaw, 0]}
          scale={[tr.scale, tr.scale, tr.scale]}
        />
      ))}

      {/* Weathered Wooden Field Fence Posts */}
      {fencePosts.map((p) => (
        <mesh
          key={`fp_${p.id}`}
          position={[p.x, p.y + 0.38, p.z]}
          rotation={[p.tiltX, (p.id * 0.7) % Math.PI, p.tiltZ]}
          castShadow
          receiveShadow
        >
          <cylinderGeometry args={[0.042, 0.05, 0.82, 10]} />
          <meshStandardMaterial
            map={fenceMaps.map}
            normalMap={fenceMaps.normalMap}
            roughnessMap={fenceMaps.roughnessMap}
            roughness={0.92}
            metalness={0.02}
          />
        </mesh>
      ))}

      {/* Split Timber Horizontal Rails */}
      {fenceRails.map((r, i) => (
        <mesh
          key={`fr_${i}`}
          position={[r.mx, r.my, r.mz]}
          rotation={[0, r.yaw, r.pitch]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[r.len, 0.065, 0.032]} />
          <meshStandardMaterial
            map={fenceMaps.map}
            normalMap={fenceMaps.normalMap}
            roughnessMap={fenceMaps.roughnessMap}
            roughness={0.9}
            metalness={0.02}
          />
        </mesh>
      ))}
    </group>
  );
};

useGLTF.preload("./models/environment/perimeter_tree.glb");
