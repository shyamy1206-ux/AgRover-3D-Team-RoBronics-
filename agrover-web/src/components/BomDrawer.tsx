import React from "react";
import { X, IndianRupee } from "lucide-react";
import { BOM_LIST, BOM_TOTAL_INR } from "../data/bomCatalog";
import { ComponentId } from "../types/agrover";

interface BomDrawerProps {
  open: boolean;
  selectedId: ComponentId | null;
  onSelect: (id: ComponentId) => void;
  onClose: () => void;
}

export const BomDrawer: React.FC<BomDrawerProps> = ({
  open,
  selectedId,
  onSelect,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-start bg-black/55 backdrop-blur-xs">
      <div className="flex h-full w-[440px] max-w-full flex-col border-r border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-white">
              Project Agrover — Complete Hardware BOM
            </h2>
            <p className="text-xs text-emerald-400">
              Team RoBronics (eYIC 2026–27) • Total: ₹{BOM_TOTAL_INR.toLocaleString("en-IN")}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {BOM_LIST.map((item) => {
            const active = selectedId === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelect(item.id);
                  onClose();
                }}
                className={`w-full rounded-xl border p-2.5 text-left transition ${
                  active
                    ? "border-cyan-400 bg-cyan-500/15"
                    : "border-slate-800 bg-slate-950/70 hover:border-slate-700 hover:bg-slate-800/70"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
                    {item.category}
                  </span>
                  <span className="inline-flex items-center font-mono text-xs font-bold text-emerald-400">
                    <IndianRupee className="h-3 w-3" />
                    {item.costInr.toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="mt-0.5 text-xs font-bold text-white">
                  {item.qty} {item.name}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">{item.specs}</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
