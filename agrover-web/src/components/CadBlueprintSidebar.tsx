import React, { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Ruler,
  Tag,
  Layers,
  Cable,
  Wrench,
} from "lucide-react";
import { ASSEMBLY_STEPS } from "../data/bomCatalog";
import { CadDisplayMode, WiringOverlayState } from "../types/agrover";
import {
  PRINTABLE_STL_MANIFEST,
  downloadPrintableStlBundle,
  downloadSingleStl,
  exportCompleteBomCsv,
} from "../utils/exportFabrication";

interface CadBlueprintSidebarProps {
  assemblyStep: number;
  onAssemblyStepChange: (step: number) => void;
  explodePct: number;
  onExplodePctChange: (pct: number) => void;
  cadDisplayMode: CadDisplayMode;
  onCadDisplayModeChange: (mode: CadDisplayMode) => void;
  showDimensions: boolean;
  onToggleDimensions: () => void;
  showPinLabels: boolean;
  onTogglePinLabels: () => void;
  wiring: WiringOverlayState;
  onToggleWiring: (key: keyof WiringOverlayState) => void;
}

export const CadBlueprintSidebar: React.FC<CadBlueprintSidebarProps> = ({
  assemblyStep,
  onAssemblyStepChange,
  explodePct,
  onExplodePctChange,
  cadDisplayMode,
  onCadDisplayModeChange,
  showDimensions,
  onToggleDimensions,
  showPinLabels,
  onTogglePinLabels,
  wiring,
  onToggleWiring,
}) => {
  const [exportingZip, setExportingZip] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const stepInfo = ASSEMBLY_STEPS[assemblyStep - 1] ?? ASSEMBLY_STEPS[6];

  const handleDownloadBundle = async () => {
    setExportingZip(true);
    setExportNotice(null);
    try {
      const count = await downloadPrintableStlBundle();
      setExportNotice(`Exported ${count} .STL files via STLExporter (.zip)`);
    } catch (err) {
      setExportNotice(`Export error: ${String(err)}`);
    } finally {
      setExportingZip(false);
    }
  };

  return (
    <aside className="flex h-full w-96 shrink-0 flex-col gap-3 overflow-y-auto border-l border-slate-800 bg-slate-900/95 p-3.5 text-slate-100">
      {/* CAD Display Mode & Dimension Callouts */}
      <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
            CAD Viewport &amp; Labels
          </h2>
          <div className="flex items-center gap-1">
            <button
              onClick={onTogglePinLabels}
              className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold transition ${
                showPinLabels
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                  : "border-slate-700 bg-slate-800 text-slate-400"
              }`}
            >
              <Tag className="h-3 w-3" />
              Pins
            </button>
            <button
              onClick={onToggleDimensions}
              className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold transition ${
                showDimensions
                  ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                  : "border-slate-700 bg-slate-800 text-slate-400"
              }`}
            >
              <Ruler className="h-3 w-3" />
              mm
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: "solid", label: "Solid CAD" },
              { id: "wireframe", label: "Wireframe" },
              { id: "xray", label: "X-Ray" },
            ] as { id: CadDisplayMode; label: string }[]
          ).map((m) => (
            <button
              key={m.id}
              onClick={() => onCadDisplayModeChange(m.id)}
              className={`rounded-lg border py-1.5 text-xs font-semibold transition ${
                cadDisplayMode === m.id
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                  : "border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </section>

      {/* Interactive Assembly Step Slider (1..7) & Exploded View (0..100%) */}
      <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-200">
            <Wrench className="h-3.5 w-3.5 text-emerald-400" />
            Physical Build Order
          </h2>
          <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-xs font-bold text-emerald-300">
            Step {assemblyStep} / 7
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            disabled={assemblyStep <= 1}
            onClick={() => onAssemblyStepChange(Math.max(1, assemblyStep - 1))}
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 hover:bg-slate-700 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <input
            type="range"
            min={1}
            max={7}
            step={1}
            value={assemblyStep}
            onChange={(e) => onAssemblyStepChange(Number(e.target.value))}
            className="h-2 flex-1 cursor-pointer accent-emerald-500"
          />
          <button
            disabled={assemblyStep >= 7}
            onClick={() => onAssemblyStepChange(Math.min(7, assemblyStep + 1))}
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 hover:bg-slate-700 disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2.5 rounded-lg border border-slate-800 bg-slate-900 p-2.5">
          <div className="text-xs font-bold text-white">{stepInfo.title}</div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{stepInfo.summary}</p>
          <div className="mt-1.5 rounded bg-slate-950 px-2 py-1 text-[10px] text-amber-300">
            <strong>Fasteners:</strong> {stepInfo.fasteners}
          </div>
        </div>

        {/* Continuous Exploded View Slider */}
        <div className="mt-3">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-slate-300">
              <Layers className="h-3.5 w-3.5 text-cyan-400" />
              Exploded View
            </span>
            <span className="font-mono font-bold text-cyan-300">{explodePct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={explodePct}
            onChange={(e) => onExplodePctChange(Number(e.target.value))}
            className="mt-1 h-1.5 w-full cursor-pointer accent-cyan-400"
          />
        </div>
      </section>

      {/* Step 7: Color-Coded Wiring Harness Overlay */}
      <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-200">
            <Cable className="h-3.5 w-3.5 text-amber-400" />
            Wiring Harness Bus Overlay
          </h2>
          {assemblyStep < 7 && (
            <button
              onClick={() => onAssemblyStepChange(7)}
              className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/30"
            >
              Jump to Step 7
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          {[
            {
              key: "power12v" as const,
              label: "12V Power Bus",
              dot: "bg-red-500",
            },
            {
              key: "rails5v6v" as const,
              label: "5V/6V Servo Rails",
              dot: "bg-orange-500",
            },
            {
              key: "sensorBus" as const,
              label: "I2C/SPI/UART Bus",
              dot: "bg-blue-500",
            },
            {
              key: "rs485" as const,
              label: "RS485 Modbus",
              dot: "bg-emerald-500",
            },
          ].map((bus) => {
            const on = wiring[bus.key];
            return (
              <button
                key={bus.key}
                onClick={() => onToggleWiring(bus.key)}
                className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 font-semibold transition ${
                  on
                    ? "border-slate-600 bg-slate-800 text-white"
                    : "border-slate-800 bg-slate-950 text-slate-500"
                }`}
              >
                <span className={`h-2.5 w-2.5 rounded-full ${bus.dot} ${on ? "" : "opacity-30"}`} />
                {bus.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Downloadable Fabrication Files (STLExporter Bundle + Complete BOM CSV) */}
      <section className="rounded-xl border border-emerald-500/30 bg-slate-950/80 p-3">
        <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
          Fabrication &amp; Slicer Exports
        </h2>

        <div className="space-y-2">
          <button
            disabled={exportingZip}
            onClick={handleDownloadBundle}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow hover:bg-emerald-500 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {exportingZip ? "Exporting STL Bundle..." : "Download 3D-Printable STL Bundle"}
          </button>

          <button
            onClick={exportCompleteBomCsv}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-3 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Complete Build BOM (CSV)
          </button>
        </div>

        {exportNotice && (
          <div className="mt-2 rounded bg-emerald-500/15 px-2 py-1 text-[10px] font-semibold text-emerald-300">
            {exportNotice}
          </div>
        )}

        <div className="mt-2.5 max-h-32 space-y-1 overflow-y-auto pr-1">
          {PRINTABLE_STL_MANIFEST.map((item) => (
            <button
              key={item.file}
              onClick={() => void downloadSingleStl(item.file)}
              className="flex w-full items-center justify-between rounded border border-slate-800 bg-slate-900/80 px-2 py-1 text-left text-[10px] text-slate-300 hover:border-slate-700 hover:text-white"
            >
              <span>{item.label}</span>
              <span className="font-mono text-cyan-400">.STL ↓</span>
            </button>
          ))}
        </div>
      </section>
    </aside>
  );
};
