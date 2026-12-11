import React, { useEffect, useMemo } from "react";
import { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { Grid, Line } from "@react-three/drei";
import { FARM_CROPS, FARM_ROW_ZS } from "../data/farmPlot";
import {
  CropPlant,
  GraphicsQuality,
  MoistureSpot,
  PlantedSeed,
  TireTrackStamp,
  Waypoint,
} from "../types/agrover";
import { createSoilPbrMaps, sampleFarmElevation } from "../utils/soilTextures";
import { InstancedCrops } from "./InstancedCrops";
import { InstancedGroundClutter, TireTracksLayer } from "./InstancedGroundClutter";

interface EnvironmentSceneProps {
  farmMode: boolean;
  cadMode: boolean;
  quality: GraphicsQuality;
  waypoints: Waypoint[];
  showHeadlandPreview: boolean;
  showHeatmap: boolean;
  plannerEditMode: boolean;
  plantedSeeds: PlantedSeed[];
  moistureSpots: MoistureSpot[];
  tireTracks: TireTrackStamp[];
  ukfTrail: [number, number, number][];
  actualTrail: [number, number, number][];
  activeWaypointIdx: number;
  onAddWaypoint: (x: number, z: number) => void;
  onClickWaypoint: (id: string) => void;
}

function moistureColor(pct: number): string {
  if (pct < 20) return "#ef4444"; // Dry stress
  if (pct < 28) return "#f59e0b"; // Moderate low
  if (pct < 38) return "#22c55e"; // Optimal moisture
  return "#06b6d4"; // Saturated
}

export const EnvironmentScene: React.FC<EnvironmentSceneProps> = ({
  farmMode,
  cadMode,
  quality,
  waypoints,
  showHeadlandPreview,
  showHeatmap,
  plannerEditMode,
  plantedSeeds,
  moistureSpots,
  tireTracks,
  ukfTrail,
  actualTrail,
  activeWaypointIdx,
  onAddWaypoint,
  onClickWaypoint,
}) => {
  // Build straight segments + smooth curved headland U-turns when previewing
  const plannedPathPts = useMemo(() => {
    if (waypoints.length < 2) return [];
    const pts: [number, number, number][] = [];
    for (let i = 0; i < waypoints.length; i++) {
      const curr = waypoints[i];
      if (i > 0 && showHeadlandPreview) {
        const prev = waypoints[i - 1];
        const isHeadland = Math.abs(curr.z - prev.z) > 0.3 && Math.abs(curr.x - prev.x) < 0.4;
        if (isHeadland) {
          const midZ = (prev.z + curr.z) / 2;
          const bulgeDir = curr.x >= 0 ? 1 : -1;
          const r = Math.abs(curr.z - prev.z) / 2;
          for (let s = 1; s < 10; s++) {
            const ang = (s / 10) * Math.PI;
            const px = curr.x + bulgeDir * Math.sin(ang) * Math.min(0.45, r * 0.7);
            const pz = prev.z + ((curr.z - prev.z) * (1 - Math.cos(ang))) / 2;
            pts.push([px, 0.045, pz]);
          }
          void midZ;
        }
      }
      pts.push([curr.x, 0.045, curr.z]);
    }
    return pts;
  }, [waypoints, showHeadlandPreview]);

  const benchPlants = useMemo<CropPlant[]>(
    () => [
      {
        id: "bench_healthy",
        x: 0.45,
        z: -0.14,
        rowIdx: 0,
        kind: "healthy",
        moisturePct: 38.4,
        tempC: 24.1,
        scale: 1.0,
      },
      {
        id: "bench_weed",
        x: 0.56,
        z: 0.16,
        rowIdx: 0,
        kind: "weed",
        moisturePct: 27.2,
        tempC: 25.6,
        scale: 0.95,
      },
    ],
    []
  );

  const sculptedTerrainGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(24, 24, 150, 150);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, sampleFarmElevation(x, z));
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  const soilMaps = useMemo(
    () => createSoilPbrMaps(quality === "ultra" ? 1024 : 512),
    [quality]
  );

  const normalScaleVec = useMemo(() => new THREE.Vector2(1.2, 1.2), []);

  useEffect(() => {
    return () => {
      sculptedTerrainGeo.dispose();
    };
  }, [sculptedTerrainGeo]);

  useEffect(() => {
    return () => {
      soilMaps.map.dispose();
      soilMaps.normalMap.dispose();
      soilMaps.bumpMap.dispose();
      soilMaps.roughnessMap.dispose();
    };
  }, [soilMaps]);

  const handleTerrainClick = (e: ThreeEvent<MouseEvent>) => {
    if (!farmMode || !plannerEditMode) return;
    e.stopPropagation();
    const p = e.point;
    if (Math.abs(p.x) <= 3.2 && Math.abs(p.z) <= 2.2) {
      onAddWaypoint(Number(p.x.toFixed(2)), Number(p.z.toFixed(2)));
    }
  };

  return (
    <group>
      {farmMode ? (
        <>
          <mesh
            geometry={sculptedTerrainGeo}
            receiveShadow
            onClick={handleTerrainClick}
            onPointerOver={() => {
              if (plannerEditMode) document.body.style.cursor = "crosshair";
            }}
            onPointerOut={() => {
              document.body.style.cursor = "auto";
            }}
          >
            <meshStandardMaterial
              map={soilMaps.map}
              normalMap={soilMaps.normalMap}
              normalScale={normalScaleVec}
              bumpMap={soilMaps.bumpMap}
              bumpScale={0.028}
              roughnessMap={soilMaps.roughnessMap}
              roughness={0.94}
              metalness={0.02}
            />
          </mesh>

          <TireTracksLayer tracks={tireTracks} />
          <InstancedGroundClutter quality={quality} rowZs={FARM_ROW_ZS} />

          {/* Soil Moisture Heatmap Overlay (from field crop zones + live probed spots) */}
          {showHeatmap && (
            <group>
              {FARM_CROPS.map((c) => {
                const y = sampleFarmElevation(c.x, c.z) + 0.008;
                return (
                  <mesh
                    key={`hm_${c.id}`}
                    position={[c.x, y, c.z]}
                    rotation={[-Math.PI / 2, 0, 0]}
                  >
                    <circleGeometry args={[0.22, 18]} />
                    <meshBasicMaterial
                      color={moistureColor(c.moisturePct)}
                      transparent
                      opacity={0.34}
                      depthWrite={false}
                    />
                  </mesh>
                );
              })}
              {moistureSpots.map((spot) => (
                <mesh
                  key={`hm_probe_${spot.id}`}
                  position={[spot.x, sampleFarmElevation(spot.x, spot.z) + 0.01, spot.z]}
                  rotation={[-Math.PI / 2, 0, 0]}
                >
                  <ringGeometry args={[0.14, 0.24, 24]} />
                  <meshBasicMaterial
                    color={moistureColor(spot.moisturePct)}
                    transparent
                    opacity={0.7}
                    depthWrite={false}
                  />
                </mesh>
              ))}
            </group>
          )}

          {/* Dynamic dark low-roughness moist soil patches at probed spots */}
          {moistureSpots.map((spot) => {
            const y = sampleFarmElevation(spot.x, spot.z) + 0.004;
            return (
              <mesh
                key={spot.id}
                position={[spot.x, y, spot.z]}
                rotation={[-Math.PI / 2, 0, 0]}
                receiveShadow
              >
                <circleGeometry args={[0.14, 24]} />
                <meshStandardMaterial
                  color="#1b120b"
                  roughness={0.42}
                  metalness={0.06}
                  transparent
                  opacity={0.78}
                  depthWrite={false}
                />
              </mesh>
            );
          })}

          {plantedSeeds.map((s) => (
            <group key={s.id}>
              <mesh
                position={[s.x, sampleFarmElevation(s.x, s.z) + 0.003, s.z]}
                rotation={[-Math.PI / 2, 0, 0]}
                receiveShadow
              >
                <circleGeometry args={[0.045, 14]} />
                <meshStandardMaterial
                  color="#1e130b"
                  roughness={0.48}
                  transparent
                  opacity={0.65}
                  depthWrite={false}
                />
              </mesh>
              <mesh
                position={[s.x, sampleFarmElevation(s.x, s.z) + 0.011, s.z]}
                castShadow
              >
                <sphereGeometry args={[0.011, 10, 10]} />
                <meshStandardMaterial
                  color="#f59e0b"
                  emissive="#b45309"
                  emissiveIntensity={0.2}
                />
              </mesh>
            </group>
          ))}

          <InstancedCrops farmMode={true} benchPlants={benchPlants} />

          {plannedPathPts.length >= 2 && (
            <Line
              points={plannedPathPts}
              color="#38bdf8"
              lineWidth={1.8}
              dashed
              dashScale={10}
              dashSize={0.18}
              gapSize={0.1}
            />
          )}

          {waypoints.map((wp, idx) => {
            const isCurrent = idx === activeWaypointIdx;
            const color = wp.inspect
              ? isCurrent
                ? "#facc15"
                : "#10b981"
              : "#38bdf8";
            return (
              <group
                key={wp.id}
                position={[wp.x, 0.025, wp.z]}
                onClick={(e) => {
                  if (!plannerEditMode) return;
                  e.stopPropagation();
                  onClickWaypoint(wp.id);
                }}
              >
                <mesh>
                  <cylinderGeometry args={[0.038, 0.048, 0.024, 16]} />
                  <meshStandardMaterial
                    color={color}
                    emissive={color}
                    emissiveIntensity={isCurrent ? 0.8 : 0.3}
                  />
                </mesh>
                {wp.inspect && (
                  <mesh position={[0, 0.12, 0]}>
                    <octahedronGeometry args={[0.025, 0]} />
                    <meshStandardMaterial
                      color={color}
                      emissive={color}
                      emissiveIntensity={0.6}
                    />
                  </mesh>
                )}
              </group>
            );
          })}

          {ukfTrail.length >= 2 && (
            <Line points={ukfTrail} color="#22d3ee" lineWidth={2.5} />
          )}
          {actualTrail.length >= 2 && (
            <Line points={actualTrail} color="#4ade80" lineWidth={2.0} />
          )}
        </>
      ) : (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]} receiveShadow>
            <planeGeometry args={[16, 16]} />
            <meshStandardMaterial
              color={cadMode ? "#071324" : "#0f172a"}
              roughness={0.95}
              metalness={0.05}
            />
          </mesh>

          {cadMode && (
            <Grid
              args={[6, 6]}
              cellSize={0.05}
              cellThickness={0.5}
              cellColor="#164e63"
              sectionSize={0.25}
              sectionThickness={1.2}
              sectionColor="#0284c7"
              fadeDistance={6}
              position={[0, 0.001, 0]}
            />
          )}

          {!cadMode && (
            <>
              <Grid
                args={[10, 10]}
                cellSize={0.25}
                cellThickness={0.6}
                cellColor="#1e293b"
                sectionSize={1.0}
                sectionThickness={1.1}
                sectionColor="#334155"
                fadeDistance={8}
                position={[0, 0.001, 0]}
              />
              <mesh position={[0.45, 0.01, 0.0]} receiveShadow>
                <boxGeometry args={[0.46, 0.02, 0.54]} />
                <meshStandardMaterial
                  map={soilMaps.map}
                  bumpMap={soilMaps.bumpMap}
                  bumpScale={0.02}
                  roughness={0.9}
                />
              </mesh>
              <InstancedCrops farmMode={false} benchPlants={benchPlants} />
              {plantedSeeds.map((s) => (
                <mesh key={s.id} position={[s.x, s.y, s.z]} castShadow>
                  <sphereGeometry args={[0.011, 10, 10]} />
                  <meshStandardMaterial
                    color="#f59e0b"
                    emissive="#b45309"
                    emissiveIntensity={0.2}
                  />
                </mesh>
              ))}
            </>
          )}
        </>
      )}
    </group>
  );
};
