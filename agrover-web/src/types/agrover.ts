export type ComponentId =
  | "rpi5"
  | "active_cooler"
  | "microsd_64gb"
  | "esp32_s3"
  | "pi_cam_v3"
  | "fpc_ribbon_cable"
  | "bno085_imu"
  | "neo_m8n_gnss"
  | "ultrasonic_sensors"
  | "og555_motors"
  | "oe37_encoders"
  | "mdd10a_drivers"
  | "wheels_4wd"
  | "hex_hubs"
  | "nema17_stepper"
  | "tmc2209_driver"
  | "seed_hopper"
  | "metering_wheel"
  | "furrow_opener"
  | "optical_drop_sensor"
  | "ds3225_arm"
  | "pca9685_driver"
  | "arm_links_brackets"
  | "soil_probe"
  | "max485_module"
  | "lifepo4_battery"
  | "lifepo4_charger"
  | "estop_button"
  | "fuse_block_30a"
  | "buck_5v5a"
  | "ubec_6v10a"
  | "xt60_harness"
  | "frame_2020"
  | "corner_gussets"
  | "weatherproof_box";

export type AppMode = "manual" | "farm" | "cad";
export type CadDisplayMode = "solid" | "wireframe" | "xray";
export type GraphicsQuality = "ultra" | "high" | "medium";

export interface TireTrackStamp {
  id: number;
  x: number;
  z: number;
  yaw: number;
}
export type NavStackMode = "STACK_A" | "STACK_B" | "STACK_C";
export type SoilPreset = "DRY_LOAM" | "IRRIGATED_SOFT" | "WET_MUD";
export type HardwareProfileId = "EYIC_STD" | "TORQUE_MUD" | "LIGHT_SCOUT";

export interface HardwareProfileSpec {
  id: HardwareProfileId;
  name: string;
  batteryWh: number;
  basePsi: number;
  maxLinearMps: number;
  costInr: number;
  summary: string;
}

export const HARDWARE_PROFILES: Record<HardwareProfileId, HardwareProfileSpec> = {
  EYIC_STD: {
    id: "EYIC_STD",
    name: "eYIC ₹55k Standard",
    batteryWh: 256,
    basePsi: 1.84,
    maxLinearMps: 0.44,
    costInr: 55000,
    summary: "2020 Frame • OG555 100RPM • 135×55mm Tires • 12.8V 20Ah LiFePO4",
  },
  TORQUE_MUD: {
    id: "TORQUE_MUD",
    name: "High-Torque Monsoon",
    batteryWh: 320,
    basePsi: 1.56,
    maxLinearMps: 0.36,
    costInr: 62500,
    summary: "Wide 70mm Turf Tires (<1.6 PSI) • High-Gear OG555 • 25Ah Pack",
  },
  LIGHT_SCOUT: {
    id: "LIGHT_SCOUT",
    name: "Compact Row Scout",
    batteryWh: 192,
    basePsi: 2.08,
    maxLinearMps: 0.52,
    costInr: 48500,
    summary: "Slim 45mm Tires • 15Ah LiFePO4 • High-Speed Canopy Patrol",
  },
};

export interface EnvironmentConfig {
  soilPreset: SoilPreset;
  soilMoisturePct: number; // 18% .. 65%
  slipPct: number; // 5% .. 45% longitudinal slip
  sideSlopeDeg: number; // 0 .. 15 deg lateral terrain slope
  furrowRoughness: number; // 0 .. 1 surface micro-undulation
  rowSpacingM: number; // 0.75 .. 1.40 m
  rowCount: 2 | 3;
  autoHeadlandUturn: boolean;
}

export interface FaultInjectionState {
  motorEmiSpike: boolean; // Motor EMI magnetometer distortion spike
  leftWheelClog: boolean; // +30% asymmetrical left wheel slip / encoder error
  gnssDropout: boolean; // u-blox NEO-M8N canopy/multipath dropout
  hopperJamFault: boolean; // NEMA 17 + TMC2209 StallGuard seed jam / optical miss
  obstacleIntrusion: boolean; // Rock/irrigation pipe obstacle on Row 1
}

export interface RowObstacle {
  x: number;
  z: number;
  radiusM: number;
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
  rowNumber: number;
  subsystem: string;
  subsystemTotalInr: number;
  name: string;
  category:
    | "Main Compute & MCU"
    | "Navigation Sensors"
    | "4WD Drivetrain & Tires"
    | "Precision Seeder"
    | "3-DOF Arm & Soil Probe"
    | "Power & Safety"
    | "Chassis & Enclosure";
  qty: string;
  costInr: number;
  assemblyStep: number;
  focusLocal: [number, number, number];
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
  elevationY: number;
  yaw: number;
  rollDeg: number;
  pitchDeg: number;
  wheelSinkageM: number;
  headingDriftDeg: number;
  gnssFixValid: boolean;
  magRejected: boolean;
  obstacleAvoidanceActive: boolean;
  obstacleHaltActive: boolean;
  hopperJamAlert: boolean;
  hopperRetryCount: number;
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
  lastDropStatus: "OK" | "MISSED" | "DOUBLE" | "JAM_RETRY" | "STALL_CLEARED";
  opticalFlashUntil: number;
  scanActive: boolean;
  scanProgress: number;
  scanHeightMm: number;
  scanZone: ScanZone;
  armSelfCollision: boolean;
  simPhase:
    | "IDLE"
    | "NAVIGATING_ROW"
    | "HEADLAND_UTURN"
    | "PAUSED_DIP_PROBE"
    | "PAUSED_CAM_SCAN"
    | "STOWING_ARM"
    | "OBSTACLE_HALT"
    | "MISSION_COMPLETE"
    | "E_STOP";
}

export type RosbridgeStatus = "disconnected" | "connecting" | "connected" | "error";
