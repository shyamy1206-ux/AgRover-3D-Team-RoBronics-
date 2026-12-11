import { CropPlant, RowObstacle, Waypoint } from "../types/agrover";

export function getFarmRowZs(rowCount: 2 | 3 = 3, rowSpacingM = 1.05): number[] {
  const s = Math.max(0.75, Math.min(1.4, rowSpacingM));
  if (rowCount === 2) {
    return [Number((-s * 0.5).toFixed(3)), Number((s * 0.5).toFixed(3))];
  }
  return [Number((-s).toFixed(3)), 0.0, Number(s.toFixed(3))];
}

export const FARM_ROW_ZS = getFarmRowZs(3, 1.05);

export function buildFarmCrops(
  rowCount: 2 | 3 = 3,
  rowSpacingM = 1.05,
  soilMoistureBasePct = 22
): CropPlant[] {
  const rowZs = getFarmRowZs(rowCount, rowSpacingM);
  const items: CropPlant[] = [];
  const xs = [-2.2, -1.65, -1.1, -0.55, 0.0, 0.55, 1.1, 1.65, 2.2];
  let idx = 0;

  for (let r = 0; r < rowZs.length; r++) {
    const rowZ = rowZs[r];
    for (let c = 0; c < xs.length; c++) {
      const x = xs[c];
      const code = (r * 7 + c * 3) % 11;
      let kind: CropPlant["kind"] = "healthy";
      let moisturePct = soilMoistureBasePct + 14 + ((r * 3 + c * 5) % 9);
      let tempC = 23.4 + ((r + c) % 4) * 0.6 - (soilMoistureBasePct - 22) * 0.05;
      let scale = 0.95 + (c % 3) * 0.12;

      if (code === 4 || code === 9) {
        kind = "weed";
        moisturePct = soilMoistureBasePct + 7 + (c % 5);
        tempC = 25.1 + (r % 3) * 0.5;
        scale = 0.85;
      } else if (code === 7) {
        kind = "dry";
        moisturePct = Math.max(10, soilMoistureBasePct - 8 + (c % 4));
        tempC = 29.8 + (r % 2) * 0.8;
        scale = 0.72;
      }

      items.push({
        id: `crop_${idx++}`,
        x,
        z: rowZ + (c % 2 === 0 ? 0.24 : -0.24),
        rowIdx: r,
        kind,
        moisturePct: Math.min(72, Math.max(8, moisturePct)),
        tempC,
        scale,
      });
    }
  }
  return items;
}

export const FARM_CROPS: CropPlant[] = buildFarmCrops(3, 1.05);

export function getRowObstacle(rowCount: 2 | 3, rowSpacingM: number): RowObstacle {
  const rowZs = getFarmRowZs(rowCount, rowSpacingM);
  const firstRowZ = rowCount === 3 ? 0.0 : rowZs[0];
  return { x: 0.55, z: firstRowZ, radiusM: 0.14 };
}

/**
 * Serpentine crop-row inspection waypoints across 2 or 3 rows with autonomous headland turns.
 */
export function buildRowPlanWaypoints(rowSpacingM: number, rowCount: 2 | 3 = 3): Waypoint[] {
  const rowZs = getFarmRowZs(rowCount, rowSpacingM);
  const orderedZs = rowCount === 3 ? [0.0, rowZs[2], rowZs[0]] : [rowZs[0], rowZs[1]];
  const wps: Waypoint[] = [];
  let wpIdx = 0;

  for (let r = 0; r < orderedZs.length; r++) {
    const z = orderedZs[r];
    const forward = r % 2 === 0;
    const startX = forward ? -2.2 : 2.35;
    const endX = forward ? 2.35 : -2.35;
    const yaw = forward ? 0.0 : Math.PI;
    const probeAx = forward ? -0.55 : 1.1;
    const probeBx = forward ? 1.65 : -1.1;

    wps.push({
      id: `wp_${wpIdx++}`,
      name: r === 0 ? "Row 1 Entry" : `Headland Turn ${r}`,
      x: startX,
      z,
      yaw,
      inspect: false,
    });
    wps.push({
      id: `wp_${wpIdx++}`,
      name: `R${r + 1} Probe A`,
      x: probeAx,
      z,
      yaw,
      inspect: true,
    });
    wps.push({
      id: `wp_${wpIdx++}`,
      name: `R${r + 1} Probe B`,
      x: probeBx,
      z,
      yaw,
      inspect: true,
    });
    wps.push({
      id: `wp_${wpIdx++}`,
      name: r === orderedZs.length - 1 ? "Mission Home" : `Row ${r + 1} End`,
      x: endX,
      z,
      yaw,
      inspect: false,
    });
  }
  return wps;
}

export const FARM_WAYPOINTS: Waypoint[] = buildRowPlanWaypoints(1.05, 3);
