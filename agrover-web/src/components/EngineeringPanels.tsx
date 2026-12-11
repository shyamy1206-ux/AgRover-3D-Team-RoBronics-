import React, { useState } from "react";
import {
  Activity,
  BatteryCharging,
  Camera,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  FileSpreadsheet,
  Flame,
  MapPin,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sprout,
  Wifi,
} from "lucide-react";
import {
  CteSample,
  FarmLogEntry,
  NavStackMode,
  RosbridgeStatus,
  RoverTelemetry,
  StressFlags,
} from "../types/agrover";
import {
  downloadViewportSnapshot,
  exportTelemetryCsv,
  exportTelemetryJson,
} from "../utils/exportTelemetry";

type DeckTab = "stack" | "power" | "seeder_plan" | "twin_demos";

interface EngineeringPanelsProps {
  telemetry: RoverTelemetry;
  navStack: NavStackMode;
  stress: StressFlags;
  cteHistory: CteSample[];
  farmLogs: FarmLogEntry[];
  rowSpacingM: number;
  plannerEditMode: boolean;
  showHeadlandPreview: boolean;
  showHeatmap: boolean;
  showReachShell: boolean;
  scanGalleryCount: number;
  rosbridgeUrl: string;
  rosbridgeStatus: RosbridgeStatus;
  rosbridgeDetail: string;
  onChangeNavStack: (mode: NavStackMode) => void;
  onToggleStress: (key: keyof StressFlags) => void;
  onRowSpacingChange: (spacingM: number) => void;
  onTogglePlannerEdit: () => void;
  onToggleHeadlandPreview: () => void;
  onResetWaypoints: () => void;
  onRefillHopper: () => void;
  onToggleHeatmap: () => void;
  onToggleReachShell: () => void;
  onOpenGallery: () => void;
  onRosbridgeUrlChange: (url: string) => void;
  onToggleRosbridge: () => void;
  onRunDemoPreset: (preset: "nominal" | "stress" | "canopy") => void;
}

