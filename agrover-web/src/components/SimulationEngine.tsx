import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { buildFarmCrops, getFarmRowZs, getRowObstacle } from "../data/farmPlot";
import {
  ArmPose,
  CteSample,
  DriveCommand,
  EnvironmentConfig,
  FarmLogEntry,
  FaultInjectionState,
  HARDWARE_PROFILES,
  HardwareProfileId,
  NavStackMode,
  RoverTelemetry,
  ScanZone,
  Waypoint,
} from "../types/agrover";
import { sampleFarmElevation, TerrainSampleParams } from "../utils/soilTextures";
import { CaptureRequest } from "./CameraPiPFeed";
import { checkArmSelfCollision } from "./ArmReachEnvelope";

export const STOW_POSE: ArmPose = { yawDeg: 0, shoulderDeg: -60, elbowDeg: 92 };
export const DIP_PROBE_POSE: ArmPose = { yawDeg: 24, shoulderDeg: 30, elbowDeg: -30 };
export const INSPECT_LEAF_POSE: ArmPose = { yawDeg: 25, shoulderDeg: 52, elbowDeg: -52 };

export const SCAN_DURATION_SEC = 2.5;
const WHEELBASE_HALF = 0.155;
const TRACK_HALF = 0.18;

export function computeCropScanPose(progress01: number, yawDeg: number): ArmPose {
  const p = THREE.MathUtils.clamp(progress01, 0, 1);
  let shoulderDeg: number;
  let elbowDeg: number;

  if (p < 0.5) {
    const u = p / 0.5;
    const s = u * u * (3 - 2 * u);
    shoulderDeg = THREE.MathUtils.lerp(68, 52, s);
    elbowDeg = THREE.MathUtils.lerp(12, -52, s);
  } else {
    const u = (p - 0.5) / 0.5;
    const s = u * u * (3 - 2 * u);
    shoulderDeg = THREE.MathUtils.lerp(52, -10, s);
    elbowDeg = THREE.MathUtils.lerp(-52, 10, s);
  }

  return { yawDeg, shoulderDeg, elbowDeg };
}

function computeAimYawToNearestCrop(
  t: RoverTelemetry,
  farmMode: boolean,
  env: EnvironmentConfig
): { yawDeg: number; kind: "healthy" | "weed" | "dry"; moisturePct: number; tempC: number } {
  const candidates = farmMode
    ? buildFarmCrops(env.rowCount, env.rowSpacingM, env.soilMoisturePct - 14)
    : [
        {
          id: "bench_healthy",
          x: 0.45,
          z: -0.14,
          rowIdx: 0,
          kind: "healthy" as const,
          moisturePct: env.soilMoisturePct + 12,
          tempC: 24.1,
          scale: 1,
        },
        {
          id: "bench_weed",
          x: 0.56,
          z: 0.16,
          rowIdx: 0,
          kind: "weed" as const,
          moisturePct: env.soilMoisturePct + 4,
          tempC: 25.6,
          scale: 1,
        },
      ];

  const baseX = t.x + 0.145 * Math.cos(t.yaw);
  const baseZ = t.z - 0.145 * Math.sin(t.yaw);

  let nearest = candidates[0];
  let bestD = Infinity;
  for (const c of candidates) {
    const d = Math.hypot(c.x - baseX, c.z - baseZ);
    if (d < bestD) {
      bestD = d;
      nearest = c;
    }
  }

  const dx = nearest.x - baseX;
  const dz = nearest.z - baseZ;
  const lx = dx * Math.cos(t.yaw) - dz * Math.sin(t.yaw);
  const ly = -dx * Math.sin(t.yaw) - dz * Math.cos(t.yaw);
  const yawDeg = THREE.MathUtils.clamp((Math.atan2(ly, lx) * 180) / Math.PI, -145, 145);

  return {
    yawDeg,
    kind: nearest.kind,
    moisturePct: nearest.moisturePct,
    tempC: nearest.tempC,
  };
}

