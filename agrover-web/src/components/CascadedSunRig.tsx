import React, { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { CSM } from "three/examples/jsm/csm/CSM.js";

interface CascadedSunRigProps {
  sunDirection: [number, number, number];
  shadowMapSize?: number;
  cascades?: number;
  maxFar?: number;
}

/**
 * Three.js Cascaded Shadow Maps (CSM) rig for sub-centimeter close shadows
 * under tires/arm/leaves plus long-range field shadows across distant crop rows.
 */
export const CascadedSunRig: React.FC<CascadedSunRigProps> = ({
  sunDirection,
  shadowMapSize = 2048,
  cascades = 3,
  maxFar = 16,
}) => {
  const { scene, camera } = useThree();
  const csmRef = useRef<CSM | null>(null);
  const patchedMatsRef = useRef<Set<THREE.Material>>(new Set());

  useEffect(() => {
    const dir = new THREE.Vector3(...sunDirection).normalize();
    const csm = new CSM({
      maxFar,
      cascades,
      mode: "practical",
      parent: scene,
      shadowMapSize,
      lightDirection: dir,
      camera,
      lightIntensity: 2.25,
    });

    for (const light of csm.lights) {
      light.color.set("#ffe8c2");
      light.shadow.bias = -0.00025;
      light.shadow.normalBias = 0.018;
    }

    const patchMaterial = (mat: THREE.Material) => {
      if (patchedMatsRef.current.has(mat)) return;
      if (
        !(
          mat instanceof THREE.MeshStandardMaterial ||
          mat instanceof THREE.MeshPhysicalMaterial ||
          mat instanceof THREE.MeshLambertMaterial ||
          mat instanceof THREE.MeshPhongMaterial
        )
      ) {
        return;
      }
      patchedMatsRef.current.add(mat);
      const prevCompile = mat.onBeforeCompile;
      const prevKey = mat.customProgramCacheKey;
      mat.userData._origCompile = prevCompile;
      mat.userData._origCacheKey = prevKey;

      csm.setupMaterial(mat);
      const csmCompile = mat.onBeforeCompile;

      mat.onBeforeCompile = (shader, renderer) => {
        if (csmCompile) csmCompile.call(mat, shader, renderer);
        if (prevCompile) prevCompile.call(mat, shader, renderer);
      };
      mat.customProgramCacheKey = () =>
        `csm-${prevKey ? prevKey.call(mat) : "std"}`;
      mat.needsUpdate = true;
    };

    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.material) return;
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach(patchMaterial);
      } else {
        patchMaterial(mesh.material);
      }
    });

    csmRef.current = csm;

    return () => {
      csm.remove();
      csm.dispose();
      patchedMatsRef.current.forEach((mat) => {
        if (mat.userData._origCompile) {
          mat.onBeforeCompile = mat.userData._origCompile;
        }
        if (mat.userData._origCacheKey) {
          mat.customProgramCacheKey = mat.userData._origCacheKey;
        }
        delete mat.userData._origCompile;
        delete mat.userData._origCacheKey;
        mat.needsUpdate = true;
      });
      patchedMatsRef.current.clear();
      csmRef.current = null;
    };
  }, [scene, camera, shadowMapSize, cascades, maxFar, sunDirection]);

  useFrame(() => {
    if (csmRef.current) {
      csmRef.current.update();
    }
  });

  return null;
};
