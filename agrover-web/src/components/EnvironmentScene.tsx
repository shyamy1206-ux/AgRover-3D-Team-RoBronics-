import React, { useEffect, useMemo } from "react";
import { ThreeEvent } from "@react-three/fiber";
import { Grid, Line, useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three";
import { buildFarmCrops, getFarmRowZs, getRowObstacle } from "../data/farmPlot";
import {
  CropPlant,
  EnvironmentConfig,
  FaultInjectionState,
  GraphicsQuality,
  MoistureSpot,
  PlantedSeed,
  TireTrackStamp,
  Waypoint,
} from "../types/agrover";
import { sampleFarmElevation, TerrainSampleParams } from "../utils/soilTextures";
import { extractGltfAsset } from "../utils/gltfFoliage";
import { FarmPerimeter } from "./FarmPerimeter";
import { InstancedCrops } from "./InstancedCrops";
import { InstancedGroundClutter, TireTracksLayer } from "./InstancedGroundClutter";

interface EnvironmentSceneProps {
  farmMode: boolean;
  cadMode: boolean;
  quality: GraphicsQuality;
  env: EnvironmentConfig;
  faults: FaultInjectionState;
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
  if (pct < 20) return "#ef4444";
  if (pct < 28) return "#f59e0b";
  if (pct < 38) return "#22c55e";
  return "#06b6d4";
}

export const EnvironmentScene: React.FC<EnvironmentSceneProps> = ({
  farmMode,
  cadMode,
  quality,
  env,
  faults,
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
  const rowZs = useMemo(
    () => getFarmRowZs(env.rowCount, env.rowSpacingM),
    [env.rowCount, env.rowSpacingM]
  );

  const terrainParams = useMemo<TerrainSampleParams>(
    () => ({
      rowZs,
      sideSlopeDeg: env.sideSlopeDeg,
      furrowRoughness: env.furrowRoughness,
    }),
    [rowZs, env.sideSlopeDeg, env.furrowRoughness]
  );

  const farmCrops = useMemo(
    () => buildFarmCrops(env.rowCount, env.rowSpacingM, env.soilMoisturePct - 14),
    [env.rowCount, env.rowSpacingM, env.soilMoisturePct]
  );

  const rowObstacle = useMemo(
    () => getRowObstacle(env.rowCount, env.rowSpacingM),
    [env.rowCount, env.rowSpacingM]
  );

  // Real 2K Poly Haven CC0 Scanned Soil PBR Maps + Secondary Anti-Tiling Detail Map
  const soilTextures = useTexture({
    map: "./textures/soil/soil_diff_2k.jpg",
    normalMap: "./textures/soil/soil_nor_gl_2k.jpg",
    roughnessMap: "./textures/soil/soil_rough_2k.jpg",
    displacementMap: "./textures/soil/soil_disp_2k.jpg",
    detailMap: "./textures/soil/soil_detail_diff_2k.jpg",
  });

  useMemo(() => {
    const primary = [
      soilTextures.map,
      soilTextures.normalMap,
      soilTextures.roughnessMap,
      soilTextures.displacementMap,
    ];
    for (const tex of primary) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(9, 9);
      tex.anisotropy = 8;
    }
    soilTextures.map.colorSpace = THREE.SRGBColorSpace;

    soilTextures.detailMap.wrapS = THREE.RepeatWrapping;
    soilTextures.detailMap.wrapT = THREE.RepeatWrapping;
    soilTextures.detailMap.anisotropy = 8;
    soilTextures.detailMap.colorSpace = THREE.SRGBColorSpace;
  }, [soilTextures]);

  // Photoscanned rock model for obstacle intrusion
  const rockGltf = useGLTF("./models/environment/field_rock.glb");
  const obstacleRockAsset = useMemo(
    () => extractGltfAsset(rockGltf.scene, "stone_01", { alphaCutout: false }),
    [rockGltf.scene]
  );

  const wetness01 = Math.max(0, Math.min(1, (env.soilMoisturePct - 18) / 47));
  const soilRoughness = 1.0 - wetness01 * 0.62;
  const soilMetalness = 0.02 + wetness01 * 0.1;
  const soilTint = useMemo(() => {
    const dry = new THREE.Color("#9e734e");
    const mud = new THREE.Color("#3b2617");
    return "#" + dry.lerp(mud, wetness01 * 0.85).getHexString();
  }, [wetness01]);

  // World-space anti-tiling secondary soil detail blend on MeshStandardMaterial (chains cleanly with CSM)
  const terrainMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      color: soilTint,
      map: soilTextures.map,
      normalMap: soilTextures.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: soilTextures.roughnessMap,
      roughness: soilRoughness,
      metalness: soilMetalness,
      displacementMap: soilTextures.displacementMap,
      displacementScale: 0.015,
      displacementBias: -0.0075,
    });

    mat.customProgramCacheKey = () => "agrover-soil-multiscale-v1";
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSoilDetailMap = { value: soilTextures.detailMap };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
           varying vec2 vSoilDetailUv;
           varying vec2 vSoilMacroUv;`
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
           vSoilDetailUv = transformed.xz * 0.41 + vec2(0.17, 0.43);
           vSoilMacroUv = transformed.xz * 0.11;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
           uniform sampler2D uSoilDetailMap;
           varying vec2 vSoilDetailUv;
           varying vec2 vSoilMacroUv;`
        )
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
           vec4 soilDet = texture2D(uSoilDetailMap, vSoilDetailUv);
           float detailMask = clamp(0.18 + 0.45 * (0.5 + 0.5 * sin(vSoilMacroUv.x * 4.3 + cos(vSoilMacroUv.y * 3.7))), 0.08, 0.68);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.82 + 0.36 * soilDet.rgb), detailMask);`
        );
    };
    mat.needsUpdate = true;
    return mat;
  }, [soilTextures]);

  useEffect(() => {
    terrainMaterial.color.set(soilTint);
    terrainMaterial.roughness = soilRoughness;
    terrainMaterial.metalness = soilMetalness;
  }, [terrainMaterial, soilTint, soilRoughness, soilMetalness]);

  useEffect(() => {
    return () => {
      terrainMaterial.dispose();
    };
  }, [terrainMaterial]);

  const plannedPathPts = useMemo(() => {
    if (waypoints.length < 2) return [];
    const pts: [number, number, number][] = [];
    for (let i = 0; i < waypoints.length; i++) {
      const curr = waypoints[i];
      if (i > 0 && (showHeadlandPreview || env.autoHeadlandUturn)) {
        const prev = waypoints[i - 1];
        const isHeadland = Math.abs(curr.z - prev.z) > 0.3 && Math.abs(curr.x - prev.x) < 0.4;
        if (isHeadland) {
          const bulgeDir = curr.x >= 0 ? 1 : -1;
          const r = Math.abs(curr.z - prev.z) / 2;
          for (let s = 1; s < 12; s++) {
            const ang = (s / 12) * Math.PI;
            const px = curr.x + bulgeDir * Math.sin(ang) * Math.min(0.45, r * 0.7);
            const pz = prev.z + ((curr.z - prev.z) * (1 - Math.cos(ang))) / 2;
            const py = sampleFarmElevation(px, pz, terrainParams) + 0.045;
            pts.push([px, py, pz]);
          }
        }
      }
      pts.push([curr.x, sampleFarmElevation(curr.x, curr.z, terrainParams) + 0.045, curr.z]);
    }
    return pts;
  }, [waypoints, showHeadlandPreview, env.autoHeadlandUturn, terrainParams]);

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

  // Sculpted 160x160 terrain geometry (fast vertex budget + 2K normal/displacement relief)
  const sculptedTerrainGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(24, 24, 160, 160);
    geo.rotateX(-Math.PI / 2);
    return geo;
  }, []);

  useEffect(() => {
    const pos = sculptedTerrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, sampleFarmElevation(x, z, terrainParams));
    }
    pos.needsUpdate = true;
    sculptedTerrainGeo.computeVertexNormals();
  }, [sculptedTerrainGeo, terrainParams]);

  useEffect(() => {
    return () => {
      sculptedTerrainGeo.dispose();
    };
  }, [sculptedTerrainGeo]);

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
            material={terrainMaterial}
            receiveShadow
            onClick={handleTerrainClick}
            onPointerOver={() => {
              if (plannerEditMode) document.body.style.cursor = "crosshair";
            }}
            onPointerOut={() => {
              document.body.style.cursor = "auto";
            }}
          />

          <TireTracksLayer tracks={tireTracks} terrainParams={terrainParams} />
          <InstancedGroundClutter
            quality={quality}
            rowZs={rowZs}
            terrainParams={terrainParams}
          />
          <FarmPerimeter quality={quality} terrainParams={terrainParams} />

          {/* Soil Moisture Heatmap Overlay */}
          {showHeatmap && (
            <group>
              {farmCrops.map((c) => {
                const y = sampleFarmElevation(c.x, c.z, terrainParams) + 0.008;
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
                      opacity={0.3}
                      depthWrite={false}
                    />
                  </mesh>
                );
              })}
              {moistureSpots.map((spot) => (
                <mesh
                  key={`hm_probe_${spot.id}`}
                  position={[
                    spot.x,
                    sampleFarmElevation(spot.x, spot.z, terrainParams) + 0.01,
                    spot.z,
                  ]}
                  rotation={[-Math.PI / 2, 0, 0]}
                >
                  <ringGeometry args={[0.14, 0.24, 24]} />
                  <meshBasicMaterial
                    color={moistureColor(spot.moisturePct)}
                    transparent
                    opacity={0.68}
                    depthWrite={false}
                  />
                </mesh>
              ))}
            </group>
          )}

          {/* Dynamic dark specular moist-soil spots at RS485 probe readings */}
          {moistureSpots.map((spot) => {
            const y = sampleFarmElevation(spot.x, spot.z, terrainParams) + 0.004;
            return (
              <mesh
                key={spot.id}
                position={[spot.x, y, spot.z]}
                rotation={[-Math.PI / 2, 0, 0]}
                receiveShadow
              >
                <circleGeometry args={[0.15, 24]} />
                <meshStandardMaterial
                  color="#181009"
                  roughness={0.28}
                  metalness={0.12}
                  transparent
                  opacity={0.82}
                  depthWrite={false}
                />
              </mesh>
            );
          })}

          {plantedSeeds.map((s) => (
            <group key={s.id}>
              <mesh
                position={[s.x, sampleFarmElevation(s.x, s.z, terrainParams) + 0.003, s.z]}
                rotation={[-Math.PI / 2, 0, 0]}
                receiveShadow
              >
                <circleGeometry args={[0.04, 14]} />
                <meshStandardMaterial
                  color="#1e130b"
                  roughness={0.44}
                  transparent
                  opacity={0.68}
                  depthWrite={false}
                />
              </mesh>
              <mesh
                position={[s.x, sampleFarmElevation(s.x, s.z, terrainParams) + 0.009, s.z]}
                scale={[1.25, 0.72, 0.85]}
                castShadow
              >
                <sphereGeometry args={[0.009, 10, 10]} />
                <meshStandardMaterial color="#d49b38" roughness={0.68} metalness={0.05} />
              </mesh>
            </group>
          ))}

          {/* Ultrasonic Obstacle Intrusion Fault: Photoscanned Field Rock + Corrugated Irrigation Pipe */}
          {faults.obstacleIntrusion && (
            <group
              position={[
                rowObstacle.x,
                sampleFarmElevation(rowObstacle.x, rowObstacle.z, terrainParams),
                rowObstacle.z,
              ]}
            >
              <mesh
                geometry={obstacleRockAsset.geometry}
                material={obstacleRockAsset.material}
                position={[-0.03, 0.015, -0.02]}
                scale={[2.0, 2.2, 2.0]}
                rotation={[0, 0.8, 0]}
                castShadow
                receiveShadow
              />
              <mesh
                position={[0.05, 0.04, 0.02]}
                rotation={[Math.PI / 2, 0, 0.35]}
                castShadow
                receiveShadow
              >
                <cylinderGeometry args={[0.038, 0.038, 0.34, 16]} />
                <meshStandardMaterial color="#ea580c" roughness={0.48} metalness={0.08} />
              </mesh>
              <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.17, 0.21, 28]} />
                <meshBasicMaterial color="#ef4444" transparent opacity={0.82} />
              </mesh>
            </group>
          )}

          <InstancedCrops
            farmMode={true}
            farmCrops={farmCrops}
            benchPlants={benchPlants}
            terrainParams={terrainParams}
          />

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
                position={[wp.x, sampleFarmElevation(wp.x, wp.z, terrainParams) + 0.018, wp.z]}
                onClick={(e) => {
                  if (!plannerEditMode) return;
                  e.stopPropagation();
                  onClickWaypoint(wp.id);
                }}
              >
                <mesh rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[0.045, 0.068, 20]} />
                  <meshBasicMaterial
                    color={color}
                    transparent
                    opacity={isCurrent ? 0.95 : 0.6}
                  />
                </mesh>
                {wp.inspect && (
                  <mesh position={[0, 0.09, 0]}>
                    <cylinderGeometry args={[0.0025, 0.0025, 0.18, 6]} />
                    <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} />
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
                  map={soilTextures.map}
                  normalMap={soilTextures.normalMap}
                  roughnessMap={soilTextures.roughnessMap}
                  roughness={0.9}
                />
              </mesh>
              <InstancedCrops
                farmMode={false}
                farmCrops={farmCrops}
                benchPlants={benchPlants}
              />
              {plantedSeeds.map((s) => (
                <mesh
                  key={s.id}
                  position={[s.x, s.y, s.z]}
                  scale={[1.2, 0.75, 0.85]}
                  castShadow
                >
                  <sphereGeometry args={[0.009, 10, 10]} />
                  <meshStandardMaterial color="#d49b38" roughness={0.65} />
                </mesh>
              ))}
            </>
          )}
        </>
      )}
    </group>
  );
};
