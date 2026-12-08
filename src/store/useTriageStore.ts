import { create } from 'zustand';
import { MISSION_DURATION_SEC } from '../constants/world';
import { INITIAL_PATIENTS, ZONE_ACTIONS } from '../data/patients';
import {
  ActionKey,
  ActionLogEntry,
  BodyZone,
  HoveredBodyPartInfo,
  PatientData,
  TriageTag,
} from '../types/triage';

export type MissionPhase = 'READY' | 'PLAYING' | 'FINISHED';

let finishDelayTimer: number | null = null;

function clearPendingFinishTimer() {
  if (finishDelayTimer !== null) {
    window.clearTimeout(finishDelayTimer);
    finishDelayTimer = null;
  }
}

function cloneInitialPatients(): PatientData[] {
  return INITIAL_PATIENTS.map((p) => ({
    ...p,
    position: [...p.position] as [number, number, number],
    wounds: p.wounds.map((w) => ({
      ...w,
      offset: [...w.offset] as [number, number, number],
      rotation: w.rotation ? ([...w.rotation] as [number, number, number]) : undefined,
      hemostasisActions: [...w.hemostasisActions],
    })),
    vitals: { ...p.vitals },
    state: {
      ...p.state,
      assessedZones: [...p.state.assessedZones],
      performedActions: [...p.state.performedActions],
    },
    evaluation: {
      ...p.evaluation,
      requiredActions: [...p.evaluation.requiredActions],
    },
  }));
}

function evaluateClinicalResult(
  patient: PatientData,
  zone: BodyZone,
  key: ActionKey
): string {
  const { vitals, state } = patient;
  const currentRR = state.airwayOpened
    ? vitals.breathsPerMinAfterAirway
    : vitals.breathsPerMinInitial;

  if (zone === 'HEAD') {
    if (key === 'Q') {
      if (vitals.breathsPerMinInitial === 0 && vitals.breathsPerMinAfterAirway > 0) {
        return `기도 개방 완료 — 자발 호흡 즉시 회복 (호흡수 ${vitals.breathsPerMinAfterAirway}회/분, 빈호흡)`;
      }
      if (vitals.breathsPerMinInitial === 0 && vitals.breathsPerMinAfterAirway === 0) {
        return '기도 개방 완료 — 자발 호흡 여전히 없음 (무호흡 지속)';
      }
      return `기도 개방 확인 — 기도 개통 양호 (호흡수 ${currentRR}회/분)`;
    }
    if (key === 'W') {
      const hasHeadWound = patient.wounds.some((w) => w.zone === 'HEAD');
      return hasHeadWound
        ? '두부 압박 지혈 완료 — 두피 출혈 제어 및 거즈 압박 고정'
        : '두부 압박 지혈 시행 — 특이 활동성 두부 출혈 없음';
    }
    if (key === 'E') return '경추 수동 고정 적용 완료';
    if (key === 'R') {
      return currentRR === 0
        ? '양측 동공 산대 및 대광반사 소실'
        : vitals.followsCommands
          ? '양측 동공 정상 크기, 대광반사 양호'
          : '동공 반사 둔화 확인';
    }
  }

  if (zone === 'SHOULDER') {
    if (key === 'Q') {
      return vitals.followsCommands
        ? '의식 명료 — 구두 지시에 정확히 반응함'
        : '의식 저하/혼미 — 구두 명령에 반응 없음';
    }
    if (key === 'W') return '쇄골·견갑부 특이 변형 없음';
    if (key === 'E') return '상지 삼각건 지지 적용';
    if (key === 'R') return '회복자세 체위 변경 적용';
  }

  if (zone === 'CHEST') {
    if (key === 'Q') {
      return currentRR === 0
        ? '흉곽 움직임 없음 — 무호흡 (0회/분)'
        : `흉곽 호흡수 측정: ${currentRR}회/분${currentRR > 30 ? ' (빈호흡 >30)' : ' (정상 범위)'}`;
    }
    if (key === 'W') return '개방성 흉부 창상 미확인';
    if (key === 'E') {
      return currentRR === 0
        ? '호흡음 청진 불가 (무호흡)'
        : '양측 흉곽 대칭적 거상 확인';
    }
    if (key === 'R') return 'MCI 현장 원칙상 개별 CPR은 지양하고 트리아제를 우선합니다';
  }

  if (zone === 'ABDOMEN') {
    if (key === 'Q') return '복부 팽만 및 강직 소견 없음';
    if (key === 'W') return '복부 개방성 창상 없음';
    if (key === 'E') return '골반 안정성 특이 이상 없음';
    if (key === 'R') return '보온 포일 적용 완료';
  }

  if (zone === 'ARMS') {
    if (key === 'Q') {
      return vitals.hasRadialPulse
        ? '요골맥박 촉지됨 (규칙적)'
        : '요골맥박 미약/촉지 불가 (저관류 의심)';
    }
    if (key === 'W') {
      return `모세혈관 재충혈(CRT): ${vitals.crtSeconds.toFixed(1)}초${
        vitals.crtSeconds > 2.0 ? ' (지연 >2초)' : ' (정상 ≤2초)'
      }`;
    }
    if (key === 'E') {
      const hasArmWound = patient.wounds.some((w) => w.zone === 'ARMS');
      return hasArmWound
        ? '상지 지혈대 적용 완료 — 전완부 출혈 제어됨'
        : '상지 활동성 동맥 출혈 없음';
    }
    if (key === 'R') return '상지 부목 고정 완료';
  }

  if (zone === 'LEGS') {
    if (key === 'Q') {
      if (vitals.hasArterialBleed) {
        return '대퇴부 지혈대 체결 완료 — 동맥 분출성 출혈 제어됨';
      }
      return '대퇴부 활동성 동맥 출혈 없음 (지혈대 불필요)';
    }
    if (key === 'W') {
      if (vitals.hasArterialBleed) {
        return '압박 붕대만으로는 동맥 출혈 제어 불충분 — 지혈대 필요';
      }
      const hasLegWound = patient.wounds.some((w) => w.zone === 'LEGS');
      return hasLegWound
        ? '하지 압박 붕대 지혈 완료 — 하퇴부 출혈 멈춤 및 압박 고정'
        : '하지 압박 붕대 적용 완료';
    }
    if (key === 'E') {
      return vitals.hasLegFracture
        ? '하지 골절 부위 부목 고정 완료'
        : '하지 골절 의심 소견 없음';
    }
    if (key === 'R') {
      return vitals.hasArterialBleed
        ? '우측 족배동맥 촉지 불가 (말초 순환 저하)'
        : '양측 족배동맥 및 말초순환 확인';
    }
  }

  return '처치 및 평가 완료';
}

