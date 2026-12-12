import { useEffect, useRef } from 'react';
import { playerPose } from '../scene/playerPose';
import { useTriageStore } from '../../store/useTriageStore';
import { TAG_BG } from './tagStyles';

const FOV_SPAN = Math.PI * 0.9; // visible arc of the strip (~160 deg)

function wrap(a: number) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * Horizontal compass strip showing the bearing and distance of every patient (P1..P5).
 * Updated straight from the render loop (no React re-render per frame).
 */
export function CompassStrip() {
  const patients = useTriageStore((s) => s.patients);
  const refs = useRef<Record<string, HTMLDivElement | null>>({});
  const distRefs = useRef<Record<string, HTMLSpanElement | null>>({});

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      for (const m of playerPose.patients) {
        const el = refs.current[m.id];
        if (!el) continue;
        const dx = m.x - playerPose.x;
        const dz = m.z - playerPose.z;
        const bearing = Math.atan2(-dx, -dz); // same convention as yaw
        const rel = wrap(bearing - playerPose.yaw); // + = to the left
        const pos = 0.5 - rel / FOV_SPAN;
        const clamped = Math.max(0.02, Math.min(0.98, pos));
        el.style.left = `${clamped * 100}%`;
        el.style.opacity = pos < 0 || pos > 1 ? '0.55' : '1';
        const d = distRefs.current[m.id];
        if (d) d.textContent = `${Math.hypot(dx, dz).toFixed(0)}m`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      data-testid="compass-strip"
      className="absolute top-16 left-1/2 -translate-x-1/2 w-[min(520px,60vw)] h-9 rounded-md bg-slate-950/55 backdrop-blur-sm border border-slate-700/60 overflow-hidden"
    >
      <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/25" />
      {patients.map((p) => (
        <div
          key={p.id}
          ref={(el) => {
            refs.current[p.id] = el;
          }}
          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 flex flex-col items-center leading-none"
          style={{ left: '50%' }}
        >
          <span
            className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${
              p.state.assignedTag ? TAG_BG[p.state.assignedTag] : 'bg-slate-800/90 border-slate-500 text-slate-200'
            }`}
          >
            {p.code}
          </span>
          <span
            ref={(el) => {
              distRefs.current[p.id] = el;
            }}
            className="mt-0.5 text-[9px] font-mono tabular-nums text-slate-300/80"
          />
        </div>
      ))}
    </div>
  );
}
