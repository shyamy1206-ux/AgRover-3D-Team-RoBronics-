import React from "react";
import { Environment, Lightformer, Sky } from "@react-three/drei";
import {
  Bloom,
  DepthOfField,
  EffectComposer,
  N8AO,
  ToneMapping,
  Vignette,
} from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { GraphicsQuality } from "../types/agrover";
import { CascadedSunRig } from "./CascadedSunRig";

interface FarmAtmosphereProps {
  farmMode: boolean;
  quality: GraphicsQuality;
  dofTarget: [number, number, number];
  scanActive: boolean;
}

const SUN_POS: [number, number, number] = [12, 3.8, 7.5];
const SUN_DIR: [number, number, number] = [-12, -3.8, -7.5];

export const FarmAtmosphere: React.FC<FarmAtmosphereProps> = ({
  farmMode,
  quality,
  dofTarget,
  scanActive,
}) => {
  const isUltra = quality === "ultra";
  const isHigh = quality === "high" || isUltra;
  const shadowSize = isHigh ? 2048 : 1024;

  return (
    <>
      {/* Offline HDR-style procedural IBL reflections for aluminum, stainless steel probe, lens & PETG */}
      <Environment resolution={isUltra ? 256 : 128} frames={1}>
        <Lightformer
          form="circle"
          intensity={farmMode ? 4.5 : 2.2}
          color={farmMode ? "#ffedd5" : "#e0f2fe"}
          position={SUN_POS}
          scale={4}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.6}
          color="#7dd3fc"
          position={[0, 10, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[18, 18, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.95}
          color={farmMode ? "#fde68a" : "#334155"}
          position={[-10, 2.5, -8]}
          scale={[14, 5, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={0.65}
          color={farmMode ? "#5c422c" : "#1e293b"}
          position={[0, -5, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[18, 18, 1]}
        />
      </Environment>

      {farmMode ? (
        <>
          <Sky
            sunPosition={SUN_POS}
            turbidity={5.4}
            rayleigh={1.75}
            mieCoefficient={0.006}
            mieDirectionalG={0.85}
          />
          <fogExp2 attach="fog" args={["#d7cbb8", 0.052]} />

          {/* Sky blue overhead + warm soil ground bounce */}
          <hemisphereLight args={["#bae6fd", "#6b4f35", 0.82]} />

          {isUltra ? (
            <CascadedSunRig
              sunDirection={SUN_DIR}
              shadowMapSize={2048}
              cascades={3}
              maxFar={16}
            />
          ) : (
            <directionalLight
              position={SUN_POS}
              intensity={2.25}
              color="#ffe8c2"
              castShadow
              shadow-mapSize={[shadowSize, shadowSize]}
              shadow-camera-left={-4.8}
              shadow-camera-right={4.8}
              shadow-camera-top={4.8}
              shadow-camera-bottom={-4.8}
              shadow-camera-near={0.5}
              shadow-camera-far={25}
              shadow-bias={-0.0004}
              shadow-normalBias={0.022}
            />
          )}

          {isUltra && (
            <EffectComposer multisampling={0} renderPriority={1}>
              <N8AO
                aoRadius={0.32}
                intensity={1.75}
                distanceFalloff={0.85}
                quality="medium"
              />
              <DepthOfField
                target={dofTarget}
                focalLength={scanActive ? 0.038 : 0.025}
                bokehScale={scanActive ? 2.6 : 1.5}
                height={480}
              />
              <Bloom
                mipmapBlur
                luminanceThreshold={0.94}
                luminanceSmoothing={0.25}
                intensity={0.3}
              />
              <Vignette eskil={false} offset={0.2} darkness={0.3} />
              <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
            </EffectComposer>
          )}

          {quality === "high" && (
            <EffectComposer multisampling={0} renderPriority={1}>
              <Bloom
                mipmapBlur
                luminanceThreshold={0.94}
                luminanceSmoothing={0.25}
                intensity={0.26}
              />
              <Vignette eskil={false} offset={0.22} darkness={0.32} />
              <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
            </EffectComposer>
          )}
        </>
      ) : (
        <>
          <ambientLight intensity={0.65} />
          <directionalLight
            position={[3.5, 5.5, 3.0]}
            intensity={1.65}
            castShadow
            shadow-mapSize={[shadowSize, shadowSize]}
            shadow-bias={-0.0004}
            shadow-normalBias={0.02}
          />
          <directionalLight position={[-2.5, 2.0, -2.5]} intensity={0.45} color="#93c5fd" />
        </>
      )}
    </>
  );
};
