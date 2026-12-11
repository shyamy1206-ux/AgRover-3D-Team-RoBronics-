import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { GraphicsQuality, TireTrackStamp } from "../types/agrover";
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
 * Scatter thousands of GPU-instanced pebbles, grass tufts, dry stalks,
 * and weed sprigs along furrow edges and surrounding field margins.
 */
export const InstancedGroundClutter: React.FC<InstancedGroundClutterProps> = ({
  quality,
  rowZs,
  terrainParams,
}) => {
  const counts = useMemo(() => {
    if (quality === "ultra") {
      return { pebbles: 950, grass: 720, stalks: 350, weeds: 220 };
    }
    if (quality === "high") {
      return { pebbles: 450, grass: 350, stalks: 160, weeds: 100 };
    }
    return { pebbles: 200, grass: 160, stalks: 70, weeds: 45 };
  }, [quality]);

  const pebbleGeo = useMemo(() => new THREE.DodecahedronGeometry(0.011, 0), []);
  const grassGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(0.008, 0.055, 4);
    g.translate(0, 0.0275, 0);
    return g;
  }, []);
  const stalkGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.0025, 0.004, 0.085, 5);
    g.translate(0, 0.0425, 0);
    return g;
  }, []);
  const weedGeo = useMemo(() => {
    const g = new THREE.OctahedronGeometry(0.016, 0);
    g.translate(0, 0.014, 0);
    return g;
  }, []);

  const pebbleMat = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0.04 }),
    []
  );
  const grassMat = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.02 }),
    []
  );
  const stalkMat = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.0 }),
    []
  );
  const weedMat = useMemo(
    () => new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.02 }),
    []
  );

  const pebbleRef = useRef<THREE.InstancedMesh>(null);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const stalkRef = useRef<THREE.InstancedMesh>(null);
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
          if (Math.abs(dz) < 0.13) {
            z = rz + (dz >= 0 ? 0.17 : -0.17);
          }
        }
      }
      return [x, z];
    };

    if (pebbleRef.current) {
      for (let i = 0; i < counts.pebbles; i++) {
        const [x, z] = pickFieldXY(i + 10, false);
        const y = sampleFarmElevation(x, z, terrainParams);
        const s = 0.5 + pseudoRand(i * 3.1) * 1.1;
        dummy.position.set(x, y + 0.002, z);
        dummy.rotation.set(
          pseudoRand(i * 4.2) * Math.PI,
          pseudoRand(i * 5.7) * Math.PI,
          pseudoRand(i * 6.9) * Math.PI
        );
        dummy.scale.set(s * 1.2, s * 0.65, s);
        dummy.updateMatrix();
        pebbleRef.current.setMatrixAt(i, dummy.matrix);

        const shade = 0.25 + pseudoRand(i * 7.3) * 0.24;
        color.setRGB(shade * 1.05, shade * 0.92, shade * 0.78);
        pebbleRef.current.setColorAt(i, color);
      }
      pebbleRef.current.instanceMatrix.needsUpdate = true;
      if (pebbleRef.current.instanceColor) pebbleRef.current.instanceColor.needsUpdate = true;
    }

    if (grassRef.current) {
      for (let i = 0; i < counts.grass; i++) {
        const [x, z] = pickFieldXY(i + 2000, true);
        const y = sampleFarmElevation(x, z, terrainParams);
        const s = 0.7 + pseudoRand(i * 2.3) * 0.95;
        dummy.position.set(x, y, z);
        dummy.rotation.set(
          (pseudoRand(i * 3.7) - 0.5) * 0.35,
          pseudoRand(i * 5.1) * Math.PI * 2,
          (pseudoRand(i * 6.3) - 0.5) * 0.35
        );
        dummy.scale.set(s, s * (0.8 + pseudoRand(i * 8.1) * 0.7), s);
        dummy.updateMatrix();
        grassRef.current.setMatrixAt(i, dummy.matrix);

        color.setHSL(0.24 + pseudoRand(i * 9.2) * 0.07, 0.52, 0.28 + pseudoRand(i * 4.4) * 0.14);
        grassRef.current.setColorAt(i, color);
      }
      grassRef.current.instanceMatrix.needsUpdate = true;
      if (grassRef.current.instanceColor) grassRef.current.instanceColor.needsUpdate = true;
    }

    if (stalkRef.current) {
      for (let i = 0; i < counts.stalks; i++) {
        const [x, z] = pickFieldXY(i + 5000, true);
        const y = sampleFarmElevation(x, z, terrainParams);
        const s = 0.75 + pseudoRand(i * 4.9) * 0.85;
        dummy.position.set(x, y, z);
        dummy.rotation.set(
          (pseudoRand(i * 2.1) - 0.5) * 0.65,
          pseudoRand(i * 3.3) * Math.PI * 2,
          (pseudoRand(i * 7.7) - 0.5) * 0.65
        );
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        stalkRef.current.setMatrixAt(i, dummy.matrix);

        color.setHSL(0.1, 0.38, 0.34 + pseudoRand(i * 1.9) * 0.15);
        stalkRef.current.setColorAt(i, color);
      }
      stalkRef.current.instanceMatrix.needsUpdate = true;
      if (stalkRef.current.instanceColor) stalkRef.current.instanceColor.needsUpdate = true;
    }

    if (weedRef.current) {
      for (let i = 0; i < counts.weeds; i++) {
        const [x, z] = pickFieldXY(i + 8000, true);
        const y = sampleFarmElevation(x, z, terrainParams);
        const s = 0.7 + pseudoRand(i * 3.8) * 0.9;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, pseudoRand(i * 2.9) * Math.PI * 2, 0);
        dummy.scale.set(s * 1.3, s * 0.7, s);
        dummy.updateMatrix();
        weedRef.current.setMatrixAt(i, dummy.matrix);

        color.setHSL(0.18 + pseudoRand(i * 6.1) * 0.06, 0.58, 0.34);
        weedRef.current.setColorAt(i, color);
      }
      weedRef.current.instanceMatrix.needsUpdate = true;
      if (weedRef.current.instanceColor) weedRef.current.instanceColor.needsUpdate = true;
    }
  }, [counts, rowZs, terrainParams]);

  return (
    <group>
      <instancedMesh
        ref={pebbleRef}
        key={`peb_${counts.pebbles}`}
        args={[pebbleGeo, pebbleMat, counts.pebbles]}
        receiveShadow
      />
      <instancedMesh
        ref={grassRef}
        key={`gra_${counts.grass}`}
        args={[grassGeo, grassMat, counts.grass]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={stalkRef}
        key={`stk_${counts.stalks}`}
        args={[stalkGeo, stalkMat, counts.stalks]}
        castShadow
      />
      <instancedMesh
        ref={weedRef}
        key={`wed_${counts.weeds}`}
        args={[weedGeo, weedMat, counts.weeds]}
        castShadow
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
        roughness: 0.72,
        metalness: 0.04,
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
