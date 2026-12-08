import { useCallback, useEffect, useRef } from 'react';
import { Canvas, RootState } from '@react-three/fiber';
import { AlertTriangle } from 'lucide-react';
import { STANDING_EYE_HEIGHT } from './constants/world';
import { AarReportModal } from './components/hud/AarReportModal';
import { TacticalHud } from './components/hud/TacticalHud';
import { SceneRoot } from './components/scene/SceneRoot';
import { useTriageStore } from './store/useTriageStore';

export function App() {
  const isWebglContextLost = useTriageStore((s) => s.isWebglContextLost);
  const setWebglContextLost = useTriageStore((s) => s.setWebglContextLost);
  const canvasCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      canvasCleanupRef.current?.();
      canvasCleanupRef.current = null;
    };
  }, []);

  const handleCanvasCreated = useCallback(
    ({ gl, invalidate }: RootState) => {
      canvasCleanupRef.current?.();

      const domElement = gl.domElement;

      const handleContextLost = (event: Event) => {
        event.preventDefault();
        setWebglContextLost(true);
      };

      const handleContextRestored = () => {
        setWebglContextLost(false);
        invalidate();
      };

      domElement.addEventListener('webglcontextlost', handleContextLost, false);
      domElement.addEventListener(
        'webglcontextrestored',
        handleContextRestored,
        false
      );

      canvasCleanupRef.current = () => {
        domElement.removeEventListener(
          'webglcontextlost',
          handleContextLost,
          false
        );
        domElement.removeEventListener(
          'webglcontextrestored',
          handleContextRestored,
          false
        );
      };
    },
    [setWebglContextLost]
  );

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#070b14] select-none">
      <Canvas
        shadows={false}
        dpr={1}
        gl={{ antialias: false, powerPreference: 'default', stencil: false }}
        camera={{ position: [-0.8, STANDING_EYE_HEIGHT, -11.5], fov: 72 }}
        onCreated={handleCanvasCreated}
      >
        <SceneRoot />
      </Canvas>

      {isWebglContextLost && (
        <div
          role="status"
          aria-live="assertive"
          data-testid="webgl-context-lost-banner"
          className="pointer-events-none fixed top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-5 py-2.5 rounded-lg bg-amber-950/95 border border-amber-400/80 text-amber-100 text-sm font-mono font-semibold shadow-[0_0_24px_rgba(245,158,11,0.45)] backdrop-blur-md"
        >
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 animate-pulse" />
          <span>그래픽 연결을 복구하는 중입니다...</span>
        </div>
      )}

      <TacticalHud />
      <AarReportModal />
    </div>
  );
}

export default App;
