import React, { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { BOM_COMPONENTS } from "../data/bomCatalog";
import { ComponentId, RoverTelemetry } from "../types/agrover";

interface CameraFocusRigProps {
  farmMode: boolean;
  hasSelection: boolean;
  focusRequest: { id: ComponentId; seq: number } | null;
  telemetryRef: React.MutableRefObject<RoverTelemetry>;
  orbitRef: React.RefObject<OrbitControlsImpl | null>;
}

export const CameraFocusRig: React.FC<CameraFocusRigProps> = ({
  farmMode,
  hasSelection,
  focusRequest,
  telemetryRef,
  orbitRef,
}) => {
  const { camera } = useThree();
  const activeTimer = useRef(0);
  const desiredTarget = useRef(new THREE.Vector3());
  const desiredCamPos = useRef(new THREE.Vector3());

  useEffect(() => {
    if (!focusRequest) return;
    const comp = BOM_COMPONENTS[focusRequest.id];
    if (!comp) return;

    const t = telemetryRef.current;
    const [lx, ly, lz] = comp.focusLocal;
    const cosY = Math.cos(t.yaw);
    const sinY = Math.sin(t.yaw);
    const wx = t.x + lx * cosY + lz * sinY;
    const wy = t.elevationY - t.wheelSinkageM + ly;
    const wz = t.z - lx * sinY + lz * cosY;

    desiredTarget.current.set(wx, wy, wz);
    const offset = new THREE.Vector3(
      lx >= 0 ? 0.3 : -0.28,
      0.24,
      lz >= 0 ? 0.32 : -0.3
    );
    desiredCamPos.current.copy(desiredTarget.current).add(offset);
    activeTimer.current = 0.75;
  }, [focusRequest, telemetryRef]);

  useFrame((_, rawDelta) => {
    if (!orbitRef.current) return;
    const dt = Math.min(rawDelta, 0.05);

    if (activeTimer.current > 0) {
      activeTimer.current = Math.max(0, activeTimer.current - dt);
      const k = Math.min(1, dt * 8.5);
      orbitRef.current.target.lerp(desiredTarget.current, k);
      camera.position.lerp(desiredCamPos.current, k);
      orbitRef.current.update();
    } else if (farmMode && !hasSelection) {
      const t = telemetryRef.current;
      if (Number.isFinite(t.x) && Number.isFinite(t.z) && Number.isFinite(t.elevationY)) {
        const prevTarget = orbitRef.current.target.clone();
        const nextY = t.elevationY - t.wheelSinkageM + 0.16;
        orbitRef.current.target.set(t.x, nextY, t.z);
        // Move camera in lockstep with rover displacement so user orbit offset is preserved cleanly
        const delta = orbitRef.current.target.clone().sub(prevTarget);
        if (delta.lengthSq() < 4.0) {
          camera.position.add(delta);
        }
        orbitRef.current.update();
      }
    }
  });

  return null;
};
