import React, { Component, useEffect, useState } from "react";
import { Environment, Lightformer } from "@react-three/drei";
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
          {/* Real 2K Poly Haven CC0 Outdoor Morning Field HDRI Sky + IBL Reflections */}
          <Environment
            files="./hdri/farm_morning.hdr"
            background
            backgroundBlurriness={0.02}
            environmentIntensity={0.95}
          />
          <fogExp2 attach="fog" args={["#cfc7b8", 0.042]} />

          {/* Sky blue overhead + warm loam soil bounce fill */}
          <hemisphereLight args={["#bae6fd", "#6e4e32", 0.68]} />

          {isUltra ? (
            <CascadedSunRig
              sunDirection={SUN_DIR}
              shadowMapSize={2048}
              cascades={3}
              maxFar={14}
            />
          ) : (
            <directionalLight
              position={SUN_POS}
              intensity={2.15}
              color="#ffe9c8"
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
                      aoRadius={0.3}
                      intensity={1.65}
                      distanceFalloff={0.85}
                      quality="medium"
                    />
                    <DepthOfField
                      target={dofTarget}
                      focalLength={scanActive ? 0.038 : 0.024}
                      bokehScale={scanActive ? 2.5 : 1.35}
                      height={480}
                    />
                    <Bloom
                      mipmapBlur
                      luminanceThreshold={0.95}
                      luminanceSmoothing={0.25}
                      intensity={0.28}
                    />
                    <Vignette eskil={false} offset={0.2} darkness={0.28} />
                    <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
                  </EffectComposer>
                ) : (
                  <EffectComposer multisampling={0} renderPriority={1}>
                    <Bloom
                      mipmapBlur
                      luminanceThreshold={0.95}
                      luminanceSmoothing={0.25}
                      intensity={0.24}
                    />
                    <Vignette eskil={false} offset={0.22} darkness={0.3} />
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
