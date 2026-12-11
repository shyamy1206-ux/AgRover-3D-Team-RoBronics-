import React, { useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CropPlant } from "../types/agrover";
import { extractGltfAsset } from "../utils/gltfFoliage";
import { sampleFarmElevation, TerrainSampleParams } from "../utils/soilTextures";

interface InstancedCropsProps {
  farmMode: boolean;
  farmCrops: CropPlant[];
  benchPlants: CropPlant[];
  terrainParams?: TerrainSampleParams;
}

function buildExtendedFieldPlants(corePlants: CropPlant[]): CropPlant[] {
  const all = [...corePlants];
  const extraRowZs = [-2.15, -3.2, 2.15, 3.2];
  const xs = [
    -3.85, -3.3, -2.75, -2.2, -1.65, -1.1, -0.55, 0, 0.55, 1.1, 1.65, 2.2, 2.75,
    3.3, 3.85,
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

export const InstancedCrops: React.FC<InstancedCropsProps> = ({
  farmMode,
  farmCrops,
  benchPlants,
  terrainParams,
}) => {
  const healthyGltf = useGLTF("./models/environment/crop_healthy.glb");
  const weedGltf = useGLTF("./models/environment/crop_weed.glb");
  const fernGltf = useGLTF("./models/environment/crop_fern.glb");

  const timeUniform = useMemo(() => ({ value: 0 }), []);

  const nettleAsset = useMemo(
    () =>
      extractGltfAsset(healthyGltf.scene, "nettle_plant_tall_a_LOD0", {
        alphaCutout: true,
        windTimeUniform: timeUniform,
        swayScale: 1.0,
        localTopY: 0.213,
        cacheTag: "crop-nettle",
      }),
    [healthyGltf.scene, timeUniform]
  );

  const weedAsset = useMemo(
    () =>
      extractGltfAsset(weedGltf.scene, "weed_plant_02_a_LOD0", {
        alphaCutout: true,
        windTimeUniform: timeUniform,
        swayScale: 0.85,
        localTopY: 0.064,
        cacheTag: "crop-weed",
      }),
    [weedGltf.scene, timeUniform]
  );

  const fernAsset = useMemo(
    () =>
      extractGltfAsset(fernGltf.scene, "fern_02_b", {
        alphaCutout: true,
        windTimeUniform: timeUniform,
        swayScale: 0.95,
        localTopY: 0.397,
        cacheTag: "crop-fern",
      }),
    [fernGltf.scene, timeUniform]
  );

  const plants = useMemo(
    () => (farmMode ? buildExtendedFieldPlants(farmCrops) : benchPlants),
    [farmMode, farmCrops, benchPlants]
  );

  const cropGroups = useMemo(() => {
    const nettle: CropPlant[] = [];
    const weeds: CropPlant[] = [];
    const ferns: CropPlant[] = [];
    plants.forEach((p, idx) => {
      if (p.kind === "weed") {
        weeds.push(p);
      } else if (idx % 5 === 2 && p.rowIdx > 2) {
        ferns.push(p);
      } else {
        nettle.push(p);
      }
    });
    return { nettle, weeds, ferns };
  }, [plants]);

  const nettleRef = useRef<THREE.InstancedMesh>(null);
  const weedRef = useRef<THREE.InstancedMesh>(null);
  const fernRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (nettleRef.current) {
      cropGroups.nettle.forEach((p, idx) => {
        const groundY = farmMode ? sampleFarmElevation(p.x, p.z, terrainParams) : 0.02;
        const sc = p.scale * 1.48;
        dummy.position.set(p.x, groundY - 0.004, p.z);
        dummy.rotation.set(0, (idx * 1.37) % (Math.PI * 2), 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        nettleRef.current!.setMatrixAt(idx, dummy.matrix);
        color.set(p.kind === "dry" ? "#b89552" : "#ffffff");
        nettleRef.current!.setColorAt(idx, color);
      });
      nettleRef.current.instanceMatrix.needsUpdate = true;
      if (nettleRef.current.instanceColor) nettleRef.current.instanceColor.needsUpdate = true;
    }

    if (weedRef.current) {
      cropGroups.weeds.forEach((p, idx) => {
        const groundY = farmMode ? sampleFarmElevation(p.x, p.z, terrainParams) : 0.02;
        const sc = p.scale * 1.85;
        dummy.position.set(p.x, groundY - 0.002, p.z);
        dummy.rotation.set(0, (idx * 2.13) % (Math.PI * 2), 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        weedRef.current!.setMatrixAt(idx, dummy.matrix);
        color.set("#dbe47a");
        weedRef.current!.setColorAt(idx, color);
      });
      weedRef.current.instanceMatrix.needsUpdate = true;
      if (weedRef.current.instanceColor) weedRef.current.instanceColor.needsUpdate = true;
    }

    if (fernRef.current) {
      cropGroups.ferns.forEach((p, idx) => {
        const groundY = farmMode ? sampleFarmElevation(p.x, p.z, terrainParams) : 0.02;
        const sc = p.scale * 0.72;
        dummy.position.set(p.x, groundY - 0.004, p.z);
        dummy.rotation.set(0, (idx * 1.91) % (Math.PI * 2), 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        fernRef.current!.setMatrixAt(idx, dummy.matrix);
        color.set("#ffffff");
        fernRef.current!.setColorAt(idx, color);
      });
      fernRef.current.instanceMatrix.needsUpdate = true;
      if (fernRef.current.instanceColor) fernRef.current.instanceColor.needsUpdate = true;
    }
  }, [cropGroups, farmMode, terrainParams]);

  useFrame((_, delta) => {
    timeUniform.value += Math.min(delta, 0.05);
  });

  return (
    <group>
      {cropGroups.nettle.length > 0 && (
        <instancedMesh
          ref={nettleRef}
          key={`nettle_${cropGroups.nettle.length}`}
          args={[nettleAsset.geometry, nettleAsset.material, cropGroups.nettle.length]}
          castShadow
          receiveShadow
          frustumCulled={false}
        />
      )}
      {cropGroups.weeds.length > 0 && (
        <instancedMesh
          ref={weedRef}
          key={`weed_${cropGroups.weeds.length}`}
          args={[weedAsset.geometry, weedAsset.material, cropGroups.weeds.length]}
          castShadow
          receiveShadow
          frustumCulled={false}
        />
      )}
      {cropGroups.ferns.length > 0 && (
        <instancedMesh
          ref={fernRef}
          key={`fern_${cropGroups.ferns.length}`}
          args={[fernAsset.geometry, fernAsset.material, cropGroups.ferns.length]}
          castShadow
          receiveShadow
          frustumCulled={false}
        />
      )}
    </group>
  );
};

useGLTF.preload("./models/environment/crop_healthy.glb");
useGLTF.preload("./models/environment/crop_weed.glb");
useGLTF.preload("./models/environment/crop_fern.glb");