export const EngineeringPanels: React.FC<EngineeringPanelsProps> = ({
  telemetry,
  navStack,
  stress,
  cteHistory,
  farmLogs,
  rowSpacingM,
  plannerEditMode,
  showHeadlandPreview,
  showHeatmap,
  showReachShell,
  scanGalleryCount,
  rosbridgeUrl,
  rosbridgeStatus,
  rosbridgeDetail,
  onChangeNavStack,
  onToggleStress,
  onRowSpacingChange,
  onTogglePlannerEdit,
  onToggleHeadlandPreview,
  onResetWaypoints,
  onRefillHopper,
  onToggleHeatmap,
  onToggleReachShell,
  onOpenGallery,
  onRosbridgeUrlChange,
  onToggleRosbridge,
  onRunDemoPreset,
}) => {
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<DeckTab>("stack");

  // Build SVG polyline for real-time Cross-Track Error plot (max Y = 0.25 m)
  const svgW = 290;
  const svgH = 62;
  const maxCte = 0.24;
  const thresholdY = svgH - (0.08 / maxCte) * svgH;
  const pts = cteHistory
    .slice(-60)
    .map((sample, idx, arr) => {
      const x = arr.length <= 1 ? 0 : (idx / (arr.length - 1)) * svgW;
      const y = svgH - Math.min(1, sample.cteM / maxCte) * (svgH - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const hopperFillPct = Math.round(
    (telemetry.hopperRemainingSeeds / Math.max(1, telemetry.hopperCapacitySeeds)) * 100
  );

  return (
    <div className="border-t border-slate-800 bg-slate-900/95 text-slate-100">
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "stack" as const, label: "Stack C vs B & Stress", icon: Activity },
            { id: "power" as const, label: "Power & <2.5 PSI", icon: BatteryCharging },
            { id: "seeder_plan" as const, label: "Hopper & Row Planner", icon: Sprout },
            { id: "twin_demos" as const, label: "Live Twin, Reach & Demos", icon: Cpu },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id && open;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setTab(item.id);
                  setOpen(true);
                }}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                  active
                    ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                    : "border-slate-800 bg-slate-950/70 text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          {telemetry.armSelfCollision && (
            <span className="flex items-center gap-1 rounded bg-red-600/30 px-2 py-0.5 font-bold text-red-300 ring-1 ring-red-500">
              <ShieldAlert className="h-3.5 w-3.5" />
              ARM SELF-COLLISION
            </span>
          )}
          <span className="hidden font-mono text-slate-400 sm:inline">
            {navStack === "STACK_C" ? "UKF+MPC" : "ES-EKF+PP"} • CTE{" "}
            <strong
              className={
                telemetry.crossTrackErrorM < 0.08 ? "text-emerald-400" : "text-red-400"
              }
            >
              {telemetry.crossTrackErrorM.toFixed(3)}m
            </strong>{" "}
            • {telemetry.powerWatts.toFixed(1)}W • {telemetry.groundPressurePsi.toFixed(2)} PSI
          </span>
          <button
            onClick={() => setOpen((v) => !v)}
            className="rounded border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:bg-slate-700"
            title={open ? "Collapse Engineering Deck" : "Expand Engineering Deck"}
          >
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Expandable Content Deck */}
      {open && (
        <div className="border-t border-slate-800/80 bg-slate-950/70 px-3 py-2.5">
          {tab === "stack" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {/* Hot-Swap Stack C vs Stack B */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Navigation Stack Hot-Swap
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => onChangeNavStack("STACK_C")}
                    className={`rounded-lg border px-2 py-1.5 text-left text-xs transition ${
                      navStack === "STACK_C"
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                        : "border-slate-700 bg-slate-950 text-slate-400"
                    }`}
                  >
                    <div className="font-bold">Stack C (Active)</div>
                    <div className="text-[10px] opacity-80">UKF + MPPI (&lt;0.08m)</div>
                  </button>
                  <button
                    onClick={() => onChangeNavStack("STACK_B")}
                    className={`rounded-lg border px-2 py-1.5 text-left text-xs transition ${
                      navStack === "STACK_B"
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-slate-700 bg-slate-950 text-slate-400"
                    }`}
                  >
                    <div className="font-bold">Stack B</div>
                    <div className="text-[10px] opacity-80">ES-EKF + Pure Pursuit</div>
                  </button>
                </div>
              </div>

              {/* Field Stress Injection Buttons */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="mb-1.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <Flame className="h-3 w-3 text-amber-400" />
                  Field Stress Injectors
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: "wetMudSlip" as const, label: "Wet Mud (35% Slip)" },
                    { key: "sideSlope12Deg" as const, label: "12° Side-Slope" },
                    { key: "magInterference" as const, label: "Mag Interference" },
                  ].map((s) => {
                    const active = stress[s.key];
                    return (
                      <button
                        key={s.key}
                        onClick={() => onToggleStress(s.key)}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                          active
                            ? "border-red-400 bg-red-500/20 text-red-200"
                            : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
                        }`}
                      >
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Real-Time Cross-Track Error Plot */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2">
                <div className="mb-1 flex items-center justify-between text-[10px]">
                  <span className="font-bold uppercase tracking-wider text-slate-400">
                    Real-Time Cross-Track Error
                  </span>
                  <span className="font-mono font-bold text-cyan-300">
                    {telemetry.crossTrackErrorM.toFixed(3)} m (Target &lt; 0.08m)
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="h-14 w-full rounded bg-slate-950/90"
                >
                  {/* 0.08 m Target Threshold Line */}
                  <line
                    x1={0}
                    y1={thresholdY}
                    x2={svgW}
                    y2={thresholdY}
                    stroke="#ef4444"
                    strokeDasharray="4 3"
                    strokeWidth={1}
                  />
                  {pts && (
                    <polyline
                      fill="none"
                      stroke={navStack === "STACK_C" ? "#34d399" : "#fbbf24"}
                      strokeWidth={2}
                      points={pts}
                    />
                  )}
                </svg>
              </div>
            </div>
          )}

          {tab === "power" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    12.8V 20Ah LiFePO4 (256 Wh)
                  </div>
                  <div className="mt-1 font-mono text-sm font-bold text-emerald-400">
                    {telemetry.batteryVolts.toFixed(2)}V • {telemetry.currentDrawA.toFixed(1)}A (
                    {telemetry.powerWatts.toFixed(1)}W)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Est. Runtime:{" "}
                    <strong className="text-cyan-300">
                      {telemetry.remainingRuntimeHrs.toFixed(1)} hrs
                    </strong>{" "}
                    ({telemetry.batterySocPct.toFixed(0)}% SoC)
                  </div>
                </div>
                <div className="text-right font-mono text-xs">
                  <div className="text-slate-400">Terrain Roll</div>
                  <div className="font-bold text-amber-300">
                    {telemetry.rollDeg.toFixed(1)}°
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Per-Wheel Ground Pressure (&lt; 2.5 PSI Target)</span>
                  <span className="font-mono text-emerald-300">
                    Peak: {Math.max(...telemetry.wheelPsi).toFixed(2)} PSI
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {["FL", "FR", "RL", "RR"].map((lbl, idx) => {
                    const psi = telemetry.wheelPsi[idx];
                    const ok = psi < 2.5;
                    return (
                      <div key={lbl} className="rounded bg-slate-950 p-1.5 text-center">
                        <div className="text-[10px] text-slate-400">{lbl}</div>
                        <div
                          className={`font-mono text-xs font-bold ${
                            ok ? "text-emerald-300" : "text-red-400"
                          }`}
                        >
                          {psi.toFixed(2)}
                        </div>
                        <div className="mt-1 h-1 w-full overflow-hidden rounded bg-slate-800">
                          <div
                            className={`h-full ${ok ? "bg-emerald-400" : "bg-red-500"}`}
                            style={{ width: `${Math.min(100, (psi / 3.0) * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === "seeder_plan" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {/* Seed Planting Accuracy & Hopper Level */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Seed Planting Accuracy &amp; Hopper Fill
                  </span>
                  <button
                    onClick={onRefillHopper}
                    className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-slate-700"
                  >
                    <RefreshCw className="h-3 w-3" /> Refill
                  </button>
                </div>
                <div className="mt-1.5 grid grid-cols-4 gap-2 text-center font-mono text-[11px]">
                  <div className="rounded bg-slate-950 p-1">
                    <div className="text-[9px] text-slate-500">Accuracy</div>
                    <div className="font-bold text-emerald-400">
                      {telemetry.plantingAccuracyPct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded bg-slate-950 p-1">
                    <div className="text-[9px] text-slate-500">Avg Spacing</div>
                    <div className="font-bold text-cyan-300">
                      {(telemetry.meanSeedSpacingM * 100).toFixed(1)} cm
                    </div>
                  </div>
                  <div className="rounded bg-slate-950 p-1">
                    <div className="text-[9px] text-slate-500">Missed / Extra</div>
                    <div className="font-bold text-amber-300">
                      {telemetry.missedDrops} / {telemetry.extraDrops}
                    </div>
                  </div>
                  <div className="rounded bg-slate-950 p-1">
                    <div className="text-[9px] text-slate-500">Hopper</div>
                    <div className="font-bold text-white">{hopperFillPct}%</div>
                  </div>
                </div>
              </div>

              {/* Waypoint & Row Planner + Headland Turn Preview */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Row Planner &amp; Headland Turns
                  </span>
                  <span className="font-mono text-[10px] text-cyan-300">
                    Spacing: {rowSpacingM.toFixed(2)} m
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="range"
                    min={0.75}
                    max={1.4}
                    step={0.05}
                    value={rowSpacingM}
                    onChange={(e) => onRowSpacingChange(Number(e.target.value))}
                    className="h-1.5 flex-1 cursor-pointer accent-cyan-400"
                  />
                  <button
                    onClick={onTogglePlannerEdit}
                    className={`flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-bold ${
                      plannerEditMode
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-slate-700 bg-slate-800 text-slate-300"
                    }`}
                  >
                    <MapPin className="h-3 w-3" />
                    {plannerEditMode ? "Click Field to Add" : "Edit Waypoints"}
                  </button>
                  <button
                    onClick={onToggleHeadlandPreview}
                    className={`rounded border px-2 py-1 text-[10px] font-bold ${
                      showHeadlandPreview
                        ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                        : "border-slate-700 bg-slate-800 text-slate-400"
                    }`}
                  >
                    Headlands
                  </button>
                  <button
                    onClick={onResetWaypoints}
                    className="rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-700"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === "twin_demos" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {/* rosbridge Live Twin & 3D Overlays */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span className="flex items-center gap-1">
                    <Wifi className="h-3 w-3 text-cyan-400" />
                    Pi 5 Live Twin (rosbridge)
                  </span>
                  <span
                    className={
                      rosbridgeStatus === "connected"
                        ? "text-emerald-400"
                        : rosbridgeStatus === "error"
                          ? "text-amber-400"
                          : "text-slate-400"
                    }
                  >
                    {rosbridgeStatus}
                  </span>
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={rosbridgeUrl}
                    onChange={(e) => onRosbridgeUrlChange(e.target.value)}
                    className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[10px] text-slate-200"
                    placeholder="ws://192.168.1.50:9090"
                  />
                  <button
                    onClick={onToggleRosbridge}
                    className={`shrink-0 rounded px-2.5 py-1 text-[10px] font-bold ${
                      rosbridgeStatus === "connected"
                        ? "bg-red-600 text-white"
                        : "bg-cyan-600 text-white hover:bg-cyan-500"
                    }`}
                  >
                    {rosbridgeStatus === "connected" ? "Disconnect" : "Connect"}
                  </button>
                </div>
                <div className="mt-1 truncate text-[9px] text-slate-400">{rosbridgeDetail}</div>
              </div>

              {/* 3D Overlays & Guided Demo Presets */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Overlays &amp; Guided eYIC Demo Presets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={onToggleHeatmap}
                    className={`rounded border px-2 py-1 text-[10px] font-bold ${
                      showHeatmap
                        ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                        : "border-slate-700 bg-slate-950 text-slate-300"
                    }`}
                  >
                    Moisture Heatmap
                  </button>
                  <button
                    onClick={onToggleReachShell}
                    className={`rounded border px-2 py-1 text-[10px] font-bold ${
                      showReachShell
                        ? "border-purple-400 bg-purple-500/20 text-purple-200"
                        : "border-slate-700 bg-slate-950 text-slate-300"
                    }`}
                  >
                    <Radio className="mr-1 inline h-3 w-3" />
                    Arm Reach Shell
                  </button>
                  <button
                    onClick={onOpenGallery}
                    className="rounded border border-emerald-500/50 bg-emerald-500/15 px-2 py-1 text-[10px] font-bold text-emerald-200"
                  >
                    <Camera className="mr-1 inline h-3 w-3" />
                    Scan Gallery ({scanGalleryCount})
                  </button>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  <button
                    onClick={() => onRunDemoPreset("nominal")}
                    className="rounded bg-emerald-600/80 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
                  >
                    Preset: Nominal Row
                  </button>
                  <button
                    onClick={() => onRunDemoPreset("stress")}
                    className="rounded bg-amber-600/80 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-amber-500"
                  >
                    Preset: Mud+Slope Stress
                  </button>
                  <button
                    onClick={() => onRunDemoPreset("canopy")}
                    className="rounded bg-cyan-600/80 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-cyan-500"
                  >
                    Preset: Canopy Scan
                  </button>
                </div>
              </div>

              {/* Telemetry & Snapshot Exports */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Telemetry &amp; Viewport Exports
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    onClick={() => exportTelemetryCsv(farmLogs, cteHistory)}
                    className="flex flex-col items-center rounded border border-slate-700 bg-slate-950 p-1.5 text-[10px] font-semibold text-cyan-300 hover:bg-slate-800"
                  >
                    <FileSpreadsheet className="mb-0.5 h-3.5 w-3.5" />
                    Export CSV
                  </button>
                  <button
                    onClick={() => exportTelemetryJson(telemetry, farmLogs, cteHistory)}
                    className="flex flex-col items-center rounded border border-slate-700 bg-slate-950 p-1.5 text-[10px] font-semibold text-emerald-300 hover:bg-slate-800"
                  >
                    <Download className="mb-0.5 h-3.5 w-3.5" />
                    Export JSON
                  </button>
                  <button
                    onClick={() => downloadViewportSnapshot()}
                    className="flex flex-col items-center rounded border border-slate-700 bg-slate-950 p-1.5 text-[10px] font-semibold text-amber-300 hover:bg-slate-800"
                  >
                    <Camera className="mb-0.5 h-3.5 w-3.5" />
                    PNG Snap
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
