export type ComponentId =
  | "frame_2020"
  | "wheels_4wd"
  | "og555_motors"
  | "oe37_encoders"
  | "mdd10a_drivers"
  | "rpi5"
  | "esp32_s3"
  | "bno085_imu"
  | "neo_m8n_gnss"
  | "ultrasonic_sensors"
  | "seed_hopper"
  | "nema17_tmc2209"
  | "metering_wheel"
  | "optical_drop_sensor"
  | "furrow_opener"
  | "ds3225_arm"
  | "pca9685_driver"
  | "soil_probe"
  | "pi_cam_v3"
  | "lifepo4_battery"
  | "power_rails"
  | "estop_button";

export type AppMode = "manual" | "farm" | "cad";
export type CadDisplayMode = "solid" | "wireframe" | "xray";
export type GraphicsQuality = "ultra" | "high" | "medium";

export interface TireTrackStamp {
  id: number;
  x: number;
  z: number;
  yaw: number;
}
export type NavStackMode = "STACK_C" | "STACK_B";

export interface StressFlags {
  wetMudSlip: boolean; // 35% wheel slip
  sideSlope12Deg: boolean; // 12 deg lateral terrain tilt
  magInterference: boolean; // Magnetic yaw spikes on BNO085
}

export interface CteSample {
  tSec: number;
  cteM: number;
  stack: NavStackMode;
}

export interface MoistureSpot {
  id: number;
  x: number;
  z: number;
  moisturePct: number;
}

export interface WiringOverlayState {
  power12v: boolean;
  rails5v6v: boolean;
  sensorBus: boolean;
  rs485: boolean;
}

export type ScanZone = "BASE_STEM" | "MID_LEAVES" | "TOP_CANOPY";

export interface ScanSnapshot {
  zone: ScanZone;
  label: string;
  heightMm: number;
  dataUrl: string;
  diagnosis: string;
  status: "ok" | "warn" | "alert";
}

export interface PlantInspectionRecord {
  id: number;
  timestamp: string;
  waypointName: string;
  x: number;
  z: number;
  moisturePct: number;
  tempC: number;
  overallDiagnosis: string;
  snapshots: ScanSnapshot[];
}

export interface BomComponentInfo {
  id: ComponentId;
  name: string;
  category:
    | "Chassis & Mobility"
    | "Drivetrain"
    | "Compute & MCU"
    | "Navigation Sensors"
    | "Precision Seeder"
    | "3-DOF Inspection Arm"
    | "Power & Safety";
  qty: string;
  costInr: number;
  assemblyStep: number;
  specs: string;
  role: string;
  mountingSpec: string;
  wiringSpec: string;
}

export interface ArmPose {
  yawDeg: number;
  shoulderDeg: number;
  elbowDeg: number;
}

export interface DriveCommand {
  linear: number;
  angular: number;
}

export interface CropPlant {
  id: string;
  x: number;
  z: number;
  rowIdx: number;
  kind: "healthy" | "weed" | "dry";
  moisturePct: number;
  tempC: number;
  scale: number;
}

export interface Waypoint {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
  inspect: boolean;
}

export interface PlantedSeed {
  id: number;
  x: number;
  y: number;
  z: number;
}

export interface DetectedBox {
  id: string;
  label: string;
  kind: "healthy" | "weed" | "dry";
  zone: ScanZone;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  distanceM: number;
}

export interface FarmLogEntry {
  id: number;
  timestamp: string;
  waypointName: string;
  xM: number;
  zM: number;
  moisturePct: number;
  tempC: number;
  ngrdi: number;
  diagnosis: string;
  seedsPlanted: number;
}

export interface RoverTelemetry {
  x: number;
  z: number;
  yaw: number;
  rollDeg: number;
  wheelRpm: [number, number, number, number];
  wheelPsi: [number, number, number, number];
  groundPressurePsi: number;
  crossTrackErrorM: number;
  frontDistM: number;
  rearDistM: number;
  batteryVolts: number;
  batterySocPct: number;
  currentDrawA: number;
  powerWatts: number;
  remainingRuntimeHrs: number;
  soilMoisturePct: number;
  soilTempC: number;
  probeInserted: boolean;
  seedsPlanted: number;
  hopperCapacitySeeds: number;
  hopperRemainingSeeds: number;
  lastSeedSpacingM: number;
  meanSeedSpacingM: number;
  missedDrops: number;
  extraDrops: number;
  plantingAccuracyPct: number;
  lastDropStatus: "OK" | "MISSED" | "DOUBLE";
  opticalFlashUntil: number;
  scanActive: boolean;
  scanProgress: number;
  scanHeightMm: number;
  scanZone: ScanZone;
  armSelfCollision: boolean;
  simPhase:
    | "IDLE"
    | "NAVIGATING_ROW"
    | "PAUSED_DIP_PROBE"
    | "PAUSED_CAM_SCAN"
    | "STOWING_ARM"
    | "MISSION_COMPLETE"
    | "E_STOP";
}

export type RosbridgeStatus = "disconnected" | "connecting" | "connected" | "error";
