import React from "react";
import { X, Camera, Droplets, Thermometer } from "lucide-react";
import { PlantInspectionRecord } from "../types/agrover";

interface CropScanGalleryModalProps {
  open: boolean;
  records: PlantInspectionRecord[];
  onClose: () => void;
}

export const CropScanGalleryModal: React.FC<CropScanGalleryModalProps> = ({
  open,
  records,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
      <div className="flex max-h-[85vh] w-[780px] max-w-full flex-col overflow-hidden rounded-2xl border border-emerald-500/40 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-white">
              Crop Scan Gallery — Bottom-to-Top Pi Camera 3 Inspections ({records.length})
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {records.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No plant scans recorded yet. Run &quot;Scan Crop (Bottom → Top)&quot; or &quot;Start Farm Simulation&quot;.
            </div>
          ) : (
            records.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-slate-800 bg-slate-950/80 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-white">
                      {rec.waypointName}
                    </span>
                    <span className="ml-2 font-mono text-[10px] text-slate-400">
                      ({rec.x.toFixed(2)}m, {rec.z.toFixed(2)}m) • {rec.timestamp}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="inline-flex items-center gap-1 font-mono text-cyan-300">
                      <Droplets className="h-3.5 w-3.5" />
                      {rec.moisturePct.toFixed(1)}%
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-amber-300">
                      <Thermometer className="h-3.5 w-3.5" />
                      {rec.tempC.toFixed(1)}°C
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                        rec.overallDiagnosis.includes("Healthy")
                          ? "bg-emerald-500/20 text-emerald-300"
                          : rec.overallDiagnosis.includes("Weed")
                            ? "bg-red-500/20 text-red-300"
                            : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {rec.overallDiagnosis}
                    </span>
                  </div>
                </div>

                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {rec.snapshots.map((snap) => (
                    <div
                      key={snap.zone}
                      className="overflow-hidden rounded-lg border border-slate-800 bg-slate-900"
                    >
                      <img
                        src={snap.dataUrl}
                        alt={snap.label}
                        className="h-24 w-full object-cover"
                      />
                      <div className="p-1.5 text-[10px]">
                        <div className="font-bold text-white">
                          {snap.label} ({snap.heightMm} mm)
                        </div>
                        <div
                          className={
                            snap.status === "ok"
                              ? "text-emerald-300"
                              : snap.status === "warn"
                                ? "text-amber-300"
                                : "text-red-300"
                          }
                        >
                          {snap.diagnosis}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
