import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  Play,
  Layers,
  Eye,
  Video,
  Package,
  OctagonAlert,
  RotateCcw,
  Sliders,
  Compass,
  Sparkles,
  Film,
} from "lucide-react";
import { BOM_TOTAL_INR } from "./data/bomCatalog";
import { buildRowPlanWaypoints, FARM_WAYPOINTS } from "./data/farmPlot";
import {
  AppMode,
  ArmPose,
  CadDisplayMode,
  ComponentId,
  CteSample,
  DetectedBox,
  DriveCommand,
  EnvironmentConfig,
  FarmLogEntry,
  FaultInjectionState,
  GraphicsQuality,
  HardwareProfileId,
  MoistureSpot,
  NavStackMode,
  PlantedSeed,
  PlantInspectionRecord,
  RosbridgeStatus,
  RoverTelemetry,
  ScanSnapshot,
  SoilPreset,
  TireTrackStamp,
  Waypoint,
  WiringOverlayState,
} from "./types/agrover";
import { RoverModel } from "./components/RoverModel";
import { EnvironmentScene } from "./components/EnvironmentScene";
import { FarmAtmosphere } from "./components/FarmAtmosphere";
import { CameraPiPFeed, CaptureRequest } from "./components/CameraPiPFeed";
import {
  DIP_PROBE_POSE,
  INSPECT_LEAF_POSE,
  SimulationEngine,
  STOW_POSE,
} from "./components/SimulationEngine";
import { ControlSidebar } from "./components/ControlSidebar";
import { CadBlueprintSidebar } from "./components/CadBlueprintSidebar";
import { CadBlueprintOverlays } from "./components/CadBlueprintOverlays";
import { ArmReachEnvelope } from "./components/ArmReachEnvelope";
import { EngineeringPanels } from "./components/EngineeringPanels";
import { StackSelectorHud } from "./components/StackSelectorHud";
import { CameraFocusRig } from "./components/CameraFocusRig";
import { CropScanGalleryModal } from "./components/CropScanGalleryModal";
import { InspectionCard } from "./components/InspectionCard";
import { FarmTelemetryLog } from "./components/FarmTelemetryLog";
import { BomDrawer } from "./components/BomDrawer";
import { RosbridgeTwinClient } from "./utils/rosbridgeClient";

const INITIAL_ENV: EnvironmentConfig = {
  soilPreset: "DRY_LOAM",
  soilMoisturePct: 24,
  slipPct: 5,
  sideSlopeDeg: 0,
  furrowRoughness: 0.35,
  rowSpacingM: 1.05,
  rowCount: 3,
  autoHeadlandUturn: true,
};

const INITIAL_FAULTS: FaultInjectionState = {
  motorEmiSpike: false,
  leftWheelClog: false,
  gnssDropout: false,
  hopperJamFault: false,
  obstacleIntrusion: false,
};

const INITIAL_TELEMETRY: RoverTelemetry = {
  x: 0,
  z: 0,
  elevationY: 0,
  yaw: 0,
  rollDeg: 0,
  pitchDeg: 0,
  wheelSinkageM: 0,
  headingDriftDeg: 0,
  gnssFixValid: true,
  magRejected: false,
  obstacleAvoidanceActive: false,
  obstacleHaltActive: false,
  hopperJamAlert: false,
  hopperRetryCount: 0,
  wheelRpm: [0, 0, 0, 0],
  wheelPsi: [1.84, 1.84, 1.84, 1.84],
  groundPressurePsi: 1.84,
  crossTrackErrorM: 0.018,
  frontDistM: 1.85,
  rearDistM: 2.4,
  batteryVolts: 12.88,
  batterySocPct: 96,
  currentDrawA: 1.62,
  powerWatts: 20.9,
  remainingRuntimeHrs: 11.7,
  soilMoisturePct: 37.8,
  soilTempC: 24.2,
  probeInserted: false,
  seedsPlanted: 0,
  hopperCapacitySeeds: 250,
  hopperRemainingSeeds: 250,
  lastSeedSpacingM: 0.25,
  meanSeedSpacingM: 0.25,
  missedDrops: 0,
  extraDrops: 0,
  plantingAccuracyPct: 100.0,
  lastDropStatus: "OK",
  opticalFlashUntil: 0,
  scanActive: false,
  scanProgress: 0,
  scanHeightMm: 60,
  scanZone: "BASE_STEM",
  armSelfCollision: false,
  simPhase: "IDLE",
};

const PIP_W = 296;
const PIP_H = 180;
const PIP_MARGIN = 16;

