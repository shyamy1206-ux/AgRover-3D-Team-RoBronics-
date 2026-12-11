import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { FARM_CROPS } from "../data/farmPlot";
import { DetectedBox, ScanSnapshot, ScanZone } from "../types/agrover";

export interface CaptureRequest {
  zone: ScanZone;
  heightMm: number;
}

interface CameraPiPFeedProps {
  piCamRef: React.RefObject<THREE.PerspectiveCamera>;
  showPip: boolean;
  farmMode: boolean;
  composerActiveRef: React.MutableRefObject<boolean>;
  pipWidthCss: number;
  pipHeightCss: number;
  pipMarginCss: number;
  captureReqRef: React.MutableRefObject<CaptureRequest | null>;
  onDetectionsUpdate: (boxes: DetectedBox[]) => void;
  onSnapshotCaptured: (snap: ScanSnapshot) => void;
}

const BENCH_TARGETS = [
  { id: "bench_healthy", x: 0.45, z: -0.14, kind: "healthy" as const },
  { id: "bench_weed", x: 0.56, z: 0.16, kind: "weed" as const },
];

const SNAP_W = 240;
const SNAP_H = 144;

function captureRenderTargetToDataUrl(
  gl: THREE.WebGLRenderer,
  target: THREE.WebGLRenderTarget,
  canvasEl: HTMLCanvasElement,
  pixelBuf: Uint8Array
): string {
  gl.readRenderTargetPixels(target, 0, 0, SNAP_W, SNAP_H, pixelBuf);
  const ctx = canvasEl.getContext("2d");
  if (!ctx) return "";
  const imgData = ctx.createImageData(SNAP_W, SNAP_H);
  // Flip vertically from WebGL bottom-left origin to 2D canvas top-left origin
  for (let y = 0; y < SNAP_H; y++) {
    const srcRow = (SNAP_H - 1 - y) * SNAP_W * 4;
    const dstRow = y * SNAP_W * 4;
    imgData.data.set(pixelBuf.subarray(srcRow, srcRow + SNAP_W * 4), dstRow);
  }
  ctx.putImageData(imgData, 0, 0);
  return canvasEl.toDataURL("image/png");
}

