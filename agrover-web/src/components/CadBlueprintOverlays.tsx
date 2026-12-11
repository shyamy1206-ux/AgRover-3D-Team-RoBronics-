import React from "react";
import { Html, Line } from "@react-three/drei";
import { ArmPose, WiringOverlayState } from "../types/agrover";

interface CadBlueprintOverlaysProps {
  visible: boolean;
  showDimensions: boolean;
  assemblyStep: number;
  wiring: WiringOverlayState;
  armPose: ArmPose;
}

const DimCallout: React.FC<{
  start: [number, number, number];
  end: [number, number, number];
  label: string;
  labelPos?: [number, number, number];
  color?: string;
}> = ({ start, end, label, labelPos, color = "#38bdf8" }) => {
  const mid: [number, number, number] = labelPos ?? [
    (start[0] + end[0]) / 2,
    (start[1] + end[1]) / 2,
    (start[2] + end[2]) / 2,
  ];
  return (
    <group>
      <Line points={[start, end]} color={color} lineWidth={1.8} />
      <mesh position={start}>
        <sphereGeometry args={[0.005, 8, 8]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh position={end}>
        <sphereGeometry args={[0.005, 8, 8]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <Html position={mid} center distanceFactor={1.4}>
        <div className="pointer-events-none whitespace-nowrap rounded border border-cyan-400/60 bg-slate-950/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200 shadow">
          {label}
        </div>
      </Html>
    </group>
  );
};

export const CadBlueprintOverlays: React.FC<CadBlueprintOverlaysProps> = ({
  visible,
  showDimensions,
  assemblyStep,
  wiring,
  armPose,
}) => {
  if (!visible) return null;

  // Approximate arm tip in Three.js Y-up coords (x, y, z) for RS485 & Servo routing
  const yaw = (armPose.yawDeg * Math.PI) / 180;
  const sh = (armPose.shoulderDeg * Math.PI) / 180;
  const el = (armPose.elbowDeg * Math.PI) / 180;
  const armBase: [number, number, number] = [0.145, 0.299, 0.0];
  const rElbow = 0.13 * Math.cos(sh);
  const elbowPos: [number, number, number] = [
    armBase[0] + rElbow * Math.cos(yaw),
    armBase[1] - 0.13 * Math.sin(sh),
    armBase[2] - rElbow * Math.sin(yaw),
  ];
  const rTip = rElbow + 0.11 * Math.cos(sh + el);
  const tipPos: [number, number, number] = [
    armBase[0] + rTip * Math.cos(yaw),
    armBase[1] - 0.13 * Math.sin(sh) - 0.11 * Math.sin(sh + el),
    armBase[2] - rTip * Math.sin(yaw),
  ];

  // Key board locations in Three.js Y-up (Y_three = BASE_LINK_Z + z_ros, Z_three = -y_ros)
  // BASE_LINK_Z = 0.155
  const battOut: [number, number, number] = [0.06, 0.128, -0.04];
  const fuseBox: [number, number, number] = [-0.08, 0.138, 0.04];
  const estopTop: [number, number, number] = [-0.19, 0.24, 0.085];
  const powerRails: [number, number, number] = [-0.125, 0.135, 0.0];
  const mddLeft: [number, number, number] = [-0.052, 0.224, 0.054];
  const mddRight: [number, number, number] = [0.052, 0.224, 0.054];
  const rpi5: [number, number, number] = [-0.046, 0.224, -0.056];
  const esp32: [number, number, number] = [0.052, 0.225, -0.056];
  const bno085: [number, number, number] = [0.0, 0.155, 0.0];
  const gnss: [number, number, number] = [-0.18, 0.26, -0.088];
  const pca9685: [number, number, number] = [0.115, 0.23, -0.045];
  const nema17: [number, number, number] = [-0.095, 0.295, 0.037];
  const opticalIr: [number, number, number] = [-0.095, 0.247, 0.0];
  const frontUs: [number, number, number] = [0.235, 0.135, 0.0];
  const rearUs: [number, number, number] = [-0.235, 0.135, 0.0];

  const showWiring = assemblyStep >= 7;

  return (
    <group>
      {/* Millimeter Dimension Callouts (World Y-up) */}
      {showDimensions && (
        <group>
          {/* Wheelbase 310 mm */}
          <DimCallout
            start={[-0.155, 0.068, 0.245]}
            end={[0.155, 0.068, 0.245]}
            label="Wheelbase: 310 mm"
            labelPos={[0, 0.052, 0.265]}
          />
          {/* Track Width 360 mm */}
          <DimCallout
            start={[0.26, 0.068, -0.18]}
            end={[0.26, 0.068, 0.18]}
            label="Track Width: 360 mm"
            labelPos={[0.29, 0.068, 0]}
          />
          {/* Ground Clearance 85 mm */}
          <DimCallout
            start={[-0.225, 0.0, -0.16]}
            end={[-0.225, 0.085, -0.16]}
            label="Ground Clearance: 85 mm"
            labelPos={[-0.31, 0.045, -0.16]}
            color="#34d399"
          />
          {/* Tire Size 135 mm x 55 mm */}
          <DimCallout
            start={[0.155, 0.0, -0.225]}
            end={[0.155, 0.135, -0.225]}
            label="Tire: Ø135 × 55 mm (<2.5 PSI)"
            labelPos={[0.155, 0.16, -0.25]}
            color="#fbbf24"
          />
          {/* Chassis 450 x 240 x 140 mm */}
          <DimCallout
            start={[-0.225, 0.24, -0.14]}
            end={[0.225, 0.24, -0.14]}
            label="Frame: 450 × 240 × 140 mm"
            labelPos={[0.02, 0.275, -0.16]}
            color="#cbd5e1"
          />
        </group>
      )}

      {/* Step 7: Color-Coded 3D Wiring Harness Overlay */}
      {showWiring && (
        <group>
          {/* 12V Power Bus (Red) */}
          {wiring.power12v && (
            <group>
              <Line points={[battOut, fuseBox, estopTop]} color="#ef4444" lineWidth={3} />
              <Line points={[estopTop, powerRails, mddLeft]} color="#ef4444" lineWidth={3} />
              <Line points={[powerRails, mddRight]} color="#ef4444" lineWidth={3} />
              <Line points={[mddLeft, [-0.155, 0.068, 0.11]]} color="#ef4444" lineWidth={2.2} />
              <Line points={[mddRight, [0.155, 0.068, -0.11]]} color="#ef4444" lineWidth={2.2} />
            </group>
          )}

          {/* 5V / 6V Logic & Servo Rails (Orange) */}
          {wiring.rails5v6v && (
            <group>
              <Line points={[powerRails, rpi5]} color="#f97316" lineWidth={2.5} />
              <Line points={[powerRails, esp32]} color="#f97316" lineWidth={2.5} />
              <Line points={[powerRails, pca9685, armBase, elbowPos]} color="#f97316" lineWidth={2.5} />
              <Line points={[powerRails, nema17]} color="#f97316" lineWidth={2.2} />
            </group>
          )}

          {/* I2C / SPI / UART Sensor Bus (Blue) */}
          {wiring.sensorBus && (
            <group>
              <Line points={[rpi5, bno085]} color="#3b82f6" lineWidth={2.2} />
              <Line points={[rpi5, gnss]} color="#3b82f6" lineWidth={2.2} />
              <Line points={[rpi5, pca9685]} color="#3b82f6" lineWidth={2.2} />
              <Line points={[rpi5, esp32]} color="#3b82f6" lineWidth={2.5} />
              <Line points={[esp32, frontUs]} color="#3b82f6" lineWidth={2.0} />
              <Line points={[esp32, rearUs]} color="#3b82f6" lineWidth={2.0} />
              <Line points={[esp32, opticalIr]} color="#3b82f6" lineWidth={2.0} />
              <Line points={[esp32, [-0.155, 0.068, 0.075]]} color="#3b82f6" lineWidth={1.8} />
              <Line points={[rpi5, armBase, elbowPos, tipPos]} color="#3b82f6" lineWidth={2.0} />
            </group>
          )}

          {/* RS485 Modbus Soil Probe Bus (Green) */}
          {wiring.rs485 && (
            <group>
              <Line
                points={[rpi5, [0.02, 0.228, -0.02], armBase, elbowPos, tipPos]}
                color="#22c55e"
                lineWidth={2.8}
              />
            </group>
          )}
        </group>
      )}
    </group>
  );
};
