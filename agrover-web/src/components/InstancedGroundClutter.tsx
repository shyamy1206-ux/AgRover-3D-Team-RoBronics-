import React, { useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { GraphicsQuality, TireTrackStamp } from "../types/agrover";
import { extractGltfAsset } from "../utils/gltfFoliage";
import { sampleFarmElevation, TerrainSampleParams } from "../utils/soilTextures";

interface InstancedGroundClutterProps {
  quality: GraphicsQuality;
  rowZs: number[];
  terrainParams?: TerrainSampleParams;
}

function pseudoRand(seed: number): number {
  const s = Math.sin(seed * 91.3458) * 47453.5453;
  return s - Math.floor(s);
}

/**
 * Scatter GPU-instanced photoscanned rocks, tufted wild grass clumps,
 * and low margin weeds along furrow shoulders and perimeter borders.
 */
export const InstancedGroundClutter: React.FC<InstancedGroundClutterProps> = ({
  quality,
  rowZs,
  terrainParams,
}) => {
  const rockGltf = useGLTF("./models/environment/field_rock.glb");
  const grassGltf = useGLTF("./models/environment/grass_clump.glb");
  const weedGltf = useGLTF("./models/environment/crop_weed.glb");

  const timeUniform = useMemo(() => ({ value: 0 }), []);

  const counts = useMemo(() => {
    if (quality === "ultra") {
      return { rocks: 320, grass: 520, weeds: 160 };
    }
    if (quality === "high") {
      return { rocks: 180, grass: 280, weeds: 90 };
    }
    return { rocks: 80, grass: 130, weeds: 45 };
  }, [quality]);

  const rockAsset = useMemo(
    () => extractGltfAsset(rockGltf.scene, "stone_01", { alphaCutout: false }),
    [rockGltf.scene]
  );

  const grassAsset = useMemo(
    () =>
      extractGltfAsset(grassGltf.scene, "grass_medium_01_tall_a_LOD0", {
        alphaCutout: true,
        windTimeUniform: timeUniform,
        swayScale: 0.9,
        localTopY: 0.317,
        cacheTag: "clutter-grass",
      }),
    [grassGltf.scene, timeUniform]
  );

  const weedAsset = useMemo(
    () =>
      extractGltfAsset(weedGltf.scene, "weed_plant_02_b_LOD0", {
        alphaCutout: true,
        windTimeUniform: timeUniform,
        swayScale: 0.65,
        localTopY: 0.067,
        cacheTag: "clutter-weed",
      }),
    [weedGltf.scene, timeUniform]
  );

  const rockRef = useRef<THREE.InstancedMesh>(null);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const weedRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const pickFieldXY = (seed: number, avoidFurrowCenter: boolean): [number, number] => {
      let x = (pseudoRand(seed * 1.13 + 1) - 0.5) * 11.0;
      let z = (pseudoRand(seed * 2.71 + 7) - 0.5) * 9.5;
      if (avoidFurrowCenter && Math.abs(x) < 3.0) {
        for (const rz of rowZs) {
          const dz = z - rz;
          if (Math.abs(dz) < 0.14) {
            z = rz + (dz >= 0 ? 0.19 : -0.19);
          }
        }
      }
      return [x, z];
    };

    if (rockRef.current) {
      for (let i = 0; i < counts.rocks; i++) {
        const [x, z] = pickFieldXY(i + 10, false);
        const y = sampleFarmElevation(x, z, terrainParams);
        const s = 0.24 + pseudoRand(i * 3.1) * 0.55;
        dummy.position.set(x, y + 0.002, z);
        dummy.rotation.set(
          (pseudoRand(i * 4.2) - 0.5) * 0.35,
          pseudoRand(i * 5.7) * Math.PI * 2,
          (pseudoRand(i * 6.9) - 0.5) * 0.35
        );
        dummy.scale.set(s * 1.15, s * 0.78, s);
        dummy.updateMatrix();
        rockRef.current.setMatrixAt(i, dummy.matrix);

        const shade = 0.78 + pseudoRand(i * 7.3) * 0.32;
        color.setRGB(shade, shade * 0.96, shade * 0.9);
        rockRef.current.setColorAt(i, color);
      }
      rockRef.current.instanceMatrix.needsUpdate = true;
      if (rockRef.current.instanceColor) rockRef.current.instanceColor.needsUpdate = true;
    }

    if (grassRef.current) {
      for (let i = 0; i < counts.grass; i++) {
        const [x, z] = pickFieldXY(i + 2000, true);
        const y = sampleFarmElevation(x, z, terrainParams);
        const s = 0.42 + pseudoRand(i * 2.3) * 0.65;
        dummy.position.set(x, y - 0.004, z);
        dummy.rotation.set(0, pseudoRand(i * 5.1) * Math.PI * 2, 0);
        dummy.scale.set(s, s * (0.75 + pseudoRand(i * 8.1) * 0.5), s);
        dummy.updateMatrix();
        grassRef.current.setMatrixAt(i, dummy.matrix);

        const gShift = 0.85 + pseudoRand(i * 4.4) * 0.3;
        color.setRGB(gShift * 0.95, gShift, gShift * 0.88);
        grassRef.current.setColorAt(i, color);
      }
      grassRef.current.instanceMatrix.needsUpdate = true;
      if (grassRef.current.instanceColor) grassRef.current.instanceColor.needsUpdate = true;
    }

    if (weedRef.current) {
      for (let i = 0; i < counts.weeds; i++) {
        const [x, z] = pickFieldXY(i + 8000, true);
        const y = sampleFarmElevation(x, z, terrainParams);
        const s = 0.85 + pseudoRand(i * 3.8) * 0.85;
        dummy.position.set(x, y - 0.002, z);
        dummy.rotation.set(0, pseudoRand(i * 2.9) * Math.PI * 2, 0);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        weedRef.current.setMatrixAt(i, dummy.matrix);
        color.set("#ffffff");
        weedRef.current.setColorAt(i, color);
      }
      weedRef.current.instanceMatrix.needsUpdate = true;
      if (weedRef.current.instanceColor) weedRef.current.instanceColor.needsUpdate = true;
    }
  }, [counts, rowZs, terrainParams]);

  useFrame((_, delta) => {
    timeUniform.value += Math.min(delta, 0.05);
  });

  return (
    <group>
      <instancedMesh
        ref={rockRef}
        key={`rocks_${counts.rocks}`}
        args={[rockAsset.geometry, rockAsset.material, counts.rocks]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={grassRef}
        key={`gra_${counts.grass}`}
        args={[grassAsset.geometry, grassAsset.material, counts.grass]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={weedRef}
        key={`wed_${counts.weeds}`}
        args={[weedAsset.geometry, weedAsset.material, counts.weeds]}
        castShadow
        receiveShadow
      />
    </group>
  );
};

interface TireTracksLayerProps {
  tracks: TireTrackStamp[];
  terrainParams?: TerrainSampleParams;
}

const MAX_TREAD_STAMPS = 600;

/**
 * Persistent 3D tire-tread lug impressions stamped behind Agrover's 4 wheels.
 */
export const TireTracksLayer: React.FC<TireTracksLayerProps> = ({
  tracks,
  terrainParams,
}) => {
  const geo = useMemo(() => new THREE.BoxGeometry(0.032, 0.004, 0.056), []);
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#1b120b",
        roughness: 0.62,
        metalness: 0.06,
      }),
    []
  );
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const visible = tracks.slice(-MAX_TREAD_STAMPS);
    mesh.count = visible.length;

    for (let i = 0; i < visible.length; i++) {
      const tr = visible[i];
      const y = sampleFarmElevation(tr.x, tr.z, terrainParams) + 0.0025;
      dummy.position.set(tr.x, y, tr.z);
      dummy.rotation.set(0, tr.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [tracks, terrainParams]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[geo, mat, MAX_TREAD_STAMPS]}
      receiveShadow
      frustumCulled={false}
    />
  );
};

useGLTF.preload("./models/environment/field_rock.glb");
useGLTF.preload("./models/environment/grass_clump.glb");
