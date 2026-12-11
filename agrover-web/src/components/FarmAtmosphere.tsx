import React, { Component, useEffect, useState } from "react";
import { Environment, Lightformer } from "@react-three/drei";
import {
  Bloom,
  BrightnessContrast,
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
  composerActiveRef: React.MutableRefObject<boolean>;
}

const SUN_POS: [number, number, number] = [11.5, 4.4, 7.2];
const SUN_DIR: [number, number, number] = [-11.5, -4.4, -7.2];

interface BoundaryProps {
  onError: () => void;
  children: React.ReactNode;
}
interface BoundaryState {
  hasError: boolean;
}

class PostProcessErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false };
  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

const ComposerLifecycleFlag: React.FC<{
  composerActiveRef: React.MutableRefObject<boolean>;
  children: React.ReactNode;
}> = ({ composerActiveRef, children }) => {
  useEffect(() => {
    composerActiveRef.current = true;
    return () => {
      composerActiveRef.current = false;
    };
  }, [composerActiveRef]);
  return <>{children}</>;
};

export const FarmAtmosphere: React.FC<FarmAtmosphereProps> = ({
  farmMode,
  quality,
  dofTarget,
  scanActive,
  composerActiveRef,
}) => {
  const [postFailed, setPostFailed] = useState(false);
  const isUltra = quality === "ultra";
  const isHigh = quality === "high" || isUltra;
  const shadowSize = isHigh ? 2048 : 1024;
  const useComposer = farmMode && !postFailed && (isUltra || quality === "high");

  useEffect(() => {
    if (!useComposer) {
      composerActiveRef.current = false;
    }
  }, [useComposer, composerActiveRef]);

  return (
    <>
      {farmMode ? (
        <>
          {/* Real 2K Poly Haven CC0 Outdoor Morning Field HDRI Sky + Balanced IBL */}
          <Environment
            files="./hdri/farm_morning.hdr"
            background
            backgroundBlurriness={0.015}
            environmentIntensity={0.52}
          />
          <fogExp2 attach="fog" args={["#d8cab5", 0.015]} />

          {/* Subtle cool sky shadow fill + deep earth bounce so sunlit highlights pop */}
          <hemisphereLight args={["#93c5fd", "#3d2817", 0.32]} />

          {isUltra ? (
            <CascadedSunRig
              sunDirection={SUN_DIR}
              shadowMapSize={1024}
              cascades={2}
              maxFar={12}
            />
          ) : (
            <directionalLight
              position={SUN_POS}
              intensity={2.85}
              color="#ffd9a0"
              castShadow
              shadow-mapSize={[shadowSize, shadowSize]}
              shadow-camera-left={-5.5}
              shadow-camera-right={5.5}
              shadow-camera-top={5.5}
              shadow-camera-bottom={-5.5}
              shadow-camera-near={0.5}
              shadow-camera-far={26}
              shadow-bias={-0.00035}
              shadow-normalBias={0.02}
            />
          )}

          {useComposer && (
            <PostProcessErrorBoundary onError={() => setPostFailed(true)}>
              <ComposerLifecycleFlag composerActiveRef={composerActiveRef}>
                {isUltra ? (
                  <EffectComposer multisampling={0} renderPriority={1}>
                    <N8AO
                      halfRes
                      quality="low"
                      aoRadius={0.28}
                      intensity={2.1}
                      distanceFalloff={0.85}
                    />
                    {scanActive ? (
                      <DepthOfField
                        target={dofTarget}
                        focalLength={0.03}
                        bokehScale={1.85}
                        height={360}
                      />
                    ) : (
                      <></>
                    )}
                    <Bloom
                      mipmapBlur
                      luminanceThreshold={1.08}
                      luminanceSmoothing={0.2}
                      intensity={0.2}
                    />
                    <BrightnessContrast brightness={-0.025} contrast={0.14} />
                    <Vignette eskil={false} offset={0.22} darkness={0.36} />
                    <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
                  </EffectComposer>
                ) : (
                  <EffectComposer multisampling={0} renderPriority={1}>
                    <Bloom
                      mipmapBlur
                      luminanceThreshold={1.05}
                      luminanceSmoothing={0.22}
                      intensity={0.18}
                    />
                    <BrightnessContrast brightness={-0.02} contrast={0.11} />
                    <Vignette eskil={false} offset={0.22} darkness={0.32} />
                    <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
                  </EffectComposer>
                )}
              </ComposerLifecycleFlag>
            </PostProcessErrorBoundary>
          )}
        </>
      ) : (
        <>
          <Environment resolution={128} frames={1}>
            <Lightformer
              form="circle"
              intensity={2.2}
              color="#e0f2fe"
              position={SUN_POS}
              scale={4}
              target={[0, 0, 0]}
            />
            <Lightformer
              form="rect"
              intensity={1.5}
              color="#7dd3fc"
              position={[0, 10, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              scale={[18, 18, 1]}
            />
            <Lightformer
              form="rect"
              intensity={0.85}
              color="#334155"
              position={[-10, 2.5, -8]}
              scale={[14, 5, 1]}
              target={[0, 0, 0]}
            />
          </Environment>
          <ambientLight intensity={0.65} />
          <directionalLight
            position={[3.5, 5.5, 3.0]}
            intensity={1.65}
            castShadow
            shadow-mapSize={[shadowSize, shadowSize]}
            shadow-bias={-0.0004}
            shadow-normalBias={0.02}
          />
          <pointLight position={[-2.5, 2.0, -2.5]} intensity={0.65} color="#38bdf8" />
        </>
      )}
    </>
  );
};
