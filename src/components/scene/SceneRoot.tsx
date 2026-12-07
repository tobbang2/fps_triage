import { Suspense } from 'react';
import { Environment } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { FirstPersonController } from '../player/FirstPersonController';
import { HighwayEnvironment } from './HighwayEnvironment';
import { Patients } from './Patients';
import { Vehicles } from './Vehicles';

export function SceneRoot() {
  return (
    <>
      {/* Night / dawn ambient environment reflections */}
      <Suspense fallback={null}>
        <Environment preset="night" />
      </Suspense>

      {/* Low-intensity dawn twilight ambient & directional shadow light */}
      <ambientLight intensity={0.24} color="#3b4f7a" />
      <directionalLight
        position={[-14, 18, 10]}
        intensity={0.7}
        color="#7da2e0"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={1}
        shadow-camera-far={70}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-bias={-0.0005}
      />

      {/* Stage, Vehicles & 5 Articulated Patients */}
      <HighwayEnvironment />
      <Vehicles />
      <Patients />

      {/* Tactical 1st-Person FPS Controller + Right-Click Toggle Inspection */}
      <FirstPersonController />

      {/* Post-processing: Bloom for emergency lightbar & hazards + Vignette */}
      <EffectComposer multisampling={0}>
        <Bloom
          intensity={1.1}
          luminanceThreshold={1.0}
          luminanceSmoothing={0.25}
          mipmapBlur
        />
        <Vignette eskil={false} offset={0.18} darkness={0.65} />
      </EffectComposer>
    </>
  );
}