export const CameraPiPFeed: React.FC<CameraPiPFeedProps> = ({
  piCamRef,
  showPip,
  farmMode,
  composerActiveRef,
  pipWidthCss,
  pipHeightCss,
  pipMarginCss,
  captureReqRef,
  onDetectionsUpdate,
  onSnapshotCaptured,
}) => {
  const lastDetectTs = useRef(0);
  const projVec = useRef(new THREE.Vector3());
  const prevViewport = useRef(new THREE.Vector4());
  const prevScissor = useRef(new THREE.Vector4());

  const snapResources = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(SNAP_W, SNAP_H, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
    });
    const canvas = document.createElement("canvas");
    canvas.width = SNAP_W;
    canvas.height = SNAP_H;
    const buf = new Uint8Array(SNAP_W * SNAP_H * 4);
    return { target, canvas, buf };
  }, []);

  useEffect(() => {
    return () => {
      snapResources.target.dispose();
    };
  }, [snapResources]);

  // Priority 2 runs AFTER EffectComposer (priority 1) when EffectComposer is active
  useFrame((state) => {
    const { gl, scene, camera, size } = state;

    gl.getViewport(prevViewport.current);
    gl.getScissor(prevScissor.current);
    const prevScissorTest = gl.getScissorTest();
    const prevAutoClear = gl.autoClear;
    const prevTarget = gl.getRenderTarget();

    try {
      // Render main viewport directly whenever EffectComposer is not mounted/active
      if (!composerActiveRef.current) {
        gl.setRenderTarget(null);
        gl.setScissorTest(false);
        gl.setViewport(0, 0, size.width, size.height);
        gl.autoClear = true;
        gl.clear(true, true, true);
        gl.render(scene, camera);
      }

      const piCam = piCamRef.current;
      if (!piCam) return;

      piCam.updateMatrixWorld();

      // Optional snapshot capture for Base Stem / Mid Leaves / Top Canopy
      const capReq = captureReqRef.current;
      if (capReq) {
        captureReqRef.current = null;
        const prevAspect = piCam.aspect;
        piCam.aspect = SNAP_W / SNAP_H;
        piCam.updateProjectionMatrix();

        gl.setRenderTarget(snapResources.target);
        gl.setScissorTest(false);
        gl.setViewport(0, 0, SNAP_W, SNAP_H);
        gl.clear(true, true, true);
        gl.render(scene, piCam);
        const dataUrl = captureRenderTargetToDataUrl(
          gl,
          snapResources.target,
          snapResources.canvas,
          snapResources.buf
        );
        gl.setRenderTarget(null);
        piCam.aspect = prevAspect;
        piCam.updateProjectionMatrix();

        // Determine zone health diagnosis from nearest target in front of camera
        const camPos = new THREE.Vector3();
        piCam.getWorldPosition(camPos);
        const targets = farmMode ? FARM_CROPS : BENCH_TARGETS;
        let nearest = targets[0];
        let minDist = Infinity;
        for (const t of targets) {
          const d = Math.hypot(t.x - camPos.x, t.z - camPos.z);
          if (d < minDist) {
            minDist = d;
            nearest = t;
          }
        }

        let label = "Base Stem";
        let diagnosis = "Stem Collar Healthy";
        let status: ScanSnapshot["status"] = "ok";

        if (capReq.zone === "BASE_STEM") {
          label = "Base Stem";
          if (nearest.kind === "dry") {
            diagnosis = "Root Zone Dry Stress";
            status = "warn";
          } else if (nearest.kind === "weed") {
            diagnosis = "Stem Crowding (Weed)";
            status = "warn";
          } else {
            diagnosis = "Stem Base Healthy";
            status = "ok";
          }
        } else if (capReq.zone === "MID_LEAVES") {
          label = "Mid Leaves";
          if (nearest.kind !== "healthy") {
            diagnosis = "Leaf Spots Detected";
            status = "warn";
          } else {
            diagnosis = "Mid Foliage Clean";
            status = "ok";
          }
        } else {
          label = "Top Canopy";
          if (nearest.kind === "weed") {
            diagnosis = "Apical Pest / Weed Alert";
            status = "alert";
          } else if (nearest.kind === "dry") {
            diagnosis = "Canopy Wilt Stress";
            status = "warn";
          } else {
            diagnosis = "Top Canopy Healthy";
            status = "ok";
          }
        }

        onSnapshotCaptured({
          zone: capReq.zone,
          label,
          heightMm: capReq.heightMm,
          dataUrl,
          diagnosis,
          status,
        });
      }

      // Pass 2: Picture-in-Picture viewport overlay
      if (!showPip) return;

      const w = Math.min(pipWidthCss, Math.max(160, Math.floor(size.width * 0.35)));
      const h = Math.min(pipHeightCss, Math.max(100, Math.floor(size.height * 0.32)));
      const x = Math.max(0, size.width - w - pipMarginCss);
      const y = pipMarginCss;

      piCam.aspect = w / h;
      piCam.updateProjectionMatrix();

      gl.setRenderTarget(null);
      gl.setScissorTest(true);
      gl.setViewport(x, y, w, h);
      gl.setScissor(x, y, w, h);
      gl.clearDepth();
      gl.render(scene, piCam);

      // Project height-zone bounding boxes (Base Stem, Mid Leaves, Top Canopy)
      const now = performance.now();
      if (now - lastDetectTs.current > 80) {
        lastDetectTs.current = now;
        const targets = farmMode ? FARM_CROPS : BENCH_TARGETS;
        const camPos = new THREE.Vector3();
        piCam.getWorldPosition(camPos);

        const zoneSpecs: { zone: ScanZone; yWorld: number; tag: string }[] = [
          { zone: "BASE_STEM", yWorld: 0.065, tag: "STEM" },
          { zone: "MID_LEAVES", yWorld: 0.19, tag: "MID LEAF" },
          { zone: "TOP_CANOPY", yWorld: 0.315, tag: "CANOPY" },
        ];

        const boxes: DetectedBox[] = [];
        for (const t of targets) {
          const horizDist = Math.hypot(t.x - camPos.x, t.z - camPos.z);
          if (horizDist > 1.6) continue;

          for (const zs of zoneSpecs) {
            const worldPos = projVec.current.set(t.x, zs.yWorld, t.z);
            const dist = camPos.distanceTo(worldPos);
            if (dist < 0.04 || dist > 1.7) continue;

            worldPos.project(piCam);
            if (worldPos.z < -1 || worldPos.z > 1) continue;

            const xPct = (worldPos.x * 0.5 + 0.5) * 100;
            const yPct = (-worldPos.y * 0.5 + 0.5) * 100;
            if (xPct < 6 || xPct > 94 || yPct < 10 || yPct > 92) continue;

            let label = `${zs.tag}: OK`;
            if (zs.zone === "BASE_STEM" && t.kind === "dry") label = "STEM: DRY SOIL";
            if (zs.zone === "MID_LEAVES" && t.kind !== "healthy") label = "LEAF SPOT RISK";
            if (zs.zone === "TOP_CANOPY" && t.kind === "weed") label = "PEST / WEED ALERT";

            const boxScale = Math.max(13, Math.min(30, 13 / dist));
            boxes.push({
              id: `${t.id}_${zs.zone}`,
              label,
              kind: t.kind,
              zone: zs.zone,
              xPct,
              yPct,
              wPct: boxScale,
              hPct: boxScale * 0.9,
              distanceM: dist,
            });
          }
        }
        boxes.sort((a, b) => a.distanceM - b.distanceM);
        onDetectionsUpdate(boxes.slice(0, 4));
      }
    } finally {
      // Restore full main viewport & scissor state so EffectComposer renders the full canvas on next frame
      gl.setRenderTarget(prevTarget);
      gl.setScissor(prevScissor.current);
      gl.setScissorTest(false);
      gl.setViewport(0, 0, size.width, size.height);
      gl.autoClear = prevAutoClear;
      if (prevScissorTest) gl.setScissorTest(false);
    }
  }, 2);

  return null;
};
