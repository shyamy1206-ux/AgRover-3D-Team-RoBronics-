import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { BOM_LIST } from "../data/bomCatalog";

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Minimal pure-TypeScript uncompressed ZIP (STORE) archive builder.
 */
function buildZipBlob(files: { name: string; data: Uint8Array }[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, file.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + size;
  }

  let centralSize = 0;
  for (const cp of centralParts) centralSize += cp.length;

  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localParts.map((u) => new Uint8Array(u)),
    ...centralParts.map((u) => new Uint8Array(u)),
    new Uint8Array(endRecord),
  ];
  return new Blob(blobParts, { type: "application/zip" });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Procedural 3D-printable Furrow Opener Shoe geometry in millimeters (for STLExporter).
 */
function buildFurrowOpenerGeometryMm(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-22, 0);
  shape.lineTo(22, 0);
  shape.lineTo(26, -32);
  shape.lineTo(8, -55);
  shape.lineTo(-14, -55);
  shape.lineTo(-22, -20);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 14,
    bevelEnabled: true,
    bevelThickness: 1.2,
    bevelSize: 1.0,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -7);
  return geo;
}

export const PRINTABLE_STL_MANIFEST = [
  { file: "agrover_seed_hopper.stl", label: "PETG Seed Hopper" },
  { file: "agrover_metering_wheel.stl", label: "8-Pocket Metering Wheel" },
  { file: "agrover_furrow_opener.stl", label: "Furrow Opener Shoe" },
  { file: "arm_base_mount.stl", label: "Arm Base Turntable" },
  { file: "arm_upper_link.stl", label: "130 mm Upper Arm Link" },
  { file: "arm_forearm_end_effector.stl", label: "120 mm Forearm + Sensor Head" },
  { file: "motor_mount_og555.stl", label: "OG555 2020 Motor Mount (x4)" },
  { file: "battery_tray_lifepo4.stl", label: "LiFePO4 Low-CG Battery Tray" },
  { file: "electronics_plate.stl", label: "Electronics Mounting Plate" },
];

/**
 * Export all 9 3D-printable meshes in millimeters using Three.js STLExporter
 * and bundle them into a ready-to-slice ZIP archive.
 */
export async function downloadPrintableStlBundle(): Promise<number> {
  const loader = new STLLoader();
  const exporter = new STLExporter();
  const entries: { name: string; data: Uint8Array }[] = [];

  for (const item of PRINTABLE_STL_MANIFEST) {
    let geo: THREE.BufferGeometry;
    if (item.file === "agrover_furrow_opener.stl") {
      geo = buildFurrowOpenerGeometryMm();
    } else {
      geo = await loader.loadAsync(`./meshes/${item.file}`);
    }
    const mesh = new THREE.Mesh(geo);
    const dv = exporter.parse(mesh, { binary: true }) as DataView;
    const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
    entries.push({ name: item.file, data: new Uint8Array(bytes) });
    geo.dispose();
  }

  const zipBlob = buildZipBlob(entries);
  triggerDownload(zipBlob, "agrover_3d_printable_stl_bundle.zip");
  return entries.length;
}

export async function downloadSingleStl(filename: string): Promise<void> {
  const exporter = new STLExporter();
  const loader = new STLLoader();
  const geo =
    filename === "agrover_furrow_opener.stl"
      ? buildFurrowOpenerGeometryMm()
      : await loader.loadAsync(`./meshes/${filename}`);
  const mesh = new THREE.Mesh(geo);
  const dv = exporter.parse(mesh, { binary: true }) as DataView;
  const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
  triggerDownload(new Blob([new Uint8Array(bytes)], { type: "model/stl" }), filename);
  geo.dispose();
}

export function exportCompleteBomCsv(): void {
  const headers = [
    "BOM_Row",
    "Subsystem",
    "Subsystem_Budget_INR",
    "Assembly_Step",
    "Component_Name",
    "Quantity",
    "Allocated_Cost_INR",
    "Specs",
    "Mechanical_Mounting_Spec",
    "Pinout_Wiring_Spec",
  ];
  const escapeCsv = (val: string | number) => {
    const s = String(val).replace(/"/g, '""');
    return `"${s}"`;
  };
  const rows = [...BOM_LIST]
    .sort((a, b) => a.rowNumber - b.rowNumber || a.assemblyStep - b.assemblyStep)
    .map((item) =>
      [
        item.rowNumber,
        item.subsystem,
        item.subsystemTotalInr,
        item.assemblyStep,
        item.name,
        item.qty,
        item.costInr,
        item.specs,
        item.mountingSpec,
        item.wiringSpec,
      ]
        .map(escapeCsv)
        .join(",")
    );

  const csvContent = [headers.join(","), ...rows].join("\r\n");
  triggerDownload(
    new Blob([csvContent], { type: "text/csv;charset=utf-8;" }),
    "agrover_complete_build_bom_eyic2026.csv"
  );
}
