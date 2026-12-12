import { CompassStrip } from './CompassStrip';
import {
  Activity,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Flashlight,
  Megaphone,
  Pause,
  Play,
  Radio,
  ShieldAlert,
} from 'lucide-react';
import { ZONE_ACTIONS } from '../../data/patients';
import { useTriageStore } from '../../store/useTriageStore';
import {
  HoveredBodyPartInfo,
  PatientData,
  PatientPose,
  TriageTag,
} from '../../types/triage';

const POSE_LABELS: Record<PatientPose, string> = {
  WALKING_LIMP: '보행 중 (절뚝임)',
  SUPINE: '앙와위 (누워 있음)',
  SEMI_SITTING: '반좌위 (운전석 기대어 앉음)',
  SITTING: '좌위 (노면 착석)',
};

const ACTION_CODE_LABELS: Record<string, string> = {
  VOCAL_WALK: '보행 유도 방송(F)',
  HEAD_Q: '기도 개방(HEAD Q)',
  HEAD_W: '두부 압박 지혈(HEAD W)',
  HEAD_E: '경추 고정(HEAD E)',
  HEAD_R: '동공반사 확인(HEAD R)',
  SHOULDER_Q: '의식·명령 반응(SHOULDER Q)',
  SHOULDER_W: '쇄골·견갑 촉진(SHOULDER W)',
  SHOULDER_E: '삼각건 고정(SHOULDER E)',
  SHOULDER_R: '회복자세 변경(SHOULDER R)',
  CHEST_Q: '흉곽 호흡수 측정(CHEST Q)',
  CHEST_W: '개방성 기흉 밀폐(CHEST W)',
  CHEST_E: '흉부 비대칭·청진(CHEST E)',
  CHEST_R: '심폐소생술 시도(CHEST R)',
  ABDOMEN_Q: '복부 팽만·경직(ABDOMEN Q)',
  ABDOMEN_W: '복부 창상 드레싱(ABDOMEN W)',
  ABDOMEN_E: '골반 안정성 검사(ABDOMEN E)',
  ABDOMEN_R: '보온 포일 적용(ABDOMEN R)',
  ARMS_Q: '요골맥박 촉지(ARMS Q)',
  ARMS_W: '모세혈관 재충혈 CRT(ARMS W)',
  ARMS_E: '상지 지혈대 적용(ARMS E)',
  ARMS_R: '상지 부목 고정(ARMS R)',
  LEGS_Q: '대퇴부 지혈대 적용(LEGS Q)',
  LEGS_W: '하지 압박 붕대(LEGS W)',
  LEGS_E: '하지 부목 고정(LEGS E)',
  LEGS_R: '족배동맥·말초순환(LEGS R)',
};

const CHIP_STYLES: Record<TriageTag, string> = {
  RED: 'bg-red-600/90 border-red-400 text-white shadow-[0_0_8px_rgba(239,68,68,0.55)]',
  YELLOW:
    'bg-yellow-500/90 border-yellow-300 text-slate-950 font-bold shadow-[0_0_8px_rgba(234,179,8,0.45)]',
  GREEN:
    'bg-emerald-600/90 border-emerald-400 text-white shadow-[0_0_8px_rgba(16,185,129,0.5)]',
  BLACK:
    'bg-zinc-900 border-zinc-400 text-zinc-100 shadow-[0_0_8px_rgba(161,161,170,0.3)]',
};

const TAG_SLOTS: Array<{
  tag: TriageTag;
  hotkey: string;
  label: string;
  sub: string;
  dotClass: string;
  activeClass: string;
  idleClass: string;
}> = [
  {
    tag: 'RED',
    hotkey: '1',
    label: '적색',
    sub: '긴급',
    dotClass: 'bg-red-500',
    activeClass:
      'bg-red-600/35 border-red-400 text-white ring-2 ring-red-400/70 scale-105 shadow-[0_0_16px_rgba(239,68,68,0.45)]',
    idleClass:
      'bg-slate-900/80 border-slate-700/70 text-slate-300 hover:border-red-500/50',
  },
  {
    tag: 'YELLOW',
    hotkey: '2',
    label: '황색',
    sub: '응급',
    dotClass: 'bg-yellow-400',
    activeClass:
      'bg-yellow-500/30 border-yellow-300 text-yellow-100 ring-2 ring-yellow-300/70 scale-105 shadow-[0_0_16px_rgba(234,179,8,0.4)]',
    idleClass:
      'bg-slate-900/80 border-slate-700/70 text-slate-300 hover:border-yellow-500/50',
  },
  {
    tag: 'GREEN',
    hotkey: '3',
    label: '녹색',
    sub: '지연',
    dotClass: 'bg-emerald-500',
    activeClass:
      'bg-emerald-600/35 border-emerald-400 text-emerald-100 ring-2 ring-emerald-400/70 scale-105 shadow-[0_0_16px_rgba(16,185,129,0.4)]',
    idleClass:
      'bg-slate-900/80 border-slate-700/70 text-slate-300 hover:border-emerald-500/50',
  },
  {
    tag: 'BLACK',
    hotkey: '4',
    label: '흑색',
    sub: '사망',
    dotClass: 'bg-zinc-400',
    activeClass:
      'bg-zinc-800/90 border-zinc-200 text-white ring-2 ring-zinc-300/70 scale-105 shadow-[0_0_16px_rgba(212,212,216,0.3)]',
    idleClass:
      'bg-slate-900/80 border-slate-700/70 text-slate-300 hover:border-zinc-400/50',
  },
];