interface SimulationEngineProps {
  farmMode: boolean;
  cadMode: boolean;
  estopped: boolean;
  liveTwinConnected: boolean;
  navStack: NavStackMode;
  hardwareProfile: HardwareProfileId;
  env: EnvironmentConfig;
  faults: FaultInjectionState;
  waypoints: Waypoint[];
  driveCmd: DriveCommand;
  continuousSeed: boolean;
  manualScanTrigger: number;
  targetArmPoseRef: React.MutableRefObject<ArmPose>;
  armPoseRef: React.MutableRefObject<ArmPose>;
  telemetryRef: React.MutableRefObject<RoverTelemetry>;
  wheelAnglesRef: React.MutableRefObject<[number, number, number, number]>;
  seedWheelAngleRef: React.MutableRefObject<number>;
  seedWheelTargetRef: React.MutableRefObject<number>;
  captureReqRef: React.MutableRefObject<CaptureRequest | null>;
  onDropSeedAt: (x: number, z: number) => void;
  onStampTireTracks: (x: number, z: number, yaw: number) => void;
  onRecordMoistureSpot: (x: number, z: number, moisturePct: number) => void;
  onSyncUi: (t: RoverTelemetry, arm: ArmPose) => void;
  onTrailPoint: (
    actual: [number, number, number],
    ukf: [number, number, number],
    wpIdx: number
  ) => void;
  onCteSample: (sample: CteSample) => void;
  onAddFarmLog: (entry: FarmLogEntry, waypointName: string) => void;
}

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= 2 * Math.PI;
  while (out < -Math.PI) out += 2 * Math.PI;
  return out;
}

