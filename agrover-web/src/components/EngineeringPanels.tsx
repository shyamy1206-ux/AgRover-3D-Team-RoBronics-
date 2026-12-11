import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Camera,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Cpu,
  Download,
  FileSpreadsheet,
  MapPin,
  Radio,
  RefreshCw,
  ShieldAlert,
  Wifi,
} from "lucide-react";
import {
  CteSample,
  EnvironmentConfig,
  FarmLogEntry,
  FaultInjectionState,
  HARDWARE_PROFILES,
  HardwareProfileId,
  NavStackMode,
  RosbridgeStatus,
  RoverTelemetry,
  SoilPreset,
} from "../types/agrover";
import {
  downloadViewportSnapshot,
  exportTelemetryCsv,
  exportTelemetryJson,
} from "../utils/exportTelemetry";

type DeckTab = "stack" | "env" | "faults" | "power" | "twin_demos";

interface EngineeringPanelsProps {
  telemetry: RoverTelemetry;
  navStack: NavStackMode;
  hardwareProfile: HardwareProfileId;
  env: EnvironmentConfig;
  faults: FaultInjectionState;
  cteHistory: CteSample[];
  farmLogs: FarmLogEntry[];
  plannerEditMode: boolean;
  showHeadlandPreview: boolean;
  showHeatmap: boolean;
  showReachShell: boolean;
  scanGalleryCount: number;
  rosbridgeUrl: string;
  rosbridgeStatus: RosbridgeStatus;
  rosbridgeDetail: string;
  onChangeNavStack: (mode: NavStackMode) => void;
  onChangeHardwareProfile: (id: HardwareProfileId) => void;
  onSelectSoilPreset: (preset: SoilPreset) => void;
  onUpdateEnv: (patch: Partial<EnvironmentConfig>) => void;
  onToggleFault: (key: keyof FaultInjectionState) => void;
  onClearFaults: () => void;
  onTogglePlannerEdit: () => void;
  onToggleHeadlandPreview: () => void;
  onResetWaypoints: () => void;
  onRefillHopper: () => void;
  onToggleHeatmap: () => void;
  onToggleReachShell: () => void;
  onOpenGallery: () => void;
  onRosbridgeUrlChange: (url: string) => void;
  onToggleRosbridge: () => void;
  onRunDemoPreset: (preset: "nominal" | "stress" | "drift_a" | "canopy") => void;
}

const STACK_COLOR: Record<NavStackMode, string> = {
  STACK_A: "#fb923c",
  STACK_B: "#fbbf24",
  STACK_C: "#34d399",
};

const FAULT_ITEMS: Array<{
  key: keyof FaultInjectionState;
  title: string;
  subtitle: string;
}> = [
  {
    key: "motorEmiSpike",
    title: "Motor EMI / Mag Spike",
    subtitle: "Magnetometer heading distortion on high current",
  },
  {
    key: "leftWheelClog",
    title: "Left Wheel Mud Clog (+30% Slip)",
    subtitle: "Asymmetrical encoder / traction loss",
  },
  {
    key: "gnssDropout",
    title: "GNSS Multipath / Canopy Dropout",
    subtitle: "Drops u-blox NEO-M8N fix to test holdover",
  },
  {
    key: "hopperJamFault",
    title: "Seed Hopper Jam / Optical Miss",
    subtitle: "TMC2209 StallGuard alert & auto retry pulse",
  },
  {
    key: "obstacleIntrusion",
    title: "Ultrasonic Obstacle Intrusion",
    subtitle: "Rock/pipe in Row 1 (JSN-SR04T MPC bypass)",
  },
];

