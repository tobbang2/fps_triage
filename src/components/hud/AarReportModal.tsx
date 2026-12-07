import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { MISSION_DURATION_SEC } from '../../constants/world';
import { useTriageStore } from '../../store/useTriageStore';
import { PatientData, TriageTag } from '../../types/triage';

type TriageVerdict = 'CORRECT' | 'UNDER_TRIAGE' | 'OVER_TRIAGE' | 'UNTAGGED';
type AarGrade = 'S' | 'A' | 'B' | 'C' | 'F';

// Priority weights for START triage severity comparison (living RED > YELLOW > GREEN > BLACK expectant)
const TAG_PRIORITY: Record<TriageTag, number> = {
  BLACK: 0,
  GREEN: 1,
  YELLOW: 2,
  RED: 3,
};

const TAG_BADGE_STYLE: Record<TriageTag, string> = {
  RED: 'bg-red-600/85 border-red-400 text-white',
  YELLOW: 'bg-yellow-500/90 border-yellow-300 text-slate-950 font-bold',
  GREEN: 'bg-emerald-600/85 border-emerald-400 text-white',
  BLACK: 'bg-zinc-900 border-zinc-400 text-zinc-100',
};

const TAG_LABEL: Record<TriageTag, string> = {
  RED: '적색 (RED)',
  YELLOW: '황색 (YELLOW)',
  GREEN: '녹색 (GREEN)',
  BLACK: '흑색 (BLACK)',
};

const REQUIRED_ACTION_LABELS: Record<string, string> = {
  VOCAL_WALK: '보행 유도 방송(F)',
  HEAD_Q: '기도 개방(HEAD Q)',
  LEGS_Q: '대퇴부 지혈대(LEGS Q)',
};

const GRADE_STYLE: Record<
  AarGrade,
  { badge: string; label: string; desc: string }
> = {
  S: {
    badge:
      'bg-cyan-500/20 border-cyan-400 text-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.35)]',
    label: '최우수 현장 지휘',
    desc: '전원 적정 분류 및 필수 소생 처치를 완벽하게 수행했습니다.',
  },
  A: {
    badge:
      'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-[0_0_20px_rgba(16,185,129,0.28)]',
    label: '우수 트리아제',
    desc: '과소분류 위험 오류 없이 안정적으로 현장 분류를 마쳤습니다.',
  },
  B: {
    badge: 'bg-yellow-500/20 border-yellow-400 text-yellow-300',
    label: '양호 (보완 필요)',
    desc: '기본 분류는 수행했으나 일부 처치 또는 중증도 판정을 재검토하세요.',
  },
  C: {
    badge: 'bg-amber-500/20 border-amber-400 text-amber-300',
    label: '주의 (재훈련 권장)',
    desc: '과소분류 오류 또는 미분류 환자가 발생했습니다. 알고리즘을 점검하세요.',
  },
  F: {
    badge: 'bg-red-500/20 border-red-500 text-red-300',
    label: '불합격 (위험 오류)',
    desc: '다수의 미분류 또는 치명적 과소분류가 발생했습니다.',
  },
};

function classifyPatientVerdict(patient: PatientData): TriageVerdict {
  const assigned = patient.state.assignedTag;
  const expected = patient.evaluation.expectedTag;

  if (!assigned) return 'UNTAGGED';
  if (assigned === expected) return 'CORRECT';

  if (TAG_PRIORITY[assigned] < TAG_PRIORITY[expected]) {
    return 'UNDER_TRIAGE';
  }
  return 'OVER_TRIAGE';
}

function areRequiredActionsDone(patient: PatientData): boolean {
  return patient.evaluation.requiredActions.every((req) =>
    patient.state.performedActions.includes(req)
  );
}

function computeGrade(
  correctCount: number,
  underTriageCount: number,
  completedReqCount: number,
  totalReqCount: number
): { grade: AarGrade; score: number } {
  const tagScore = correctCount * 15; // max 75
  const actionScore =
    totalReqCount > 0 ? Math.round((completedReqCount / totalReqCount) * 25) : 25;
  const penalty = underTriageCount * 10;
  const score = Math.max(0, Math.min(100, tagScore + actionScore - penalty));

  if (
    correctCount === 5 &&
    underTriageCount === 0 &&
    completedReqCount === totalReqCount
  ) {
    return { grade: 'S', score: 100 };
  }
  if (score >= 80 && underTriageCount === 0) {
    return { grade: 'A', score };
  }
  if (score >= 60) {
    return { grade: 'B', score };
  }
  if (score >= 40) {
    return { grade: 'C', score };
  }
  return { grade: 'F', score };
}

