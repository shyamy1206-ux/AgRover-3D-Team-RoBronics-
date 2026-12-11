import React, { useMemo, useRef } from "react";
import { useFrame, useLoader, ThreeEvent } from "@react-three/fiber";
import { PerspectiveCamera, Html } from "@react-three/drei";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { BOM_COMPONENTS } from "../data/bomCatalog";
import { ArmPose, CadDisplayMode, ComponentId, RoverTelemetry } from "../types/agrover";

interface RoverModelProps {
  selectedId: ComponentId | null;
  hoveredId: ComponentId | null;
  onSelect: (id: ComponentId | null) => void;
  onHover: (id: ComponentId | null) => void;
  onToggleEstop: () => void;
  explodeFactor: number; // 0..1
  cadDisplayMode: CadDisplayMode;
  assemblyStep: number; // 1..7
  showChargerDock?: boolean;
  showPinLabels?: boolean;
  telemetryRef: React.MutableRefObject<RoverTelemetry>;
  armPoseRef: React.MutableRefObject<ArmPose>;
  wheelAnglesRef: React.MutableRefObject<[number, number, number, number]>;
  seedWheelAngleRef: React.MutableRefObject<number>;
  piCamRef: React.RefObject<THREE.PerspectiveCamera>;
}

const CHASSIS_LEN = 0.45;
const CHASSIS_WID = 0.24;
const CHASSIS_HGT = 0.14;
const GROUND_CLEARANCE = 0.085;
const BASE_LINK_Z = GROUND_CLEARANCE + CHASSIS_HGT / 2; // 0.155 m
const WHEEL_RAD = 0.0675;
const WHEEL_WID = 0.055;
const TRACK_WIDTH = 0.36;
const WHEELBASE = 0.31;
const WHEEL_Z_REL = WHEEL_RAD - BASE_LINK_Z; // -0.0875 m
const EXT = 0.02;

interface HotspotGroupProps {
  id: ComponentId;
  selectedId: ComponentId | null;
  hoveredId: ComponentId | null;
  onSelect: (id: ComponentId | null) => void;
  onHover: (id: ComponentId | null) => void;
  children: React.ReactNode;
  position?: [number, number, number];
  rotation?: [number, number, number];
  onCustomClick?: () => void;
}

const HotspotGroup: React.FC<HotspotGroupProps> = ({
  id,
  selectedId,
  hoveredId,
  onSelect,
  onHover,
  children,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  onCustomClick,
}) => {
  const handleOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    document.body.style.cursor = "pointer";
    onHover(id);
  };
  const handleOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    document.body.style.cursor = "auto";
    onHover(null);
  };
  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect(id);
    if (onCustomClick) onCustomClick();
  };

  return (
    <group
      position={position}
      rotation={rotation}
      onPointerOver={handleOver}
      onPointerOut={handleOut}
      onClick={handleClick}
    >
      {children}
      {(selectedId === id || hoveredId === id) && (
        <mesh visible={false}>
          <boxGeometry args={[0.01, 0.01, 0.01]} />
        </mesh>
      )}
    </group>
  );
};

