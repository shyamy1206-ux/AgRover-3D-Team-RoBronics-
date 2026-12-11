import { CropPlant, Waypoint } from "../types/agrover";

export const FARM_ROW_ZS = [-1.05, 0.0, 1.05];

/**
 * Deterministic agricultural plot with 3 parallel raised soil beds,
 * healthy row crops, occasional weed clusters, and dry-soil patches.
 */
export const FARM_CROPS: CropPlant[] = (() => {
  const items: CropPlant[] = [];
  const xs = [-2.2, -1.65, -1.1, -0.55, 0.0, 0.55, 1.1, 1.65, 2.2];
  let idx = 0;

  for (let r = 0; r < FARM_ROW_ZS.length; r++) {
    const rowZ = FARM_ROW_ZS[r];
    for (let c = 0; c < xs.length; c++) {
      const x = xs[c];
      // Deterministic mix: mostly healthy, occasional weed or dry-soil stress
      const code = (r * 7 + c * 3) % 11;
      let kind: CropPlant["kind"] = "healthy";
      let moisturePct = 36 + ((r * 3 + c * 5) % 9);
      let tempC = 23.4 + ((r + c) % 4) * 0.6;
      let scale = 0.95 + ((c % 3) * 0.12);

      if (code === 4 || code === 9) {
        kind = "weed";
        moisturePct = 29 + (c % 5);
        tempC = 25.1 + (r % 3) * 0.5;
        scale = 0.85;
      } else if (code === 7) {
        kind = "dry";
        moisturePct = 14 + (c % 4);
        tempC = 29.8 + (r % 2) * 0.8;
        scale = 0.72;
      }

      // Offset crops slightly to the +Z side of each furrow center so the rover
      // straddles/follows the bed cleanly while the arm reaches the canopy/soil.
      items.push({
        id: `crop_${idx++}`,
        x,
        z: rowZ + (c % 2 === 0 ? 0.24 : -0.24),
        rowIdx: r,
        kind,
        moisturePct,
        tempC,
        scale,
      });
    }
  }
  return items;
})();

/**
 * Serpentine crop-row inspection waypoints for autonomous Stack C (UKF + MPPI) loop.
 */
export function buildRowPlanWaypoints(rowSpacingM: number): Waypoint[] {
  const s = Math.max(0.75, Math.min(1.4, rowSpacingM));
  return [
    { id: "wp_0", name: "Row 1 Entry", x: -2.2, z: 0.0, yaw: 0.0, inspect: false },
    { id: "wp_1", name: "R1 Probe A", x: -0.55, z: 0.0, yaw: 0.0, inspect: true },
    { id: "wp_2", name: "R1 Probe B", x: 1.65, z: 0.0, yaw: 0.0, inspect: true },
    { id: "wp_3", name: "Row 1 End", x: 2.35, z: 0.0, yaw: 0.0, inspect: false },
    { id: "wp_4", name: "Headland Turn 1", x: 2.35, z: s, yaw: Math.PI, inspect: false },
    { id: "wp_5", name: "R2 Probe A", x: 1.1, z: s, yaw: Math.PI, inspect: true },
    { id: "wp_6", name: "R2 Probe B", x: -1.1, z: s, yaw: Math.PI, inspect: true },
    { id: "wp_7", name: "Row 2 End", x: -2.35, z: s, yaw: Math.PI, inspect: false },
    { id: "wp_8", name: "Headland Turn 2", x: -2.35, z: -s, yaw: 0.0, inspect: false },
    { id: "wp_9", name: "R3 Probe A", x: -0.55, z: -s, yaw: 0.0, inspect: true },
    { id: "wp_10", name: "R3 Probe B", x: 1.65, z: -s, yaw: 0.0, inspect: true },
    { id: "wp_11", name: "Mission Home", x: 2.2, z: -s, yaw: 0.0, inspect: false },
  ];
}

export const FARM_WAYPOINTS: Waypoint[] = buildRowPlanWaypoints(1.05);
