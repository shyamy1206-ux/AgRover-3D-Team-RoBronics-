import React from "react";
import {
  AlertTriangle,
  Cpu,
  Navigation,
  Satellite,
  ShieldCheck,
} from "lucide-react";
import { NavStackMode, RoverTelemetry } from "../types/agrover";

interface StackSelectorHudProps {
  navStack: NavStackMode;
  telemetry: RoverTelemetry;
  onChangeNavStack: (mode: NavStackMode) => void;
}

const STACK_META: Array<{
  id: NavStackMode;
  short: string;
  desc: string;
  activeCls: string;
}> = [
  {
    id: "STACK_A",
    short: "Stack A",
    desc: "ESP32 Dead-Reckoning",
    activeCls: "border-orange-400 bg-orange-500/25 text-orange-100 shadow-sm",
  },
  {
    id: "STACK_B",
    short: "Stack B",
    desc: "ES-EKF + Pure Pursuit",
    activeCls: "border-amber-400 bg-amber-500/25 text-amber-100 shadow-sm",
  },
  {
    id: "STACK_C",
    short: "Stack C",
    desc: "UKF + LTV-MPC",
    activeCls: "border-emerald-400 bg-emerald-500/25 text-emerald-100 shadow-sm",
  },
];

export const StackSelectorHud: React.FC<StackSelectorHudProps> = ({
  navStack,
  telemetry,
  onChangeNavStack,
}) => {
  const cteOk = telemetry.crossTrackErrorM < 0.08;

  return (
    <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/88 px-2.5 py-1.5 shadow-2xl backdrop-blur-md">
      <div className="flex items-center gap-1 pr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
        <Cpu className="h-3.5 w-3.5 text-cyan-400" />
        <span className="hidden md:inline">Autonomy Brain:</span>
      </div>

      <div className="flex items-center gap-1">
        {STACK_META.map((item) => {
          const active = navStack === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onChangeNavStack(item.id)}
              className={`rounded-lg border px-2 py-1 text-left transition ${
                active
                  ? item.activeCls
                  : "border-slate-800 bg-slate-900/80 text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
              title={`Hot-swap to ${item.short}: ${item.desc}`}
            >
              <div className="text-[11px] font-extrabold leading-none">{item.short}</div>
              <div className="mt-0.5 hidden text-[9px] opacity-85 sm:block">{item.desc}</div>
            </button>
          );
        })}
      </div>

      {/* Live Brain Status & Anomaly Badges */}
      <div className="flex flex-wrap items-center gap-1.5 border-l border-slate-800 pl-2 font-mono text-[10px]">
        <span
          className={`rounded px-1.5 py-0.5 font-bold ${
            cteOk
              ? "bg-emerald-500/20 text-emerald-300"
              : "bg-red-500/25 text-red-300"
          }`}
        >
          CTE {telemetry.crossTrackErrorM.toFixed(3)}m
        </span>
        <span className="rounded bg-slate-900 px-1.5 py-0.5 text-slate-300">
          Drift {telemetry.headingDriftDeg >= 0 ? "+" : ""}
          {telemetry.headingDriftDeg.toFixed(1)}°
        </span>

        {!telemetry.gnssFixValid && (
          <span className="flex items-center gap-1 rounded bg-amber-500/25 px-1.5 py-0.5 font-bold text-amber-200">
            <Satellite className="h-3 w-3" />
            GNSS LOST
          </span>
        )}
        {telemetry.magRejected && (
          <span className="flex items-center gap-1 rounded bg-cyan-500/25 px-1.5 py-0.5 font-bold text-cyan-200">
            <ShieldCheck className="h-3 w-3" />
            EMI REJECTED
          </span>
        )}
        {telemetry.obstacleAvoidanceActive && (
          <span className="flex items-center gap-1 rounded bg-emerald-500/25 px-1.5 py-0.5 font-bold text-emerald-200">
            <Navigation className="h-3 w-3" />
            MPC BYPASS
          </span>
        )}
        {telemetry.obstacleHaltActive && (
          <span className="flex animate-pulse items-center gap-1 rounded bg-red-600/35 px-1.5 py-0.5 font-bold text-red-200 ring-1 ring-red-400">
            <AlertTriangle className="h-3 w-3" />
            JSN-SR04T HALT
          </span>
        )}
        {telemetry.hopperJamAlert && (
          <span className="flex animate-pulse items-center gap-1 rounded bg-amber-600/35 px-1.5 py-0.5 font-bold text-amber-200 ring-1 ring-amber-400">
            <AlertTriangle className="h-3 w-3" />
            STALLGUARD RETRY
          </span>
        )}
      </div>
    </div>
  );
};
