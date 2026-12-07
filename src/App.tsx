import { Canvas } from '@react-three/fiber';
import { STANDING_EYE_HEIGHT } from './constants/world';
import { AarReportModal } from './components/hud/AarReportModal';
import { TacticalHud } from './components/hud/TacticalHud';
import { SceneRoot } from './components/scene/SceneRoot';

export function App() {
  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#070b14] select-none">
      <Canvas
        shadows
        dpr={[1, 1.5]}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        camera={{ position: [-0.8, STANDING_EYE_HEIGHT, -11.5], fov: 72 }}
      >
        <SceneRoot />
      </Canvas>

      <TacticalHud />
      <AarReportModal />
    </div>
  );
}

export default App;
