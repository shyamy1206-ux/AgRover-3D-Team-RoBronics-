import React from "react";
import { ClipboardList, Navigation } from "lucide-react";
import { FarmLogEntry, NavStackMode, RoverTelemetry } from "../types/agrover";

interface FarmTelemetryLogProps {
  farmMode: boolean;
  navStack: NavStackMode;
  telemetry: RoverTelemetry;
  logs: FarmLogEntry[];
}

const STACK_TITLES: Record<NavStackMode, string> = {
  STACK_A: "Stack A (ESP32 Dead-Reckoning)",
  STACK_B: "Stack B (ES-EKF + Pure Pursuit)",
  STACK_C: "Stack C (UKF + LTV-MPC)",
};

export const FarmTelemetryLog: React.FC<FarmTelemetryLogProps> = ({
  farmMode,
  navStack,
  telemetry,
  logs,
}) => {
  if (!farmMode && logs.length === 0) return null;

  return (
    <div className="pointer-events-auto max-h-56 w-[500px] max-w-[calc(100vw-24rem)] overflow-hidden rounded-xl border border-emerald-500/35 bg-slate-950/90 shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
          <ClipboardList className="h-4 w-4" />
          {STACK_TITLES[navStack]} Farm Telemetry &amp; Crop Log
        </div>
        <div className="flex items-center gap-2 font-mono text-[10px] text-cyan-300">
          <Navigation className="h-3 w-3" />
          {telemetry.simPhase.replace(/_/g, " ")}
        </div>
      </div>

      <div className="max-h-40 overflow-y-auto px-2 py-1.5">
        {logs.length === 0 ? (
          <div className="py-3 text-center text-xs text-slate-400">
            Running {STACK_TITLES[navStack]}... waiting for first probe waypoint.
          </div>
        ) : (
          <table className="w-full text-left font-mono text-[11px]">
            <thead className="text-[10px] text-slate-400">
              <tr>
                <th className="py-1 pr-2">Waypoint</th>
                <th className="py-1 pr-2">Moisture</th>
                <th className="py-1 pr-2">Temp</th>
                <th className="py-1 pr-2">NGRDI</th>
                <th className="py-1">Diagnosis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {logs.map((entry) => (
                <tr key={entry.id}>
                  <td className="py-1 pr-2 text-slate-200">{entry.waypointName}</td>
                  <td className="py-1 pr-2 text-cyan-300">{entry.moisturePct.toFixed(1)}%</td>
                  <td className="py-1 pr-2 text-amber-300">{entry.tempC.toFixed(1)}°C</td>
                  <td className="py-1 pr-2 text-slate-300">{entry.ngrdi.toFixed(2)}</td>
                  <td
                    className={`py-1 font-semibold ${
                      entry.diagnosis.includes("Healthy")
                        ? "text-emerald-400"
                        : entry.diagnosis.includes("Weed")
                          ? "text-yellow-400"
                          : "text-red-400"
                    }`}
                  >
                    {entry.diagnosis}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