export const RoverModel: React.FC<RoverModelProps> = ({
  selectedId,
  hoveredId,
  onSelect,
  onHover,
  onToggleEstop,
  explodeFactor,
  cadDisplayMode,
  assemblyStep,
  showChargerDock = false,
  showPinLabels = false,
  telemetryRef,
  armPoseRef,
  wheelAnglesRef,
  seedWheelAngleRef,
  piCamRef,
}) => {
  // Load all 8 CAD STL geometries from /public/meshes
  const [
    hopperGeo,
    meteringGeo,
    armBaseGeo,
    armUpperGeo,
    armForearmGeo,
    motorMountGeo,
    batteryTrayGeo,
    electronicsPlateGeo,
  ] = useLoader(STLLoader, [
    "./meshes/agrover_seed_hopper.stl",
    "./meshes/agrover_metering_wheel.stl",
    "./meshes/arm_base_mount.stl",
    "./meshes/arm_upper_link.stl",
    "./meshes/arm_forearm_end_effector.stl",
    "./meshes/motor_mount_og555.stl",
    "./meshes/battery_tray_lifepo4.stl",
    "./meshes/electronics_plate.stl",
  ]);

  // Dynamic refs for smooth 60 FPS transforms without React re-renders
  const roverRootRef = useRef<THREE.Group>(null);
  const wheelRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const seedWheelRef = useRef<THREE.Group>(null);
  const armYawRef = useRef<THREE.Group>(null);
  const armShoulderRef = useRef<THREE.Group>(null);
  const armElbowRef = useRef<THREE.Group>(null);
  const fanRef = useRef<THREE.Group>(null);
  const opticalBeamRef = useRef<THREE.Mesh>(null);
  const opticalMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const probeGlowRef = useRef<THREE.MeshStandardMaterial>(null);
  const frontConeMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const rearConeMatRef = useRef<THREE.MeshBasicMaterial>(null);

  // Exploded view animated groups
  const expRef = useRef(0);
  const electronicsGrpRef = useRef<THREE.Group>(null);
  const batteryGrpRef = useRef<THREE.Group>(null);
  const hopperGrpRef = useRef<THREE.Group>(null);
  const armBaseGrpRef = useRef<THREE.Group>(null);
  const wheelOffsetsRef = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const seedSlideRef = useRef<THREE.Group>(null);
  const coverLidRef = useRef<THREE.Group>(null);

  const highlightEmissive = (id: ComponentId, baseHex = "#000000") => {
    if (selectedId === id) return "#38bdf8";
    if (hoveredId === id) return "#22d3ee";
    return baseHex;
  };
  const highlightIntensity = (id: ComponentId, base = 0.0) => {
    if (selectedId === id) return 0.55;
    if (hoveredId === id) return 0.35;
    return base;
  };

  const xray = cadDisplayMode === "xray";
  const wireframe = cadDisplayMode === "wireframe";

  const frameProps = useMemo(
    () => ({
      transparent: xray,
      opacity: xray ? 0.18 : 1.0,
      depthWrite: !xray,
      wireframe,
      metalness: 0.65,
      roughness: 0.35,
    }),
    [xray, wireframe]
  );

  const shellProps = useMemo(
    () => ({
      transparent: xray,
      opacity: xray ? 0.24 : 0.94,
      depthWrite: !xray,
      wireframe,
      roughness: 0.45,
      metalness: 0.1,
    }),
    [xray, wireframe]
  );

  useFrame((_, delta) => {
    const t = telemetryRef.current;
    if (roverRootRef.current) {
      roverRootRef.current.position.set(t.x, t.elevationY - t.wheelSinkageM, t.z);
      roverRootRef.current.rotation.order = "YXZ";
      roverRootRef.current.rotation.set(
        (t.rollDeg * Math.PI) / 180,
        t.yaw,
        (t.pitchDeg * Math.PI) / 180
      );
    }

    // Rotate 4 wheels
    for (let i = 0; i < 4; i++) {
      const wg = wheelRefs.current[i];
      if (wg) {
        wg.rotation.y = wheelAnglesRef.current[i];
      }
    }

    // Rotate 8-pocket seed metering wheel
    if (seedWheelRef.current) {
      seedWheelRef.current.rotation.y = seedWheelAngleRef.current;
    }

    // Spin Pi 5 Active Cooler fan
    if (fanRef.current && t.simPhase !== "E_STOP") {
      fanRef.current.rotation.z += delta * 14.0;
    }

    // Optical seed-drop beam flash & StallGuard jam indicator
    if (opticalMatRef.current) {
      const flashing = performance.now() < t.opticalFlashUntil;
      const jam = t.hopperJamAlert;
      opticalMatRef.current.color.set(jam ? "#f59e0b" : flashing ? "#22c55e" : "#ef4444");
      opticalMatRef.current.emissive.set(jam ? "#f59e0b" : flashing ? "#4ade80" : "#991b1b");
      opticalMatRef.current.emissiveIntensity = jam ? 2.8 : flashing ? 2.4 : 0.6;
      if (opticalBeamRef.current) {
        opticalBeamRef.current.scale.set(1, flashing || jam ? 1.8 : 1, flashing || jam ? 1.8 : 1);
      }
    }

    // RS485 Soil probe tip glow when inserted
    if (probeGlowRef.current) {
      probeGlowRef.current.emissive.set(t.probeInserted ? "#06b6d4" : "#000000");
      probeGlowRef.current.emissiveIntensity = t.probeInserted ? 1.2 : 0.0;
    }

    // Ultrasonic cone feedback (turns red on close obstacle < 0.55m, amber < 0.85m)
    if (frontConeMatRef.current) {
      const col =
        t.frontDistM < 0.55 ? "#ef4444" : t.frontDistM < 0.85 ? "#f59e0b" : "#22d3ee";
      frontConeMatRef.current.color.set(col);
      frontConeMatRef.current.opacity =
        t.frontDistM < 0.55 ? 0.36 : t.frontDistM < 0.85 ? 0.24 : 0.14;
    }
    if (rearConeMatRef.current) {
      rearConeMatRef.current.color.set(t.rearDistM < 0.8 ? "#f59e0b" : "#22d3ee");
      rearConeMatRef.current.opacity = t.rearDistM < 0.8 ? 0.28 : 0.14;
    }

    // 3-DOF Arm Kinematics
    const deg2rad = Math.PI / 180;
    const pose = armPoseRef.current;
    if (armYawRef.current) armYawRef.current.rotation.z = pose.yawDeg * deg2rad;
    if (armShoulderRef.current) armShoulderRef.current.rotation.y = pose.shoulderDeg * deg2rad;
    if (armElbowRef.current) armElbowRef.current.rotation.y = pose.elbowDeg * deg2rad;

    // Exploded view smooth interpolation (0..1)
    expRef.current = THREE.MathUtils.lerp(expRef.current, explodeFactor, Math.min(1, delta * 7));
    const e = expRef.current;
    if (electronicsGrpRef.current) electronicsGrpRef.current.position.z = e * 0.095;
    if (batteryGrpRef.current) batteryGrpRef.current.position.z = -e * 0.085;
    if (hopperGrpRef.current) hopperGrpRef.current.position.z = e * 0.11;
    if (seedSlideRef.current) seedSlideRef.current.position.y = e * 0.075;
    if (armBaseGrpRef.current) armBaseGrpRef.current.position.z = e * 0.09;
    if (coverLidRef.current) coverLidRef.current.position.z = e * 0.14;

    const wheelDirs = [1, -1, 1, -1];
    for (let i = 0; i < 4; i++) {
      const wo = wheelOffsetsRef.current[i];
      if (wo) wo.position.y = e * 0.085 * wheelDirs[i];
    }
  });

  const hx = CHASSIS_LEN / 2 - EXT / 2;
  const hy = CHASSIS_WID / 2 - EXT / 2;
  const hz = CHASSIS_HGT / 2 - EXT / 2;

  const wheelConfigs = [
    { idx: 0, x: WHEELBASE / 2, y: TRACK_WIDTH / 2, sy: 1 },
    { idx: 1, x: WHEELBASE / 2, y: -TRACK_WIDTH / 2, sy: -1 },
    { idx: 2, x: -WHEELBASE / 2, y: TRACK_WIDTH / 2, sy: 1 },
    { idx: 3, x: -WHEELBASE / 2, y: -TRACK_WIDTH / 2, sy: -1 },
  ];

  const activeCalloutId = selectedId ?? hoveredId;
  const activeCalloutInfo = activeCalloutId ? BOM_COMPONENTS[activeCalloutId] : null;
  const pinIds: ComponentId[] = useMemo(
    () => [
      "rpi5",
      "active_cooler",
      "microsd_64gb",
      "esp32_s3",
      "bno085_imu",
      "neo_m8n_gnss",
      "ultrasonic_sensors",
      "og555_motors",
      "oe37_encoders",
      "mdd10a_drivers",
      "hex_hubs",
      "wheels_4wd",
      "nema17_stepper",
      "tmc2209_driver",
      "seed_hopper",
      "metering_wheel",
      "optical_drop_sensor",
      "furrow_opener",
      "ds3225_arm",
      "pca9685_driver",
      "soil_probe",
      "max485_module",
      "pi_cam_v3",
      "fpc_ribbon_cable",
      "lifepo4_battery",
      "fuse_block_30a",
      "buck_5v5a",
      "ubec_6v10a",
      "xt60_harness",
      "estop_button",
      "frame_2020",
      "corner_gussets",
      "weatherproof_box",
    ],
    []
  );

  return (
    <group ref={roverRootRef}>
      {/* On-Model 3D Pin Labels (Toggleable directly on physical hardware positions) */}
      {showPinLabels &&
        pinIds.map((pid) => {
          const item = BOM_COMPONENTS[pid];
          if (!item || assemblyStep < item.assemblyStep) return null;
          return (
            <Html
              key={`pin_${pid}`}
              position={item.focusLocal}
              center
              distanceFactor={1.45}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(pid);
                }}
                className={`whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[9px] font-bold shadow transition ${
                  activeCalloutId === pid
                    ? "border-cyan-300 bg-cyan-500 text-slate-950"
                    : "border-slate-700 bg-slate-950/85 text-slate-200 hover:border-cyan-400"
                }`}
              >
                {item.name.split("(")[0].trim()}
              </button>
            </Html>
          );
        })}

      {/* Compact 3D Callout Card Anchored Directly Next to Clicked/Hovered Part */}
      {activeCalloutInfo && (
        <Html
          position={[
            activeCalloutInfo.focusLocal[0],
            activeCalloutInfo.focusLocal[1] + 0.045,
            activeCalloutInfo.focusLocal[2],
          ]}
          center
          distanceFactor={1.15}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-64 rounded-xl border border-cyan-400/75 bg-slate-950/92 p-2.5 text-left text-slate-100 shadow-2xl backdrop-blur-md"
          >
            <div className="flex items-start justify-between gap-1.5">
              <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-cyan-300">
                {activeCalloutInfo.subsystem}
              </span>
              <div className="flex items-center gap-1">
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-emerald-300">
                  ₹{activeCalloutInfo.costInr.toLocaleString("en-IN")}
                </span>
                {selectedId !== null && (
                  <button
                    onClick={() => onSelect(null)}
                    className="rounded px-1 text-[11px] font-bold text-slate-400 hover:bg-slate-800 hover:text-white"
                    title="Dismiss callout"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
            <div className="mt-1 text-xs font-extrabold leading-snug text-white">
              {activeCalloutInfo.qty} {activeCalloutInfo.name}
            </div>
            <div className="mt-0.5 text-[10px] leading-tight text-slate-300">
              {activeCalloutInfo.specs}
            </div>
          </div>
        </Html>
      )}

      {/* Convert ROS Z-up (+X forward, +Y left, +Z up) into Three.js Y-up */}
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <group position={[0, 0, BASE_LINK_Z]}>
          {/* 1. Step 1 — 2020 T-Slot Aluminum Extrusion Frame + Corner Gussets */}
          <HotspotGroup
            id="frame_2020"
            selectedId={selectedId}
            hoveredId={hoveredId}
            onSelect={onSelect}
            onHover={onHover}
          >
            {[-1, 1].map((sy) =>
              [-1, 1].map((sz) => (
                <mesh
                  key={`rx_${sy}_${sz}`}
                  position={[0, sy * hy, sz * hz]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[CHASSIS_LEN, EXT, EXT]} />
                  <meshStandardMaterial
                    color="#cbd5e1"
                    emissive={highlightEmissive("frame_2020")}
                    emissiveIntensity={highlightIntensity("frame_2020")}
                    {...frameProps}
                  />
                </mesh>
              ))
            )}
            {[-1, 1].map((sx) =>
              [-1, 1].map((sz) => (
                <mesh
                  key={`ry_${sx}_${sz}`}
                  position={[sx * hx, 0, sz * hz]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[EXT, CHASSIS_WID - 2 * EXT, EXT]} />
                  <meshStandardMaterial
                    color="#cbd5e1"
                    emissive={highlightEmissive("frame_2020")}
                    emissiveIntensity={highlightIntensity("frame_2020")}
                    {...frameProps}
                  />
                </mesh>
              ))
            )}
            {[-1, 1].map((sx) =>
              [-1, 1].map((sy) => (
                <mesh
                  key={`rz_${sx}_${sy}`}
                  position={[sx * hx, sy * hy, 0]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[EXT, EXT, CHASSIS_HGT - 2 * EXT]} />
                  <meshStandardMaterial
                    color="#cbd5e1"
                    emissive={highlightEmissive("frame_2020")}
                    emissiveIntensity={highlightIntensity("frame_2020")}
                    {...frameProps}
                  />
                </mesh>
              ))
            )}
          </HotspotGroup>

          {/* Distinct Clickable 2020 Corner L-Gussets & Brackets (8x) */}
          <HotspotGroup
            id="corner_gussets"
            selectedId={selectedId}
            hoveredId={hoveredId}
            onSelect={onSelect}
            onHover={onHover}
          >
            {[-1, 1].map((sx) =>
              [-1, 1].map((sy) =>
                [-1, 1].map((sz) => (
                  <mesh
                    key={`cg_${sx}_${sy}_${sz}`}
                    position={[sx * (hx - 0.015), sy * (hy - 0.015), sz * (hz - 0.014)]}
                    castShadow
                  >
                    <boxGeometry args={[0.022, 0.022, 0.022]} />
                    <meshStandardMaterial
                      color="#64748b"
                      metalness={0.7}
                      roughness={0.35}
                      emissive={highlightEmissive("corner_gussets")}
                      emissiveIntensity={highlightIntensity("corner_gussets")}
                      wireframe={wireframe}
                    />
                  </mesh>
                ))
              )
            )}
          </HotspotGroup>

          {/* 2. Step 3 — Low-CG LiFePO4 Battery Tray + 12.8V 20Ah Battery Pack + Power Rails */}
          <group ref={batteryGrpRef} visible={assemblyStep >= 3}>
            <HotspotGroup
              id="lifepo4_battery"
              selectedId={selectedId}
              hoveredId={hoveredId}
              onSelect={onSelect}
              onHover={onHover}
            >
              <mesh
                geometry={batteryTrayGeo}
                position={[0, 0, -CHASSIS_HGT / 2]}
                scale={[0.001, 0.001, 0.001]}
                castShadow
                receiveShadow
              >
                <meshStandardMaterial
                  color="#334155"
                  emissive={highlightEmissive("lifepo4_battery")}
                  emissiveIntensity={highlightIntensity("lifepo4_battery")}
                  wireframe={wireframe}
                  roughness={0.6}
                />
              </mesh>
              <mesh position={[0, 0, -CHASSIS_HGT / 2 + 0.043]} castShadow>
                <boxGeometry args={[0.181, 0.167, 0.077]} />
                <meshStandardMaterial
                  color="#0284c7"
                  emissive={highlightEmissive("lifepo4_battery")}
                  emissiveIntensity={highlightIntensity("lifepo4_battery")}
                  wireframe={wireframe}
                  roughness={0.35}
                />
              </mesh>
              <mesh position={[0.06, 0.05, -CHASSIS_HGT / 2 + 0.086]}>
                <cylinderGeometry args={[0.008, 0.008, 0.012, 12]} />
                <meshStandardMaterial color="#dc2626" wireframe={wireframe} />
              </mesh>
              <mesh position={[0.06, -0.05, -CHASSIS_HGT / 2 + 0.086]}>
                <cylinderGeometry args={[0.008, 0.008, 0.012, 12]} />
                <meshStandardMaterial color="#1e293b" wireframe={wireframe} />
              </mesh>
            </HotspotGroup>

            {/* Row 14 — Power & Safety: 30A Blade Fuse Block, 5V/5A Buck, 6V/10A UBEC & XT60 Harness */}
            <HotspotGroup
              id="fuse_block_30a"
              selectedId={selectedId}
              hoveredId={hoveredId}
              onSelect={onSelect}
              onHover={onHover}
              position={[-0.095, -0.042, -0.015]}
            >
              <mesh castShadow>
                <boxGeometry args={[0.026, 0.024, 0.018]} />
                <meshStandardMaterial
                  color="#eab308"
                  emissive={highlightEmissive("fuse_block_30a")}
                  emissiveIntensity={highlightIntensity("fuse_block_30a")}
                  wireframe={wireframe}
                />
              </mesh>
              <mesh position={[0, 0, 0.01]}>
                <boxGeometry args={[0.018, 0.008, 0.006]} />
                <meshStandardMaterial color="#22c55e" wireframe={wireframe} />
              </mesh>
            </HotspotGroup>

            <HotspotGroup
              id="buck_5v5a"
              selectedId={selectedId}
              hoveredId={hoveredId}
              onSelect={onSelect}
              onHover={onHover}
              position={[-0.125, 0.032, -0.018]}
            >
              <mesh castShadow>
                <boxGeometry args={[0.038, 0.034, 0.016]} />
                <meshStandardMaterial
                  color="#b45309"
                  metalness={0.45}
                  emissive={highlightEmissive("buck_5v5a")}
                  emissiveIntensity={highlightIntensity("buck_5v5a")}
                  wireframe={wireframe}
                />
              </mesh>
            </HotspotGroup>

            <HotspotGroup
              id="ubec_6v10a"
              selectedId={selectedId}
              hoveredId={hoveredId}
              onSelect={onSelect}
              onHover={onHover}
              position={[-0.125, -0.012, -0.018]}
            >
              <mesh castShadow>
                <boxGeometry args={[0.042, 0.036, 0.016]} />
                <meshStandardMaterial
                  color="#ea580c"
                  metalness={0.35}
                  emissive={highlightEmissive("ubec_6v10a")}
                  emissiveIntensity={highlightIntensity("ubec_6v10a")}
                  wireframe={wireframe}
                />
              </mesh>
            </HotspotGroup>

            <HotspotGroup
              id="xt60_harness"
              selectedId={selectedId}
              hoveredId={hoveredId}
              onSelect={onSelect}
              onHover={onHover}
              position={[-0.045, -0.045, -0.025]}
            >
              <mesh castShadow>
                <boxGeometry args={[0.022, 0.016, 0.012]} />
                <meshStandardMaterial
                  color="#facc15"
                  emissive={highlightEmissive("xt60_harness")}
                  emissiveIntensity={highlightIntensity("xt60_harness")}
                  wireframe={wireframe}
                />
              </mesh>
              <mesh position={[-0.024, 0.012, 0]} rotation={[0, 0, 0.45]}>
                <cylinderGeometry args={[0.004, 0.004, 0.048, 8]} />
                <meshStandardMaterial color="#dc2626" wireframe={wireframe} />
              </mesh>
            </HotspotGroup>

            {/* Row 13 — 14.6V 5A Smart LiFePO4 Charger (shown in CAD Blueprint / Bench Dock view) */}
            {showChargerDock && (
              <HotspotGroup
                id="lifepo4_charger"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
                position={[0.34, -0.06, -CHASSIS_HGT / 2 + 0.01]}
              >
                <mesh castShadow>
                  <boxGeometry args={[0.11, 0.072, 0.044]} />
                  <meshStandardMaterial
                    color="#334155"
                    metalness={0.55}
                    roughness={0.35}
                    emissive={highlightEmissive("lifepo4_charger")}
                    emissiveIntensity={highlightIntensity("lifepo4_charger")}
                    wireframe={wireframe}
                  />
                </mesh>
                <mesh position={[0.03, 0.018, 0.023]}>
                  <sphereGeometry args={[0.0045, 10, 10]} />
                  <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1.4} />
                </mesh>
              </HotspotGroup>
            )}
          </group>

          {/* 3. Step 4 — SmartElex BNO085 9-DOF IMU strictly at Rover CoM (0, 0, 0) */}
          <group visible={assemblyStep >= 4}>
            <HotspotGroup
              id="bno085_imu"
              selectedId={selectedId}
              hoveredId={hoveredId}
              onSelect={onSelect}
              onHover={onHover}
            >
              <mesh position={[0, 0, 0]} castShadow>
                <boxGeometry args={[0.025, 0.022, 0.005]} />
                <meshStandardMaterial
                  color="#7c3aed"
                  emissive={highlightEmissive("bno085_imu", "#4c1d95")}
                  emissiveIntensity={highlightIntensity("bno085_imu", 0.35)}
                  wireframe={wireframe}
                />
              </mesh>
              <mesh position={[0, 0, 0.003]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.018, 0.0018, 8, 24]} />
                <meshStandardMaterial color="#a855f7" emissive="#9333ea" emissiveIntensity={0.6} />
              </mesh>
            </HotspotGroup>
          </group>

          {/* 4. Electronics Deck (Step 1 Weatherproof Box + Carrier Plate, Step 2 MDD10A, Step 3 E-Stop, Step 4 Pi5 + Cooler + SD + ESP32 + MAX485) */}
          <group ref={electronicsGrpRef}>
            <HotspotGroup
              id="weatherproof_box"
              selectedId={selectedId}
              hoveredId={hoveredId}
              onSelect={onSelect}
              onHover={onHover}
            >
              <mesh
                geometry={electronicsPlateGeo}
                position={[0, 0, CHASSIS_HGT / 2 - 0.015]}
                scale={[0.001, 0.001, 0.001]}
                receiveShadow
              >
                <meshStandardMaterial
                  color="#1e293b"
                  roughness={0.55}
                  emissive={highlightEmissive("weatherproof_box")}
                  emissiveIntensity={highlightIntensity("weatherproof_box")}
                  wireframe={wireframe}
                  transparent={xray}
                  opacity={xray ? 0.5 : 1}
                />
              </mesh>
              {/* Translucent IP54 Gasketed Polycarbonate Enclosure Cover (lifts in Exploded view) */}
              <group ref={coverLidRef}>
                <mesh position={[0, 0, CHASSIS_HGT / 2 + 0.016]}>
                  <boxGeometry args={[0.236, 0.214, 0.044]} />
                  <meshStandardMaterial
                    color="#94a3b8"
                    roughness={0.25}
                    metalness={0.1}
                    transparent
                    opacity={xray ? 0.1 : selectedId === "weatherproof_box" ? 0.34 : 0.16}
                    depthWrite={false}
                    emissive={highlightEmissive("weatherproof_box")}
                    emissiveIntensity={highlightIntensity("weatherproof_box")}
                    wireframe={wireframe}
                  />
                </mesh>
              </group>
            </HotspotGroup>

            {/* Step 4: Raspberry Pi 5 (8GB) + Separate Clickable Active Cooler + 64GB microSD Card */}
            <group visible={assemblyStep >= 4}>
              <group position={[-0.046, 0.056, CHASSIS_HGT / 2 - 0.002]}>
                <HotspotGroup
                  id="rpi5"
                  selectedId={selectedId}
                  hoveredId={hoveredId}
                  onSelect={onSelect}
                  onHover={onHover}
                >
                  <mesh castShadow>
                    <boxGeometry args={[0.085, 0.056, 0.008]} />
                    <meshStandardMaterial
                      color="#15803d"
                      emissive={highlightEmissive("rpi5")}
                      emissiveIntensity={highlightIntensity("rpi5")}
                      wireframe={wireframe}
                    />
                  </mesh>
                  {/* Dual USB3 & GbE I/O shield cans */}
                  <mesh position={[0.036, -0.016, 0.006]}>
                    <boxGeometry args={[0.014, 0.014, 0.01]} />
                    <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.2} />
                  </mesh>
                  <mesh position={[0.036, 0.002, 0.006]}>
                    <boxGeometry args={[0.014, 0.014, 0.01]} />
                    <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.2} />
                  </mesh>
                </HotspotGroup>

                {/* Distinct Official Active Cooler (Heatsink + Radial Blower Fan) */}
                <HotspotGroup
                  id="active_cooler"
                  selectedId={selectedId}
                  hoveredId={hoveredId}
                  onSelect={onSelect}
                  onHover={onHover}
                  position={[0.005, 0, 0.01]}
                >
                  <mesh castShadow>
                    <boxGeometry args={[0.056, 0.044, 0.012]} />
                    <meshStandardMaterial
                      color="#94a3b8"
                      metalness={0.75}
                      roughness={0.28}
                      emissive={highlightEmissive("active_cooler")}
                      emissiveIntensity={highlightIntensity("active_cooler")}
                      wireframe={wireframe}
                    />
                  </mesh>
                  <group ref={fanRef} position={[0, 0, 0.007]}>
                    <mesh>
                      <boxGeometry args={[0.032, 0.006, 0.003]} />
                      <meshStandardMaterial color="#0f172a" />
                    </mesh>
                    <mesh>
                      <boxGeometry args={[0.006, 0.032, 0.003]} />
                      <meshStandardMaterial color="#0f172a" />
                    </mesh>
                  </group>
                </HotspotGroup>

                {/* Distinct 64GB A2/U3 microSD Card inserted in underside SD slot */}
                <HotspotGroup
                  id="microsd_64gb"
                  selectedId={selectedId}
                  hoveredId={hoveredId}
                  onSelect={onSelect}
                  onHover={onHover}
                  position={[-0.044, 0, -0.004]}
                >
                  <mesh castShadow>
                    <boxGeometry args={[0.016, 0.012, 0.0025]} />
                    <meshStandardMaterial
                      color="#dc2626"
                      roughness={0.35}
                      emissive={highlightEmissive("microsd_64gb")}
                      emissiveIntensity={highlightIntensity("microsd_64gb")}
                      wireframe={wireframe}
                    />
                  </mesh>
                </HotspotGroup>
              </group>

              {/* MAX485 TTL-to-RS485 Transceiver Module inside Electronics Bay */}
              <HotspotGroup
                id="max485_module"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
                position={[0.015, 0.025, CHASSIS_HGT / 2 - 0.001]}
              >
                <mesh castShadow>
                  <boxGeometry args={[0.044, 0.018, 0.006]} />
                  <meshStandardMaterial
                    color="#16a34a"
                    emissive={highlightEmissive("max485_module")}
                    emissiveIntensity={highlightIntensity("max485_module")}
                    wireframe={wireframe}
                  />
                </mesh>
                <mesh position={[0.015, 0, 0.005]}>
                  <boxGeometry args={[0.01, 0.012, 0.008]} />
                  <meshStandardMaterial color="#2563eb" wireframe={wireframe} />
                </mesh>
              </HotspotGroup>

              {/* Step 4: ESP32-S3 DevKitC-1 */}
              <HotspotGroup
                id="esp32_s3"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
                position={[0.052, 0.056, CHASSIS_HGT / 2]}
              >
                <mesh castShadow>
                  <boxGeometry args={[0.069, 0.0254, 0.006]} />
                  <meshStandardMaterial
                    color="#0f172a"
                    emissive={highlightEmissive("esp32_s3")}
                    emissiveIntensity={highlightIntensity("esp32_s3")}
                    wireframe={wireframe}
                  />
                </mesh>
                <mesh position={[0.014, 0, 0.005]}>
                  <boxGeometry args={[0.018, 0.018, 0.004]} />
                  <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.2} wireframe={wireframe} />
                </mesh>
                <mesh position={[-0.032, -0.006, 0.004]}>
                  <boxGeometry args={[0.008, 0.007, 0.004]} />
                  <meshStandardMaterial color="#94a3b8" metalness={0.8} />
                </mesh>
                <mesh position={[-0.032, 0.006, 0.004]}>
                  <boxGeometry args={[0.008, 0.007, 0.004]} />
                  <meshStandardMaterial color="#94a3b8" metalness={0.8} />
                </mesh>
              </HotspotGroup>
            </group>

            {/* Step 2: 2x Cytron MDD10A Dual-Channel Motor Drivers */}
            <group visible={assemblyStep >= 2}>
              <HotspotGroup
                id="mdd10a_drivers"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
              >
                {[-0.052, 0.052].map((mx) => (
                  <group key={mx} position={[mx, -0.054, CHASSIS_HGT / 2 - 0.001]}>
                    <mesh castShadow>
                      <boxGeometry args={[0.0845, 0.062, 0.012]} />
                      <meshStandardMaterial
                        color="#1d4ed8"
                        emissive={highlightEmissive("mdd10a_drivers")}
                        emissiveIntensity={highlightIntensity("mdd10a_drivers")}
                        wireframe={wireframe}
                      />
                    </mesh>
                    <mesh position={[0, 0.01, 0.01]}>
                      <boxGeometry args={[0.045, 0.022, 0.01]} />
                      <meshStandardMaterial color="#cbd5e1" metalness={0.75} wireframe={wireframe} />
                    </mesh>
                    <mesh position={[0, -0.022, 0.008]}>
                      <boxGeometry args={[0.065, 0.012, 0.01]} />
                      <meshStandardMaterial color="#16a34a" wireframe={wireframe} />
                    </mesh>
                  </group>
                ))}
              </HotspotGroup>
            </group>

            {/* Step 3: Industrial Red E-Stop Button on Top Rear Deck */}
            <group visible={assemblyStep >= 3}>
              <HotspotGroup
                id="estop_button"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
                onCustomClick={onToggleEstop}
                position={[-0.19, -0.085, CHASSIS_HGT / 2 + 0.015]}
              >
                <mesh castShadow>
                  <boxGeometry args={[0.046, 0.046, 0.026]} />
                  <meshStandardMaterial color="#eab308" roughness={0.4} wireframe={wireframe} />
                </mesh>
                <mesh position={[0, 0, 0.022]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.018, 0.014, 0.018, 20]} />
                  <meshStandardMaterial
                    color="#dc2626"
                    wireframe={wireframe}
                    emissive={
                      telemetryRef.current.simPhase === "E_STOP"
                        ? "#ef4444"
                        : highlightEmissive("estop_button")
                    }
                    emissiveIntensity={
                      telemetryRef.current.simPhase === "E_STOP"
                        ? 1.5
                        : highlightIntensity("estop_button")
                    }
                  />
                </mesh>
              </HotspotGroup>
            </group>
          </group>

          {/* 5. Step 4 — u-blox NEO-M8N GNSS Mast & Front/Rear JSN-SR04T Ultrasonic Sensors */}
          <group visible={assemblyStep >= 4}>
            <HotspotGroup
              id="neo_m8n_gnss"
              selectedId={selectedId}
              hoveredId={hoveredId}
              onSelect={onSelect}
              onHover={onHover}
              position={[-0.18, 0.088, CHASSIS_HGT / 2 + 0.03]}
            >
              <mesh position={[0, 0, -0.01]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.005, 0.006, 0.045, 12]} />
                <meshStandardMaterial color="#475569" wireframe={wireframe} />
              </mesh>
              <mesh position={[0, 0, 0.022]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.028, 0.028, 0.016, 24]} />
                <meshStandardMaterial
                  color="#1e293b"
                  emissive={highlightEmissive("neo_m8n_gnss")}
                  emissiveIntensity={highlightIntensity("neo_m8n_gnss")}
                  wireframe={wireframe}
                />
              </mesh>
              <mesh position={[0, 0, 0.031]}>
                <boxGeometry args={[0.022, 0.022, 0.004]} />
                <meshStandardMaterial color="#e2e8f0" wireframe={wireframe} />
              </mesh>
            </HotspotGroup>

            <HotspotGroup
              id="ultrasonic_sensors"
              selectedId={selectedId}
              hoveredId={hoveredId}
              onSelect={onSelect}
              onHover={onHover}
            >
              {[
                { dir: 1, ref: frontConeMatRef, rotZ: -Math.PI / 2 },
                { dir: -1, ref: rearConeMatRef, rotZ: Math.PI / 2 },
              ].map(({ dir, ref, rotZ }) => (
                <group
                  key={dir}
                  position={[dir * (CHASSIS_LEN / 2 + 0.01), 0, -0.02]}
                  rotation={[0, 0, rotZ]}
                >
                  <mesh castShadow>
                    <boxGeometry args={[0.046, 0.016, 0.022]} />
                    <meshStandardMaterial
                      color="#0ea5e9"
                      emissive={highlightEmissive("ultrasonic_sensors")}
                      emissiveIntensity={highlightIntensity("ultrasonic_sensors")}
                      wireframe={wireframe}
                    />
                  </mesh>
                  <mesh position={[0, 0.01, 0]}>
                    <cylinderGeometry args={[0.009, 0.009, 0.012, 16]} />
                    <meshStandardMaterial color="#94a3b8" metalness={0.7} wireframe={wireframe} />
                  </mesh>
                  <mesh position={[0, 0.24, 0]} rotation={[Math.PI, 0, 0]}>
                    <coneGeometry args={[0.11, 0.45, 24, 1, true]} />
                    <meshBasicMaterial
                      ref={ref}
                      color="#22d3ee"
                      transparent
                      opacity={0.14}
                      side={THREE.DoubleSide}
                      depthWrite={false}
                    />
                  </mesh>
                </group>
              ))}
            </HotspotGroup>
          </group>

          {/* 7. Step 2 — 4WD Drivetrain: 4x OG555 Motors + 4x OE-37 Encoders + 4x 135x55 mm Tires */}
          <group visible={assemblyStep >= 2}>
          {wheelConfigs.map(({ idx, x, y, sy }) => (
            <group key={idx}>
              <HotspotGroup
                id="og555_motors"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
              >
                <mesh
                  geometry={motorMountGeo}
                  position={[x, sy * (CHASSIS_WID / 2), -CHASSIS_HGT / 2 + 0.02]}
                  rotation={[Math.PI, 0, sy > 0 ? 0 : Math.PI]}
                  scale={[0.001, 0.001, 0.001]}
                  castShadow
                >
                  <meshStandardMaterial
                    color="#16a34a"
                    emissive={highlightEmissive("og555_motors")}
                    emissiveIntensity={highlightIntensity("og555_motors")}
                    wireframe={wireframe}
                  />
                </mesh>
                <mesh position={[x, sy * (CHASSIS_WID / 2 - 0.036), WHEEL_Z_REL]} castShadow>
                  <cylinderGeometry args={[0.0185, 0.0185, 0.068, 20]} />
                  <meshStandardMaterial
                    color="#64748b"
                    metalness={0.75}
                    roughness={0.3}
                    emissive={highlightEmissive("og555_motors")}
                    emissiveIntensity={highlightIntensity("og555_motors")}
                    wireframe={wireframe}
                  />
                </mesh>
              </HotspotGroup>

              <HotspotGroup
                id="oe37_encoders"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
                position={[x, sy * (CHASSIS_WID / 2 - 0.075), WHEEL_Z_REL]}
              >
                <mesh castShadow>
                  <cylinderGeometry args={[0.017, 0.017, 0.012, 16]} />
                  <meshStandardMaterial
                    color="#0f172a"
                    emissive={highlightEmissive("oe37_encoders")}
                    emissiveIntensity={highlightIntensity("oe37_encoders")}
                    wireframe={wireframe}
                  />
                </mesh>
              </HotspotGroup>

              {/* Distinct 4x Metal Hex Hubs (6 mm D-bore couplers) */}
              <HotspotGroup
                id="hex_hubs"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
                position={[x, y - sy * 0.028, WHEEL_Z_REL]}
              >
                <mesh castShadow>
                  <cylinderGeometry args={[0.014, 0.014, 0.018, 6]} />
                  <meshStandardMaterial
                    color="#cbd5e1"
                    metalness={0.85}
                    roughness={0.22}
                    emissive={highlightEmissive("hex_hubs")}
                    emissiveIntensity={highlightIntensity("hex_hubs")}
                    wireframe={wireframe}
                  />
                </mesh>
              </HotspotGroup>

              <group
                ref={(el) => {
                  wheelOffsetsRef.current[idx] = el;
                }}
              >
                <group
                  ref={(el) => {
                    wheelRefs.current[idx] = el;
                  }}
                  position={[x, y, WHEEL_Z_REL]}
                >
                  <HotspotGroup
                    id="wheels_4wd"
                    selectedId={selectedId}
                    hoveredId={hoveredId}
                    onSelect={onSelect}
                    onHover={onHover}
                  >
                    <mesh castShadow receiveShadow>
                      <cylinderGeometry args={[WHEEL_RAD, WHEEL_RAD, WHEEL_WID, 28]} />
                      <meshStandardMaterial
                        color="#18181b"
                        roughness={0.85}
                        emissive={highlightEmissive("wheels_4wd")}
                        emissiveIntensity={highlightIntensity("wheels_4wd")}
                        wireframe={wireframe}
                      />
                    </mesh>
                    <mesh>
                      <cylinderGeometry args={[0.028, 0.028, WHEEL_WID + 0.004, 16]} />
                      <meshStandardMaterial color="#94a3b8" metalness={0.6} wireframe={wireframe} />
                    </mesh>
                    <mesh>
                      <boxGeometry args={[0.095, WHEEL_WID + 0.005, 0.012]} />
                      <meshStandardMaterial color="#22c55e" wireframe={wireframe} />
                    </mesh>
                  </HotspotGroup>
                </group>
              </group>
            </group>
          ))}
          </group>

          {/* 8. Step 5 — Seed Hopper, NEMA 17 + TMC2209, 8-Pocket Metering Wheel, Optical Sensor & Furrow Opener */}
          <group ref={hopperGrpRef} visible={assemblyStep >= 5}>
            <group position={[-0.095, 0, CHASSIS_HGT / 2 + 0.07]}>
              <HotspotGroup
                id="seed_hopper"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
              >
                <mesh geometry={hopperGeo} scale={[0.001, 0.001, 0.001]} castShadow>
                  <meshStandardMaterial
                    color="#16a34a"
                    emissive={highlightEmissive("seed_hopper")}
                    emissiveIntensity={highlightIntensity("seed_hopper")}
                    {...shellProps}
                  />
                </mesh>
              </HotspotGroup>

              <group ref={seedSlideRef}>
                <group ref={seedWheelRef}>
                  <HotspotGroup
                    id="metering_wheel"
                    selectedId={selectedId}
                    hoveredId={hoveredId}
                    onSelect={onSelect}
                    onHover={onHover}
                  >
                    <mesh
                      geometry={meteringGeo}
                      position={[0, 0.009, 0]}
                      rotation={[Math.PI / 2, 0, 0]}
                      scale={[0.001, 0.001, 0.001]}
                      castShadow
                    >
                      <meshStandardMaterial
                        color="#f59e0b"
                        emissive={highlightEmissive("metering_wheel")}
                        emissiveIntensity={highlightIntensity("metering_wheel")}
                        wireframe={wireframe}
                        roughness={0.4}
                      />
                    </mesh>
                  </HotspotGroup>
                </group>
              </group>

              <HotspotGroup
                id="nema17_stepper"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
                position={[0, -0.037, 0]}
              >
                <mesh castShadow>
                  <boxGeometry args={[0.042, 0.04, 0.042]} />
                  <meshStandardMaterial
                    color="#334155"
                    metalness={0.45}
                    emissive={highlightEmissive("nema17_stepper")}
                    emissiveIntensity={highlightIntensity("nema17_stepper")}
                    wireframe={wireframe}
                  />
                </mesh>
              </HotspotGroup>

              {/* Separate Clickable TMC2209 Silent Stepper Driver with Anodized Heatsink */}
              <HotspotGroup
                id="tmc2209_driver"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
                position={[0, -0.068, -0.025]}
              >
                <mesh castShadow>
                  <boxGeometry args={[0.02, 0.015, 0.004]} />
                  <meshStandardMaterial
                    color="#0284c7"
                    emissive={highlightEmissive("tmc2209_driver")}
                    emissiveIntensity={highlightIntensity("tmc2209_driver")}
                    wireframe={wireframe}
                  />
                </mesh>
                <mesh position={[0, 0, 0.006]} castShadow>
                  <boxGeometry args={[0.012, 0.01, 0.009]} />
                  <meshStandardMaterial color="#38bdf8" metalness={0.75} roughness={0.25} wireframe={wireframe} />
                </mesh>
              </HotspotGroup>

              <HotspotGroup
                id="optical_drop_sensor"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
                position={[0, 0, -0.048]}
              >
                {[-0.019, 0.019].map((ox) => (
                  <mesh key={ox} position={[ox, 0, 0]} castShadow>
                    <boxGeometry args={[0.005, 0.018, 0.014]} />
                    <meshStandardMaterial
                      color="#0f172a"
                      emissive={highlightEmissive("optical_drop_sensor")}
                      emissiveIntensity={highlightIntensity("optical_drop_sensor")}
                      wireframe={wireframe}
                    />
                  </mesh>
                ))}
                <mesh ref={opticalBeamRef} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.0018, 0.0018, 0.036, 8]} />
                  <meshStandardMaterial
                    ref={opticalMatRef}
                    color="#ef4444"
                    emissive="#991b1b"
                    emissiveIntensity={0.6}
                  />
                </mesh>
              </HotspotGroup>

              <HotspotGroup
                id="furrow_opener"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
                position={[0.01, 0, -0.175]}
              >
                <mesh rotation={[0, 0.25, 0]} castShadow>
                  <boxGeometry args={[0.04, 0.014, 0.055]} />
                  <meshStandardMaterial
                    color="#94a3b8"
                    metalness={0.85}
                    roughness={0.25}
                    emissive={highlightEmissive("furrow_opener")}
                    emissiveIntensity={highlightIntensity("furrow_opener")}
                    wireframe={wireframe}
                  />
                </mesh>
              </HotspotGroup>
            </group>
          </group>

          {/* 9. Step 6 — 3-DOF Inspection Arm (DS3225 Servos + PETG Links + PCA9685 + RS485 Probe + Pi Camera 3 + FPC Ribbon) */}
          <group ref={armBaseGrpRef} visible={assemblyStep >= 6}>
            <group position={[0.145, 0, CHASSIS_HGT / 2]}>
              <HotspotGroup
                id="arm_links_brackets"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
              >
                <mesh geometry={armBaseGeo} scale={[0.001, 0.001, 0.001]} castShadow>
                  <meshStandardMaterial
                    color="#334155"
                    emissive={highlightEmissive("arm_links_brackets")}
                    emissiveIntensity={highlightIntensity("arm_links_brackets")}
                    wireframe={wireframe}
                  />
                </mesh>
              </HotspotGroup>

              {/* Base Yaw DS3225 Servo #1 */}
              <HotspotGroup
                id="ds3225_arm"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
                position={[0, 0, 0.014]}
              >
                <mesh castShadow>
                  <boxGeometry args={[0.04, 0.02, 0.038]} />
                  <meshStandardMaterial
                    color="#1e3a8a"
                    metalness={0.35}
                    roughness={0.4}
                    emissive={highlightEmissive("ds3225_arm")}
                    emissiveIntensity={highlightIntensity("ds3225_arm")}
                    wireframe={wireframe}
                  />
                </mesh>
              </HotspotGroup>

              {/* PCA9685 16-Channel Servo Driver mounted beside arm base */}
              <HotspotGroup
                id="pca9685_driver"
                selectedId={selectedId}
                hoveredId={hoveredId}
                onSelect={onSelect}
                onHover={onHover}
                position={[-0.03, 0.045, 0.005]}
              >
                <mesh castShadow>
                  <boxGeometry args={[0.062, 0.025, 0.006]} />
                  <meshStandardMaterial
                    color="#2563eb"
                    emissive={highlightEmissive("pca9685_driver")}
                    emissiveIntensity={highlightIntensity("pca9685_driver")}
                    wireframe={wireframe}
                  />
                </mesh>
              </HotspotGroup>

              {/* Joint 1: Base Yaw */}
              <group ref={armYawRef} position={[0, 0, 0.044]}>
                <HotspotGroup
                  id="arm_links_brackets"
                  selectedId={selectedId}
                  hoveredId={hoveredId}
                  onSelect={onSelect}
                  onHover={onHover}
                >
                  <mesh position={[0, 0, 0.015]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                    <cylinderGeometry args={[0.022, 0.022, 0.032, 20]} />
                    <meshStandardMaterial
                      color="#16a34a"
                      emissive={highlightEmissive("arm_links_brackets")}
                      emissiveIntensity={highlightIntensity("arm_links_brackets")}
                      wireframe={wireframe}
                    />
                  </mesh>
                </HotspotGroup>

                {/* Shoulder DS3225 Servo #2 + 25T CNC Horn */}
                <HotspotGroup
                  id="ds3225_arm"
                  selectedId={selectedId}
                  hoveredId={hoveredId}
                  onSelect={onSelect}
                  onHover={onHover}
                  position={[0, -0.018, 0.03]}
                >
                  <mesh castShadow>
                    <boxGeometry args={[0.04, 0.02, 0.038]} />
                    <meshStandardMaterial
                      color="#1e3a8a"
                      metalness={0.35}
                      roughness={0.4}
                      emissive={highlightEmissive("ds3225_arm")}
                      emissiveIntensity={highlightIntensity("ds3225_arm")}
                      wireframe={wireframe}
                    />
                  </mesh>
                  <mesh position={[0, 0.012, 0]}>
                    <cylinderGeometry args={[0.01, 0.01, 0.005, 16]} />
                    <meshStandardMaterial color="#dc2626" metalness={0.6} />
                  </mesh>
                </HotspotGroup>

                {/* Joint 2: Shoulder Pitch -> 130 mm Upper Link */}
                <group ref={armShoulderRef} position={[0, 0, 0.03]}>
                  <HotspotGroup
                    id="arm_links_brackets"
                    selectedId={selectedId}
                    hoveredId={hoveredId}
                    onSelect={onSelect}
                    onHover={onHover}
                  >
                    <mesh
                      geometry={armUpperGeo}
                      rotation={[Math.PI / 2, 0, 0]}
                      scale={[0.001, 0.001, 0.001]}
                      castShadow
                    >
                      <meshStandardMaterial
                        color="#22c55e"
                        emissive={highlightEmissive("arm_links_brackets")}
                        emissiveIntensity={highlightIntensity("arm_links_brackets")}
                        {...shellProps}
                      />
                    </mesh>
                  </HotspotGroup>

                  {/* FPC CSI Ribbon Cable segment along Upper Link */}
                  <HotspotGroup
                    id="fpc_ribbon_cable"
                    selectedId={selectedId}
                    hoveredId={hoveredId}
                    onSelect={onSelect}
                    onHover={onHover}
                    position={[0.065, -0.02, 0.013]}
                  >
                    <mesh>
                      <boxGeometry args={[0.125, 0.002, 0.015]} />
                      <meshStandardMaterial
                        color="#f59e0b"
                        roughness={0.35}
                        emissive={highlightEmissive("fpc_ribbon_cable", "#b45309")}
                        emissiveIntensity={highlightIntensity("fpc_ribbon_cable", 0.25)}
                        wireframe={wireframe}
                      />
                    </mesh>
                  </HotspotGroup>

                  {/* Elbow DS3225 Servo #3 + 25T CNC Horn */}
                  <HotspotGroup
                    id="ds3225_arm"
                    selectedId={selectedId}
                    hoveredId={hoveredId}
                    onSelect={onSelect}
                    onHover={onHover}
                    position={[0.13, -0.02, 0]}
                  >
                    <mesh castShadow>
                      <boxGeometry args={[0.04, 0.02, 0.038]} />
                      <meshStandardMaterial
                        color="#1e3a8a"
                        metalness={0.35}
                        roughness={0.4}
                        emissive={highlightEmissive("ds3225_arm")}
                        emissiveIntensity={highlightIntensity("ds3225_arm")}
                        wireframe={wireframe}
                      />
                    </mesh>
                    <mesh position={[0, -0.012, 0]}>
                      <cylinderGeometry args={[0.01, 0.01, 0.005, 16]} />
                      <meshStandardMaterial color="#dc2626" metalness={0.6} />
                    </mesh>
                  </HotspotGroup>

                  {/* Joint 3: Elbow Pitch -> 120 mm Forearm & Dual Sensor Head */}
                  <group ref={armElbowRef} position={[0.13, -0.038, 0]}>
                    <HotspotGroup
                      id="arm_links_brackets"
                      selectedId={selectedId}
                      hoveredId={hoveredId}
                      onSelect={onSelect}
                      onHover={onHover}
                    >
                      <mesh
                        geometry={armForearmGeo}
                        rotation={[Math.PI / 2, 0, 0]}
                        scale={[0.001, 0.001, 0.001]}
                        castShadow
                      >
                        <meshStandardMaterial
                          color="#22c55e"
                          emissive={highlightEmissive("arm_links_brackets")}
                          emissiveIntensity={highlightIntensity("arm_links_brackets")}
                          {...shellProps}
                        />
                      </mesh>
                    </HotspotGroup>

                    {/* FPC CSI Ribbon Cable segment along Forearm to Pi Camera Module 3 */}
                    <HotspotGroup
                      id="fpc_ribbon_cable"
                      selectedId={selectedId}
                      hoveredId={hoveredId}
                      onSelect={onSelect}
                      onHover={onHover}
                      position={[0.062, -0.012, 0.011]}
                    >
                      <mesh>
                        <boxGeometry args={[0.118, 0.002, 0.015]} />
                        <meshStandardMaterial
                          color="#f59e0b"
                          roughness={0.35}
                          emissive={highlightEmissive("fpc_ribbon_cable", "#b45309")}
                          emissiveIntensity={highlightIntensity("fpc_ribbon_cable", 0.25)}
                          wireframe={wireframe}
                        />
                      </mesh>
                    </HotspotGroup>

                    {/* RS485 Stainless-Steel Soil Moisture/Temp Probe (x=+100 mm, 25 mm behind camera) */}
                    <HotspotGroup
                      id="soil_probe"
                      selectedId={selectedId}
                      hoveredId={hoveredId}
                      onSelect={onSelect}
                      onHover={onHover}
                      position={[0.1, -0.008, -0.036]}
                    >
                      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                        <cylinderGeometry args={[0.004, 0.0035, 0.085, 14]} />
                        <meshStandardMaterial
                          ref={probeGlowRef}
                          color="#e2e8f0"
                          metalness={0.85}
                          roughness={0.2}
                        />
                      </mesh>
                    </HotspotGroup>

                    {/* Raspberry Pi Camera Module 3 (forward-facing at forearm tip x=+125 mm) */}
                    <HotspotGroup
                      id="pi_cam_v3"
                      selectedId={selectedId}
                      hoveredId={hoveredId}
                      onSelect={onSelect}
                      onHover={onHover}
                      position={[0.125, -0.0125, 0.01]}
                      rotation={[0, 0, 0]}
                    >
                      <mesh castShadow>
                        <boxGeometry args={[0.006, 0.025, 0.024]} />
                        <meshStandardMaterial
                          color="#15803d"
                          emissive={highlightEmissive("pi_cam_v3")}
                          emissiveIntensity={highlightIntensity("pi_cam_v3")}
                        />
                      </mesh>
                      <mesh position={[0.005, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[0.006, 0.006, 0.006, 16]} />
                        <meshStandardMaterial color="#0f172a" />
                      </mesh>
                      {/* Visible FOV Frustum Cone extending forward along +X */}
                      <mesh position={[0.16, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <coneGeometry args={[0.125, 0.31, 4, 1, true]} />
                        <meshBasicMaterial
                          color={telemetryRef.current.scanActive ? "#4ade80" : "#38bdf8"}
                          transparent
                          opacity={telemetryRef.current.scanActive ? 0.24 : 0.11}
                          wireframe
                          depthWrite={false}
                        />
                      </mesh>
                      {/* Real second Three.js PerspectiveCamera attached to camera_link */}
                      <PerspectiveCamera
                        ref={piCamRef}
                        position={[0.012, 0, 0]}
                        rotation={[Math.PI / 2, -Math.PI / 2, 0]}
                        fov={44}
                        near={0.025}
                        far={20}
                      />
                    </HotspotGroup>
                  </group>
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
};
