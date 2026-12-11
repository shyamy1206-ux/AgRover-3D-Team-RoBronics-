import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { FARM_CROPS } from "../data/farmPlot";
import {
  ArmPose,
  CteSample,
  DriveCommand,
  FarmLogEntry,
  NavStackMode,
  RoverTelemetry,
  ScanZone,
  StressFlags,
  Waypoint,
} from "../types/agrover";
import { CaptureRequest } from "./CameraPiPFeed";
import { checkArmSelfCollision } from "./ArmReachEnvelope";

export const STOW_POSE: ArmPose = { yawDeg: 0, shoulderDeg: -60, elbowDeg: 92 };
export const DIP_PROBE_POSE: ArmPose = { yawDeg: 24, shoulderDeg: 30, elbowDeg: -30 };
export const INSPECT_LEAF_POSE: ArmPose = { yawDeg: 25, shoulderDeg: 52, elbowDeg: -52 };

export const SCAN_DURATION_SEC = 2.5;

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
  farmMode: boolean
): { yawDeg: number; kind: "healthy" | "weed" | "dry"; moisturePct: number; tempC: number } {
  const candidates = farmMode
    ? FARM_CROPS
    : [
        { id: "bench_healthy", x: 0.45, z: -0.14, rowIdx: 0, kind: "healthy" as const, moisturePct: 38.4, tempC: 24.1, scale: 1 },
        { id: "bench_weed", x: 0.56, z: 0.16, rowIdx: 0, kind: "weed" as const, moisturePct: 27.2, tempC: 25.6, scale: 1 },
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
  stress: StressFlags;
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
  stress,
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

  const lastManualTriggerRef = useRef(0);
  const scanTimerRef = useRef(0);
  const scanYawRef = useRef(25);
  const capturedZonesRef = useRef<Set<ScanZone>>(new Set());

  const startVerticalScan = (t: RoverTelemetry) => {
    const aim = computeAimYawToNearestCrop(t, farmMode);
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
    seedWheelTargetRef.current += Math.PI / 4;
    t.opticalFlashUntil = performance.now() + 260;

    // Realistic rare optical sensor miss / double-drop under heavy vibration
    const underStress = stress.wetMudSlip || stress.sideSlope12Deg;
    const mod = dropSeqRef.current;
    let status: RoverTelemetry["lastDropStatus"] = "OK";
    let droppedCount = 1;
    if (underStress && mod % 17 === 0) {
      status = "MISSED";
      droppedCount = 0;
      t.missedDrops += 1;
    } else if (underStress && mod % 23 === 0) {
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

    if (manualScanTrigger !== lastManualTriggerRef.current) {
      lastManualTriggerRef.current = manualScanTrigger;
      if (!estopped && !farmMode && !cadMode) {
        startVerticalScan(t);
      }
    }

    // Reset mission state cleanly when toggling Farm Simulation on/off
    if (farmMode && !wasFarmMode.current) {
      wasFarmMode.current = true;
      wpIdxRef.current = 0;
      phaseTimer.current = 0;
      rowDistAcc.current = 0;
      spacingAcc.current = 0;
      const startWp = waypoints[0] ?? { x: -2.2, z: 0, yaw: 0 };
      t.x = startWp.x;
      t.z = startWp.z;
      t.yaw = startWp.yaw;
      t.scanActive = false;
      t.scanProgress = 0;
      t.simPhase = "NAVIGATING_ROW";
      targetArmPoseRef.current = { ...STOW_POSE };
    } else if (!farmMode && wasFarmMode.current) {
      wasFarmMode.current = false;
      t.x = 0;
      t.z = 0;
      t.yaw = 0;
      t.crossTrackErrorM = 0;
      t.probeInserted = false;
      t.scanActive = false;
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

    // Smoothly interpolate 3-DOF arm joints & seed wheel unless driven by Live Twin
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
      const aim = computeAimYawToNearestCrop(t, farmMode);
      t.soilMoisturePct = aim.moisturePct;
      t.soilTempC = aim.tempC;
    }

    const applyDiffDrive = (vLinear: number, vAngular: number) => {
      if (liveTwinConnected) return;
      const wheelRad = 0.0675;
      const trackW = 0.36;
      const slipFactor = stress.wetMudSlip ? 0.65 : 1.0; // 35% wheel slip
      const vLeft = vLinear - (vAngular * trackW) / 2;
      const vRight = vLinear + (vAngular * trackW) / 2;
      const omegaL = vLeft / wheelRad;
      const omegaR = vRight / wheelRad;
      const rpmL = (omegaL * 60) / (2 * Math.PI);
      const rpmR = (omegaR * 60) / (2 * Math.PI);

      wheelAnglesRef.current[0] += omegaL * dt;
      wheelAnglesRef.current[2] += omegaL * dt;
      wheelAnglesRef.current[1] += omegaR * dt;
      wheelAnglesRef.current[3] += omegaR * dt;
      t.wheelRpm = [rpmL, rpmR, rpmL, rpmR];

      const effectiveLin = vLinear * slipFactor;
      const slopeDriftZ = stress.sideSlope12Deg ? 0.045 * dt : 0;
      t.yaw = normalizeAngle(t.yaw + vAngular * dt);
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
      if (!wp) {
        t.simPhase = "MISSION_COMPLETE";
        t.wheelRpm = [0, 0, 0, 0];
      } else if (t.simPhase === "NAVIGATING_ROW") {
        const dx = wp.x - t.x;
        const dz = wp.z - t.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.06) {
          t.wheelRpm = [0, 0, 0, 0];
          if (wp.inspect) {
            t.simPhase = "PAUSED_DIP_PROBE";
            phaseTimer.current = 0;
            probeLoggedForStopRef.current = false;
            const aim = computeAimYawToNearestCrop(t, true);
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
          const headingErr = normalizeAngle(desiredYaw - t.yaw);

          // Stack C (UKF + MPPI) vs Stack B (ES-EKF + Pure Pursuit) under field stress
          const mudPerturb = stress.wetMudSlip
            ? Math.sin(performance.now() * 0.003) * (navStack === "STACK_C" ? 0.04 : 0.22)
            : 0;
          const magPerturb = stress.magInterference
            ? Math.cos(performance.now() * 0.0045) * (navStack === "STACK_C" ? 0.03 : 0.28)
            : 0;
          const slopeBias = stress.sideSlope12Deg
            ? navStack === "STACK_C"
              ? 0.02
              : -0.14
            : 0;

          const gain = navStack === "STACK_C" ? 3.2 : 1.75;
          const vAng = THREE.MathUtils.clamp(
            headingErr * gain + mudPerturb + magPerturb + slopeBias,
            -1.2,
            1.2
          );
          const vLin = Math.abs(headingErr) > 0.55 ? 0.14 : 0.44;
          applyDiffDrive(vLin, vAng);

          const prevWp = waypoints[Math.max(0, wpIdxRef.current - 1)];
          const sameRow = Math.abs(prevWp.z - wp.z) < 0.08;
          const rawCte = sameRow ? Math.abs(t.z - wp.z) : 0.025;
          const stackPenalty =
            navStack === "STACK_B"
              ? (stress.wetMudSlip ? 0.045 : 0.015) +
                (stress.sideSlope12Deg ? 0.055 : 0) +
                (stress.magInterference ? 0.035 : 0)
              : (stress.wetMudSlip ? 0.014 : 0) + (stress.sideSlope12Deg ? 0.016 : 0);

          t.crossTrackErrorM = Math.min(
            0.23,
            rawCte + stackPenalty + 0.009 * Math.abs(Math.sin(t.x * 2.5))
          );

          if (sameRow) {
            const ds = vLin * (stress.wetMudSlip ? 0.65 : 1.0) * dt;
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
              navStack === "STACK_C"
                ? 0.012
                : 0.035 + (stress.magInterference ? 0.045 : 0);
            const ukfJitterX = Math.sin(performance.now() * 0.004) * estErr;
            const ukfJitterZ = Math.cos(performance.now() * 0.003) * estErr;
            onTrailPoint(
              [t.x, 0.024, t.z],
              [t.x + ukfJitterX, 0.028, t.z + ukfJitterZ],
              wpIdxRef.current
            );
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
          const aim = computeAimYawToNearestCrop(t, true);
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

    // Dynamic terrain roll & per-wheel < 2.5 PSI ground pressure
    const targetRoll = stress.sideSlope12Deg ? 12.0 : 0.0;
    t.rollDeg = THREE.MathUtils.lerp(t.rollDeg, targetRoll, Math.min(1, dt * 6));
    const basePsi = 1.84;
    const lateralShift = (t.rollDeg / 12.0) * 0.36; // shifts weight onto downhill tires
    const fl = basePsi - lateralShift;
    const rl = basePsi - lateralShift;
    const fr = basePsi + lateralShift;
    const rr = basePsi + lateralShift;
    t.wheelPsi = [fl, fr, rl, rr];
    t.groundPressurePsi = Math.max(fl, fr, rl, rr);

    // Dynamic LiFePO4 12.8V 20Ah (256 Wh) power draw & runtime
    const avgRpm =
      (Math.abs(t.wheelRpm[0]) +
        Math.abs(t.wheelRpm[1]) +
        Math.abs(t.wheelRpm[2]) +
        Math.abs(t.wheelRpm[3])) /
      4;
    const driveCurrent = (avgRpm / 100) * (stress.wetMudSlip || stress.sideSlope12Deg ? 4.8 : 2.3);
    const armCurrent = t.scanActive || t.probeInserted ? 1.45 : 0.15;
    const seederCurrent = performance.now() < t.opticalFlashUntil ? 0.85 : 0.12;
    t.currentDrawA = 1.35 + driveCurrent + armCurrent + seederCurrent;
    t.powerWatts = t.batteryVolts * t.currentDrawA;
    t.batterySocPct = Math.max(5, 96 - (simElapsedRef.current * t.powerWatts) / (256 * 36));
    t.batteryVolts = 12.1 + (t.batterySocPct / 100) * 0.82;
    t.remainingRuntimeHrs = (256 * (t.batterySocPct / 100)) / Math.max(10, t.powerWatts);

    const fwdX = t.x + 0.35 * Math.cos(t.yaw);
    const fwdZ = t.z - 0.35 * Math.sin(t.yaw);
    let minFront = 2.6;
    for (const c of FARM_CROPS) {
      const d = Math.hypot(c.x - fwdX, c.z - fwdZ);
      if (d < minFront) minFront = d;
    }
    t.frontDistM = Math.max(0.28, minFront);
    t.rearDistM = 2.4;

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
