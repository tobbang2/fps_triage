export type TriageTag = 'RED' | 'YELLOW' | 'GREEN' | 'BLACK';

export type BodyZone = 'HEAD' | 'SHOULDER' | 'CHEST' | 'ABDOMEN' | 'ARMS' | 'LEGS';

export type BodyPartKey =
  | 'HEAD'
  | 'CHEST'
  | 'LEFT_ARM'
  | 'RIGHT_ARM'
  | 'LEFT_LEG'
  | 'RIGHT_LEG';

export interface HoveredBodyPartInfo {
  patientId: string;
  zone: BodyZone;
  bodyPartKey: BodyPartKey;
  bodyPartLabel: string;
}

export type ActionKey = 'Q' | 'W' | 'E' | 'R';

export type PatientPose = 'WALKING_LIMP' | 'SUPINE' | 'SEMI_SITTING' | 'SITTING';

export type PatientBoneKey =
  | 'head'
  | 'spine2'
  | 'leftArm'
  | 'leftForeArm'
  | 'rightArm'
  | 'rightForeArm'
  | 'leftUpLeg'
  | 'leftLeg'
  | 'rightUpLeg'
  | 'rightLeg';

export type WoundSeverity = 'arterial' | 'venous' | 'minor';

export interface PatientWound {
  id: string;
  zone: BodyZone;
  boneKey: PatientBoneKey;
  severity: WoundSeverity;
  /** Local offset in meters relative to the bone's inverse-scaled frame */
  offset: [number, number, number];
  /** Rotation [x, y, z] in radians for the wound/bandage orientation */
  rotation?: [number, number, number];
  /** Limb radius in meters used for bandage/tourniquet wrap sizing */
  limbRadius: number;
  /** Action codes (e.g. 'LEGS_Q', 'LEGS_W') that stop bleeding for this wound */
  hemostasisActions: string[];
  treatmentVisual: 'tourniquet' | 'bandage';
  label: string;
}

export interface ZoneActionInfo {
  key: ActionKey;
  label: string;
  description: string;
}

export type AvpuLevel = 'ALERT' | 'VOICE_PAIN' | 'UNRESPONSIVE';

export interface PatientVitals {
  canWalk: boolean;
  breathsPerMinInitial: number;
  breathsPerMinAfterAirway: number;
  crtSeconds: number;
  hasRadialPulse: boolean;
  followsCommands: boolean;
  avpu: AvpuLevel;
  hasArterialBleed: boolean;
  hasLegFracture: boolean;
}

export interface PatientState {
  isWalkingToSafeZone: boolean;
  airwayOpened: boolean;
  tourniquetApplied: boolean;
  splintApplied: boolean;
  assessedZones: BodyZone[];
  performedActions: string[];
  assignedTag: TriageTag | null;
  taggedAtSec: number | null;
}

export interface PatientEvaluation {
  expectedTag: TriageTag;
  requiredActions: string[];
  clinicalNote: string;
}

export interface PatientData {
  id: string;
  code: string;
  name: string;
  appearanceIndex: number;
  position: [number, number, number];
  rotationY: number;
  initialPose: PatientPose;
  wounds: PatientWound[];
  vitals: PatientVitals;
  state: PatientState;
  evaluation: PatientEvaluation;
}

export interface ActionLogEntry {
  timestampSec: number;
  patientCode: string;
  zone: BodyZone | 'VOCAL' | 'TAG';
  actionLabel: string;
  clinicalResult: string;
}