export interface TriageStoreState {
  phase: MissionPhase;
  timeRemaining: number;
  showClinicalHints: boolean;
  debugShowHitboxes: boolean;
  isPointerLocked: boolean;
  isWebglContextLost: boolean;
  isCrouching: boolean;
  isHeadlampOn: boolean;
  isInspecting: boolean;
  zoomMultiplier: number;
  inspectedPatientId: string | null;
  hoveredPatientId: string | null;
  hoveredZone: BodyZone | null;
  hoveredBodyPart: HoveredBodyPartInfo | null;
  selectedTag: TriageTag;
  vocalCallUsed: boolean;
  patients: PatientData[];
  actionLogs: ActionLogEntry[];

  startMission: () => void;
  tickTimer: (delta: number) => void;
  finishMission: () => void;
  resetMission: () => void;
  toggleClinicalHints: () => void;
  setShowClinicalHints: (show: boolean) => void;
  toggleDebugHitboxes: () => void;
  setDebugShowHitboxes: (show: boolean) => void;
  setPointerLocked: (locked: boolean) => void;
  setWebglContextLost: (lost: boolean) => void;
  setCrouching: (crouching: boolean) => void;
  toggleHeadlamp: () => void;
  setHeadlampOn: (on: boolean) => void;
  enterInspection: (patientId?: string | null) => void;
  exitInspection: () => void;
  setZoomMultiplier: (zoom: number) => void;
  setInspectedPatientId: (patientId: string | null) => void;
  setHoveredPatientId: (patientId: string | null) => void;
  setHoveredZone: (zone: BodyZone | null) => void;
  setHoveredBodyPart: (info: HoveredBodyPartInfo | null) => void;
  setSelectedTag: (tag: TriageTag) => void;
  triggerVocalWalkDirective: () => void;
  performZoneAction: (patientId: string, zone: BodyZone, key: ActionKey) => void;
  assignTriageTag: (patientId: string, tag: TriageTag) => void;
}