export const SimulationEngine: React.FC<SimulationEngineProps> = ({
  farmMode,
  cadMode,
  estopped,
  liveTwinConnected,
  navStack,
  hardwareProfile,
  env,
  faults,
  waypoints,
  driveCmd,
  continuousSeed,
  manualScanTrigger,
  targetArmPoseRef,
  armPoseRef,
  telemetryRef,
  wheelAnglesRef,
  seedWheelAngleRef,
  seedWheelTargetRef,
  captureReqRef,
  onDropSeedAt,
  onStampTireTracks,
  onRecordMoistureSpot,
  onSyncUi,
  onTrailPoint,
  onCteSample,
  onAddFarmLog,
}) => {
  const uiSyncTimer = useRef(0);
  const cteSampleTimer = useRef(0);
  const simElapsedRef = useRef(0);
  const continuousSeedTimer = useRef(0);
  const trailTimer = useRef(0);
  const rowDistAcc = useRef(0);
  const spacingAcc = useRef(0);
  const dropSeqRef = useRef(0);
  const wpIdxRef = useRef(0);
  const phaseTimer = useRef(0);
  const logSeqRef = useRef(1);
  const wasFarmMode = useRef(false);
  const probeLoggedForStopRef = useRef(false);
  const trackDistAccRef = useRef(0);
  const drHeadingDriftRef = useRef(0);
  const jamCooldownRef = useRef(0);

  const lastManualTriggerRef = useRef(0);
  const scanTimerRef = useRef(0);
  const scanYawRef = useRef(25);
  const capturedZonesRef = useRef<Set<ScanZone>>(new Set());

  const startVerticalScan = (t: RoverTelemetry) => {
    const aim = computeAimYawToNearestCrop(t, farmMode, env);
    scanYawRef.current = aim.yawDeg;
    scanTimerRef.current = 0;
    capturedZonesRef.current.clear();
    t.scanActive = true;
    t.scanProgress = 0;
    t.scanHeightMm = 60;
    t.scanZone = "BASE_STEM";
    targetArmPoseRef.current = computeCropScanPose(0, scanYawRef.current);
  };

  const advanceVerticalScan = (t: RoverTelemetry, dt: number): boolean => {
    scanTimerRef.current += dt;
    const preRoll = 0.35;
    if (scanTimerRef.current < preRoll) {
      targetArmPoseRef.current = computeCropScanPose(0, scanYawRef.current);
      t.scanProgress = 0;
      t.scanHeightMm = 60;
      t.scanZone = "BASE_STEM";
      return false;
    }

    const p = THREE.MathUtils.clamp((scanTimerRef.current - preRoll) / SCAN_DURATION_SEC, 0, 1);
    targetArmPoseRef.current = computeCropScanPose(p, scanYawRef.current);
    t.scanProgress = p;
    t.scanHeightMm = Math.round(60 + p * 260);
    t.scanZone = p < 0.34 ? "BASE_STEM" : p < 0.72 ? "MID_LEAVES" : "TOP_CANOPY";

    if (p >= 0.14 && !capturedZonesRef.current.has("BASE_STEM")) {
      capturedZonesRef.current.add("BASE_STEM");
      captureReqRef.current = { zone: "BASE_STEM", heightMm: 60 };
    } else if (p >= 0.52 && !capturedZonesRef.current.has("MID_LEAVES")) {
      capturedZonesRef.current.add("MID_LEAVES");
      captureReqRef.current = { zone: "MID_LEAVES", heightMm: 190 };
    } else if (p >= 0.9 && !capturedZonesRef.current.has("TOP_CANOPY")) {
      capturedZonesRef.current.add("TOP_CANOPY");
      captureReqRef.current = { zone: "TOP_CANOPY", heightMm: 320 };
    }

    if (p >= 1.0 && scanTimerRef.current >= preRoll + SCAN_DURATION_SEC + 0.15) {
      t.scanActive = false;
      return true;
    }
    return false;
  };

  const triggerSeedDropEvent = (t: RoverTelemetry, traveledDistM: number) => {
    if (t.hopperRemainingSeeds <= 0) return;
    dropSeqRef.current += 1;
    const mod = dropSeqRef.current;

    // Seed Hopper Jam / Optical Miss Fault (TMC2209 StallGuard + auto retry pulse)
    if (faults.hopperJamFault && mod % 3 === 1) {
      t.hopperJamAlert = true;
      t.hopperRetryCount += 1;
      t.missedDrops += 1;
      t.lastDropStatus = "JAM_RETRY";
      seedWheelTargetRef.current -= Math.PI / 10; // reverse unjam nudge
      jamCooldownRef.current = 0.85;
      const totalAttempts = t.seedsPlanted + t.missedDrops;
      const errors = t.missedDrops + t.extraDrops;
      t.plantingAccuracyPct =
        totalAttempts > 0 ? Math.max(0, ((totalAttempts - errors) / totalAttempts) * 100) : 100;
      return;
    }

    const wasJammed = t.hopperJamAlert;
    t.hopperJamAlert = false;
    seedWheelTargetRef.current += Math.PI / 4 + (wasJammed ? Math.PI / 10 : 0);
    t.opticalFlashUntil = performance.now() + 260;

    const heavyVibration = env.slipPct >= 25 || env.sideSlopeDeg >= 8 || env.furrowRoughness > 0.6;
    let status: RoverTelemetry["lastDropStatus"] = wasJammed ? "STALL_CLEARED" : "OK";
    let droppedCount = 1;

    if (!wasJammed && heavyVibration && mod % 16 === 0) {
      status = "MISSED";
      droppedCount = 0;
      t.missedDrops += 1;
    } else if (!wasJammed && heavyVibration && mod % 21 === 0) {
      status = "DOUBLE";
      droppedCount = 2;
      t.extraDrops += 1;
    }

    t.lastDropStatus = status;
    t.seedsPlanted += droppedCount;
    t.hopperRemainingSeeds = Math.max(0, t.hopperRemainingSeeds - droppedCount);

    if (traveledDistM > 0.01) {
      t.lastSeedSpacingM = traveledDistM;
      t.meanSeedSpacingM = t.meanSeedSpacingM * 0.8 + traveledDistM * 0.2;
    }
    const totalAttempts = t.seedsPlanted + t.missedDrops;
    const errors = t.missedDrops + t.extraDrops;
    t.plantingAccuracyPct =
      totalAttempts > 0 ? Math.max(0, ((totalAttempts - errors) / totalAttempts) * 100) : 100;

    if (droppedCount > 0) {
      const sx = t.x - 0.095 * Math.cos(t.yaw);
      const sz = t.z + 0.095 * Math.sin(t.yaw);
      onDropSeedAt(sx, sz);
    }
  };

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = telemetryRef.current;
    simElapsedRef.current += dt;

    const rowZs = getFarmRowZs(env.rowCount, env.rowSpacingM);
    const terrainParams: TerrainSampleParams = {
      rowZs,
      sideSlopeDeg: env.sideSlopeDeg,
      furrowRoughness: env.furrowRoughness,
    };

    if (jamCooldownRef.current > 0) {
      jamCooldownRef.current = Math.max(0, jamCooldownRef.current - dt);
      if (jamCooldownRef.current === 0 && !faults.hopperJamFault) {
        t.hopperJamAlert = false;
      }
    } else if (!faults.hopperJamFault && t.hopperJamAlert) {
      t.hopperJamAlert = false;
    }

    if (manualScanTrigger !== lastManualTriggerRef.current) {
      lastManualTriggerRef.current = manualScanTrigger;
      if (!estopped && !farmMode && !cadMode) {
        startVerticalScan(t);
      }
    }

    if (farmMode && !wasFarmMode.current) {
      wasFarmMode.current = true;
      wpIdxRef.current = 0;
      phaseTimer.current = 0;
      rowDistAcc.current = 0;
      spacingAcc.current = 0;
      drHeadingDriftRef.current = 0;
      const startWp = waypoints[0] ?? { x: -2.2, z: 0, yaw: 0 };
      t.x = startWp.x;
      t.z = startWp.z;
      t.yaw = startWp.yaw;
      t.scanActive = false;
      t.scanProgress = 0;
      t.obstacleAvoidanceActive = false;
      t.obstacleHaltActive = false;
      t.hopperJamAlert = false;
      t.simPhase = "NAVIGATING_ROW";
      targetArmPoseRef.current = { ...STOW_POSE };
    } else if (!farmMode && wasFarmMode.current) {
      wasFarmMode.current = false;
      t.x = 0;
      t.z = 0;
      t.yaw = 0;
      t.elevationY = 0;
      t.pitchDeg = 0;
      t.rollDeg = 0;
      t.wheelSinkageM = 0;
      t.headingDriftDeg = 0;
      t.crossTrackErrorM = 0;
      t.probeInserted = false;
      t.scanActive = false;
      t.obstacleAvoidanceActive = false;
      t.obstacleHaltActive = false;
      if (!estopped) t.simPhase = "IDLE";
    }

    if (estopped) {
      t.simPhase = "E_STOP";
      t.scanActive = false;
      t.wheelRpm = [0, 0, 0, 0];
      t.currentDrawA = 0.6;
      t.powerWatts = t.batteryVolts * t.currentDrawA;
      uiSyncTimer.current += dt;
      if (uiSyncTimer.current > 0.08) {
        uiSyncTimer.current = 0;
        onSyncUi({ ...t }, { ...armPoseRef.current });
      }
      return;
    } else if (t.simPhase === "E_STOP") {
      t.simPhase = farmMode ? "NAVIGATING_ROW" : "IDLE";
    }

    const ap = armPoseRef.current;
    if (!liveTwinConnected) {
      const tp = targetArmPoseRef.current;
      const armRate = Math.min(1, dt * (t.scanActive ? 10.0 : 6.0));
      ap.yawDeg = THREE.MathUtils.lerp(ap.yawDeg, tp.yawDeg, armRate);
      ap.shoulderDeg = THREE.MathUtils.lerp(ap.shoulderDeg, tp.shoulderDeg, armRate);
      ap.elbowDeg = THREE.MathUtils.lerp(ap.elbowDeg, tp.elbowDeg, armRate);

      seedWheelAngleRef.current = THREE.MathUtils.lerp(
        seedWheelAngleRef.current,
        seedWheelTargetRef.current,
        Math.min(1, dt * 12.0)
      );
    }

    t.armSelfCollision = checkArmSelfCollision(ap);
    t.probeInserted = !t.scanActive && ap.shoulderDeg > 20 && ap.elbowDeg < -15;
    if (t.probeInserted && !liveTwinConnected) {
      const aim = computeAimYawToNearestCrop(t, farmMode, env);
      t.soilMoisturePct = aim.moisturePct;
      t.soilTempC = aim.tempC;
    }

    t.gnssFixValid = !faults.gnssDropout && navStack !== "STACK_A";
    t.magRejected = faults.motorEmiSpike && navStack === "STACK_C";

    const rowObs = getRowObstacle(env.rowCount, env.rowSpacingM);

    // Distance to front crop or injected obstacle (JSN-SR04T ultrasonic)
    const sensorOriginX = t.x + 0.22 * Math.cos(t.yaw);
    const sensorOriginZ = t.z - 0.22 * Math.sin(t.yaw);
    let minFront = 2.6;
    let obstacleAheadDist = 9.9;

    if (farmMode && faults.obstacleIntrusion) {
      const ox = rowObs.x - sensorOriginX;
      const oz = rowObs.z - sensorOriginZ;
      const fwdDot = ox * Math.cos(t.yaw) - oz * Math.sin(t.yaw);
      const latDist = Math.abs(ox * Math.sin(t.yaw) + oz * Math.cos(t.yaw));
      if (fwdDot > -0.15 && latDist < 0.42) {
        obstacleAheadDist = Math.max(0.14, fwdDot - rowObs.radiusM);
        if (obstacleAheadDist < minFront) minFront = obstacleAheadDist;
      }
    }
    const cropsForSensor = farmMode
      ? buildFarmCrops(env.rowCount, env.rowSpacingM, env.soilMoisturePct - 14)
      : [];
    for (const c of cropsForSensor) {
      const dx = c.x - (t.x + 0.35 * Math.cos(t.yaw));
      const dz = c.z - (t.z - 0.35 * Math.sin(t.yaw));
      const d = Math.hypot(dx, dz);
      if (d < minFront) minFront = d;
    }
    t.frontDistM = Math.max(0.16, minFront);
    t.rearDistM = 2.4;

    const slipFactor = THREE.MathUtils.clamp(1.0 - env.slipPct / 100, 0.45, 0.98);
    const applyDiffDrive = (vLinear: number, vAngular: number) => {
      if (liveTwinConnected) return;
      const wheelRad = 0.0675;
      const trackW = 0.36;
      const vLeftCmd = vLinear - (vAngular * trackW) / 2;
      const vRightCmd = vLinear + (vAngular * trackW) / 2;
      const rpmL = ((vLeftCmd / wheelRad) * 60) / (2 * Math.PI);
      const rpmR = ((vRightCmd / wheelRad) * 60) / (2 * Math.PI);

      wheelAnglesRef.current[0] += (vLeftCmd / wheelRad) * dt;
      wheelAnglesRef.current[2] += (vLeftCmd / wheelRad) * dt;
      wheelAnglesRef.current[1] += (vRightCmd / wheelRad) * dt;
      wheelAnglesRef.current[3] += (vRightCmd / wheelRad) * dt;
      t.wheelRpm = [rpmL, rpmR, rpmL, rpmR];

      // Asymmetrical wheel slip / mud clog slows effective left wheels by +30%
      const vLeftEff = vLeftCmd * slipFactor * (faults.leftWheelClog ? 0.7 : 1.0);
      const vRightEff = vRightCmd * slipFactor;
      const effectiveLin = (vLeftEff + vRightEff) / 2;
      const effectiveAng = (vRightEff - vLeftEff) / trackW;

      const slopeDownhillRate = Math.sin((env.sideSlopeDeg * Math.PI) / 180) * 0.24;
      const slopeDriftZ = slopeDownhillRate * dt;

      t.yaw = normalizeAngle(t.yaw + effectiveAng * dt);
      t.x += effectiveLin * Math.cos(t.yaw) * dt;
      t.z -= effectiveLin * Math.sin(t.yaw) * dt - slopeDriftZ;

      trackDistAccRef.current += Math.abs(effectiveLin) * dt;
      if (farmMode && trackDistAccRef.current >= 0.085) {
        trackDistAccRef.current = 0;
        onStampTireTracks(t.x, t.z, t.yaw);
      }
    };

    if (!farmMode && !cadMode) {
      if (t.scanActive) {
        advanceVerticalScan(t, dt);
      }
      const vLin = driveCmd.linear * 0.45;
      const vAng = driveCmd.angular * 1.1;
      applyDiffDrive(vLin, vAng);

      t.x = THREE.MathUtils.clamp(t.x, -2.5, 2.5);
      t.z = THREE.MathUtils.clamp(t.z, -2.5, 2.5);
      t.crossTrackErrorM = Math.abs(t.z) * 0.04;

      if (continuousSeed) {
        continuousSeedTimer.current += dt;
        if (continuousSeedTimer.current >= 0.65) {
          continuousSeedTimer.current = 0;
          triggerSeedDropEvent(t, 0.25);
        }
      }
    } else if (farmMode && !liveTwinConnected) {
      const wp = waypoints[wpIdxRef.current];
      t.obstacleAvoidanceActive = false;
      t.obstacleHaltActive = false;

      if (!wp) {
        t.simPhase = "MISSION_COMPLETE";
        t.wheelRpm = [0, 0, 0, 0];
      } else if (
        t.simPhase === "NAVIGATING_ROW" ||
        t.simPhase === "HEADLAND_UTURN" ||
        t.simPhase === "OBSTACLE_HALT"
      ) {
        // Ultrasonic safety check against injected Row 1 obstacle
        const obsCloseForB =
          faults.obstacleIntrusion && navStack === "STACK_B" && obstacleAheadDist < 0.42;
        if (obsCloseForB) {
          t.simPhase = "OBSTACLE_HALT";
          t.obstacleHaltActive = true;
          t.wheelRpm = [0, 0, 0, 0];
        } else {
          if (t.simPhase === "OBSTACLE_HALT") {
            t.simPhase = "NAVIGATING_ROW";
          }

          const prevWp = waypoints[Math.max(0, wpIdxRef.current - 1)];
          const isHeadland =
            wpIdxRef.current > 0 &&
            Math.abs(wp.z - prevWp.z) > 0.3 &&
            Math.abs(wp.x - prevWp.x) < 0.4;
          t.simPhase = isHeadland && env.autoHeadlandUturn ? "HEADLAND_UTURN" : "NAVIGATING_ROW";

          let targetX = wp.x;
          let targetZ = wp.z;

          // Stack C LTV-MPC obstacle avoidance bypass curve around rock/pipe
          if (
            faults.obstacleIntrusion &&
            navStack === "STACK_C" &&
            !isHeadland &&
            Math.abs(t.x - rowObs.x) < 0.68 &&
            Math.abs(wp.z - rowObs.z) < 0.28
          ) {
            const dxRatio = (t.x - rowObs.x) / 0.68;
            const bypassOffset = Math.max(0, Math.cos(dxRatio * (Math.PI / 2))) * 0.38;
            targetZ = rowObs.z + bypassOffset;
            t.obstacleAvoidanceActive = true;
          }

          const dx = targetX - t.x;
          const dz = targetZ - t.z;
          const distToWp = Math.hypot(wp.x - t.x, wp.z - t.z);

          if (distToWp < 0.08 && !t.obstacleAvoidanceActive) {
            t.wheelRpm = [0, 0, 0, 0];
            if (wp.inspect) {
              t.simPhase = "PAUSED_DIP_PROBE";
              phaseTimer.current = 0;
              probeLoggedForStopRef.current = false;
              const aim = computeAimYawToNearestCrop(t, true, env);
              targetArmPoseRef.current = {
                yawDeg: aim.yawDeg,
                shoulderDeg: DIP_PROBE_POSE.shoulderDeg,
                elbowDeg: DIP_PROBE_POSE.elbowDeg,
              };
            } else {
              wpIdxRef.current += 1;
              if (wpIdxRef.current >= waypoints.length) {
                t.simPhase = "MISSION_COMPLETE";
              }
            }
          } else {
            const desiredYaw = Math.atan2(-dz, dx);
            let perceivedHeadingErr = normalizeAngle(desiredYaw - t.yaw);

            // Stack-specific estimation drift & disturbance physics
            if (navStack === "STACK_A") {
              // Raw encoder pulse counter + P steering: accumulates heading drift with slip/slope/clog/roughness
              const driftRate =
                ((env.slipPct - 4) * 0.004 +
                  env.sideSlopeDeg * 0.008 +
                  env.furrowRoughness * 0.035 +
                  (faults.leftWheelClog ? 0.14 : 0)) *
                dt;
              drHeadingDriftRef.current = THREE.MathUtils.clamp(
                drHeadingDriftRef.current + driftRate,
                -0.85,
                0.85
              );
              // Basic P controller thinks heading matches drifted encoders
              perceivedHeadingErr = normalizeAngle(
                perceivedHeadingErr - drHeadingDriftRef.current
              );
              t.headingDriftDeg = (drHeadingDriftRef.current * 180) / Math.PI;
            } else if (navStack === "STACK_B") {
              drHeadingDriftRef.current = THREE.MathUtils.lerp(
                drHeadingDriftRef.current,
                0,
                Math.min(1, dt * 1.5)
              );
              const magNoise = faults.motorEmiSpike
                ? Math.sin(simElapsedRef.current * 4.5) * 0.24 +
                  Math.cos(simElapsedRef.current * 2.1) * 0.14
                : 0;
              const dropoutDrift = faults.gnssDropout
                ? Math.sin(simElapsedRef.current * 0.7) * 0.11
                : 0;
              perceivedHeadingErr = normalizeAngle(
                perceivedHeadingErr + magNoise + dropoutDrift
              );
              t.headingDriftDeg = ((magNoise + dropoutDrift) * 180) / Math.PI;
            } else {
              // Stack C (UKF + LTV-MPC): adapts to slip/slope and rejects EMI spikes
              drHeadingDriftRef.current = THREE.MathUtils.lerp(
                drHeadingDriftRef.current,
                0,
                Math.min(1, dt * 4.0)
              );
              const minorNoise =
                (faults.motorEmiSpike ? 0.015 : 0) + (faults.gnssDropout ? 0.018 : 0);
              const slopeComp =
                Math.sin((env.sideSlopeDeg * Math.PI) / 180) *
                (Math.abs(Math.cos(t.yaw)) * (Math.cos(t.yaw) >= 0 ? -0.22 : 0.22));
              perceivedHeadingErr = normalizeAngle(
                perceivedHeadingErr +
                  slopeComp +
                  Math.sin(simElapsedRef.current * 3.0) * minorNoise
              );
              t.headingDriftDeg = minorNoise * 25;
            }

            const hwSpec = HARDWARE_PROFILES[hardwareProfile];
            const gain = navStack === "STACK_C" ? 3.35 : navStack === "STACK_B" ? 1.85 : 1.15;
            const vAng = THREE.MathUtils.clamp(perceivedHeadingErr * gain, -1.25, 1.25);
            const turnSpeed = isHeadland && env.autoHeadlandUturn ? 0.34 : 0.16;
            const vLin = Math.abs(perceivedHeadingErr) > 0.55 ? turnSpeed : hwSpec.maxLinearMps;
            applyDiffDrive(vLin, vAng);

            const sameRow = Math.abs(prevWp.z - wp.z) < 0.08;
            const nominalCte = sameRow ? Math.abs(t.z - wp.z) : 0.024;
            const estPenalty =
              navStack === "STACK_A"
                ? 0.02 + Math.abs(drHeadingDriftRef.current) * 0.12
                : navStack === "STACK_B"
                  ? (env.slipPct / 100) * 0.075 +
                    (env.sideSlopeDeg / 15) * 0.055 +
                    (faults.motorEmiSpike ? 0.042 : 0) +
                    (faults.gnssDropout ? 0.032 : 0) +
                    (faults.leftWheelClog ? 0.048 : 0)
                  : (env.slipPct / 100) * 0.022 +
                    (env.sideSlopeDeg / 15) * 0.016 +
                    (faults.gnssDropout ? 0.014 : 0) +
                    (t.obstacleAvoidanceActive ? 0.025 : 0);

            t.crossTrackErrorM = Number(
              Math.min(
                0.42,
                (t.obstacleAvoidanceActive ? 0.038 : nominalCte) +
                  estPenalty +
                  0.006 * Math.abs(Math.sin(t.x * 2.5))
              ).toFixed(4)
            );

            if (sameRow) {
              const ds = vLin * slipFactor * dt;
              rowDistAcc.current += ds;
              spacingAcc.current += ds;
              if (rowDistAcc.current >= 0.25) {
                rowDistAcc.current -= 0.25;
                triggerSeedDropEvent(t, spacingAcc.current);
                spacingAcc.current = 0;
              }
            }

            trailTimer.current += dt;
            if (trailTimer.current > 0.12) {
              trailTimer.current = 0;
              const estErr =
                navStack === "STACK_A"
                  ? 0.04 + Math.abs(drHeadingDriftRef.current) * 0.22
                  : navStack === "STACK_B"
                    ? 0.028 + (faults.motorEmiSpike ? 0.055 : 0) + (faults.gnssDropout ? 0.04 : 0)
                    : 0.01;
              const ukfJitterX = Math.sin(simElapsedRef.current * 4.0) * estErr;
              const ukfJitterZ = Math.cos(simElapsedRef.current * 3.0) * estErr;
              onTrailPoint(
                [t.x, sampleFarmElevation(t.x, t.z, terrainParams) + 0.025, t.z],
                [
                  t.x + ukfJitterX,
                  sampleFarmElevation(t.x, t.z, terrainParams) + 0.03,
                  t.z + ukfJitterZ,
                ],
                wpIdxRef.current
              );
            }
          }
        }
      } else if (t.simPhase === "PAUSED_DIP_PROBE") {
        t.wheelRpm = [0, 0, 0, 0];
        phaseTimer.current += dt;
        if (!probeLoggedForStopRef.current && phaseTimer.current >= 0.7) {
          probeLoggedForStopRef.current = true;
          const probeX = t.x + 0.24 * Math.cos(t.yaw);
          const probeZ = t.z - 0.24 * Math.sin(t.yaw);
          onRecordMoistureSpot(probeX, probeZ, t.soilMoisturePct);
        }
        if (phaseTimer.current >= 1.4) {
          t.simPhase = "PAUSED_CAM_SCAN";
          phaseTimer.current = 0;
          startVerticalScan(t);
        }
      } else if (t.simPhase === "PAUSED_CAM_SCAN") {
        t.wheelRpm = [0, 0, 0, 0];
        const done = advanceVerticalScan(t, dt);
        if (done) {
          const aim = computeAimYawToNearestCrop(t, true, env);
          const ngrdi =
            aim.kind === "healthy" ? 0.46 : aim.kind === "weed" ? 0.18 : -0.07;
          const diagnosis =
            aim.kind === "healthy"
              ? "Healthy Full Canopy"
              : aim.kind === "weed"
                ? "Weed / Pest Detected"
                : "Dry Soil & Wilt Stress";

          onAddFarmLog(
            {
              id: logSeqRef.current++,
              timestamp: new Date().toLocaleTimeString(),
              waypointName: wp.name,
              xM: t.x,
              zM: t.z,
              moisturePct: aim.moisturePct,
              tempC: aim.tempC,
              ngrdi,
              diagnosis,
              seedsPlanted: t.seedsPlanted,
            },
            wp.name
          );

          t.simPhase = "STOWING_ARM";
          phaseTimer.current = 0;
          targetArmPoseRef.current = { ...STOW_POSE };
        }
      } else if (t.simPhase === "STOWING_ARM") {
        t.wheelRpm = [0, 0, 0, 0];
        phaseTimer.current += dt;
        if (phaseTimer.current >= 0.8) {
          wpIdxRef.current += 1;
          t.simPhase =
            wpIdxRef.current >= waypoints.length
              ? "MISSION_COMPLETE"
              : "NAVIGATING_ROW";
        }
      }
    }

    // Terrain contact physics: sample all 4 wheel footprints in world coordinates
    if (farmMode) {
      const cosY = Math.cos(t.yaw);
      const sinY = Math.sin(t.yaw);
      const sampleWheelY = (lx: number, lz: number) => {
        const wx = t.x + lx * cosY + lz * sinY;
        const wz = t.z - lx * sinY + lz * cosY;
        return sampleFarmElevation(wx, wz, terrainParams);
      };
      const hFL = sampleWheelY(WHEELBASE_HALF, -TRACK_HALF);
      const hFR = sampleWheelY(WHEELBASE_HALF, TRACK_HALF);
      const hRL = sampleWheelY(-WHEELBASE_HALF, -TRACK_HALF);
      const hRR = sampleWheelY(-WHEELBASE_HALF, TRACK_HALF);

      const sinkage = 0.002 + ((env.soilMoisturePct - 18) / 47) * 0.022;
      t.wheelSinkageM = Number(sinkage.toFixed(4));
      t.elevationY = THREE.MathUtils.lerp(
        t.elevationY,
        (hFL + hFR + hRL + hRR) / 4,
        Math.min(1, dt * 12)
      );
      const targetPitchDeg =
        (Math.atan2((hFL + hFR) / 2 - (hRL + hRR) / 2, WHEELBASE_HALF * 2) * 180) / Math.PI;
      const targetRollDeg =
        (Math.atan2((hFL + hRL) / 2 - (hFR + hRR) / 2, TRACK_HALF * 2) * 180) / Math.PI;
      t.pitchDeg = THREE.MathUtils.lerp(t.pitchDeg, targetPitchDeg, Math.min(1, dt * 8));
      t.rollDeg = THREE.MathUtils.lerp(t.rollDeg, targetRollDeg, Math.min(1, dt * 8));
    } else {
      t.elevationY = 0;
      t.wheelSinkageM = 0;
      t.rollDeg = THREE.MathUtils.lerp(t.rollDeg, env.sideSlopeDeg, Math.min(1, dt * 6));
      t.pitchDeg = THREE.MathUtils.lerp(t.pitchDeg, 0, Math.min(1, dt * 6));
    }

    // Per-wheel < 2.5 PSI ground pressure (accounts for hardware profile, side-slope & wet mud sinkage)
    const hwSpec = HARDWARE_PROFILES[hardwareProfile];
    const basePsi = hwSpec.basePsi - t.wheelSinkageM * 6.5;
    const lateralShift = Math.sin((t.rollDeg * Math.PI) / 180) * 1.65;
    const fl = basePsi - lateralShift;
    const rl = basePsi - lateralShift;
    const fr = basePsi + lateralShift;
    const rr = basePsi + lateralShift;
    t.wheelPsi = [fl, fr, rl, rr];
    t.groundPressurePsi = Math.max(fl, fr, rl, rr);

    // Dynamic LiFePO4 battery draw & runtime per active Hardware Build Profile
    const avgRpm =
      (Math.abs(t.wheelRpm[0]) +
        Math.abs(t.wheelRpm[1]) +
        Math.abs(t.wheelRpm[2]) +
        Math.abs(t.wheelRpm[3])) /
      4;
    const mudDragFactor = 2.2 + (env.slipPct / 45) * 2.8 + (env.sideSlopeDeg / 15) * 1.1;
    const driveCurrent = (avgRpm / 100) * mudDragFactor + (faults.leftWheelClog ? 0.65 : 0);
    const armCurrent = t.scanActive || t.probeInserted ? 1.45 : 0.15;
    const seederCurrent =
      t.hopperJamAlert ? 1.8 : performance.now() < t.opticalFlashUntil ? 0.85 : 0.12;
    t.currentDrawA = 1.35 + driveCurrent + armCurrent + seederCurrent;
    t.powerWatts = t.batteryVolts * t.currentDrawA;
    t.batterySocPct = Math.max(
      5,
      96 - (simElapsedRef.current * t.powerWatts) / (hwSpec.batteryWh * 36)
    );
    t.batteryVolts = 12.1 + (t.batterySocPct / 100) * 0.82;
    t.remainingRuntimeHrs =
      (hwSpec.batteryWh * (t.batterySocPct / 100)) / Math.max(10, t.powerWatts);

    cteSampleTimer.current += dt;
    if (farmMode && cteSampleTimer.current >= 0.25) {
      cteSampleTimer.current = 0;
      onCteSample({
        tSec: simElapsedRef.current,
        cteM: t.crossTrackErrorM,
        stack: navStack,
      });
    }

    uiSyncTimer.current += dt;
    if (uiSyncTimer.current > 0.06) {
      uiSyncTimer.current = 0;
      onSyncUi({ ...t }, { ...armPoseRef.current });
    }
  });

  return null;
};
