import React from "react";
import * as THREE from "three";
import { ArmPose } from "../types/agrover";

/**
 * Evaluate 3-DOF forward kinematics in ROS base_link frame and detect
 * self-collision with the 450x240x140 mm chassis deck or rear seed hopper.
 */
export function checkArmSelfCollision(pose: ArmPose): boolean {
  const yaw = (pose.yawDeg * Math.PI) / 180;
  const sh = (pose.shoulderDeg * Math.PI) / 180;
  const el = (pose.elbowDeg * Math.PI) / 180;

  // Shoulder joint in base_link frame: (0.145, 0, 0.144)
  const sx = 0.145;
  const sz = 0.144;
  const r1 = 0.13 * Math.cos(sh);
  const zElbow = sz - 0.13 * Math.sin(sh);

  const rTip = r1 + 0.125 * Math.cos(sh + el);
  const zTip = zElbow - 0.125 * Math.sin(sh + el);
  const xTip = sx + rTip * Math.cos(yaw);
  const yTip = rTip * Math.sin(yaw);

  // Check collision against chassis envelope (x in [-0.225, 0.225], y in [-0.12, 0.12], z < 0.085)
  const hitsChassis =
    xTip > -0.225 &&
    xTip < 0.225 &&
    Math.abs(yTip) < 0.125 &&
    zTip < 0.082;

  // Check collision against rear seed hopper (x in [-0.16, -0.03], y in [-0.06, 0.06], z in [0.06, 0.27])
  const hitsHopper =
    xTip > -0.165 &&
    xTip < -0.025 &&
    Math.abs(yTip) < 0.065 &&
    zTip > 0.06 &&
    zTip < 0.27;

  return hitsChassis || hitsHopper;
}

interface ArmReachEnvelopeProps {
  visible: boolean;
  selfCollision: boolean;
  roverX: number;
  roverZ: number;
  roverYaw: number;
}

export const ArmReachEnvelope: React.FC<ArmReachEnvelopeProps> = ({
  visible,
  selfCollision,
  roverX,
  roverZ,
  roverYaw,
}) => {
  if (!visible) return null;

  // Shoulder origin relative to rover base_footprint: (0.145, 0.299, 0) in Three.js Y-up
  const color = selfCollision ? "#ef4444" : "#22d3ee";

  return (
    <group position={[roverX, 0, roverZ]} rotation={[0, roverYaw, 0]}>
      <group position={[0.145, 0.299, 0]}>
        {/* Outer 255 mm 3-DOF reach shell */}
        <mesh>
          <sphereGeometry args={[0.255, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.85]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={selfCollision ? 0.22 : 0.1}
            wireframe
            depthWrite={false}
          />
        </mesh>
        {/* Inner 95 mm dead-zone keepout */}
        <mesh>
          <sphereGeometry args={[0.095, 18, 14]} />
          <meshBasicMaterial
            color={selfCollision ? "#ef4444" : "#f59e0b"}
            transparent
            opacity={0.14}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>
    </group>
  );
};
