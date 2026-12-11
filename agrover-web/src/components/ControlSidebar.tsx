import React from "react";
import {
  ArrowUp,
  ArrowDown,
  RotateCcw,
  RotateCw,
  Square,
  OctagonAlert,
  Sprout,
  Repeat,
  Thermometer,
  Droplets,
  Camera,
  ChevronDown,
  Gauge,
  ScanLine,
} from "lucide-react";
import { ArmPose, DriveCommand, RoverTelemetry, ScanSnapshot } from "../types/agrover";

interface ControlSidebarProps {
  telemetry: RoverTelemetry;
  armPose: ArmPose;
  driveCmd: DriveCommand;
  continuousSeed: boolean;
  farmMode: boolean;
  scanSnapshots: ScanSnapshot[];
  onDriveChange: (cmd: DriveCommand) => void;
  onToggleEstop: () => void;
  onDropOneSeed: () => void;
  onToggleContinuousSeed: () => void;
  onArmPoseChange: (pose: ArmPose) => void;
  onDipProbe: () => void;
  onInspectLeaf: () => void;
  onStowArm: () => void;
  onScanCrop: () => void;
}

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  telemetry,
  armPose,
  driveCmd,
  continuousSeed,
  farmMode,
  scanSnapshots,
  onDriveChange,
  onToggleEstop,
  onDropOneSeed,
  onToggleContinuousSeed,
  onArmPoseChange,
  onDipProbe,
  onInspectLeaf,
  onStowArm,
  onScanCrop,
}) => {
  const estopped = telemetry.simPhase === "E_STOP";
  const disabledManual = farmMode || estopped || telemetry.scanActive;
  const opticalActive = performance.now() < telemetry.opticalFlashUntil;

  return (
    <aside className="flex h-full w-84 shrink-0 flex-col gap-3 overflow-y-auto border-l border-slate-800 bg-slate-900/95 p-3.5 text-slate-100">
      {/* Live Chassis & Sensor KPI Strip */}
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Ground Pressure</div>
          <div className="flex items-center gap-1 font-mono text-sm font-bold text-emerald-400">
            <Gauge className="h-3.5 w-3.5" />
            {telemetry.groundPressurePsi.toFixed(2)} PSI
          </div>
          <div className="text-[10px] text-slate-500">Target &lt; 2.5 PSI</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Cross-Track Err</div>
          <div
            className={`font-mono text-sm font-bold ${
              telemetry.crossTrackErrorM < 0.08 ? "text-cyan-400" : "text-amber-400"
            }`}
          >
            {telemetry.crossTrackErrorM.toFixed(3)} m
          </div>
          <div className="text-[10px] text-slate-500">MPPI &lt; 0.080 m</div>
        </div>
      </div>

      {/* 1. Drive & E-Stop */}
      <section className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            4WD OG555 Drive &amp; E-Stop
          </h2>
          {farmMode && (
            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
              AUTO MPC
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <div />
          <button
            disabled={disabledManual}
            onClick={() => onDriveChange({ linear: 1, angular: 0 })}
            className={`flex items-center justify-center rounded-lg border py-2 text-xs font-semibold transition ${
              driveCmd.linear > 0
                ? "border-emerald-400 bg-emerald-500/25 text-emerald-200"
                : "border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40"
            }`}
          >
            <ArrowUp className="h-4 w-4" />
          </button>
          <div />

          <button
            disabled={disabledManual}
            onClick={() => onDriveChange({ linear: 0, angular: 1 })}
            className={`flex items-center justify-center rounded-lg border py-2 text-xs font-semibold transition ${
              driveCmd.angular > 0
                ? "border-cyan-400 bg-cyan-500/25 text-cyan-200"
                : "border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40"
            }`}
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            disabled={farmMode}
            onClick={() => onDriveChange({ linear: 0, angular: 0 })}
            className="flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800 py-2 text-xs font-semibold hover:bg-slate-700 disabled:opacity-40"
            title="Stop Drive"
          >
            <Square className="h-3.5 w-3.5" />
          </button>
          <button
            disabled={disabledManual}
            onClick={() => onDriveChange({ linear: 0, angular: -1 })}
            className={`flex items-center justify-center rounded-lg border py-2 text-xs font-semibold transition ${
              driveCmd.angular < 0
                ? "border-cyan-400 bg-cyan-500/25 text-cyan-200"
                : "border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40"
            }`}
          >
            <RotateCw className="h-4 w-4" />
          </button>

          <div />
          <button
            disabled={disabledManual}
            onClick={() => onDriveChange({ linear: -1, angular: 0 })}
            className={`flex items-center justify-center rounded-lg border py-2 text-xs font-semibold transition ${
              driveCmd.linear < 0
                ? "border-amber-400 bg-amber-500/25 text-amber-200"
                : "border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-40"
            }`}
          >
            <ArrowDown className="h-4 w-4" />
          </button>
          <div />
        </div>

        <div className="mt-2.5 grid grid-cols-4 gap-1 rounded-lg bg-slate-900 p-1.5 text-center font-mono text-[10px]">
          {["FL", "FR", "RL", "RR"].map((lbl, idx) => (
            <div key={lbl}>
              <div className="text-slate-500">{lbl}</div>
              <div className="font-semibold text-cyan-300">
                {telemetry.wheelRpm[idx].toFixed(0)}
              </div>
            </div>
          ))}
        </div>

        <button
          onClick={onToggleEstop}
          className={`mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold uppercase tracking-wide shadow transition ${
            estopped
              ? "animate-pulse bg-red-600 text-white ring-2 ring-red-400"
              : "bg-red-600/90 text-white hover:bg-red-500"
          }`}
        >
          <OctagonAlert className="h-4 w-4" />
          {estopped ? "E-STOP ACTIVE — CLICK TO RESET" : "EMERGENCY STOP (E-STOP)"}
        </button>
      </section>

      {/* 2. Seed Hopper Controls */}
      <section className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Seed Hopper &amp; Stepper
          </h2>
          <span
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
              opticalActive
                ? "bg-emerald-500/30 text-emerald-300"
                : "bg-slate-800 text-slate-400"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                opticalActive ? "bg-emerald-400 shadow-[0_0_8px_#4ade80]" : "bg-red-500/70"
              }`}
            />
            IR Drop Sensor
          </span>
        </div>

        <div className="flex gap-2">
          <button
            disabled={estopped}
            onClick={onDropOneSeed}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
          >
            <Sprout className="h-3.5 w-3.5" />
            Drop 1 Seed
          </button>
          <button
            disabled={estopped || farmMode}
            onClick={onToggleContinuousSeed}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition disabled:opacity-40 ${
              continuousSeed
                ? "border-amber-400 bg-amber-500/20 text-amber-300"
                : "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            {continuousSeed ? "Metering ON" : "Continuous"}
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs">
          <span className="text-slate-400">Planted Seeds (45°/step)</span>
          <span className="font-mono text-sm font-bold text-amber-400">
            {telemetry.seedsPlanted}
          </span>
        </div>
      </section>

      {/* 3. 3-DOF Inspection Arm & Bottom-to-Top Camera Scan */}
      <section className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
        <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-300">
          3-DOF Arm &amp; Vertical Crop Scan
        </h2>

        <div className="space-y-2 text-xs">
          {[
            { label: "Yaw (DS3225 #1)", key: "yawDeg" as const, min: -150, max: 150 },
            { label: "Shoulder (DS3225 #2)", key: "shoulderDeg" as const, min: -75, max: 75 },
            { label: "Elbow (DS3225 #3)", key: "elbowDeg" as const, min: -90, max: 115 },
          ].map((s) => (
            <div key={s.key}>
              <div className="flex justify-between text-[11px] text-slate-300">
                <span>{s.label}</span>
                <span className="font-mono text-cyan-300">{armPose[s.key].toFixed(0)}°</span>
              </div>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={1}
                disabled={disabledManual}
                value={armPose[s.key]}
                onChange={(e) =>
                  onArmPoseChange({ ...armPose, [s.key]: Number(e.target.value) })
                }
                className="mt-0.5 h-1.5 w-full cursor-pointer accent-emerald-500 disabled:opacity-40"
              />
            </div>
          ))}
        </div>

        {/* Bottom-to-Top Crop Scan Primary Button */}
        <button
          disabled={disabledManual}
          onClick={onScanCrop}
          className={`mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold shadow transition disabled:opacity-40 ${
            telemetry.scanActive
              ? "bg-cyan-500 text-slate-950"
              : "bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 hover:from-emerald-400 hover:to-cyan-400"
          }`}
        >
          <ScanLine className="h-4 w-4" />
          {telemetry.scanActive
            ? `Scanning Canopy (${telemetry.scanHeightMm} mm)...`
            : "Scan Crop (Bottom → Top)"}
        </button>

        {/* Live Vertical Scan Progress Bar */}
        <div className="mt-2 rounded-lg border border-slate-800 bg-slate-900/90 p-2">
          <div className="mb-1 flex items-center justify-between text-[10px]">
            <span className="font-semibold text-slate-300">
              Vertical Sweep (60 → 320 mm)
            </span>
            <span className="font-mono text-cyan-300">
              {telemetry.scanActive
                ? `${telemetry.scanHeightMm} mm`
                : scanSnapshots.length > 0
                  ? "3/3 Captured"
                  : "Ready"}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-gradient-to-r from-amber-400 via-emerald-400 to-cyan-400 transition-all duration-75"
              style={{
                width: `${
                  telemetry.scanActive
                    ? Math.round(telemetry.scanProgress * 100)
                    : scanSnapshots.length === 3
                      ? 100
                      : 0
                }%`,
              }}
            />
          </div>
          <div className="mt-1 flex justify-between text-[9px] font-semibold">
            <span
              className={
                telemetry.scanActive && telemetry.scanZone === "BASE_STEM"
                  ? "text-amber-300"
                  : "text-slate-500"
              }
            >
              Base Stem
            </span>
            <span
              className={
                telemetry.scanActive && telemetry.scanZone === "MID_LEAVES"
                  ? "text-emerald-300"
                  : "text-slate-500"
              }
            >
              Mid Leaves
            </span>
            <span
              className={
                telemetry.scanActive && telemetry.scanZone === "TOP_CANOPY"
                  ? "text-cyan-300"
                  : "text-slate-500"
              }
            >
              Top Canopy
            </span>
          </div>
        </div>

        {/* 3 Captured Inspection Snapshots */}
        {scanSnapshots.length > 0 && (
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {scanSnapshots.map((snap) => {
              const badgeColor =
                snap.status === "ok"
                  ? "text-emerald-300 border-emerald-500/40"
                  : snap.status === "warn"
                    ? "text-amber-300 border-amber-500/40"
                    : "text-red-300 border-red-500/40";
              return (
                <div
                  key={snap.zone}
                  className={`overflow-hidden rounded-lg border bg-slate-950 ${badgeColor}`}
                >
                  <img
                    src={snap.dataUrl}
                    alt={snap.label}
                    className="h-12 w-full object-cover"
                  />
                  <div className="p-1 text-[9px] leading-tight">
                    <div className="font-bold text-white">
                      {snap.label} ({snap.heightMm}mm)
                    </div>
                    <div className="truncate opacity-90" title={snap.diagnosis}>
                      {snap.diagnosis}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          <button
            disabled={disabledManual}
            onClick={onDipProbe}
            className="flex flex-col items-center justify-center rounded-lg border border-cyan-600/50 bg-cyan-500/15 px-1.5 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40"
          >
            <ChevronDown className="h-3.5 w-3.5" />
            Dip Probe
          </button>
          <button
            disabled={disabledManual}
            onClick={onInspectLeaf}
            className="flex flex-col items-center justify-center rounded-lg border border-emerald-600/50 bg-emerald-500/15 px-1.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
          >
            <Camera className="h-3.5 w-3.5" />
            Inspect Leaf
          </button>
          <button
            disabled={disabledManual}
            onClick={onStowArm}
            className="flex flex-col items-center justify-center rounded-lg border border-slate-700 bg-slate-800 px-1.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
          >
            Stow Arm
          </button>
        </div>

        {/* Live RS485 Soil Probe Readout */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-lg bg-slate-900 p-2 text-xs">
          <div className="flex items-center gap-1.5">
            <Droplets className="h-3.5 w-3.5 text-cyan-400" />
            <div>
              <div className="text-[10px] text-slate-400">Soil Moisture</div>
              <div className="font-mono font-bold text-cyan-300">
                {telemetry.soilMoisturePct.toFixed(1)}%
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Thermometer className="h-3.5 w-3.5 text-amber-400" />
            <div>
              <div className="text-[10px] text-slate-400">Soil Temp</div>
              <div className="font-mono font-bold text-amber-300">
                {telemetry.soilTempC.toFixed(1)} °C
              </div>
            </div>
          </div>
        </div>
      </section>
    </aside>
  );
};
