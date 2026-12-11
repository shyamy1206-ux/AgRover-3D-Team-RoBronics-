import React, { useMemo, useState } from "react";
import { Crosshair, IndianRupee, Search, X } from "lucide-react";
import { BOM_LIST, BOM_TOTAL_INR } from "../data/bomCatalog";
import { BomComponentInfo, ComponentId } from "../types/agrover";

interface BomDrawerProps {
  open: boolean;
  selectedId: ComponentId | null;
  onSelectAndFocus: (id: ComponentId) => void;
  onClose: () => void;
}

export const BomDrawer: React.FC<BomDrawerProps> = ({
  open,
  selectedId,
  onSelectAndFocus,
  onClose,
}) => {
  const [query, setQuery] = useState("");

  const groupedRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? BOM_LIST.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            item.subsystem.toLowerCase().includes(q) ||
            item.specs.toLowerCase().includes(q) ||
            item.wiringSpec.toLowerCase().includes(q)
        )
      : BOM_LIST;

    const map = new Map<
      number,
      { subsystem: string; subsystemTotalInr: number; items: BomComponentInfo[] }
    >();
    for (const item of filtered) {
      const existing = map.get(item.rowNumber);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.rowNumber, {
          subsystem: item.subsystem,
          subsystemTotalInr: item.subsystemTotalInr,
          items: [item],
        });
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-start bg-black/55 backdrop-blur-xs">
      <div className="flex h-full w-[520px] max-w-full flex-col border-r border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-white">
              Complete BOM Inspector (All 15 Subsystems / {BOM_LIST.length} Parts)
            </h2>
            <p className="text-xs text-emerald-400">
              Team RoBronics (eYIC 2026–27) • Verified Total Budget: ₹
              {BOM_TOTAL_INR.toLocaleString("en-IN")} Exact
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="border-b border-slate-800 bg-slate-950/60 px-3 py-2">
          <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search part, pinout, subsystem (e.g. MAX485, UBEC, OE-37, Cooler)..."
              className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {groupedRows.map(([rowNum, group]) => (
            <div
              key={rowNum}
              className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/60"
            >
              <div className="flex items-center justify-between border-b border-slate-800/80 bg-slate-900/90 px-3 py-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  {group.subsystem}
                </span>
                <span className="inline-flex items-center font-mono text-xs font-bold text-emerald-400">
                  Row Sum: <IndianRupee className="ml-0.5 h-3 w-3" />
                  {group.subsystemTotalInr.toLocaleString("en-IN")}
                </span>
              </div>

              <div className="divide-y divide-slate-800/60">
                {group.items.map((item) => {
                  const active = selectedId === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onSelectAndFocus(item.id);
                        onClose();
                      }}
                      className={`flex w-full items-start justify-between gap-2 p-2.5 text-left transition ${
                        active
                          ? "bg-cyan-500/20 ring-1 ring-inset ring-cyan-400"
                          : "hover:bg-slate-800/60"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-200">
                            {item.qty}
                          </span>
                          <span className="truncate text-xs font-bold text-white">
                            {item.name}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">{item.specs}</div>
                        <div className="mt-1 text-[10px] text-amber-300/90">
                          <strong>Mount:</strong> {item.mountingSpec}
                        </div>
                        <div className="text-[10px] text-cyan-300/90">
                          <strong>Pinout:</strong> {item.wiringSpec}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="inline-flex items-center font-mono text-xs font-bold text-emerald-300">
                          <IndianRupee className="h-3 w-3" />
                          {item.costInr.toLocaleString("en-IN")}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-0.5 text-[9px] font-bold text-cyan-200">
                          <Crosshair className="h-2.5 w-2.5" />
                          Focus
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
