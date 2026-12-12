import type { TriageTag } from '../../types/triage';

export const TAG_BG: Record<TriageTag, string> = {
  RED: 'bg-red-600/90 border-red-400 text-white',
  YELLOW: 'bg-yellow-500/90 border-yellow-300 text-slate-950',
  GREEN: 'bg-emerald-600/90 border-emerald-400 text-white',
  BLACK: 'bg-zinc-900 border-zinc-400 text-zinc-100',
};
