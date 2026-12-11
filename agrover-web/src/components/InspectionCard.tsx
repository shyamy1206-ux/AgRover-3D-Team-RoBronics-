import React from "react";
import { X, Cpu, Activity, IndianRupee, Wrench, Cable } from "lucide-react";
import { BOM_CATALOG } from "../data/bomCatalog";
import { ArmPose, ComponentId, RoverTelemetry } from "../types/agrover";

interface InspectionCardProps {
  componentId: ComponentId | null;
  isPinned: boolean;
  telemetry: RoverTelemetry;
  armPose: ArmPose;
  onClose: () => void;
}

export const InspectionCard: React.FC<InspectionCardProps> = ({
  componentId,
  isPinned,
  telemetry,
  armPose,
  onClose,
}) => {
  if (!componentId) return null;
  const info = BOM_CATALOG[componentId];

  const getLiveStatus = (): { label: string; value: string; ok: boolean } => {
    const avgRpm =
      (Math.abs(telemetry.wheelRpm[0]) +
        Math.abs(telemetry.wheelRpm[1]) +
        Math.abs(telemetry.wheelRpm[2]) +
        Math.abs(telemetry.wheelRpm[3])) /
      4;

    if (telemetry.simPhase === "E_STOP") {
      return { label: "E-STOP TRIPPED", value: "All actuators halted", ok: false };
    }
    switch (componentId) {
      case "wheels_4wd":
      case "hex_hubs":
        return {
          label: "Ground Pressure",
          value: `${telemetry.groundPressurePsi.toFixed(2)} PSI (< 2.5 PSI OK) | ${avgRpm.toFixed(0)} RPM`,
          ok: telemetry.groundPressurePsi < 2.5,
        };
      case "og555_motors":
      case "oe37_encoders":
      case "mdd10a_drivers":
        return {
          label: "Encoder RPM (FL/FR/RL/RR)",
          value: `${telemetry.wheelRpm.map((r) => r.toFixed(0)).join(" / ")} RPM`,
          ok: true,
        };
      case "bno085_imu":
        return {
          label: "CoM Yaw / UKF Mode",
          value: `${((telemetry.yaw * 180) / Math.PI).toFixed(1)}° | Cross-Track ${telemetry.crossTrackErrorM.toFixed(3)} m`,
          ok: telemetry.crossTrackErrorM < 0.08,
        };
      case "neo_m8n_gnss":
        return {
          label: "RTK/GNSS Fix",
          value: `3D Fix (12 Sats) | X=${telemetry.x.toFixed(2)}m Z=${telemetry.z.toFixed(2)}m`,
          ok: true,
        };
      case "ultrasonic_sensors":
        return {
          label: "Front / Rear Range",
          value: `${telemetry.frontDistM.toFixed(2)} m / ${telemetry.rearDistM.toFixed(2)} m`,
          ok: telemetry.frontDistM > 0.35 && telemetry.rearDistM > 0.35,
        };
      case "nema17_stepper":
      case "tmc2209_driver":
      case "metering_wheel":
      case "optical_drop_sensor":
      case "seed_hopper":
      case "furrow_opener":
        return {
          label: "Seeds Planted",
          value: `${telemetry.seedsPlanted} dropped (${telemetry.hopperRemainingSeeds} left)`,
          ok: !telemetry.hopperJamAlert,
        };
      case "ds3225_arm":
      case "arm_links_brackets":
      case "pca9685_driver":
        return {
          label: "Joints (Yaw / Sh / El)",
          value: `${armPose.yawDeg.toFixed(0)}° / ${armPose.shoulderDeg.toFixed(0)}° / ${armPose.elbowDeg.toFixed(0)}°`,
          ok: !telemetry.armSelfCollision,
        };
      case "soil_probe":
      case "max485_module":
        return {
          label: telemetry.probeInserted ? "Probing Soil" : "RS485 Modbus Standby",
          value: `${telemetry.soilMoisturePct.toFixed(1)}% VWC | ${telemetry.soilTempC.toFixed(1)} °C`,
          ok: true,
        };
      case "pi_cam_v3":
      case "fpc_ribbon_cable":
        return {
          label: "Stream Active (PiP)",
          value: "12MP IMX708 @ 30 FPS (NGRDI Overlay ON)",
          ok: true,
        };
      case "lifepo4_battery":
      case "lifepo4_charger":
      case "fuse_block_30a":
      case "buck_5v5a":
      case "ubec_6v10a":
      case "xt60_harness":
        return {
          label: "Pack / Bus Rails",
          value: `${telemetry.batteryVolts.toFixed(2)} V | ${telemetry.currentDrawA.toFixed(1)} A | ${telemetry.batterySocPct.toFixed(0)}%`,
          ok: telemetry.batteryVolts > 11.8,
        };
      default:
        return { label: "Status", value: "Nominal (ROS 2 Stack C Online)", ok: true };
    }
  };

  const status = getLiveStatus();

  return (
    <div className="pointer-events-auto w-96 max-w-[calc(100vw-28rem)] rounded-xl border border-cyan-500/40 bg-slate-900/95 p-3.5 shadow-2xl backdrop-blur-md">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
              <Cpu className="h-3 w-3" /> {info.subsystem}
            </span>
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
              Build Step {info.assemblyStep}
            </span>
          </div>
          <h3 className="mt-1 text-sm font-bold leading-snug text-white">{info.name}</h3>
        </div>
        {isPinned && (
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            title="Close inspection card"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="mt-1.5 flex items-center justify-between text-xs text-slate-300">
        <span>
          Qty: <strong className="text-white">{info.qty}</strong>
        </span>
        <span className="inline-flex items-center font-semibold text-emerald-400">
          <IndianRupee className="h-3 w-3" />
          {info.costInr.toLocaleString("en-IN")}
        </span>
      </div>

      <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{info.role}</p>

      {/* Mechanical Mounting & Print Spec */}
      <div className="mt-2 rounded-lg border border-slate-800 bg-slate-950/85 p-2 text-[11px]">
        <div className="flex items-center gap-1 font-semibold text-amber-300">
          <Wrench className="h-3 w-3" /> Mechanical &amp; Mounting Spec
        </div>
        <p className="mt-0.5 text-slate-300">{info.mountingSpec}</p>
      </div>

      {/* Pinout / Wiring Connection */}
      <div className="mt-1.5 rounded-lg border border-slate-800 bg-slate-950/85 p-2 text-[11px]">
        <div className="flex items-center gap-1 font-semibold text-cyan-300">
          <Cable className="h-3 w-3" /> Pinout / Wiring Connection
        </div>
        <p className="mt-0.5 text-slate-300">{info.wiringSpec}</p>
      </div>

      <div className="mt-2 flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/90 px-2.5 py-1.5 text-xs">
        <span className="flex items-center gap-1.5 text-slate-400">
          <Activity className={`h-3.5 w-3.5 ${status.ok ? "text-emerald-400" : "text-red-400"}`} />
          {status.label}
        </span>
        <span className={`font-mono text-[11px] font-semibold ${status.ok ? "text-emerald-300" : "text-red-300"}`}>
          {status.value}
        </span>
      </div>
    </div>
  );
};