export function AarReportModal() {
  const phase = useTriageStore((s) => s.phase);
  const timeRemaining = useTriageStore((s) => s.timeRemaining);
  const patients = useTriageStore((s) => s.patients);
  const resetMission = useTriageStore((s) => s.resetMission);
  const setShowClinicalHints = useTriageStore((s) => s.setShowClinicalHints);

  if (phase !== 'FINISHED') {
    return null;
  }

  const elapsedSec = Math.round(Math.max(0, MISSION_DURATION_SEC - timeRemaining));
  const evaluations = patients.map((patient) => ({
    patient,
    verdict: classifyPatientVerdict(patient),
    actionsDone: areRequiredActionsDone(patient),
  }));

  const correctCount = evaluations.filter((e) => e.verdict === 'CORRECT').length;
  const underTriageCount = evaluations.filter(
    (e) => e.verdict === 'UNDER_TRIAGE'
  ).length;
  const overTriageCount = evaluations.filter(
    (e) => e.verdict === 'OVER_TRIAGE'
  ).length;
  const untaggedCount = evaluations.filter((e) => e.verdict === 'UNTAGGED').length;

  const patientsWithReq = evaluations.filter(
    (e) => e.patient.evaluation.requiredActions.length > 0
  );
  const completedReqCount = patientsWithReq.filter((e) => e.actionsDone).length;
  const totalReqCount = patientsWithReq.length;
  const reqRate =
    totalReqCount > 0 ? Math.round((completedReqCount / totalReqCount) * 100) : 100;

  // Specific milestone checks highlighted in AAR summary
  const p1 = patients.find((p) => p.code === 'P1');
  const p3 = patients.find((p) => p.code === 'P3');
  const p4 = patients.find((p) => p.code === 'P4');
  const keyInterventions = [
    {
      label: 'P1 보행유도',
      done: Boolean(p1?.state.performedActions.includes('VOCAL_WALK')),
    },
    {
      label: 'P3 기도개방',
      done: Boolean(p3?.state.performedActions.includes('HEAD_Q')),
    },
    {
      label: 'P4 대퇴부 지혈대',
      done: Boolean(p4?.state.performedActions.includes('LEGS_Q')),
    },
  ];

  const { grade, score } = computeGrade(
    correctCount,
    underTriageCount,
    completedReqCount,
    totalReqCount
  );
  const gradeInfo = GRADE_STYLE[grade];

  const handleRestartHide = () => {
    resetMission();
    setShowClinicalHints(false);
  };

  const handleRestartSee = () => {
    resetMission();
    setShowClinicalHints(true);
  };

  return (
    <div
      data-hud-interactive="true"
      data-testid="aar-report-modal"
      className="fixed inset-0 z-40 overflow-y-auto bg-slate-950/90 backdrop-blur-md p-4 sm:p-6"
    >
      <div className="mx-auto max-w-5xl space-y-5 pb-8">
        {/* Header */}
        <div className="rounded-xl bg-slate-900/90 border border-slate-700/80 px-6 py-4 flex flex-wrap items-center justify-between gap-4 shadow-2xl">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.22em] text-cyan-400">
              AFTER ACTION REVIEW // 사후강평 리포트
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-white mt-0.5">
              MCI-01 고속도로 다중추돌 트리아제 평가 결과
            </h1>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-slate-300 bg-slate-950/80 border border-slate-700/70 px-3 py-1.5 rounded-lg">
            <Clock className="w-4 h-4 text-cyan-400" />
            <span>
              소요 시간:{' '}
              <strong className="text-white tabular-nums">{elapsedSec}초</strong>{' '}
              / {MISSION_DURATION_SEC}초
            </span>
          </div>
        </div>

        {/* Summary Evaluation Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Grade Card */}
          <div className="lg:col-span-4 rounded-xl bg-slate-900/85 border border-slate-700/70 p-5 flex items-center gap-4 shadow-xl">
            <div
              data-testid="aar-grade"
              className={`w-20 h-20 rounded-xl border-2 flex flex-col items-center justify-center shrink-0 ${gradeInfo.badge}`}
            >
              <span className="text-[10px] font-mono uppercase opacity-80">
                GRADE
              </span>
              <span className="text-4xl font-mono font-black leading-none">
                {grade}
              </span>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-cyan-400" />
                <span className="font-bold text-white">{gradeInfo.label}</span>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  ({score}점)
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {gradeInfo.desc}
              </p>
            </div>
          </div>

          {/* Accuracy & Triage Error Breakdown */}
          <div className="lg:col-span-4 rounded-xl bg-slate-900/85 border border-slate-700/70 p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase tracking-wider text-slate-400">
                분류 정확도
              </span>
              <span className="text-lg font-mono font-bold text-white tabular-nums">
                {correctCount} / {patients.length}명 정확 분류
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div
                className={`rounded-lg border p-2.5 ${
                  underTriageCount > 0
                    ? 'bg-red-950/60 border-red-500/70 text-red-200'
                    : 'bg-slate-950/70 border-slate-800 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-mono">
                  <AlertTriangle
                    className={`w-3.5 h-3.5 ${
                      underTriageCount > 0 ? 'text-red-400' : 'text-slate-500'
                    }`}
                  />
                  <span>과소분류 (위험)</span>
                </div>
                <div className="text-xl font-mono font-bold mt-1 tabular-nums">
                  {underTriageCount}건
                </div>
              </div>

              <div
                className={`rounded-lg border p-2.5 ${
                  overTriageCount > 0
                    ? 'bg-amber-950/50 border-amber-500/60 text-amber-200'
                    : 'bg-slate-950/70 border-slate-800 text-slate-300'
                }`}
              >
                <div className="text-[11px] font-mono">과대분류</div>
                <div className="text-xl font-mono font-bold mt-1 tabular-nums">
                  {overTriageCount}건
                  {untaggedCount > 0 && (
                    <span className="text-[11px] font-normal text-slate-400 ml-1.5">
                      (미분류 {untaggedCount})
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Required Field Interventions */}
          <div className="lg:col-span-4 rounded-xl bg-slate-900/85 border border-slate-700/70 p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-cyan-400" />
                필수 현장 처치 달성률
              </span>
              <span className="text-lg font-mono font-bold text-cyan-300 tabular-nums">
                {reqRate}% ({completedReqCount}/{totalReqCount})
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {keyInterventions.map((item) => (
                <div
                  key={item.label}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-mono ${
                    item.done
                      ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-200'
                      : 'bg-red-950/40 border-red-500/40 text-red-300'
                  }`}
                >
                  {item.done ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  )}
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Patient-by-Patient Debriefing Table */}
        <div className="rounded-xl bg-slate-900/85 border border-slate-700/70 overflow-hidden shadow-2xl">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-mono font-bold uppercase tracking-wider text-slate-200">
              환자별 상세 디브리핑 (P1 ~ P5)
            </h2>
            <span className="text-[11px] font-mono text-slate-400">
              부여 태그 vs 정답 · 필수 처치 · START 임상 근거
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">환자</th>
                  <th className="py-3 px-4">부여 태그</th>
                  <th className="py-3 px-4">정답 태그</th>
                  <th className="py-3 px-4">판정 결과</th>
                  <th className="py-3 px-4">필수 처치</th>
                  <th className="py-3 px-4">의학적 해설 (Clinical Note)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs">
                {evaluations.map(({ patient, verdict, actionsDone }) => {
                  const assigned = patient.state.assignedTag;
                  const expected = patient.evaluation.expectedTag;
                  const reqs = patient.evaluation.requiredActions;

                  return (
                    <tr
                      key={patient.id}
                      className="hover:bg-slate-800/35 transition-colors align-top"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-white text-sm">
                          {patient.code}
                        </div>
                        <div className="text-slate-400 text-[11px] mt-0.5">
                          {patient.name}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {assigned ? (
                          <span
                            className={`inline-block px-2.5 py-1 rounded border font-mono text-[11px] ${TAG_BADGE_STYLE[assigned]}`}
                          >
                            {TAG_LABEL[assigned]}
                          </span>
                        ) : (
                          <span className="inline-block px-2.5 py-1 rounded border border-slate-700 bg-slate-800/80 text-slate-400 font-mono text-[11px]">
                            미분류
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-1 rounded border font-mono text-[11px] ${TAG_BADGE_STYLE[expected]}`}
                        >
                          {TAG_LABEL[expected]}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {verdict === 'CORRECT' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 font-mono text-[11px] font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            적정 분류
                          </span>
                        )}
                        {verdict === 'UNDER_TRIAGE' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-950/80 border border-red-500/70 text-red-300 font-mono text-[11px] font-bold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            과소분류 위험
                          </span>
                        )}
                        {verdict === 'OVER_TRIAGE' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-950/70 border border-amber-500/60 text-amber-300 font-mono text-[11px] font-semibold">
                            과대분류
                          </span>
                        )}
                        {verdict === 'UNTAGGED' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 border border-slate-600 text-slate-300 font-mono text-[11px]">
                            미분류
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {reqs.length === 0 ? (
                          <span className="font-mono text-[11px] text-slate-500">
                            해당 없음
                          </span>
                        ) : (
                          <div className="space-y-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[11px] font-semibold ${
                                actionsDone
                                  ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                                  : 'bg-red-950/60 border-red-500/50 text-red-300'
                              }`}
                            >
                              {actionsDone ? '완료' : '누락'}
                            </span>
                            <div className="text-[10px] font-mono text-slate-400">
                              {reqs
                                .map((r) => REQUIRED_ACTION_LABELS[r] ?? r)
                                .join(', ')}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-slate-200 leading-relaxed min-w-[260px]">
                        {patient.evaluation.clinicalNote}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bottom Action Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button
            type="button"
            data-hud-interactive="true"
            data-testid="retry-hide-btn"
            onClick={handleRestartHide}
            className="flex items-center gap-2 px-5 py-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/60 text-amber-200 font-mono text-sm font-bold transition-colors cursor-pointer"
          >
            <EyeOff className="w-4 h-4" />
            <span>실전 모드(HIDE)로 다시 도전</span>
          </button>

          <button
            type="button"
            data-hud-interactive="true"
            data-testid="retry-see-btn"
            onClick={handleRestartSee}
            className="flex items-center gap-2 px-5 py-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono text-sm font-bold shadow-[0_0_20px_rgba(34,211,238,0.35)] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <Eye className="w-4 h-4" />
            <span>학습 모드(SEE)로 다시 훈련</span>
          </button>
        </div>
      </div>
    </div>
  );
}
