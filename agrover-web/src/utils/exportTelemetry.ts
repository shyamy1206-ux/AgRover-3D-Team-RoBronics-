import { CteSample, FarmLogEntry, RoverTelemetry } from "../types/agrover";

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportTelemetryJson(
  telemetry: RoverTelemetry,
  farmLogs: FarmLogEntry[],
  cteHistory: CteSample[]
): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    project: "Project Agrover — Team RoBronics (eYIC 2026-27)",
    latestTelemetry: telemetry,
    waypointInspectionLogs: farmLogs,
    crossTrackErrorSeries: cteHistory,
  };
  triggerBlobDownload(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
    "agrover_simulation_telemetry.json"
  );
}

export function exportTelemetryCsv(
  farmLogs: FarmLogEntry[],
  cteHistory: CteSample[]
): void {
  const lines = [
    "Record_Type,Time_Or_Step,Stack_Or_Waypoint,X_m,Z_m,CTE_m,Moisture_pct,Temp_C,NGRDI,Diagnosis,Seeds_Planted",
  ];
  for (const log of farmLogs) {
    lines.push(
      [
        "INSPECTION",
        `"${log.timestamp}"`,
        `"${log.waypointName}"`,
        log.xM.toFixed(3),
        log.zM.toFixed(3),
        "",
        log.moisturePct.toFixed(2),
        log.tempC.toFixed(2),
        log.ngrdi.toFixed(3),
        `"${log.diagnosis}"`,
        log.seedsPlanted,
      ].join(",")
    );
  }
  for (const pt of cteHistory) {
    lines.push(
      ["CTE_SAMPLE", pt.tSec.toFixed(2), pt.stack, "", "", pt.cteM.toFixed(4), "", "", "", "", ""].join(",")
    );
  }
  triggerBlobDownload(
    new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" }),
    "agrover_simulation_telemetry.csv"
  );
}

export function downloadViewportSnapshot(): boolean {
  const canvas = document.querySelector("canvas");
  if (!canvas) return false;
  const dataUrl = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `agrover_viewport_${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return true;
}
