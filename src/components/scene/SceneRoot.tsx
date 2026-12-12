import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { FirstPersonController } from '../player/FirstPersonController';
import { HighwayEnvironment } from './HighwayEnvironment';
import { PlayerPoseReporter } from './PlayerPoseReporter';
import { Patients } from './Patients';
import { Vehicles } from './Vehicles';

export function SceneRoot() {
  return (
    <>
      {/* Lightweight dawn sky/ground irradiance without HDR cubemap VRAM overhead */}
      <hemisphereLight args={['#4b6599', '#111827', 0.45]} />
      <ambientLight intensity={0.34} color="#3b4f7a" />
      <directionalLight
        position={[-14, 18, 10]}
        intensity={0.85}
        color="#7da2e0"
        castShadow={false}
      />

      {/* Stage, Vehicles & 5 Articulated Patients */}
      <HighwayEnvironment />
      <Vehicles />
      <Patients />

      {/* Tactical 1st-Person FPS Controller + Right-Click Toggle Inspection */}
      <FirstPersonController />
      <PlayerPoseReporter />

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