const TAG_KOREAN: Record<TriageTag, string> = {
  RED: '적색(긴급)',
  YELLOW: '황색(응급)',
  GREEN: '녹색(지연)',
  BLACK: '흑색(사망)',
};

function formatClock(seconds: number): string {
  const whole = Math.ceil(Math.max(0, seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function engageCanvasPointerLock(setPointerLocked: (locked: boolean) => void) {
  const canvas = document.querySelector('canvas');
  if (!canvas) {
    setPointerLocked(true);
    return;
  }
  if (document.pointerLockElement === canvas) {
    setPointerLocked(true);
    return;
  }

  let settled = false;
  const activateFallback = () => {
    if (settled) return;
    settled = true;
    if (document.pointerLockElement !== canvas) {
      setPointerLocked(true);
    }
  };

  try {
    const maybePromise = canvas.requestPointerLock?.() as unknown as
      | Promise<void>
      | undefined;
    if (maybePromise && typeof maybePromise.then === 'function') {
      maybePromise
        .then(() => {
          settled = true;
          setPointerLocked(true);
        })
        .catch(() => {
          activateFallback();
        });
    }
    window.setTimeout(activateFallback, 120);
  } catch {
    activateFallback();
  }
}

function BodyPartAimBadge({
  hoveredBodyPart,
  patient,
  isInspecting,
  offsetClass,
}: {
  hoveredBodyPart: HoveredBodyPartInfo;
  patient: PatientData;
  isInspecting: boolean;
  offsetClass: string;
}) {
  const patientNum = patient.code.replace(/^P/i, '');
  const actions = ZONE_ACTIONS[hoveredBodyPart.zone];

  return (
    <div
      data-testid="body-part-hud"
      className={`absolute ${offsetClass} top-1/2 -translate-y-1/2 w-60 rounded-lg bg-slate-950/88 backdrop-blur-md border border-cyan-400/55 px-3 py-2.5 shadow-2xl`}
    >
      <div
        data-testid="body-part-hud-header"
        className="flex items-center justify-between gap-2 text-xs font-mono font-bold text-cyan-200 border-b border-slate-700/80 pb-1.5 mb-1.5"
      >
        <span>
          환자 #{patientNum} · {hoveredBodyPart.bodyPartLabel}
        </span>
        {!isInspecting && (
          <span className="text-[10px] font-normal text-slate-400">
            우클릭 처치
          </span>
        )}
      </div>

      <div className="space-y-1">
        {actions.map((act) => {
          const actionCode = `${hoveredBodyPart.zone}_${act.key}`;
          const isDone = patient.state.performedActions.includes(actionCode);

          return (
            <div
              key={act.key}
              className={`flex items-center justify-between gap-2 px-1.5 py-0.5 rounded text-[11px] font-mono ${
                isDone
                  ? 'bg-emerald-950/55 border border-emerald-500/40 text-emerald-200'
                  : 'bg-slate-900/65 border border-slate-800/80 text-slate-100'
              }`}
            >
              <span className="truncate">
                <span className="text-cyan-300 font-bold">[{act.key}]</span>{' '}
                {act.label}
              </span>
              {isDone && (
                <span className="text-[10px] font-semibold text-emerald-300 shrink-0">
                  ✓ 처치 완료
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TacticalHud() {
  const phase = useTriageStore((s) => s.phase);
  const timeRemaining = useTriageStore((s) => s.timeRemaining);
  const showClinicalHints = useTriageStore((s) => s.showClinicalHints);
  const isPointerLocked = useTriageStore((s) => s.isPointerLocked);
  const isCrouching = useTriageStore((s) => s.isCrouching);
  const isHeadlampOn = useTriageStore((s) => s.isHeadlampOn);
  const isInspecting = useTriageStore((s) => s.isInspecting);
  const zoomMultiplier = useTriageStore((s) => s.zoomMultiplier);
  const inspectedPatientId = useTriageStore((s) => s.inspectedPatientId);
  const hoveredPatientId = useTriageStore((s) => s.hoveredPatientId);
  const hoveredZone = useTriageStore((s) => s.hoveredZone);
  const hoveredBodyPart = useTriageStore((s) => s.hoveredBodyPart);
  const selectedTag = useTriageStore((s) => s.selectedTag);
  const vocalCallUsed = useTriageStore((s) => s.vocalCallUsed);
  const patients = useTriageStore((s) => s.patients);
  const actionLogs = useTriageStore((s) => s.actionLogs);

  const startMission = useTriageStore((s) => s.startMission);
  const finishMission = useTriageStore((s) => s.finishMission);
  const toggleClinicalHints = useTriageStore((s) => s.toggleClinicalHints);
  const setPointerLocked = useTriageStore((s) => s.setPointerLocked);
  const setSelectedTag = useTriageStore((s) => s.setSelectedTag);

  if (phase === 'FINISHED') {
    return null;
  }

  const taggedCount = patients.filter((p) => p.state.assignedTag !== null).length;
  const activePatientId = inspectedPatientId ?? hoveredPatientId;
  const activePatient = activePatientId
    ? patients.find((p) => p.id === activePatientId) ?? null
    : null;
  const hoveredPatient = hoveredPatientId
    ? patients.find((p) => p.id === hoveredPatientId) ?? null
    : null;
  const inspectedPatient = inspectedPatientId
    ? patients.find((p) => p.id === inspectedPatientId) ?? null
    : null;
  const bodyPartPatient = hoveredBodyPart
    ? patients.find((p) => p.id === hoveredBodyPart.patientId) ?? null
    : null;

  const isCriticalTime = timeRemaining <= 10;
  const isWarningTime = timeRemaining > 10 && timeRemaining <= 30;

  // Clinical logs relevant to the active patient (or latest overall logs)
  const patientLogs = activePatient
    ? actionLogs
        .filter(
          (log) =>
            log.patientCode === activePatient.code ||
            (log.zone === 'VOCAL' &&
              log.patientCode.includes(activePatient.code))
        )
        .slice(-4)
        .reverse()
    : actionLogs.slice(-3).reverse();

  const handleStartMission = () => {
    startMission();
    engageCanvasPointerLock(setPointerLocked);
  };

  const handleResumeMission = () => {
    engageCanvasPointerLock(setPointerLocked);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {phase === 'PLAYING' && showClinicalHints && !isInspecting && <CompassStrip />}

      {/* 1. TOP TACTICAL BAR */}
      {phase === 'PLAYING' && (
        <header className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Incident Code + P1~P5 Status Chips */}
          <div className="flex items-center gap-3 px-3.5 py-2 rounded-lg bg-slate-950/80 backdrop-blur-md border border-slate-700/70 shadow-lg">
            <div className="flex items-center gap-2 pr-3 border-r border-slate-700/70">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              <div className="leading-tight">
                <div className="text-[11px] font-mono font-bold tracking-wider text-cyan-300">
                  MCI-01 // 고속도로 다중추돌
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-300">
                  분류 완료:{' '}
                  <span className="font-bold text-white">{taggedCount}</span> /{' '}
                  {patients.length}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {patients.map((p) => {
                const tag = p.state.assignedTag;
                return (
                  <div
                    key={p.id}
                    className={`px-2 py-1 rounded border text-[11px] font-mono tabular-nums transition-all ${
                      tag
                        ? CHIP_STYLES[tag]
                        : 'bg-slate-800/80 border-slate-600/70 text-slate-400'
                    }`}
                    title={
                      tag
                        ? `${p.code}: ${TAG_KOREAN[tag]}`
                        : `${p.code}: 미분류`
                    }
                  >
                    {p.code}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Center: 180s Countdown Timer */}
          <div
            data-testid="mission-timer"
            className={`flex items-center gap-2 px-4 py-2 rounded-lg backdrop-blur-md border shadow-lg transition-colors ${
              isCriticalTime
                ? 'bg-red-950/80 border-red-500/80 text-red-400 animate-pulse shadow-[0_0_18px_rgba(239,68,68,0.45)]'
                : isWarningTime
                  ? 'bg-amber-950/75 border-amber-500/70 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                  : 'bg-slate-950/80 border-slate-700/70 text-slate-100'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0 opacity-90" />
            <span className="text-xl font-mono font-bold tracking-widest tabular-nums">
              {formatClock(timeRemaining)}
            </span>
          </div>

          {/* Right: [H] SEE / HIDE Mode Toggle Badge */}
          <button
            type="button"
            data-hud-interactive="true"
            data-testid="clinical-mode-toggle"
            onClick={(e) => {
              e.stopPropagation();
              toggleClinicalHints();
            }}
            className={`pointer-events-auto flex items-center gap-2 px-3.5 py-2 rounded-lg backdrop-blur-md border text-xs font-mono font-semibold tracking-wide shadow-lg transition-all cursor-pointer ${
              showClinicalHints
                ? 'bg-cyan-950/80 border-cyan-400/60 text-cyan-300 hover:bg-cyan-900/80 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                : 'bg-amber-950/80 border-red-500/60 text-amber-300 hover:bg-amber-900/80 shadow-[0_0_12px_rgba(239,68,68,0.2)]'
            }`}
          >
            {showClinicalHints ? (
              <>
                <Eye className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>[H] 학습 모드: SEE</span>
              </>
            ) : (
              <>
                <EyeOff className="w-4 h-4 text-amber-300 shrink-0" />
                <span>[H] 실전 모드: HIDE</span>
              </>
            )}
          </button>
        </header>
      )}

      {/* 2. CENTER RETICLE (NORMAL FPS VIEW) */}
      {phase === 'PLAYING' && isPointerLocked && !isInspecting && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="relative flex items-center justify-center">
            <div
              data-testid="crosshair-reticle"
              className={`relative flex items-center justify-center transition-transform duration-100 ${
                hoveredBodyPart ? 'scale-125' : 'scale-100'
              }`}
            >
              <div
                className={`absolute w-5 h-[2px] transition-colors ${
                  hoveredBodyPart || hoveredPatient
                    ? 'bg-cyan-300 shadow-[0_0_10px_#22d3ee]'
                    : 'bg-white/80'
                }`}
              />
              <div
                className={`absolute h-5 w-[2px] transition-colors ${
                  hoveredBodyPart || hoveredPatient
                    ? 'bg-cyan-300 shadow-[0_0_10px_#22d3ee]'
                    : 'bg-white/80'
                }`}
              />
              <div
                className={`w-1 h-1 rounded-full transition-colors ${
                  hoveredBodyPart || hoveredPatient
                    ? 'bg-emerald-300'
                    : 'bg-white'
                }`}
              />
            </div>

            {zoomMultiplier >= 1.1 && (
              <div
                data-testid="zoom-indicator"
                className="absolute -top-7 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-slate-950/60 border border-cyan-400/35 text-[10px] font-mono tabular-nums text-cyan-200/85 tracking-wider backdrop-blur-sm"
              >
                {zoomMultiplier.toFixed(1)}x
              </div>
            )}

            {hoveredBodyPart && bodyPartPatient && (
              <BodyPartAimBadge
                hoveredBodyPart={hoveredBodyPart}
                patient={bodyPartPatient}
                isInspecting={false}
                offsetClass="left-5"
              />
            )}
          </div>

          {(hoveredPatient || bodyPartPatient) && (
            <div className="absolute bottom-24 left-1/2 -translate-x-1/2 flex items-center gap-2 whitespace-nowrap px-3 py-1.5 rounded-md bg-slate-950/85 backdrop-blur-md border border-cyan-400/60 text-xs font-mono text-cyan-200 shadow-lg">
              <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 font-bold text-white">
                {(hoveredPatient ?? bodyPartPatient)?.code}
              </span>
              <span>[우클릭 유지] 정밀 진찰(QWER) · [좌클릭] 태그 부착</span>
            </div>
          )}
        </div>
      )}

      {/* 3. ADS PRECISION INSPECTION RETICLE + QWER POPUP */}
      {phase === 'PLAYING' && isPointerLocked && isInspecting && (
        <div className="absolute inset-0">
          {/* Subtle ADS Vignette */}
          <div
            className="absolute inset-0 transition-opacity duration-200"
            style={{
              background:
                'radial-gradient(circle at center, transparent 48%, rgba(2, 6, 23, 0.56) 100%)',
            }}
          />

          {/* Top ADS Patient Banner */}
          {inspectedPatient && (
            <div className="absolute top-20 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-md bg-slate-950/85 backdrop-blur-md border border-cyan-400/55 text-xs font-mono text-cyan-200 tracking-wide shadow-lg">
              정밀 진찰 (ADS) —{' '}
              <span className="font-bold text-white">
                {inspectedPatient.code}
              </span>
              {showClinicalHints ? ` · ${inspectedPatient.name}` : ''}
            </div>
          )}

          {/* Center Precision Reticle + Right-Adjacent QWER Menu */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center">
            <div
              className={`relative w-11 h-11 rounded-full border-2 flex items-center justify-center transition-all duration-150 ${
                hoveredBodyPart || hoveredZone
                  ? 'border-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.85)] scale-110'
                  : 'border-cyan-400/70 shadow-[0_0_10px_rgba(34,211,238,0.35)]'
              }`}
            >
              <div className="absolute -top-2 w-[1.5px] h-2 bg-cyan-300/80" />
              <div className="absolute -bottom-2 w-[1.5px] h-2 bg-cyan-300/80" />
              <div className="absolute -left-2 h-[1.5px] w-2 bg-cyan-300/80" />
              <div className="absolute -right-2 h-[1.5px] w-2 bg-cyan-300/80" />
              <div
                className={`w-1.5 h-1.5 rounded-full transition-colors ${
                  hoveredBodyPart || hoveredZone ? 'bg-emerald-300' : 'bg-cyan-400/90'
                }`}
              />
            </div>

            {zoomMultiplier >= 1.1 && (
              <div
                data-testid="zoom-indicator"
                className="absolute top-14 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-slate-950/60 border border-cyan-400/35 text-[10px] font-mono tabular-nums text-cyan-200/85 tracking-wider backdrop-blur-sm"
              >
                {zoomMultiplier.toFixed(1)}x
              </div>
            )}

            {hoveredBodyPart && bodyPartPatient && (
              <BodyPartAimBadge
                hoveredBodyPart={hoveredBodyPart}
                patient={bodyPartPatient}
                isInspecting={true}
                offsetClass="left-[calc(100%+14px)]"
              />
            )}
          </div>

          {/* Bottom-Center ADS Hint */}
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-md bg-slate-950/85 backdrop-blur-md border border-cyan-400/50 text-xs font-mono text-cyan-300 shadow-lg">
            [우클릭 떼기] 줌아웃 · [휠] 배율 미세조정 · [Q/W/E/R] 부위 처치 · [좌클릭 / 1~4] 태그 부여
          </div>
        </div>
      )}

      {/* 4. RIGHT SEE / HIDE CLINICAL PANEL */}
      {phase === 'PLAYING' && (
        <aside className="absolute top-20 right-3 z-20 w-80 max-w-[calc(100vw-1.5rem)]">
          {showClinicalHints ? (
            <div
              data-testid="clinical-panel-see"
              className="rounded-lg bg-slate-950/80 backdrop-blur-md border border-cyan-500/40 p-3.5 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between border-b border-slate-700/70 pb-2">
                <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-cyan-300 tracking-wider">
                  <Activity className="w-4 h-4" />
                  <span>임상 판정 모니터 (SEE)</span>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-cyan-200">
                  LIVE
                </span>
              </div>

              {activePatient ? (
                <div className="space-y-2.5 text-xs font-mono">
                  {/* Patient Header */}
                  <div className="flex items-start justify-between gap-2 bg-slate-900/75 border border-slate-700/70 rounded-md p-2.5">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {activePatient.code}
                        </span>
                        <span className="text-slate-300 text-[11px]">
                          {activePatient.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        자세:{' '}
                        <span className="text-slate-200">
                          {activePatient.state.isWalkingToSafeZone
                            ? '안전구역 보행 이동 중'
                            : POSE_LABELS[activePatient.initialPose]}
                        </span>
                      </div>
                    </div>
                    {activePatient.state.assignedTag && (
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] shrink-0 ${
                          CHIP_STYLES[activePatient.state.assignedTag]
                        }`}
                      >
                        {activePatient.state.assignedTag}
                      </span>
                    )}
                  </div>

                  {/* Live START Physiological Cues (SEE Learning Mode) */}
                  {(() => {
                    const effectiveRR = activePatient.state.airwayOpened
                      ? activePatient.vitals.breathsPerMinAfterAirway
                      : activePatient.vitals.breathsPerMinInitial;
                    const rrLabel =
                      effectiveRR === 0
                        ? '무호흡 (0/분)'
                        : effectiveRR > 30
                          ? `빈호흡 (${effectiveRR}/분)`
                          : `정상 (${effectiveRR}/분)`;
                    const rrColor =
                      effectiveRR === 0 || effectiveRR > 30
                        ? 'text-red-300'
                        : 'text-emerald-300';

                    const isCyanotic = effectiveRR === 0;
                    const isPallor =
                      !isCyanotic &&
                      activePatient.vitals.crtSeconds > 2.0 &&
                      (activePatient.vitals.hasArterialBleed ||
                        !activePatient.vitals.hasRadialPulse);
                    const skinLabel = isCyanotic
                      ? '청색증'
                      : isPallor
                        ? '창백/쇼크'
                        : '정상 혈색';
                    const crtLabel = `CRT ${activePatient.vitals.crtSeconds.toFixed(1)}s`;
                    const perfusionColor =
                      isCyanotic || isPallor || activePatient.vitals.crtSeconds > 2.0
                        ? 'text-amber-300'
                        : 'text-emerald-300';

                    const avpuLabel =
                      activePatient.vitals.avpu === 'ALERT'
                        ? '명료 (Alert)'
                        : activePatient.vitals.avpu === 'VOICE_PAIN'
                          ? '저하 (V/P)'
                          : '무의식 (U)';
                    const avpuColor =
                      activePatient.vitals.avpu === 'ALERT'
                        ? 'text-emerald-300'
                        : 'text-red-300';

                    return (
                      <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                        <div className="rounded bg-slate-900/75 border border-slate-800 px-2 py-1.5">
                          <div className="text-slate-400">호흡 (R)</div>
                          <div className={`font-bold mt-0.5 ${rrColor}`}>
                            {rrLabel}
                          </div>
                        </div>
                        <div className="rounded bg-slate-900/75 border border-slate-800 px-2 py-1.5">
                          <div className="text-slate-400">관류 (P)</div>
                          <div className={`font-bold mt-0.5 ${perfusionColor}`}>
                            {skinLabel}
                          </div>
                          <div className="text-[9px] text-slate-400 tabular-nums">
                            {crtLabel}
                          </div>
                        </div>
                        <div className="rounded bg-slate-900/75 border border-slate-800 px-2 py-1.5">
                          <div className="text-slate-400">의식 (M)</div>
                          <div className={`font-bold mt-0.5 ${avpuColor}`}>
                            {avpuLabel}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Performed Actions */}
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                      수행한 처치 내역
                    </div>
                    {activePatient.state.performedActions.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {activePatient.state.performedActions.map((code) => (
                          <span
                            key={code}
                            className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-[10px]"
                          >
                            {ACTION_CODE_LABELS[code] ?? code}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500 italic">
                        아직 수행한 처치가 없습니다.
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-[11px] font-mono text-slate-400 leading-relaxed bg-slate-900/50 border border-slate-800 rounded-md p-2.5">
                  3.5m 이내에서 환자를 조준하거나 [우클릭] 정밀 진찰 시 상태와
                  생체 판정 수치가 실시간 표시됩니다.
                </div>
              )}

              {/* Latest Clinical Action Logs */}
              <div className="border-t border-slate-700/70 pt-2.5">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1.5">
                  최신 임상 판정 로그
                </div>
                {patientLogs.length > 0 ? (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {patientLogs.map((log, idx) => (
                      <div
                        key={`${log.timestampSec}-${log.patientCode}-${idx}`}
                        className={`p-2 rounded border text-[11px] font-mono leading-snug ${
                          idx === 0
                            ? 'bg-cyan-950/45 border-cyan-500/45 text-slate-100'
                            : 'bg-slate-900/65 border-slate-800 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] text-cyan-300 mb-0.5">
                          <span className="font-bold">
                            [{log.patientCode}] {log.actionLabel}
                          </span>
                          <span className="tabular-nums text-slate-400">
                            {log.timestampSec.toFixed(1)}s
                          </span>
                        </div>
                        <div className="text-slate-200">{log.clinicalResult}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] font-mono text-slate-500">
                    기록된 임상 판정 결과가 없습니다.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div
              data-testid="clinical-panel-hide"
              className="rounded-lg bg-slate-950/80 backdrop-blur-md border border-amber-500/50 px-3 py-2.5 shadow-xl"
            >
              <div className="flex items-center gap-2 text-[11px] font-mono text-amber-300 leading-snug">
                <EyeOff className="w-4 h-4 shrink-0 text-amber-400" />
                <span>
                  [HIDE 모드 — 3D 시각 단서(흉곽 호흡·피부색·CRT·고개 반응)만으로 판정]
                </span>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* 5. BOTTOM TACTICAL HOTBAR */}
      {phase === 'PLAYING' && (
        <footer className="absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-end justify-between gap-3">
          {/* Left: [F] Vocal Walk Call, [C] Crouch Posture & [L] Headlamp */}
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950/80 backdrop-blur-md border border-slate-700/70 shadow-lg text-[11px] font-mono">
            <div
              className={`flex items-center gap-1.5 px-2 py-1 rounded border transition-colors ${
                vocalCallUsed
                  ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-300'
                  : 'bg-slate-900/80 border-slate-700 text-slate-200'
              }`}
            >
              {vocalCallUsed ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Megaphone className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              )}
              <span>[F] 보행 유도</span>
              {vocalCallUsed && (
                <span className="ml-0.5 px-1 py-0.5 rounded bg-emerald-500/20 text-[10px] font-bold text-emerald-200">
                  완료
                </span>
              )}
            </div>

            <div
              className={`flex items-center gap-1.5 px-2 py-1 rounded border ${
                isCrouching
                  ? 'bg-cyan-950/60 border-cyan-400/60 text-cyan-200'
                  : 'bg-slate-900/80 border-slate-700 text-slate-200'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>[C] {isCrouching ? '앉기' : '서기'}</span>
            </div>

            <div
              data-testid="headlamp-status"
              className={`flex items-center gap-1.5 px-2 py-1 rounded border transition-colors ${
                isHeadlampOn
                  ? 'bg-amber-950/60 border-amber-400/60 text-amber-200'
                  : 'bg-slate-900/80 border-slate-700 text-slate-400'
              }`}
            >
              <Flashlight
                className={`w-3.5 h-3.5 shrink-0 ${
                  isHeadlampOn ? 'text-amber-300' : 'text-slate-500'
                }`}
              />
              <span>[L] 랜턴 {isHeadlampOn ? 'ON' : 'OFF'}</span>
            </div>
          </div>

          {/* Center / Right: 4-Color Triage Tag Slots */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-950/80 backdrop-blur-md border border-slate-700/70 shadow-lg">
            {TAG_SLOTS.map((slot) => {
              const isSelected = selectedTag === slot.tag;
              return (
                <button
                  key={slot.tag}
                  type="button"
                  data-hud-interactive="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedTag(slot.tag);
                  }}
                  className={`pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs font-mono transition-all cursor-pointer ${
                    isSelected ? slot.activeClass : slot.idleClass
                  }`}
                >
                  <span className="text-[10px] font-bold opacity-75">
                    [{slot.hotkey}]
                  </span>
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${slot.dotClass}`}
                  />
                  <span className="font-semibold">
                    {slot.label}
                    <span className="opacity-80 font-normal">
                      ({slot.sub})
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </footer>
      )}

      {/* 6. READY BRIEFING MODAL */}
      {phase === 'READY' && (
        <div
          data-hud-interactive="true"
          className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-4"
        >
          <div className="w-full max-w-xl rounded-xl bg-slate-950/95 border border-cyan-500/45 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800 bg-slate-900/80 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.22em] text-cyan-400">
                  MCI-01 // HIGHWAY PILEUP TRIAGE
                </div>
                <h1 className="text-xl font-bold text-white mt-0.5">
                  고속도로 다중추돌 현장 트리아제 브리핑
                </h1>
              </div>
              <ShieldAlert className="w-7 h-7 text-cyan-400 shrink-0" />
            </div>

            <div className="p-6 space-y-5 text-sm">
              <div className="rounded-lg bg-slate-900/80 border border-slate-700/70 p-4 space-y-2">
                <div className="text-xs font-mono uppercase tracking-wider text-cyan-300 font-semibold">
                  임무 목표
                </div>
                <p className="text-slate-200 leading-relaxed">
                  제한 시간 <span className="font-mono font-bold text-cyan-300">180초</span>{' '}
                  내에 현장의 부상자{' '}
                  <span className="font-mono font-bold text-white">5명</span>을
                  START 중증도 분류 원칙에 따라 평가하고, 필수 응급 처치 후
                  적정 트리아제 태그를 부여하십시오.
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-mono uppercase tracking-wider text-slate-400 font-semibold">
                  핵심 조작 단축키
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
                  <div className="px-3 py-2 rounded bg-slate-900/70 border border-slate-800 text-slate-200">
                    <span className="text-cyan-300 font-bold">WASD / Shift</span>{' '}
                    이동 · 질주
                  </div>
                  <div className="px-3 py-2 rounded bg-slate-900/70 border border-slate-800 text-slate-200">
                    <span className="text-cyan-300 font-bold">C / Ctrl</span>{' '}
                    앉기 · 서기 자세 전환
                  </div>
                  <div className="px-3 py-2 rounded bg-slate-900/70 border border-slate-800 text-slate-200">
                    <span className="text-cyan-300 font-bold">F</span> 보행 가능자
                    유도 방송
                  </div>
                  <div className="px-3 py-2 rounded bg-slate-900/70 border border-slate-800 text-slate-200">
                    <span className="text-cyan-300 font-bold">우클릭 유지 / 휠</span>{' '}
                    정밀 진찰 · 줌 (QWER 처치)
                  </div>
                  <div className="px-3 py-2 rounded bg-slate-900/70 border border-slate-800 text-slate-200">
                    <span className="text-cyan-300 font-bold">1~4 / 좌클릭</span>{' '}
                    태그 선택 및 부착
                  </div>
                  <div className="px-3 py-2 rounded bg-slate-900/70 border border-slate-800 text-slate-200">
                    <span className="text-cyan-300 font-bold">H</span> 학습(SEE)
                    / 실전(HIDE) 전환
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  data-hud-interactive="true"
                  onClick={toggleClinicalHints}
                  className={`px-3.5 py-2.5 rounded-lg border text-xs font-mono font-semibold transition-colors cursor-pointer ${
                    showClinicalHints
                      ? 'bg-cyan-950/70 border-cyan-400/50 text-cyan-300 hover:bg-cyan-900/70'
                      : 'bg-amber-950/70 border-amber-500/50 text-amber-300 hover:bg-amber-900/70'
                  }`}
                >
                  현재 모드: {showClinicalHints ? '학습(SEE)' : '실전(HIDE)'} [H]
                </button>

                <button
                  type="button"
                  data-hud-interactive="true"
                  data-testid="start-mission-btn"
                  onClick={handleStartMission}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm tracking-wide shadow-[0_0_20px_rgba(34,211,238,0.4)] transition-all cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>현장 투입 시작</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 7. PAUSE OVERLAY (PLAYING && !isPointerLocked) */}
      {phase === 'PLAYING' && !isPointerLocked && (
        <div
          data-hud-interactive="true"
          data-testid="pause-overlay"
          className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/70 backdrop-blur-md p-4"
        >
          <div className="w-full max-w-md rounded-xl bg-slate-950/95 border border-slate-700/80 p-6 shadow-2xl text-center space-y-5">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-700 text-[11px] font-mono uppercase tracking-widest text-amber-300">
                <Pause className="w-3.5 h-3.5" />
                <span>MISSION PAUSED</span>
              </div>
              <h2 className="text-lg font-bold text-white pt-1">
                현장 일시정지 — 타이머 정지됨
              </h2>
              <p className="text-xs font-mono text-slate-400">
                남은 시간 {formatClock(timeRemaining)} · 분류 완료 {taggedCount}{' '}
                / {patients.length}
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                data-hud-interactive="true"
                data-testid="resume-mission-btn"
                onClick={handleResumeMission}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>임무 계속하기</span>
              </button>

              <button
                type="button"
                data-hud-interactive="true"
                onClick={toggleClinicalHints}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-mono text-xs font-semibold transition-colors cursor-pointer"
              >
                {showClinicalHints ? (
                  <Eye className="w-4 h-4 text-cyan-400" />
                ) : (
                  <EyeOff className="w-4 h-4 text-amber-400" />
                )}
                <span>
                  SEE/HIDE 모드 전환 (현재:{' '}
                  {showClinicalHints ? 'SEE 학습' : 'HIDE 실전'})
                </span>
              </button>

              <button
                type="button"
                data-hud-interactive="true"
                data-testid="finish-early-btn"
                onClick={finishMission}
                className="w-full px-4 py-2.5 rounded-lg bg-red-950/60 hover:bg-red-900/70 border border-red-500/50 text-red-200 font-mono text-xs font-semibold transition-colors cursor-pointer"
              >
                지금 분류 종료 및 결과 보기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