export const EngineeringPanels: React.FC<EngineeringPanelsProps> = ({
  telemetry,
  navStack,
  hardwareProfile,
  env,
  faults,
  cteHistory,
  farmLogs,
  plannerEditMode,
  showHeadlandPreview,
  showHeatmap,
  showReachShell,
  scanGalleryCount,
  rosbridgeUrl,
  rosbridgeStatus,
  rosbridgeDetail,
  onChangeNavStack,
  onChangeHardwareProfile,
  onSelectSoilPreset,
  onUpdateEnv,
  onToggleFault,
  onClearFaults,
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

  const activeFaultCount = Object.values(faults).filter(Boolean).length;
  const hopperFillPct = Math.round(
    (telemetry.hopperRemainingSeeds / Math.max(1, telemetry.hopperCapacitySeeds)) * 100
  );

  // Build SVG segments colored per active stack so hot-swaps show clearly
  const svgW = 320;
  const svgH = 64;
  const maxCte = 0.36;
  const thresholdY = svgH - (0.08 / maxCte) * (svgH - 6) - 3;
  const recentCte = cteHistory.slice(-70);
  const ctePts = recentCte.map((s, idx, arr) => ({
    x: arr.length <= 1 ? 0 : (idx / (arr.length - 1)) * svgW,
    y: svgH - Math.min(1, s.cteM / maxCte) * (svgH - 6) - 3,
    stack: s.stack,
  }));

  return (
    <div className="border-t border-slate-800 bg-slate-900/95 text-slate-100">
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "stack" as const, label: "Autonomy Benchmark (A/B/C)", icon: Activity },
            { id: "env" as const, label: "Environment & Soil Physics", icon: CloudRain },
            {
              id: "faults" as const,
              label: activeFaultCount > 0 ? `Fault Injection (${activeFaultCount})` : "Fault Injection",
              icon: AlertTriangle,
            },
            { id: "power" as const, label: "Power, Seeder & <2.5 PSI", icon: BatteryCharging },
            { id: "twin_demos" as const, label: "Live Twin, Reach & Demos", icon: Cpu },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id && open;
            const faultHighlight = item.id === "faults" && activeFaultCount > 0 && !active;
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
                    : faultHighlight
                      ? "border-red-500/60 bg-red-500/15 text-red-200"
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
              ARM COLLISION
            </span>
          )}
          <span className="hidden font-mono text-slate-400 lg:inline">
            {navStack.replace("_", " ")} • Slip {env.slipPct}% • Slope {env.sideSlopeDeg}° • CTE{" "}
            <strong
              className={
                telemetry.crossTrackErrorM < 0.08 ? "text-emerald-400" : "text-red-400"
              }
            >
              {telemetry.crossTrackErrorM.toFixed(3)}m
            </strong>{" "}
            • {telemetry.groundPressurePsi.toFixed(2)} PSI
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
          {/* 1. Autonomy Stack A vs B vs C & Benchmark */}
          {tab === "stack" && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
              <div className="grid grid-cols-3 gap-2 lg:col-span-7">
                {[
                  {
                    id: "STACK_A" as const,
                    title: "Stack A",
                    sub: "ESP32 Dead-Reckoning",
                    note: "Raw encoders + P steer; rapid heading drift on wet/sloped beds",
                    cls: "border-orange-400 bg-orange-500/20 text-orange-100",
                  },
                  {
                    id: "STACK_B" as const,
                    title: "Stack B",
                    sub: "ES-EKF + Pure Pursuit",
                    note: "Encoders + IMU + GNSS; degrades under high slip, EMI & obstacles",
                    cls: "border-amber-400 bg-amber-500/20 text-amber-100",
                  },
                  {
                    id: "STACK_C" as const,
                    title: "Stack C",
                    sub: "UKF + LTV-MPC",
                    note: "Slip/slope compensation, EMI rejection & <0.08m obstacle bypass",
                    cls: "border-emerald-400 bg-emerald-500/20 text-emerald-100",
                  },
                ].map((s) => (
                  <button
                    key={s.id}
                    onClick={() => onChangeNavStack(s.id)}
                    className={`flex flex-col justify-between rounded-lg border p-2 text-left transition ${
                      navStack === s.id
                        ? s.cls
                        : "border-slate-800 bg-slate-900/80 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <div>
                      <div className="text-xs font-extrabold">{s.title}</div>
                      <div className="text-[10px] font-semibold opacity-90">{s.sub}</div>
                    </div>
                    <div className="mt-1 text-[9px] leading-tight opacity-80">{s.note}</div>
                  </button>
                ))}
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2 lg:col-span-5">
                <div className="mb-1 flex items-center justify-between text-[10px]">
                  <span className="font-bold uppercase tracking-wider text-slate-400">
                    CTE Benchmark Scoreboard (&lt;0.08m)
                  </span>
                  <span className="font-mono font-bold text-cyan-300">
                    Now {telemetry.crossTrackErrorM.toFixed(3)} m
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    className="h-16 w-full rounded bg-slate-950/90"
                  >
                    <line
                      x1={0}
                      y1={thresholdY}
                      x2={svgW}
                      y2={thresholdY}
                      stroke="#ef4444"
                      strokeDasharray="4 3"
                      strokeWidth={1}
                    />
                    {ctePts.map((pt, i) => {
                      if (i === 0) return null;
                      const prev = ctePts[i - 1];
                      return (
                        <line
                          key={i}
                          x1={prev.x}
                          y1={prev.y}
                          x2={pt.x}
                          y2={pt.y}
                          stroke={STACK_COLOR[pt.stack]}
                          strokeWidth={2}
                        />
                      );
                    })}
                  </svg>
                  <table className="w-full rounded bg-slate-950/90 text-left font-mono text-[9px]">
                    <thead className="text-slate-500">
                      <tr>
                        <th className="px-1.5 py-0.5">Stack</th>
                        <th className="px-1.5 py-0.5">Avg</th>
                        <th className="px-1.5 py-0.5">Peak</th>
                        <th className="px-1.5 py-0.5">&lt;8cm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {(["STACK_A", "STACK_B", "STACK_C"] as const).map((sid) => {
                        const rows = cteHistory.filter((c) => c.stack === sid);
                        const avg =
                          rows.length > 0
                            ? rows.reduce((a, b) => a + b.cteM, 0) / rows.length
                            : null;
                        const peak =
                          rows.length > 0 ? Math.max(...rows.map((r) => r.cteM)) : null;
                        const pass =
                          rows.length > 0
                            ? Math.round(
                                (rows.filter((r) => r.cteM < 0.08).length / rows.length) * 100
                              )
                            : null;
                        return (
                          <tr
                            key={sid}
                            className={navStack === sid ? "bg-slate-800/60 font-bold" : ""}
                          >
                            <td className="px-1.5 py-0.5" style={{ color: STACK_COLOR[sid] }}>
                              {sid.replace("STACK_", "")}
                            </td>
                            <td className="px-1.5 py-0.5 text-slate-200">
                              {avg !== null ? `${avg.toFixed(3)}` : "—"}
                            </td>
                            <td className="px-1.5 py-0.5 text-slate-300">
                              {peak !== null ? `${peak.toFixed(3)}` : "—"}
                            </td>
                            <td className="px-1.5 py-0.5 text-emerald-300">
                              {pass !== null ? `${pass}%` : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 2. Environmental Conditions & Terrain Physics */}
          {tab === "env" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {/* Soil & Moisture Presets + Sliders */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Soil &amp; Moisture Physics
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { id: "DRY_LOAM" as const, label: "Dry Loam", sub: "~5% slip" },
                    { id: "IRRIGATED_SOFT" as const, label: "Irrigated", sub: "~18% slip" },
                    { id: "WET_MUD" as const, label: "Wet Mud", sub: "~38% slip" },
                  ].map((p) => (
                    <button
                      key={p.id}
                      onClick={() => onSelectSoilPreset(p.id)}
                      className={`rounded border px-1.5 py-1 text-center transition ${
                        env.soilPreset === p.id
                          ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                          : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      <div className="text-[10px] font-bold">{p.label}</div>
                      <div className="text-[9px] opacity-80">{p.sub}</div>
                    </button>
                  ))}
                </div>
                <div className="mt-2 space-y-1 text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Soil Moisture / Sheen</span>
                    <span className="font-mono text-cyan-300">{env.soilMoisturePct}%</span>
                  </div>
                  <input
                    type="range"
                    min={18}
                    max={65}
                    value={env.soilMoisturePct}
                    onChange={(e) => onUpdateEnv({ soilMoisturePct: Number(e.target.value) })}
                    className="h-1.5 w-full cursor-pointer accent-cyan-400"
                  />
                  <div className="flex justify-between">
                    <span className="text-slate-400">Wheel Slip / Sinkage</span>
                    <span className="font-mono text-amber-300">
                      {env.slipPct}% ({(telemetry.wheelSinkageM * 1000).toFixed(1)}mm)
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={45}
                    value={env.slipPct}
                    onChange={(e) => onUpdateEnv({ slipPct: Number(e.target.value) })}
                    className="h-1.5 w-full cursor-pointer accent-amber-400"
                  />
                </div>
              </div>

              {/* Field Slope & Furrow Roughness */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Field Slope &amp; Furrow Roughness
                </div>
                <div className="space-y-2 text-[10px]">
                  <div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Side-Slope Angle (0°–15°)</span>
                      <span className="font-mono font-bold text-amber-300">
                        {env.sideSlopeDeg.toFixed(1)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={15}
                      step={0.5}
                      value={env.sideSlopeDeg}
                      onChange={(e) => onUpdateEnv({ sideSlopeDeg: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-amber-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Furrow Roughness &amp; Clods</span>
                      <span className="font-mono font-bold text-emerald-300">
                        {Math.round(env.furrowRoughness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={env.furrowRoughness}
                      onChange={(e) => onUpdateEnv({ furrowRoughness: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full cursor-pointer accent-emerald-400"
                    />
                  </div>
                  <div className="flex items-center justify-between rounded bg-slate-950 px-2 py-1 font-mono text-[10px] text-slate-300">
                    <span>Roll: {telemetry.rollDeg.toFixed(1)}°</span>
                    <span>Pitch: {telemetry.pitchDeg.toFixed(1)}°</span>
                    <span className="text-emerald-300">
                      Max {telemetry.groundPressurePsi.toFixed(2)} PSI
                    </span>
                  </div>
                </div>
              </div>

              {/* Crop Row & Headland Layout */}
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Crop Row &amp; Headland Layout</span>
                  <span className="font-mono text-cyan-300">
                    {env.rowCount} rows @ {env.rowSpacingM.toFixed(2)}m
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="text-slate-400">Rows:</span>
                  {([2, 3] as const).map((cnt) => (
                    <button
                      key={cnt}
                      onClick={() => onUpdateEnv({ rowCount: cnt })}
                      className={`rounded border px-2 py-0.5 font-bold ${
                        env.rowCount === cnt
                          ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                          : "border-slate-700 bg-slate-950 text-slate-400"
                      }`}
                    >
                      {cnt} Rows
                    </button>
                  ))}
                  <input
                    type="range"
                    min={0.75}
                    max={1.4}
                    step={0.05}
                    value={env.rowSpacingM}
                    onChange={(e) => onUpdateEnv({ rowSpacingM: Number(e.target.value) })}
                    className="h-1.5 flex-1 cursor-pointer accent-cyan-400"
                  />
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    onClick={() => onUpdateEnv({ autoHeadlandUturn: !env.autoHeadlandUturn })}
                    className={`rounded border px-2 py-1 text-[10px] font-bold ${
                      env.autoHeadlandUturn
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                        : "border-slate-700 bg-slate-800 text-slate-400"
                    }`}
                  >
                    Auto U-Turn: {env.autoHeadlandUturn ? "ON" : "OFF"}
                  </button>
                  <button
                    onClick={onToggleHeadlandPreview}
                    className={`rounded border px-2 py-1 text-[10px] font-bold ${
                      showHeadlandPreview
                        ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                        : "border-slate-700 bg-slate-800 text-slate-400"
                    }`}
                  >
                    Path Arcs
                  </button>
                  <button
                    onClick={onTogglePlannerEdit}
                    className={`flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-bold ${
                      plannerEditMode
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-slate-700 bg-slate-800 text-slate-300"
                    }`}
                  >
                    <MapPin className="h-3 w-3" />
                    {plannerEditMode ? "Clicking Field" : "Edit WPs"}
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

          {/* 3. Live Fault-Injection Panel */}
          {tab === "faults" && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                <span className="font-bold uppercase tracking-wider text-slate-400">
                  Hardware Anomaly &amp; Digital Twin Fault Stress Testing
                </span>
                <div className="flex items-center gap-2 font-mono">
                  <span className="text-slate-400">
                    JSN-SR04T: <strong className="text-cyan-300">{telemetry.frontDistM.toFixed(2)}m</strong>
                  </span>
                  <span className="text-slate-400">
                    TMC Retries: <strong className="text-amber-300">{telemetry.hopperRetryCount}</strong>
                  </span>
                  <button
                    onClick={onClearFaults}
                    className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    Clear All Faults
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                {FAULT_ITEMS.map((item) => {
                  const active = faults[item.key];
                  return (
                    <button
                      key={item.key}
                      onClick={() => onToggleFault(item.key)}
                      className={`flex flex-col justify-between rounded-lg border p-2 text-left transition ${
                        active
                          ? "border-red-400 bg-red-500/20 text-red-100 ring-1 ring-red-400/50"
                          : "border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-bold leading-tight">{item.title}</span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-extrabold ${
                            active ? "bg-red-600 text-white" : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {active ? "INJECTED" : "OFF"}
                        </span>
                      </div>
                      <div className="mt-1 text-[9px] leading-tight text-slate-400">
                        {item.subtitle}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Power, Hardware Profile, Seeder & < 2.5 PSI */}
          {tab === "power" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Hardware Build Profile</span>
                  <span className="font-mono text-emerald-300">
                    ₹{HARDWARE_PROFILES[hardwareProfile].costInr.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(Object.keys(HARDWARE_PROFILES) as HardwareProfileId[]).map((pid) => {
                    const prof = HARDWARE_PROFILES[pid];
                    return (
                      <button
                        key={pid}
                        onClick={() => onChangeHardwareProfile(pid)}
                        className={`rounded border px-1.5 py-1 text-left transition ${
                          hardwareProfile === pid
                            ? "border-cyan-400 bg-cyan-500/20 text-cyan-100"
                            : "border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-600"
                        }`}
                        title={prof.summary}
                      >
                        <div className="truncate text-[9px] font-bold">{prof.name}</div>
                        <div className="font-mono text-[8px] opacity-80">
                          {prof.batteryWh}Wh • {prof.basePsi} PSI
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] font-bold text-emerald-400">
                  <span>
                    {telemetry.batteryVolts.toFixed(2)}V • {telemetry.currentDrawA.toFixed(1)}A (
                    {telemetry.powerWatts.toFixed(1)}W)
                  </span>
                  <span className="text-cyan-300">
                    {telemetry.remainingRuntimeHrs.toFixed(1)}h ({telemetry.batterySocPct.toFixed(0)}%)
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Per-Wheel Footprint (&lt; 2.5 PSI)</span>
                  <span className="font-mono text-emerald-300">
                    Peak: {Math.max(...telemetry.wheelPsi).toFixed(2)} PSI
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {["FL", "FR", "RL", "RR"].map((lbl, idx) => {
                    const psi = telemetry.wheelPsi[idx];
                    const ok = psi < 2.5;
                    return (
                      <div key={lbl} className="rounded bg-slate-950 p-1.5 text-center">
                        <div className="text-[9px] text-slate-400">{lbl}</div>
                        <div
                          className={`font-mono text-xs font-bold ${
                            ok ? "text-emerald-300" : "text-red-400"
                          }`}
                        >
                          {psi.toFixed(2)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Seeder &amp; StallGuard Status
                  </span>
                  <button
                    onClick={onRefillHopper}
                    className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-slate-700"
                  >
                    <RefreshCw className="h-3 w-3" /> Refill
                  </button>
                </div>
                <div className="mt-1.5 grid grid-cols-4 gap-1.5 text-center font-mono text-[10px]">
                  <div className="rounded bg-slate-950 p-1">
                    <div className="text-[9px] text-slate-500">Accuracy</div>
                    <div className="font-bold text-emerald-400">
                      {telemetry.plantingAccuracyPct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded bg-slate-950 p-1">
                    <div className="text-[9px] text-slate-500">Spacing</div>
                    <div className="font-bold text-cyan-300">
                      {(telemetry.meanSeedSpacingM * 100).toFixed(0)}cm
                    </div>
                  </div>
                  <div className="rounded bg-slate-950 p-1">
                    <div className="text-[9px] text-slate-500">Last Status</div>
                    <div
                      className={`truncate font-bold ${
                        telemetry.lastDropStatus === "JAM_RETRY"
                          ? "text-amber-300"
                          : "text-emerald-300"
                      }`}
                    >
                      {telemetry.lastDropStatus}
                    </div>
                  </div>
                  <div className="rounded bg-slate-950 p-1">
                    <div className="text-[9px] text-slate-500">Hopper</div>
                    <div className="font-bold text-white">{hopperFillPct}%</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 5. Live Twin, Reach & Demos */}
          {tab === "twin_demos" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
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

              <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Overlays &amp; Guided AgRoverSim Benchmarks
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
                    Gallery ({scanGalleryCount})
                  </button>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  <button
                    onClick={() => onRunDemoPreset("nominal")}
                    className="rounded bg-emerald-600/80 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
                  >
                    Stack C Nominal
                  </button>
                  <button
                    onClick={() => onRunDemoPreset("stress")}
                    className="rounded bg-amber-600/80 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-amber-500"
                  >
                    Monsoon + Faults
                  </button>
                  <button
                    onClick={() => onRunDemoPreset("drift_a")}
                    className="rounded bg-orange-600/80 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-orange-500"
                  >
                    Stack A Drift
                  </button>
                  <button
                    onClick={() => onRunDemoPreset("canopy")}
                    className="rounded bg-cyan-600/80 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-cyan-500"
                  >
                    Canopy Scan
                  </button>
                </div>
              </div>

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