export const useTriageStore = create<TriageStoreState>((set, get) => ({
  phase: 'READY',
  timeRemaining: MISSION_DURATION_SEC,
  showClinicalHints: true,
  debugShowHitboxes:
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('debug') === 'hitboxes',
  isPointerLocked: false,
  isWebglContextLost: false,
  isCrouching: false,
  isHeadlampOn: true,
  isInspecting: false,
  zoomMultiplier: 1,
  inspectedPatientId: null,
  hoveredPatientId: null,
  hoveredZone: null,
  hoveredBodyPart: null,
  selectedTag: 'RED',
  vocalCallUsed: false,
  patients: cloneInitialPatients(),
  actionLogs: [],

  startMission: () => {
    clearPendingFinishTimer();
    set({
      phase: 'PLAYING',
      timeRemaining: MISSION_DURATION_SEC,
      isCrouching: false,
      isHeadlampOn: true,
      isInspecting: false,
      zoomMultiplier: 1,
      inspectedPatientId: null,
      hoveredPatientId: null,
      hoveredZone: null,
      hoveredBodyPart: null,
      vocalCallUsed: false,
      patients: cloneInitialPatients(),
      actionLogs: [],
    });
  },

  tickTimer: (delta: number) => {
    const { phase, timeRemaining, patients } = get();
    if (phase !== 'PLAYING') return;
    // Pause countdown during the 1s confirmation delay after all 5 patients are tagged
    if (patients.every((p) => p.state.assignedTag !== null)) return;
    const next = Math.max(0, timeRemaining - delta);
    if (next <= 0) {
      clearPendingFinishTimer();
      set({
        timeRemaining: 0,
        phase: 'FINISHED',
        isInspecting: false,
        zoomMultiplier: 1,
        inspectedPatientId: null,
        hoveredPatientId: null,
        hoveredZone: null,
        hoveredBodyPart: null,
      });
    } else {
      set({ timeRemaining: next });
    }
  },

  finishMission: () => {
    clearPendingFinishTimer();
    set({
      phase: 'FINISHED',
      isInspecting: false,
      zoomMultiplier: 1,
      inspectedPatientId: null,
      hoveredPatientId: null,
      hoveredZone: null,
      hoveredBodyPart: null,
    });
  },

  resetMission: () => {
    clearPendingFinishTimer();
    set({
      phase: 'READY',
      timeRemaining: MISSION_DURATION_SEC,
      showClinicalHints: true,
      isPointerLocked: false,
      isCrouching: false,
      isHeadlampOn: true,
      isInspecting: false,
      zoomMultiplier: 1,
      inspectedPatientId: null,
      hoveredPatientId: null,
      hoveredZone: null,
      hoveredBodyPart: null,
      selectedTag: 'RED',
      vocalCallUsed: false,
      patients: cloneInitialPatients(),
      actionLogs: [],
    });
  },

  toggleClinicalHints: () =>
    set((state) => ({ showClinicalHints: !state.showClinicalHints })),

  setShowClinicalHints: (show: boolean) => set({ showClinicalHints: show }),

  toggleDebugHitboxes: () =>
    set((state) => ({ debugShowHitboxes: !state.debugShowHitboxes })),

  setDebugShowHitboxes: (show: boolean) => set({ debugShowHitboxes: show }),

  setPointerLocked: (locked: boolean) => set({ isPointerLocked: locked }),

  setWebglContextLost: (lost: boolean) => set({ isWebglContextLost: lost }),

  setCrouching: (crouching: boolean) => set({ isCrouching: crouching }),

  toggleHeadlamp: () =>
    set((state) => ({ isHeadlampOn: !state.isHeadlampOn })),

  setHeadlampOn: (on: boolean) => set({ isHeadlampOn: on }),

  enterInspection: (patientId: string | null = null) =>
    set({
      isInspecting: true,
      inspectedPatientId: patientId,
      hoveredPatientId: null,
      hoveredZone: null,
    }),

  exitInspection: () =>
    set({
      isInspecting: false,
      inspectedPatientId: null,
      hoveredZone: null,
    }),

  setZoomMultiplier: (zoom: number) => set({ zoomMultiplier: zoom }),

  setInspectedPatientId: (patientId: string | null) =>
    set({ inspectedPatientId: patientId }),

  setHoveredPatientId: (patientId: string | null) =>
    set({ hoveredPatientId: patientId }),

  setHoveredZone: (zone: BodyZone | null) => set({ hoveredZone: zone }),

  setHoveredBodyPart: (info: HoveredBodyPartInfo | null) =>
    set({ hoveredBodyPart: info }),

  setSelectedTag: (tag: TriageTag) => set({ selectedTag: tag }),

  triggerVocalWalkDirective: () => {
    const { patients, timeRemaining, actionLogs } = get();
    const elapsedSec = Number((MISSION_DURATION_SEC - timeRemaining).toFixed(1));
    const movedCodes: string[] = [];

    const updatedPatients = patients.map((p) => {
      if (p.vitals.canWalk) {
        movedCodes.push(p.code);
        const alreadyPerformed = p.state.performedActions.includes('VOCAL_WALK');
        return {
          ...p,
          state: {
            ...p.state,
            isWalkingToSafeZone: true,
            performedActions: alreadyPerformed
              ? p.state.performedActions
              : [...p.state.performedActions, 'VOCAL_WALK'],
          },
        };
      }
      return p;
    });

    const newLog: ActionLogEntry = {
      timestampSec: elapsedSec,
      patientCode: movedCodes.length > 0 ? movedCodes.join(', ') : 'ALL',
      zone: 'VOCAL',
      actionLabel: '보행 가능 환자 음성 유도 (F)',
      clinicalResult:
        movedCodes.length > 0
          ? `${movedCodes.join(', ')} 환자 보행 가능 확인 — 녹색 안전구역으로 이동 시작`
          : '보행 가능한 미이동 환자 없음',
    };

    set({
      vocalCallUsed: true,
      patients: updatedPatients,
      actionLogs: [...actionLogs, newLog],
    });
  },

  performZoneAction: (patientId: string, zone: BodyZone, key: ActionKey) => {
    const { patients, timeRemaining, actionLogs } = get();
    const target = patients.find((p) => p.id === patientId);
    if (!target) return;

    const actionInfo = ZONE_ACTIONS[zone].find((a) => a.key === key);
    const actionLabel = actionInfo ? `${actionInfo.label} (${zone} ${key})` : `${zone}_${key}`;
    const actionCode = `${zone}_${key}`;
    const elapsedSec = Number((MISSION_DURATION_SEC - timeRemaining).toFixed(1));

    const updatedPatient: PatientData = {
      ...target,
      state: {
        ...target.state,
        airwayOpened: target.state.airwayOpened || (zone === 'HEAD' && key === 'Q'),
        tourniquetApplied:
          target.state.tourniquetApplied || (zone === 'LEGS' && key === 'Q'),
        splintApplied: target.state.splintApplied || (zone === 'LEGS' && key === 'E'),
        assessedZones: target.state.assessedZones.includes(zone)
          ? target.state.assessedZones
          : [...target.state.assessedZones, zone],
        performedActions: target.state.performedActions.includes(actionCode)
          ? target.state.performedActions
          : [...target.state.performedActions, actionCode],
      },
    };

    const clinicalResult = evaluateClinicalResult(updatedPatient, zone, key);

    const newLog: ActionLogEntry = {
      timestampSec: elapsedSec,
      patientCode: target.code,
      zone,
      actionLabel,
      clinicalResult,
    };

    set({
      patients: patients.map((p) => (p.id === patientId ? updatedPatient : p)),
      actionLogs: [...actionLogs, newLog],
    });
  },

  assignTriageTag: (patientId: string, tag: TriageTag) => {
    const { patients, timeRemaining, actionLogs } = get();
    const target = patients.find((p) => p.id === patientId);
    if (!target) return;

    const elapsedSec = Number((MISSION_DURATION_SEC - timeRemaining).toFixed(1));

    const updatedPatients = patients.map((p) =>
      p.id === patientId
        ? {
            ...p,
            state: {
              ...p.state,
              assignedTag: tag,
              taggedAtSec: elapsedSec,
            },
          }
        : p
    );

    const newLog: ActionLogEntry = {
      timestampSec: elapsedSec,
      patientCode: target.code,
      zone: 'TAG',
      actionLabel: `트리아제 태그 부여 (${tag})`,
      clinicalResult: `${target.code} 환자에게 ${tag} 태그 부착 완료`,
    };

    const allTagged = updatedPatients.every((p) => p.state.assignedTag !== null);

    set({
      patients: updatedPatients,
      actionLogs: [...actionLogs, newLog],
      isInspecting: false,
      inspectedPatientId: null,
      hoveredZone: null,
    });

    if (allTagged) {
      clearPendingFinishTimer();
      finishDelayTimer = window.setTimeout(() => {
        finishDelayTimer = null;
        if (get().phase === 'PLAYING') {
          get().finishMission();
        }
      }, 1000);
    }
  },
}));