export function App() {
  const [appMode, setAppMode] = useState<AppMode>("manual");
  const [selectedId, setSelectedId] = useState<ComponentId | null>(null);
  const [hoveredId, setHoveredId] = useState<ComponentId | null>(null);
  const [exploded, setExploded] = useState(false);
  const [xray, setXray] = useState(false);
  const [showPip, setShowPip] = useState(true);
  const [bomOpen, setBomOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{
    id: ComponentId;
    seq: number;
  } | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>("ultra");
  const [cinemaMode, setCinemaMode] = useState(false);

  // CAD Blueprint state
  const [assemblyStep, setAssemblyStep] = useState(7);
  const [cadExplodePct, setCadExplodePct] = useState(0);
  const [cadDisplayMode, setCadDisplayMode] = useState<CadDisplayMode>("solid");
  const [showDimensions, setShowDimensions] = useState(true);
  const [wiringOverlay, setWiringOverlay] = useState<WiringOverlayState>({
    power12v: true,
    rails5v6v: true,
    sensorBus: true,
    rs485: true,
  });

  // Stack A / B / C, Environment & Soil Physics, Fault Injection, Planner, Live Twin
  const [navStack, setNavStack] = useState<NavStackMode>("STACK_C");
  const [hardwareProfile, setHardwareProfile] = useState<HardwareProfileId>("EYIC_STD");
  const [env, setEnv] = useState<EnvironmentConfig>({ ...INITIAL_ENV });
  const [faults, setFaults] = useState<FaultInjectionState>({ ...INITIAL_FAULTS });
  const [waypoints, setWaypoints] = useState<Waypoint[]>(FARM_WAYPOINTS);
  const [plannerEditMode, setPlannerEditMode] = useState(false);
  const [showHeadlandPreview, setShowHeadlandPreview] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showReachShell, setShowReachShell] = useState(false);

  const [rosbridgeUrl, setRosbridgeUrl] = useState("ws://192.168.1.50:9090");
  const [rosbridgeStatus, setRosbridgeStatus] = useState<RosbridgeStatus>("disconnected");
  const [rosbridgeDetail, setRosbridgeDetail] = useState(
    "Disconnected — browser sim active"
  );

  const [estopped, setEstopped] = useState(false);
  const [continuousSeed, setContinuousSeed] = useState(false);
  const [driveCmd, setDriveCmd] = useState<DriveCommand>({ linear: 0, angular: 0 });
  const [manualScanTrigger, setManualScanTrigger] = useState(0);

  const [uiTelemetry, setUiTelemetry] = useState<RoverTelemetry>(INITIAL_TELEMETRY);
  const [uiArmPose, setUiArmPose] = useState<ArmPose>({ ...STOW_POSE });
  const [plantedSeeds, setPlantedSeeds] = useState<PlantedSeed[]>([]);
  const [moistureSpots, setMoistureSpots] = useState<MoistureSpot[]>([]);
  const [tireTracks, setTireTracks] = useState<TireTrackStamp[]>([]);
  const [ukfTrail, setUkfTrail] = useState<[number, number, number][]>([]);
  const [actualTrail, setActualTrail] = useState<[number, number, number][]>([]);
  const [cteHistory, setCteHistory] = useState<CteSample[]>([]);
  const [activeWpIdx, setActiveWpIdx] = useState(0);
  const [farmLogs, setFarmLogs] = useState<FarmLogEntry[]>([]);
  const [detections, setDetections] = useState<DetectedBox[]>([]);
  const [scanSnapshots, setScanSnapshots] = useState<ScanSnapshot[]>([]);
  const [scanGallery, setScanGallery] = useState<PlantInspectionRecord[]>([]);

  const telemetryRef = useRef<RoverTelemetry>({ ...INITIAL_TELEMETRY });
  const armPoseRef = useRef<ArmPose>({ ...STOW_POSE });
  const targetArmPoseRef = useRef<ArmPose>({ ...STOW_POSE });
  const wheelAnglesRef = useRef<[number, number, number, number]>([0, 0, 0, 0]);
  const seedWheelAngleRef = useRef(0);
  const seedWheelTargetRef = useRef(0);
  const piCamRef = useRef<THREE.PerspectiveCamera>(null);
  const orbitRef = useRef<OrbitControlsImpl | null>(null);
  const captureReqRef = useRef<CaptureRequest | null>(null);
  const latestSnapshotsRef = useRef<ScanSnapshot[]>([]);
  const seedIdRef = useRef(1);
  const moistureIdRef = useRef(1);
  const trackIdRef = useRef(1);
  const galleryIdRef = useRef(1);
  const twinClientRef = useRef<RosbridgeTwinClient | null>(null);

  const farmMode = appMode === "farm";
  const cadMode = appMode === "cad";

  useEffect(() => {
    const client = new RosbridgeTwinClient({
      onStatusChange: (status, detail) => {
        setRosbridgeStatus(status);
        if (detail) setRosbridgeDetail(detail);
      },
      onOdom: (x, z, yaw) => {
        telemetryRef.current.x = x;
        telemetryRef.current.z = z;
        telemetryRef.current.yaw = yaw;
      },
      onJointStates: (armPatch, seedRad) => {
        if (armPatch.yawDeg !== undefined) armPoseRef.current.yawDeg = armPatch.yawDeg;
        if (armPatch.shoulderDeg !== undefined)
          armPoseRef.current.shoulderDeg = armPatch.shoulderDeg;
        if (armPatch.elbowDeg !== undefined) armPoseRef.current.elbowDeg = armPatch.elbowDeg;
        if (seedRad !== undefined) seedWheelAngleRef.current = seedRad;
      },
      onMoisture: (pct) => {
        telemetryRef.current.soilMoisturePct = pct;
      },
    });
    twinClientRef.current = client;
    return () => {
      client.disconnect();
    };
  }, []);

  const handleToggleRosbridge = () => {
    if (!twinClientRef.current) return;
    if (rosbridgeStatus === "connected" || rosbridgeStatus === "connecting") {
      twinClientRef.current.disconnect();
    } else {
      twinClientRef.current.connect(rosbridgeUrl);
    }
  };

  const switchMode = (nextMode: AppMode) => {
    setDriveCmd({ linear: 0, angular: 0 });
    setContinuousSeed(false);
    setPlannerEditMode(false);
    if (nextMode === "farm") {
      if (estopped) setEstopped(false);
      setPlantedSeeds([]);
      setMoistureSpots([]);
      setTireTracks([]);
      setUkfTrail([]);
      setActualTrail([]);
      setCteHistory([]);
      setFarmLogs([]);
      setScanSnapshots([]);
      latestSnapshotsRef.current = [];
      setActiveWpIdx(0);
      telemetryRef.current.seedsPlanted = 0;
      setShowPip(true);
    } else if (nextMode === "cad") {
      telemetryRef.current = { ...INITIAL_TELEMETRY };
      targetArmPoseRef.current = { yawDeg: 0, shoulderDeg: -22, elbowDeg: 22 };
      setUiTelemetry({ ...INITIAL_TELEMETRY });
      setUiArmPose({ yawDeg: 0, shoulderDeg: -22, elbowDeg: 22 });
    } else {
      telemetryRef.current = { ...INITIAL_TELEMETRY };
      targetArmPoseRef.current = { ...STOW_POSE };
      setUiTelemetry({ ...INITIAL_TELEMETRY });
      setUiArmPose({ ...STOW_POSE });
    }
    setAppMode(nextMode);
  };

  const handleToggleEstop = () => {
    setEstopped((prev) => {
      const next = !prev;
      if (next) {
        setDriveCmd({ linear: 0, angular: 0 });
        setContinuousSeed(false);
        telemetryRef.current.simPhase = "E_STOP";
      } else {
        telemetryRef.current.simPhase = farmMode ? "NAVIGATING_ROW" : "IDLE";
      }
      return next;
    });
  };

  const handleDropSeedAt = useCallback((x: number, z: number) => {
    setPlantedSeeds((prev) => [
      ...prev.slice(-140),
      { id: seedIdRef.current++, x, y: 0.012, z },
    ]);
  }, []);

  const handleRecordMoistureSpot = useCallback(
    (x: number, z: number, moisturePct: number) => {
      setMoistureSpots((prev) => [
        ...prev.slice(-40),
        { id: moistureIdRef.current++, x, z, moisturePct },
      ]);
    },
    []
  );

  const handleStampTireTracks = useCallback((x: number, z: number, yaw: number) => {
    // Left and right wheel offsets (track width = 0.36 m -> +-0.18 m)
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const leftX = x - 0.18 * sinY;
    const leftZ = z - 0.18 * cosY;
    const rightX = x + 0.18 * sinY;
    const rightZ = z + 0.18 * cosY;
    setTireTracks((prev) => [
      ...prev.slice(-596),
      { id: trackIdRef.current++, x: leftX, z: leftZ, yaw },
      { id: trackIdRef.current++, x: rightX, z: rightZ, yaw },
    ]);
  }, []);

  const handleDropOneSeed = () => {
    if (estopped || telemetryRef.current.hopperRemainingSeeds <= 0) return;
    seedWheelTargetRef.current += Math.PI / 4;
    telemetryRef.current.opticalFlashUntil = performance.now() + 300;
    telemetryRef.current.seedsPlanted += 1;
    telemetryRef.current.hopperRemainingSeeds -= 1;
    const t = telemetryRef.current;
    handleDropSeedAt(t.x - 0.095 * Math.cos(t.yaw), t.z + 0.095 * Math.sin(t.yaw));
    setUiTelemetry({ ...telemetryRef.current });
  };

  const handleArmPoseChange = (pose: ArmPose) => {
    targetArmPoseRef.current = pose;
    setUiArmPose(pose);
  };

  const handleScanCrop = () => {
    if (estopped || farmMode || cadMode) return;
    setDriveCmd({ linear: 0, angular: 0 });
    setScanSnapshots([]);
    latestSnapshotsRef.current = [];
    setManualScanTrigger((n) => n + 1);
  };

  const handleSnapshotCaptured = useCallback(
    (snap: ScanSnapshot) => {
      const order: Record<ScanSnapshot["zone"], number> = {
        BASE_STEM: 0,
        MID_LEAVES: 1,
        TOP_CANOPY: 2,
      };
      const filtered = latestSnapshotsRef.current.filter((i) => i.zone !== snap.zone);
      const nextList = [...filtered, snap].sort((a, b) => order[a.zone] - order[b.zone]);
      latestSnapshotsRef.current = nextList;
      setScanSnapshots(nextList);

      // When all 3 height zones complete in Manual mode, push to Scan Gallery
      if (nextList.length === 3 && !farmMode) {
        const hasAlert = nextList.some((s) => s.status === "alert");
        const hasWarn = nextList.some((s) => s.status === "warn");
        const t = telemetryRef.current;
        setScanGallery((prev) => [
          {
            id: galleryIdRef.current++,
            timestamp: new Date().toLocaleTimeString(),
            waypointName: "Manual Canopy Scan",
            x: t.x,
            z: t.z,
            moisturePct: t.soilMoisturePct,
            tempC: t.soilTempC,
            overallDiagnosis: hasAlert
              ? "Pest / Weed Alert"
              : hasWarn
                ? "Leaf Spot / Stress"
                : "Healthy Canopy",
            snapshots: nextList,
          },
          ...prev.slice(0, 19),
        ]);
      }
    },
    [farmMode]
  );

  const handleSyncUi = useCallback((t: RoverTelemetry, arm: ArmPose) => {
    setUiTelemetry(t);
    setUiArmPose(arm);
  }, []);

  const handleTrailPoint = useCallback(
    (actual: [number, number, number], ukf: [number, number, number], wpIdx: number) => {
      setActualTrail((prev) => [...prev.slice(-220), actual]);
      setUkfTrail((prev) => [...prev.slice(-220), ukf]);
      setActiveWpIdx(wpIdx);
    },
    []
  );

  const handleCteSample = useCallback((sample: CteSample) => {
    setCteHistory((prev) => [...prev.slice(-80), sample]);
  }, []);

  const handleAddFarmLog = useCallback((entry: FarmLogEntry, waypointName: string) => {
    setFarmLogs((prev) => [entry, ...prev]);
    if (latestSnapshotsRef.current.length > 0) {
      setScanGallery((prev) => [
        {
          id: galleryIdRef.current++,
          timestamp: entry.timestamp,
          waypointName,
          x: entry.xM,
          z: entry.zM,
          moisturePct: entry.moisturePct,
          tempC: entry.tempC,
          overallDiagnosis: entry.diagnosis,
          snapshots: [...latestSnapshotsRef.current],
        },
        ...prev.slice(0, 19),
      ]);
      latestSnapshotsRef.current = [];
    }
  }, []);

  const handleSelectSoilPreset = (preset: SoilPreset) => {
    setEnv((prev) => {
      if (preset === "DRY_LOAM") {
        return { ...prev, soilPreset: preset, soilMoisturePct: 24, slipPct: 5 };
      }
      if (preset === "IRRIGATED_SOFT") {
        return { ...prev, soilPreset: preset, soilMoisturePct: 40, slipPct: 18 };
      }
      return { ...prev, soilPreset: preset, soilMoisturePct: 58, slipPct: 38 };
    });
  };

  const handleUpdateEnv = (patch: Partial<EnvironmentConfig>) => {
    setEnv((prev) => {
      const next = { ...prev, ...patch };
      if (patch.rowSpacingM !== undefined || patch.rowCount !== undefined) {
        setWaypoints(buildRowPlanWaypoints(next.rowSpacingM, next.rowCount));
      }
      return next;
    });
  };

  const handleAddWaypoint = (x: number, z: number) => {
    setWaypoints((prev) => {
      const last = prev[prev.length - 1];
      const yaw = last ? Math.atan2(-(z - last.z), x - last.x) : 0;
      return [
        ...prev,
        {
          id: `custom_${Date.now()}`,
          name: `Custom WP ${prev.length + 1}`,
          x,
          z,
          yaw,
          inspect: true,
        },
      ];
    });
  };

  const handleClickWaypoint = (id: string) => {
    setWaypoints((prev) => prev.filter((w) => w.id !== id));
  };

  const handleRunDemoPreset = (preset: "nominal" | "stress" | "drift_a" | "canopy") => {
    if (preset === "nominal") {
      setNavStack("STACK_C");
      setEnv({ ...INITIAL_ENV });
      setFaults({ ...INITIAL_FAULTS });
      setWaypoints(buildRowPlanWaypoints(INITIAL_ENV.rowSpacingM, INITIAL_ENV.rowCount));
      setShowHeatmap(true);
      switchMode("farm");
    } else if (preset === "stress") {
      setNavStack("STACK_C");
      setEnv({
        ...INITIAL_ENV,
        soilPreset: "WET_MUD",
        soilMoisturePct: 58,
        slipPct: 38,
        sideSlopeDeg: 12,
        furrowRoughness: 0.75,
      });
      setFaults({
        motorEmiSpike: true,
        leftWheelClog: true,
        gnssDropout: true,
        hopperJamFault: true,
        obstacleIntrusion: true,
      });
      setWaypoints(buildRowPlanWaypoints(INITIAL_ENV.rowSpacingM, INITIAL_ENV.rowCount));
      setShowHeatmap(true);
      switchMode("farm");
    } else if (preset === "drift_a") {
      setNavStack("STACK_A");
      setEnv({
        ...INITIAL_ENV,
        soilPreset: "IRRIGATED_SOFT",
        soilMoisturePct: 40,
        slipPct: 22,
        sideSlopeDeg: 8,
        furrowRoughness: 0.55,
      });
      setFaults({ ...INITIAL_FAULTS, leftWheelClog: true });
      setWaypoints(buildRowPlanWaypoints(INITIAL_ENV.rowSpacingM, INITIAL_ENV.rowCount));
      setShowHeatmap(true);
      switchMode("farm");
    } else {
      setEnv({ ...INITIAL_ENV });
      setFaults({ ...INITIAL_FAULTS });
      switchMode("manual");
      setTimeout(() => {
        setScanSnapshots([]);
        latestSnapshotsRef.current = [];
        setManualScanTrigger((n) => n + 1);
      }, 150);
    }
  };

  const handleResetDemo = () => {
    setAppMode("manual");
    setEstopped(false);
    setContinuousSeed(false);
    setPlannerEditMode(false);
    setDriveCmd({ linear: 0, angular: 0 });
    setPlantedSeeds([]);
    setMoistureSpots([]);
    setTireTracks([]);
    setUkfTrail([]);
    setActualTrail([]);
    setCteHistory([]);
    setFarmLogs([]);
    setScanSnapshots([]);
    telemetryRef.current = { ...INITIAL_TELEMETRY };
    targetArmPoseRef.current = { ...STOW_POSE };
    setUiTelemetry({ ...INITIAL_TELEMETRY });
    setUiArmPose({ ...STOW_POSE });
  };

  const activeInspectionId = selectedId ?? hoveredId;
  const effectiveExplode = cadMode ? cadExplodePct / 100 : exploded ? 1 : 0;
  const effectiveDisplayMode: CadDisplayMode = cadMode
    ? cadDisplayMode
    : xray
      ? "xray"
      : "solid";
  const effectiveStep = cadMode ? assemblyStep : 7;
  const effectiveShowPip = !cadMode && !cinemaMode && showPip;
  const postProcessingActive =
    farmMode && (graphicsQuality === "ultra" || graphicsQuality === "high");

  const dofTarget: [number, number, number] = uiTelemetry.scanActive
    ? [
        uiTelemetry.x + 0.36 * Math.cos(uiTelemetry.yaw),
        0.18,
        uiTelemetry.z - 0.36 * Math.sin(uiTelemetry.yaw),
      ]
    : [uiTelemetry.x, 0.16, uiTelemetry.z];

  const cycleQuality = () => {
    setGraphicsQuality((q) =>
      q === "ultra" ? "high" : q === "high" ? "medium" : "ultra"
    );
  };

  return (
    <div className="flex h-screen w-screen flex-col bg-slate-950 text-slate-100">
      {/* Top Navigation & Mode Switcher (hidden in Photo/Cinema Mode) */}
      {!cinemaMode && (
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/95 px-4 py-2">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/20 font-black text-emerald-400 ring-1 ring-emerald-500/40">
            AG
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-tight text-white">
                Project Agrover — 3D Digital Twin
              </h1>
              <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                Team RoBronics • eYIC 2026–27
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              450 × 360 × 260 mm Autonomous 4WD Seeder &amp; Soil-Inspection Rover • BOM ₹
              {BOM_TOTAL_INR.toLocaleString("en-IN")}
            </p>
          </div>
        </div>

        {/* 3 Primary View Tabs */}
        <div className="flex items-center rounded-xl border border-slate-700 bg-slate-950 p-1">
          <button
            onClick={() => switchMode("manual")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              appMode === "manual"
                ? "bg-cyan-500 text-slate-950 shadow"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            Manual Test
          </button>
          <button
            onClick={() => switchMode(farmMode ? "manual" : "farm")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              appMode === "farm"
                ? "bg-emerald-500 text-slate-950 shadow"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Play className="h-3.5 w-3.5" />
            {farmMode ? "Stop Farm Simulation" : "Start Farm Simulation"}
          </button>
          <button
            onClick={() => switchMode("cad")}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              appMode === "cad"
                ? "bg-amber-400 text-slate-950 shadow"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            3D CAD Assembly &amp; Build Blueprint
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {farmMode && (
            <>
              <button
                onClick={cycleQuality}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  graphicsQuality === "ultra"
                    ? "border-amber-400 bg-amber-500/20 text-amber-200"
                    : graphicsQuality === "high"
                      ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                      : "border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
                title="Cycle Ultra (CSM + N8AO + DoF) / High / Medium"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {graphicsQuality === "ultra"
                  ? "Ultra (Photoreal)"
                  : graphicsQuality === "high"
                    ? "High"
                    : "Medium"}
              </button>
              <button
                onClick={() => setCinemaMode(true)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                title="Hide UI HUD for clean 60 FPS video/photo capture"
              >
                <Film className="h-3.5 w-3.5 text-amber-300" />
                Cinema
              </button>
            </>
          )}
          {!cadMode && (
            <>
              <button
                onClick={() => setExploded((v) => !v)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  exploded
                    ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                    : "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Exploded
              </button>

              <button
                onClick={() => setXray((v) => !v)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  xray
                    ? "border-purple-400 bg-purple-500/20 text-purple-200"
                    : "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                X-Ray
              </button>

              <button
                onClick={() => setShowPip((v) => !v)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  showPip
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                    : "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                }`}
              >
                <Video className="h-3.5 w-3.5" />
                PiCam PiP
              </button>
            </>
          )}

          <button
            onClick={() => setBomOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Package className="h-3.5 w-3.5 text-emerald-400" />
            Complete BOM (₹55k)
          </button>

          <button
            onClick={handleResetDemo}
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
            title="Reset Rover Position & Telemetry"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            onClick={handleToggleEstop}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold uppercase ${
              estopped
                ? "animate-pulse bg-red-600 text-white ring-2 ring-red-300"
                : "bg-red-600/90 text-white hover:bg-red-500"
            }`}
          >
            <OctagonAlert className="h-3.5 w-3.5" />
            E-Stop
          </button>
        </div>
      </header>
      )}

      {/* Main Workspace: Viewport + Right Sidebar */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 bg-slate-950">
            {cinemaMode && (
              <button
                onClick={() => setCinemaMode(false)}
                className="absolute top-3 right-3 z-20 flex items-center gap-1.5 rounded-lg border border-white/20 bg-slate-950/75 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-md hover:bg-slate-900"
              >
                <Film className="h-3.5 w-3.5 text-amber-300" />
                Exit Cinema Mode
              </button>
            )}
            <Canvas
              shadows="soft"
              dpr={
                graphicsQuality === "ultra"
                  ? [1, 2]
                  : graphicsQuality === "high"
                    ? [1, 1.5]
                    : [1, 1.25]
              }
              gl={{
                antialias: true,
                preserveDrawingBuffer: true,
                toneMapping: THREE.ACESFilmicToneMapping,
                toneMappingExposure: 1.02,
              }}
              camera={{ position: [0.88, 0.62, 0.88], fov: 45, near: 0.02, far: 60 }}
              onPointerMissed={() => setSelectedId(null)}
            >
              <color
                attach="background"
                args={[farmMode ? "#cfc7b8" : cadMode ? "#061121" : "#090d16"]}
              />
              <Suspense fallback={null}>
                <FarmAtmosphere
                  farmMode={farmMode}
                  quality={graphicsQuality}
                  dofTarget={dofTarget}
                  scanActive={uiTelemetry.scanActive}
                />
              </Suspense>

              <OrbitControls
                ref={orbitRef}
                makeDefault
                maxPolarAngle={Math.PI / 2 - 0.03}
                minDistance={0.22}
                maxDistance={6.5}
              />
              <CameraFocusRig
                farmMode={farmMode}
                hasSelection={selectedId !== null}
                focusRequest={focusRequest}
                telemetryRef={telemetryRef}
                orbitRef={orbitRef}
              />

              <Suspense fallback={null}>
                <EnvironmentScene
                  farmMode={farmMode}
                  cadMode={cadMode}
                  quality={graphicsQuality}
                  env={env}
                  faults={faults}
                  waypoints={waypoints}
                  showHeadlandPreview={showHeadlandPreview}
                  showHeatmap={showHeatmap}
                  plannerEditMode={plannerEditMode}
                  plantedSeeds={plantedSeeds}
                  moistureSpots={moistureSpots}
                  tireTracks={tireTracks}
                  ukfTrail={ukfTrail}
                  actualTrail={actualTrail}
                  activeWaypointIdx={activeWpIdx}
                  onAddWaypoint={handleAddWaypoint}
                  onClickWaypoint={handleClickWaypoint}
                />
                <RoverModel
                  selectedId={selectedId}
                  hoveredId={hoveredId}
                  onSelect={setSelectedId}
                  onHover={setHoveredId}
                  onToggleEstop={handleToggleEstop}
                  explodeFactor={effectiveExplode}
                  cadDisplayMode={effectiveDisplayMode}
                  assemblyStep={effectiveStep}
                  showChargerDock={cadMode || appMode === "manual"}
                  telemetryRef={telemetryRef}
                  armPoseRef={armPoseRef}
                  wheelAnglesRef={wheelAnglesRef}
                  seedWheelAngleRef={seedWheelAngleRef}
                  piCamRef={piCamRef}
                />
                <ArmReachEnvelope
                  visible={showReachShell}
                  selfCollision={uiTelemetry.armSelfCollision}
                  roverX={uiTelemetry.x}
                  roverZ={uiTelemetry.z}
                  roverYaw={uiTelemetry.yaw}
                />
                <CadBlueprintOverlays
                  visible={cadMode}
                  showDimensions={showDimensions}
                  assemblyStep={assemblyStep}
                  wiring={wiringOverlay}
                  armPose={uiArmPose}
                />
              </Suspense>

              <SimulationEngine
                farmMode={farmMode}
                cadMode={cadMode}
                estopped={estopped}
                liveTwinConnected={rosbridgeStatus === "connected"}
                navStack={navStack}
                hardwareProfile={hardwareProfile}
                env={env}
                faults={faults}
                waypoints={waypoints}
                driveCmd={driveCmd}
                continuousSeed={continuousSeed}
                manualScanTrigger={manualScanTrigger}
                targetArmPoseRef={targetArmPoseRef}
                armPoseRef={armPoseRef}
                telemetryRef={telemetryRef}
                wheelAnglesRef={wheelAnglesRef}
                seedWheelAngleRef={seedWheelAngleRef}
                seedWheelTargetRef={seedWheelTargetRef}
                captureReqRef={captureReqRef}
                onDropSeedAt={handleDropSeedAt}
                onStampTireTracks={handleStampTireTracks}
                onRecordMoistureSpot={handleRecordMoistureSpot}
                onSyncUi={handleSyncUi}
                onTrailPoint={handleTrailPoint}
                onCteSample={handleCteSample}
                onAddFarmLog={handleAddFarmLog}
              />

              <CameraPiPFeed
                piCamRef={piCamRef}
                showPip={effectiveShowPip}
                farmMode={farmMode}
                postProcessingActive={postProcessingActive}
                pipWidthCss={PIP_W}
                pipHeightCss={PIP_H}
                pipMarginCss={PIP_MARGIN}
                captureReqRef={captureReqRef}
                onDetectionsUpdate={setDetections}
                onSnapshotCaptured={handleSnapshotCaptured}
              />
            </Canvas>

            {/* Top-Left Inspection Card */}
            {!cinemaMode && (
              <div className="pointer-events-none absolute top-3 left-3 flex flex-col gap-2">
                <div className="rounded-lg border border-slate-800/80 bg-slate-900/80 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur-sm">
                  {plannerEditMode && farmMode
                    ? "Planner Active: Click 3D field to add waypoint • Click pillar to remove"
                    : cadMode
                      ? "CAD Blueprint: Click any part for Mounting Specs & Pinout • Step 1–7 Build Order"
                      : "Click any 3D part to inspect BOM specs • Orbit: Drag • Zoom: Scroll"}
                </div>
                <InspectionCard
                  componentId={activeInspectionId}
                  isPinned={selectedId !== null}
                  telemetry={uiTelemetry}
                  armPose={uiArmPose}
                  onClose={() => setSelectedId(null)}
                />
              </div>
            )}

            {/* Top-Right Farm Simulation Hot-Swappable Brain HUD */}
            {farmMode && !cinemaMode && (
              <div className="pointer-events-none absolute top-3 right-3 z-10 flex max-w-[calc(100%-22rem)] justify-end">
                <StackSelectorHud
                  navStack={navStack}
                  telemetry={uiTelemetry}
                  onChangeNavStack={setNavStack}
                />
              </div>
            )}

            {/* Bottom-Left Farm Telemetry Log */}
            {!cadMode && !cinemaMode && (
              <div className="pointer-events-none absolute bottom-3 left-3">
                <FarmTelemetryLog
                  farmMode={farmMode}
                  navStack={navStack}
                  telemetry={uiTelemetry}
                  logs={farmLogs}
                />
              </div>
            )}

            {/* Live Pi Camera Module 3 PiP HUD */}
            {effectiveShowPip && (
              <div
                className="pointer-events-none absolute overflow-hidden rounded-xl border-2 border-emerald-400/70 shadow-2xl"
                style={{
                  right: `${PIP_MARGIN}px`,
                  bottom: `${PIP_MARGIN}px`,
                  width: `${PIP_W}px`,
                  height: `${PIP_H}px`,
                }}
              >
                <div className="flex items-center justify-between bg-slate-950/75 px-2.5 py-1 text-[10px] font-semibold">
                  <span className="flex items-center gap-1.5 text-emerald-300">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
                    Pi Camera 3 (12MP HDR)
                  </span>
                  <span className="font-mono text-cyan-300">
                    {uiTelemetry.scanActive
                      ? `SCAN ${uiTelemetry.scanHeightMm}mm • ${uiTelemetry.scanZone}`
                      : `Sh:${uiArmPose.shoulderDeg.toFixed(0)}° El:${uiArmPose.elbowDeg.toFixed(0)}°`}
                  </span>
                </div>

                <div className="relative h-[calc(100%-22px)] w-full">
                  {detections.map((box) => {
                    const borderColor =
                      box.kind === "healthy"
                        ? "border-emerald-400 text-emerald-200 bg-emerald-500/10"
                        : box.kind === "weed"
                          ? "border-red-400 text-red-200 bg-red-500/15"
                          : "border-amber-400 text-amber-200 bg-amber-500/15";
                    return (
                      <div
                        key={box.id}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 rounded border-2 ${borderColor}`}
                        style={{
                          left: `${box.xPct}%`,
                          top: `${box.yPct}%`,
                          width: `${box.wPct}%`,
                          height: `${box.hPct}%`,
                        }}
                      >
                        <span className="absolute -top-4 left-0 whitespace-nowrap rounded bg-slate-950/85 px-1 text-[9px] font-bold">
                          {box.label}
                        </span>
                      </div>
                    );
                  })}
                  {detections.length === 0 && (
                    <div className="absolute bottom-1.5 left-2 rounded bg-slate-950/75 px-1.5 py-0.5 font-mono text-[9px] text-slate-400">
                      Click &quot;Scan Crop (Bottom → Top)&quot; for vertical sweep
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Docked eYIC Showcase Engineering Deck */}
          {!cadMode && !cinemaMode && (
            <EngineeringPanels
              telemetry={uiTelemetry}
              navStack={navStack}
              hardwareProfile={hardwareProfile}
              env={env}
              faults={faults}
              cteHistory={cteHistory}
              farmLogs={farmLogs}
              plannerEditMode={plannerEditMode}
              showHeadlandPreview={showHeadlandPreview}
              showHeatmap={showHeatmap}
              showReachShell={showReachShell}
              scanGalleryCount={scanGallery.length}
              rosbridgeUrl={rosbridgeUrl}
              rosbridgeStatus={rosbridgeStatus}
              rosbridgeDetail={rosbridgeDetail}
              onChangeNavStack={setNavStack}
              onChangeHardwareProfile={setHardwareProfile}
              onSelectSoilPreset={handleSelectSoilPreset}
              onUpdateEnv={handleUpdateEnv}
              onToggleFault={(key) =>
                setFaults((prev) => ({ ...prev, [key]: !prev[key] }))
              }
              onClearFaults={() => setFaults({ ...INITIAL_FAULTS })}
              onTogglePlannerEdit={() => setPlannerEditMode((v) => !v)}
              onToggleHeadlandPreview={() => setShowHeadlandPreview((v) => !v)}
              onResetWaypoints={() => {
                setEnv({ ...INITIAL_ENV });
                setWaypoints(
                  buildRowPlanWaypoints(INITIAL_ENV.rowSpacingM, INITIAL_ENV.rowCount)
                );
              }}
              onRefillHopper={() => {
                telemetryRef.current.hopperRemainingSeeds =
                  telemetryRef.current.hopperCapacitySeeds;
                setUiTelemetry({ ...telemetryRef.current });
              }}
              onToggleHeatmap={() => setShowHeatmap((v) => !v)}
              onToggleReachShell={() => setShowReachShell((v) => !v)}
              onOpenGallery={() => setGalleryOpen(true)}
              onRosbridgeUrlChange={setRosbridgeUrl}
              onToggleRosbridge={handleToggleRosbridge}
              onRunDemoPreset={handleRunDemoPreset}
            />
          )}
        </div>

        {/* Mode-Specific Right Sidebar */}
        {!cinemaMode &&
          (cadMode ? (
            <CadBlueprintSidebar
              assemblyStep={assemblyStep}
              onAssemblyStepChange={setAssemblyStep}
              explodePct={cadExplodePct}
              onExplodePctChange={setCadExplodePct}
              cadDisplayMode={cadDisplayMode}
              onCadDisplayModeChange={setCadDisplayMode}
              showDimensions={showDimensions}
              onToggleDimensions={() => setShowDimensions((v) => !v)}
              wiring={wiringOverlay}
              onToggleWiring={(key) =>
                setWiringOverlay((prev) => ({ ...prev, [key]: !prev[key] }))
              }
              onOpenBomInspector={() => setBomOpen(true)}
            />
          ) : (
            <ControlSidebar
              telemetry={uiTelemetry}
              armPose={uiArmPose}
              driveCmd={driveCmd}
              continuousSeed={continuousSeed}
              farmMode={farmMode}
              scanSnapshots={scanSnapshots}
              onDriveChange={setDriveCmd}
              onToggleEstop={handleToggleEstop}
              onDropOneSeed={handleDropOneSeed}
              onToggleContinuousSeed={() => setContinuousSeed((v) => !v)}
              onArmPoseChange={handleArmPoseChange}
              onDipProbe={() => handleArmPoseChange({ ...DIP_PROBE_POSE })}
              onInspectLeaf={() => handleArmPoseChange({ ...INSPECT_LEAF_POSE })}
              onStowArm={() => handleArmPoseChange({ ...STOW_POSE })}
              onScanCrop={handleScanCrop}
            />
          ))}
      </div>

      <BomDrawer
        open={bomOpen}
        selectedId={selectedId}
        onSelectAndFocus={(id) => {
          setSelectedId(id);
          setFocusRequest((prev) => ({ id, seq: (prev?.seq ?? 0) + 1 }));
        }}
        onClose={() => setBomOpen(false)}
      />

      <CropScanGalleryModal
        open={galleryOpen}
        records={scanGallery}
        onClose={() => setGalleryOpen(false)}
      />
    </div>
  );
}

export default App;
