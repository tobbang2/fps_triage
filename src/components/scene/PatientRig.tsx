import { Component, ReactNode, Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useTriageStore } from '../../store/useTriageStore';
import { BodyPartKey, BodyZone, PatientData, TriageTag } from '../../types/triage';
import { registerBodyHitbox, unregisterBodyHitbox } from './hitboxRegistry';
import { MixamoPatientModel } from './MixamoPatientModel';
import { SHARED_BLOB_SHADOW_GEO, SHARED_BLOB_SHADOW_MAT } from './sharedResources';

const NO_RAYCAST = () => null;

// Module-level reusable math objects to prevent per-frame GC allocations
const _rigWorldPosVec = new THREE.Vector3();
const _rigToCamVec = new THREE.Vector3();
const _rigPaleColor = new THREE.Color('#f1f5f9');
const _rigPinkColor = new THREE.Color('#f4a698');

const RIG_BREATH_PUFFS = [
  { phaseOffset: 0.0, driftX: 0.025 },
  { phaseOffset: 0.33, driftX: -0.025 },
  { phaseOffset: 0.66, driftX: 0.02 },
] as const;

const RIG_SPURT_DROPS = [
  { phaseOffset: 0.0, spreadX: -0.04, spreadZ: 0.03 },
  { phaseOffset: 0.33, spreadX: 0.0, spreadZ: -0.03 },
  { phaseOffset: 0.66, spreadX: 0.04, spreadZ: 0.03 },
] as const;

const PATIENT_STYLES: Record<
  string,
  { jacket: string; pants: string; shoes: string; skin: string; hair: string }
> = {
  'patient-1': {
    jacket: '#2563eb', // Blue windbreaker
    pants: '#1e293b', // Dark jeans
    shoes: '#e2e8f0',
    skin: '#e0b394',
    hair: '#1c1917',
  },
  'patient-2': {
    jacket: '#475569', // Slate hoodie
    pants: '#334155', // Charcoal trousers
    shoes: '#0f172a',
    skin: '#cfa389',
    hair: '#27272a',
  },
  'patient-3': {
    jacket: '#9f1239', // Burgundy jacket
    pants: '#1e3a5f', // Navy jeans
    shoes: '#f8fafc',
    skin: '#e8c1a8',
    hair: '#292524',
  },
  'patient-4': {
    jacket: '#365314', // Olive field jacket
    pants: '#3f3f46', // Gray cargo pants
    shoes: '#27272a',
    skin: '#d9a784',
    hair: '#18181b',
  },
  'patient-5': {
    jacket: '#b45309', // Mustard/amber knit sweater
    pants: '#1d4ed8', // Denim jeans
    shoes: '#f1f5f9',
    skin: '#e5bba0',
    hair: '#3b2f2f',
  },
};

const TAG_COLORS: Record<TriageTag, string> = {
  RED: '#ef4444',
  YELLOW: '#eab308',
  GREEN: '#22c55e',
  BLACK: '#18181b',
};

interface HitboxProps {
  patientId: string;
  zone: BodyZone;
  bodyPartKey: BodyPartKey;
  bodyPartLabel: string;
  position: [number, number, number];
  size: [number, number, number];
  isHighlighted: boolean;
}

function ZoneHitbox({
  patientId,
  zone,
  bodyPartKey,
  bodyPartLabel,
  position,
  size,
  isHighlighted,
}: HitboxProps) {
  const meshRef = useRef<THREE.Mesh>(null);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.userData = {
      isBodyHitbox: true,
      patientId,
      zone,
      bodyPartKey,
      bodyPartLabel,
    };
    registerBodyHitbox(mesh);
    return () => {
      unregisterBodyHitbox(mesh);
    };
  }, [patientId, zone, bodyPartKey, bodyPartLabel]);

  return (
    <mesh
      ref={meshRef}
      position={position}
      visible={isHighlighted}
      userData={{
        isBodyHitbox: true,
        patientId,
        zone,
        bodyPartKey,
        bodyPartLabel,
      }}
      name={`hitbox-${patientId}-${bodyPartKey}`}
    >
      <boxGeometry args={size} />
      {isHighlighted ? (
        <meshStandardMaterial
          color="#22d3ee"
          emissive="#22d3ee"
          emissiveIntensity={1.4}
          transparent
          opacity={0.32}
          depthWrite={false}
          toneMapped={false}
        />
      ) : (
        <meshBasicMaterial
          transparent
          opacity={0}
          depthWrite={false}
          colorWrite={false}
        />
      )}
    </mesh>
  );
}

interface PatientRigProps {
  patient: PatientData;
  isMovingToSafeZone?: boolean;
  hasArrivedSafeZone?: boolean;
}

interface ErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class ModelErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(err: unknown) {
    console.warn('[PatientRig] Falling back to procedural rig:', err);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export function PatientRig(props: PatientRigProps) {
  const fallback = <ProceduralPatientRig {...props} />;
  return (
    <ModelErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <MixamoPatientModel {...props} />
      </Suspense>
    </ModelErrorBoundary>
  );
}

export function ProceduralPatientRig({
  patient,
  isMovingToSafeZone = false,
  hasArrivedSafeZone = false,
}: PatientRigProps) {
  const isInspecting = useTriageStore((s) => s.isInspecting);
  const inspectedPatientId = useTriageStore((s) => s.inspectedPatientId);
  const hoveredBodyPart = useTriageStore((s) => s.hoveredBodyPart);
  const actionLogs = useTriageStore((s) => s.actionLogs);

  const isThisInspected = isInspecting && inspectedPatientId === patient.id;
  const activeBodyPartKey =
    isThisInspected && hoveredBodyPart?.patientId === patient.id
      ? hoveredBodyPart.bodyPartKey
      : null;

  const style = PATIENT_STYLES[patient.id] ?? PATIENT_STYLES['patient-1'];
  const { vitals, state } = patient;

  // Articulated joint refs
  const rootRef = useRef<THREE.Group>(null);
  const pelvisRef = useRef<THREE.Group>(null);
  const chestMeshRef = useRef<THREE.Mesh>(null);
  const leftShoulderRef = useRef<THREE.Group>(null);
  const rightShoulderRef = useRef<THREE.Group>(null);
  const leftElbowRef = useRef<THREE.Group>(null);
  const rightElbowRef = useRef<THREE.Group>(null);
  const neckRef = useRef<THREE.Group>(null);
  const leftHipRef = useRef<THREE.Group>(null);
  const rightHipRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);

  // Visual signature refs
  const breathGroupRef = useRef<THREE.Group>(null);
  const bloodPoolRef = useRef<THREE.Mesh>(null);
  const bleedSpurtRef = useRef<THREE.Group>(null);
  const leftHandMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const rightHandMatRef = useRef<THREE.MeshStandardMaterial>(null);

  // Animation state trackers
  const bloodRadiusRef = useRef(0.32);
  const nodTimerRef = useRef(0);
  const crtAnimTimerRef = useRef(-1);
  const lastLogCountRef = useRef(0);

  const baseSkinColor = useMemo(() => new THREE.Color(style.skin), [style.skin]);

  const particlePool = useMemo(
    () => ({
      breathGeo: new THREE.DodecahedronGeometry(0.45, 0),
      breathMat: new THREE.MeshBasicMaterial({
        color: '#e2e8f0',
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      }),
      spurtGeo: new THREE.SphereGeometry(1, 6, 6),
      spurtMat: new THREE.MeshStandardMaterial({
        color: '#b91c1c',
        emissive: '#7f1d1d',
        emissiveIntensity: 0.8,
        roughness: 0.2,
      }),
    }),
    []
  );

  useEffect(() => {
    return () => {
      particlePool.breathGeo.dispose();
      particlePool.breathMat.dispose();
      particlePool.spurtGeo.dispose();
      particlePool.spurtMat.dispose();
    };
  }, [particlePool]);

  // Detect newly performed SHOULDER_Q (nod) or ARMS_W (CRT blanching)
  useEffect(() => {
    if (actionLogs.length > lastLogCountRef.current) {
      const recent = actionLogs.slice(lastLogCountRef.current);
      for (const entry of recent) {
        if (entry.patientCode === patient.code) {
          if (entry.zone === 'SHOULDER' && entry.actionLabel.includes('Q')) {
            if (vitals.followsCommands) {
              nodTimerRef.current = 1.4;
            }
          }
          if (entry.zone === 'ARMS' && entry.actionLabel.includes('W')) {
            // Play 2 cycles of CRT blanch-to-pink recovery
            crtAnimTimerRef.current = 0;
          }
        }
      }
      lastLogCountRef.current = actionLogs.length;
    } else if (actionLogs.length < lastLogCountRef.current) {
      lastLogCountRef.current = actionLogs.length;
      nodTimerRef.current = 0;
      crtAnimTimerRef.current = -1;
      bloodRadiusRef.current = 0.32;
    }
  }, [actionLogs, patient.code, vitals.followsCommands]);

  // Compute base pose transforms (1.75m adult 8-head proportions)
  const poseConfig = useMemo(() => {
    switch (patient.initialPose) {
      case 'WALKING_LIMP':
        return {
          pelvisY: 0.94,
          pelvisRotX: 0.04,
          lHipX: -0.08,
          rHipX: 0.14,
          lKneeX: 0.08,
          rKneeX: 0.24,
          lShoulderX: 0.15,
          lShoulderZ: 0.12,
          rShoulderX: -0.25,
          rShoulderZ: -0.15,
          lElbowX: -0.35,
          rElbowX: -0.45,
        };
      case 'SUPINE':
        return {
          pelvisY: 0.13,
          pelvisRotX: -Math.PI / 2,
          lHipX: 0.02,
          rHipX: 0.04,
          lKneeX: 0.05,
          rKneeX: 0.08,
          lShoulderX: 0.05,
          lShoulderZ: 0.28,
          rShoulderX: 0.06,
          rShoulderZ: -0.32,
          lElbowX: -0.18,
          rElbowX: -0.22,
        };
      case 'SEMI_SITTING':
        return {
          pelvisY: 0.19,
          pelvisRotX: -0.78, // 45-degree reclined torso
          lHipX: -0.76,
          rHipX: -0.74,
          lKneeX: 0.22,
          rKneeX: 0.18,
          lShoulderX: 0.35,
          lShoulderZ: 0.35,
          rShoulderX: -0.68, // Right hand clutching upper right thigh
          rShoulderZ: 0.12,
          lElbowX: -0.3,
          rElbowX: -0.78,
        };
      case 'SITTING':
      default:
        return {
          pelvisY: 0.17,
          pelvisRotX: -0.14,
          lHipX: -1.38,
          rHipX: -1.4,
          lKneeX: 0.22,
          rKneeX: 0.32,
          lShoulderX: 0.18,
          lShoulderZ: 0.24,
          rShoulderX: 0.22,
          rShoulderZ: -0.28,
          lElbowX: -0.42,
          rElbowX: -0.35,
        };
    }
  }, [patient.initialPose]);

  useFrame(({ clock, camera }, delta) => {
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0;
    const t = Number.isFinite(clock.elapsedTime) ? clock.elapsedTime : 0;
    const effectiveRR = state.airwayOpened
      ? vitals.breathsPerMinAfterAirway
      : vitals.breathsPerMinInitial;

    // 1. Respiration: Chest & shoulder rise (3.5cm amplitude) + dawn breath vapor
    if (effectiveRR > 0) {
      const freqHz = effectiveRR / 60;
      const breathWave = Math.sin(t * freqHz * Math.PI * 2);
      const breathNorm = (breathWave + 1) * 0.5; // 0..1

      if (chestMeshRef.current) {
        // 3.5cm anterior expansion along local Z
        chestMeshRef.current.position.z = breathNorm * 0.035;
        chestMeshRef.current.scale.z = 1 + breathNorm * 0.14;
      }
      if (leftShoulderRef.current && rightShoulderRef.current) {
        leftShoulderRef.current.position.y = 0.44 + breathNorm * 0.028;
        rightShoulderRef.current.position.y = 0.44 + breathNorm * 0.028;
      }

      // Dawn breath vapor particles visible during exhalation
      if (breathGroupRef.current) {
        breathGroupRef.current.visible = true;
        const exhaleCycle = (t * freqHz) % 1;
        const children = breathGroupRef.current.children;
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          const puff = RIG_BREATH_PUFFS[i];
          const life = (exhaleCycle + puff.phaseOffset) % 1;
          const isExhale = life < 0.65;
          child.visible = isExhale;
          if (isExhale) {
            const p = life / 0.65;
            child.position.set(
              puff.driftX * p,
              -0.02 + p * 0.06,
              0.12 + p * 0.32
            );
            child.scale.setScalar(0.03 + p * 0.11);
            if (i === 0) {
              particlePool.breathMat.opacity = Math.sin(p * Math.PI) * 0.38;
            }
          }
        }
      }
    } else {
      if (chestMeshRef.current) {
        chestMeshRef.current.position.z = 0;
        chestMeshRef.current.scale.z = 1;
      }
      if (breathGroupRef.current) {
        breathGroupRef.current.visible = false;
      }
    }

    // 2. Neck & Head: Airway tilt (P2/P3), Head Look-At (<3m) & Nod (P1/P5)
    if (neckRef.current && rootRef.current) {
      let targetNeckX = 0;
      let targetNeckY = 0;

      if (patient.initialPose === 'SUPINE') {
        // Obstructed chin-to-chest (0.35) -> Airway opened head-tilt (-0.35)
        targetNeckX = state.airwayOpened ? -0.35 : 0.35;
      } else if (!vitals.followsCommands) {
        // Unresponsive slumped head (P4)
        targetNeckX = 0.34;
        targetNeckY = -0.18;
      } else {
        // Conscious patient (P1, P5): convert camera world position into neck parent local frame
        const neckParent = neckRef.current.parent;
        rootRef.current.getWorldPosition(_rigWorldPosVec);
        const dist = _rigWorldPosVec.distanceTo(camera.position);
        if (dist < 3.0 && neckParent) {
          neckParent.updateWorldMatrix(true, false);
          _rigToCamVec.copy(camera.position);
          neckParent.worldToLocal(_rigToCamVec);
          _rigToCamVec.sub(neckRef.current.position);
          const rawYaw = Math.atan2(_rigToCamVec.x, _rigToCamVec.z);
          const horizDist = Math.hypot(_rigToCamVec.x, _rigToCamVec.z);
          const rawPitch = -Math.atan2(_rigToCamVec.y, Math.max(0.05, horizDist));
          if (Number.isFinite(rawYaw) && Number.isFinite(rawPitch)) {
            targetNeckY = THREE.MathUtils.clamp(rawYaw, -0.6, 0.6);
            targetNeckX = THREE.MathUtils.clamp(rawPitch, -0.35, 0.35);
          }
        }

        // Nod animation on SHOULDER_Q
        if (nodTimerRef.current > 0) {
          nodTimerRef.current = Math.max(0, nodTimerRef.current - dt);
          targetNeckX = THREE.MathUtils.clamp(
            targetNeckX + Math.sin(nodTimerRef.current * Math.PI * 4) * 0.24,
            -0.35,
            0.35
          );
        }
      }

      const nextNeckX = THREE.MathUtils.lerp(
        neckRef.current.rotation.x,
        targetNeckX,
        1 - Math.exp(-8 * dt)
      );
      const nextNeckY = THREE.MathUtils.lerp(
        neckRef.current.rotation.y,
        targetNeckY,
        1 - Math.exp(-7 * dt)
      );
      if (Number.isFinite(nextNeckX)) {
        neckRef.current.rotation.x = nextNeckX;
      }
      if (Number.isFinite(nextNeckY)) {
        neckRef.current.rotation.y = nextNeckY;
      }
    }

    // 3. P1 Walking Limp Animation
    if (patient.initialPose === 'WALKING_LIMP' && pelvisRef.current) {
      if (isMovingToSafeZone && !hasArrivedSafeZone) {
        const stride = Math.sin(t * 5.2);
        pelvisRef.current.position.y =
          poseConfig.pelvisY + Math.abs(stride) * 0.045;
        pelvisRef.current.rotation.z = stride * 0.07;

        if (leftHipRef.current) leftHipRef.current.rotation.x = stride * 0.42;
        if (rightHipRef.current)
          rightHipRef.current.rotation.x = -stride * 0.22 + 0.12;
        if (leftKneeRef.current)
          leftKneeRef.current.rotation.x = Math.max(0, -stride * 0.45);
        if (rightKneeRef.current)
          rightKneeRef.current.rotation.x = 0.22 + Math.max(0, stride * 0.2);
        if (leftShoulderRef.current)
          leftShoulderRef.current.rotation.x = -stride * 0.35;
        if (rightShoulderRef.current)
          rightShoulderRef.current.rotation.x = stride * 0.25;
      } else {
        // Idle standing / slight weight-shift limp
        pelvisRef.current.position.y = THREE.MathUtils.lerp(
          pelvisRef.current.position.y,
          poseConfig.pelvisY,
          1 - Math.exp(-6 * dt)
        );
        pelvisRef.current.rotation.z = THREE.MathUtils.lerp(
          pelvisRef.current.rotation.z,
          0.03,
          1 - Math.exp(-6 * dt)
        );
        if (leftHipRef.current)
          leftHipRef.current.rotation.x = THREE.MathUtils.lerp(
            leftHipRef.current.rotation.x,
            poseConfig.lHipX,
            1 - Math.exp(-6 * dt)
          );
        if (rightHipRef.current)
          rightHipRef.current.rotation.x = THREE.MathUtils.lerp(
            rightHipRef.current.rotation.x,
            poseConfig.rHipX,
            1 - Math.exp(-6 * dt)
          );
      }
    }

    // 4. P4 Femoral Arterial Bleed: expanding blood pool + pulsatile spurt
    if (vitals.hasArterialBleed) {
      if (!state.tourniquetApplied) {
        // Slowly expand dark crimson blood pool up to 0.78m radius
        bloodRadiusRef.current = Math.min(0.78, bloodRadiusRef.current + dt * 0.012);
      }
      if (bloodPoolRef.current) {
        bloodPoolRef.current.scale.setScalar(bloodRadiusRef.current / 0.32);
      }
      if (bleedSpurtRef.current) {
        bleedSpurtRef.current.visible = !state.tourniquetApplied;
        if (!state.tourniquetApplied) {
          const pulseFreq = 1.85; // ~111 bpm tachycardic arterial pulse
          const children = bleedSpurtRef.current.children;
          for (let i = 0; i < children.length; i++) {
            const child = children[i];
            const drop = RIG_SPURT_DROPS[i];
            const life = (t * pulseFreq + drop.phaseOffset) % 1;
            const arcY = Math.sin(life * Math.PI) * 0.22;
            child.position.set(
              drop.spreadX * life,
              arcY,
              drop.spreadZ * life + life * 0.14
            );
            child.scale.setScalar(0.022 * (1 - life * 0.5));
          }
        }
      }
    }

    // 5. ARMS_W CRT Blanching-to-Pink Color Interpolation (2 cycles)
    if (crtAnimTimerRef.current >= 0) {
      const cycleDur = Math.max(0.5, vitals.crtSeconds);
      const totalDur = cycleDur * 2;
      crtAnimTimerRef.current += dt;

      if (crtAnimTimerRef.current >= totalDur) {
        crtAnimTimerRef.current = -1;
        if (leftHandMatRef.current) leftHandMatRef.current.color.copy(baseSkinColor);
        if (rightHandMatRef.current) rightHandMatRef.current.color.copy(baseSkinColor);
      } else {
        const progress = (crtAnimTimerRef.current % cycleDur) / cycleDur;
        if (leftHandMatRef.current) {
          leftHandMatRef.current.color.lerpColors(_rigPaleColor, _rigPinkColor, progress);
        }
        if (rightHandMatRef.current) {
          rightHandMatRef.current.color.lerpColors(_rigPaleColor, _rigPinkColor, progress);
        }
      }
    }
  });

  const tagColor = state.assignedTag ? TAG_COLORS[state.assignedTag] : null;
  const isFractureLeg = vitals.hasLegFracture;
  const leftCalfFractureZ = isFractureLeg
    ? state.splintApplied
      ? 0.08
      : 0.42
    : 0;

  return (
    <group ref={rootRef} name={`patient-rig-${patient.id}`}>
      {/* Shared Ground Blob Shadow */}
      <mesh
        geometry={SHARED_BLOB_SHADOW_GEO}
        material={SHARED_BLOB_SHADOW_MAT}
        position={[0, 0.012, 0.1]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={
          patient.initialPose === 'SUPINE'
            ? [0.42, 0.95, 1]
            : patient.initialPose === 'WALKING_LIMP'
              ? [0.44, 0.44, 1]
              : [0.52, 0.68, 1]
        }
        raycast={NO_RAYCAST}
      />

      {/* Articulated 8-Head Human Hierarchy (Pelvis Root) */}
      <group
        ref={pelvisRef}
        position={[0, poseConfig.pelvisY, 0]}
        rotation={[poseConfig.pelvisRotX, 0, 0]}
      >
        {/* Pelvis / Hips */}
        <mesh position={[0, 0.02, 0]} raycast={NO_RAYCAST}>
          <boxGeometry args={[0.32, 0.15, 0.2]} />
          <meshStandardMaterial color={style.pants} roughness={0.85} />
        </mesh>

        {/* Abdomen */}
        <mesh position={[0, 0.16, 0]} raycast={NO_RAYCAST}>
          <boxGeometry args={[0.3, 0.16, 0.19]} />
          <meshStandardMaterial color={style.jacket} roughness={0.78} />
        </mesh>

        {/* Chest / Torso (animated by respiration) */}
        <mesh
          ref={chestMeshRef}
          position={[0, 0.36, 0]}
          raycast={NO_RAYCAST}
        >
          <boxGeometry args={[0.36, 0.26, 0.22]} />
          <meshStandardMaterial color={style.jacket} roughness={0.75} />
        </mesh>

        {/* CHEST Hitbox */}
        <ZoneHitbox
          patientId={patient.id}
          zone="CHEST"
          bodyPartKey="CHEST"
          bodyPartLabel="가슴"
          position={[0, 0.32, 0.03]}
          size={[0.5, 0.42, 0.38]}
          isHighlighted={activeBodyPartKey === 'CHEST'}
        />

        {/* Neck -> Head */}
        <group ref={neckRef} position={[0, 0.51, 0]}>
          {/* Neck cylinder */}
          <mesh position={[0, 0.045, 0]} raycast={NO_RAYCAST}>
            <cylinderGeometry args={[0.055, 0.062, 0.09, 10]} />
            <meshStandardMaterial color={style.skin} roughness={0.7} />
          </mesh>
          {/* Head cranium */}
          <mesh position={[0, 0.16, 0.01]} raycast={NO_RAYCAST}>
            <sphereGeometry args={[0.105, 16, 16]} />
            <meshStandardMaterial color={style.skin} roughness={0.68} />
          </mesh>
          {/* Hair cap */}
          <mesh position={[0, 0.19, -0.02]} raycast={NO_RAYCAST}>
            <sphereGeometry args={[0.108, 14, 14, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
            <meshStandardMaterial color={style.hair} roughness={0.9} />
          </mesh>
          {/* Subtle facial nose bridge for clear head orientation */}
          <mesh position={[0, 0.15, 0.11]} raycast={NO_RAYCAST}>
            <boxGeometry args={[0.025, 0.035, 0.025]} />
            <meshStandardMaterial color={style.skin} roughness={0.7} />
          </mesh>

          {/* Dawn Breath Vapor Particles (mouth area, pooled 3 meshes) */}
          <group ref={breathGroupRef} position={[0, 0.11, 0.09]} visible={false}>
            {RIG_BREATH_PUFFS.map((_, idx) => (
              <mesh
                key={`breath-${idx}`}
                geometry={particlePool.breathGeo}
                material={particlePool.breathMat}
                raycast={NO_RAYCAST}
              />
            ))}
          </group>

          {/* HEAD Hitbox */}
          <ZoneHitbox
            patientId={patient.id}
            zone="HEAD"
            bodyPartKey="HEAD"
            bodyPartLabel="머리"
            position={[0, 0.16, 0.02]}
            size={[0.36, 0.36, 0.36]}
            isHighlighted={activeBodyPartKey === 'HEAD'}
          />
        </group>

        {/* Left Arm: Shoulder -> UpperArm -> Forearm -> Hand */}
        <group
          ref={leftShoulderRef}
          position={[-0.23, 0.44, 0]}
          rotation={[poseConfig.lShoulderX, 0, poseConfig.lShoulderZ]}
        >
          <mesh position={[0, -0.14, 0]} raycast={NO_RAYCAST}>
            <capsuleGeometry args={[0.052, 0.2, 6, 10]} />
            <meshStandardMaterial color={style.jacket} roughness={0.78} />
          </mesh>
          <group
            ref={leftElbowRef}
            position={[0, -0.29, 0]}
            rotation={[poseConfig.lElbowX, 0, 0]}
          >
            <mesh position={[0, -0.12, 0]} raycast={NO_RAYCAST}>
              <capsuleGeometry args={[0.044, 0.18, 6, 10]} />
              <meshStandardMaterial color={style.jacket} roughness={0.78} />
            </mesh>
            {/* Triage Wristband (mounted on left wrist when tagged) */}
            {tagColor && (
              <mesh position={[0, -0.24, 0]} raycast={NO_RAYCAST}>
                <cylinderGeometry args={[0.052, 0.052, 0.045, 12]} />
                <meshStandardMaterial
                  color={tagColor}
                  emissive={tagColor}
                  emissiveIntensity={state.assignedTag === 'BLACK' ? 0.2 : 1.5}
                  toneMapped={false}
                />
              </mesh>
            )}
            {/* Hand & Fingertips (animated for CRT blanching) */}
            <mesh position={[0, -0.29, 0]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.065, 0.095, 0.035]} />
              <meshStandardMaterial
                ref={leftHandMatRef}
                color={style.skin}
                roughness={0.65}
              />
            </mesh>
          </group>
          {/* Left Arm Hitbox (~1.2x clearance) */}
          <ZoneHitbox
            patientId={patient.id}
            zone="ARMS"
            bodyPartKey="LEFT_ARM"
            bodyPartLabel="왼팔"
            position={[-0.02, -0.28, 0.04]}
            size={[0.31, 0.64, 0.32]}
            isHighlighted={activeBodyPartKey === 'LEFT_ARM'}
          />
        </group>

        {/* Right Arm: Shoulder -> UpperArm -> Forearm -> Hand */}
        <group
          ref={rightShoulderRef}
          position={[0.23, 0.44, 0]}
          rotation={[poseConfig.rShoulderX, 0, poseConfig.rShoulderZ]}
        >
          <mesh position={[0, -0.14, 0]} raycast={NO_RAYCAST}>
            <capsuleGeometry args={[0.052, 0.2, 6, 10]} />
            <meshStandardMaterial color={style.jacket} roughness={0.78} />
          </mesh>
          <group
            ref={rightElbowRef}
            position={[0, -0.29, 0]}
            rotation={[poseConfig.rElbowX, 0, 0]}
          >
            <mesh position={[0, -0.12, 0]} raycast={NO_RAYCAST}>
              <capsuleGeometry args={[0.044, 0.18, 6, 10]} />
              <meshStandardMaterial color={style.jacket} roughness={0.78} />
            </mesh>
            <mesh position={[0, -0.29, 0]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.065, 0.095, 0.035]} />
              <meshStandardMaterial
                ref={rightHandMatRef}
                color={style.skin}
                roughness={0.65}
              />
            </mesh>
          </group>
          {/* Right Arm Hitbox (~1.2x clearance) */}
          <ZoneHitbox
            patientId={patient.id}
            zone="ARMS"
            bodyPartKey="RIGHT_ARM"
            bodyPartLabel="오른팔"
            position={[0.02, -0.28, 0.04]}
            size={[0.31, 0.64, 0.32]}
            isHighlighted={activeBodyPartKey === 'RIGHT_ARM'}
          />
        </group>

        {/* Left Leg: Hip -> Thigh -> Knee -> Calf -> Foot (P5 fracture + splint) */}
        <group
          ref={leftHipRef}
          position={[-0.105, -0.04, 0]}
          rotation={[poseConfig.lHipX, 0, 0.06]}
        >
          <mesh position={[0, -0.2, 0]} raycast={NO_RAYCAST}>
            <capsuleGeometry args={[0.078, 0.28, 6, 12]} />
            <meshStandardMaterial color={style.pants} roughness={0.85} />
          </mesh>
          <group
            ref={leftKneeRef}
            position={[0, -0.42, 0]}
            rotation={[poseConfig.lKneeX, 0, leftCalfFractureZ]}
          >
            <mesh position={[0, -0.2, 0]} raycast={NO_RAYCAST}>
              <capsuleGeometry args={[0.062, 0.28, 6, 12]} />
              <meshStandardMaterial color={style.pants} roughness={0.85} />
            </mesh>
            {/* Foot / Shoe */}
            <mesh position={[0, -0.43, 0.05]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.1, 0.08, 0.22]} />
              <meshStandardMaterial color={style.shoes} roughness={0.8} />
            </mesh>

            {/* Orange Emergency Leg Splint (mounted on LEGS_E) */}
            {state.splintApplied && (
              <group position={[0, -0.21, 0]}>
                <mesh position={[-0.075, 0, 0]} raycast={NO_RAYCAST}>
                  <boxGeometry args={[0.03, 0.42, 0.11]} />
                  <meshStandardMaterial color="#f97316" roughness={0.45} />
                </mesh>
                <mesh position={[0.075, 0, 0]} raycast={NO_RAYCAST}>
                  <boxGeometry args={[0.03, 0.42, 0.11]} />
                  <meshStandardMaterial color="#f97316" roughness={0.45} />
                </mesh>
                {/* Black securing straps */}
                {([-0.12, 0.02, 0.14] as const).map((yOff, idx) => (
                  <mesh key={`strap-${idx}`} position={[0, yOff, 0]} raycast={NO_RAYCAST}>
                    <cylinderGeometry args={[0.088, 0.088, 0.03, 12]} />
                    <meshStandardMaterial color="#111827" roughness={0.8} />
                  </mesh>
                ))}
              </group>
            )}
          </group>
        </group>

        {/* Right Leg: Hip -> Thigh -> Knee -> Calf -> Foot (P4 arterial bleed + CAT tourniquet) */}
        <group
          ref={rightHipRef}
          position={[0.105, -0.04, 0]}
          rotation={[poseConfig.rHipX, 0, -0.06]}
        >
          <mesh position={[0, -0.2, 0]} raycast={NO_RAYCAST}>
            <capsuleGeometry args={[0.078, 0.28, 6, 12]} />
            <meshStandardMaterial color={style.pants} roughness={0.85} />
          </mesh>

          {/* P4 Pulsatile Arterial Bleed Spurt (stops when tourniquet applied, pooled 3 meshes) */}
          {vitals.hasArterialBleed && (
            <group ref={bleedSpurtRef} position={[0.04, -0.14, 0.07]}>
              {RIG_SPURT_DROPS.map((_, idx) => (
                <mesh
                  key={`spurt-${idx}`}
                  geometry={particlePool.spurtGeo}
                  material={particlePool.spurtMat}
                  raycast={NO_RAYCAST}
                />
              ))}
            </group>
          )}

          {/* Black & Orange CAT Tourniquet Belt Mesh (mounted on LEGS_Q) */}
          {state.tourniquetApplied && (
            <group position={[0, -0.1, 0]}>
              <mesh raycast={NO_RAYCAST}>
                <cylinderGeometry args={[0.092, 0.092, 0.065, 16]} />
                <meshStandardMaterial color="#111827" roughness={0.7} />
              </mesh>
              {/* Orange CAT windlass & locking clip */}
              <mesh position={[0, 0, 0.096]} raycast={NO_RAYCAST}>
                <boxGeometry args={[0.09, 0.04, 0.025]} />
                <meshStandardMaterial
                  color="#f97316"
                  emissive="#ea580c"
                  emissiveIntensity={0.6}
                  roughness={0.4}
                />
              </mesh>
            </group>
          )}

          <group
            ref={rightKneeRef}
            position={[0, -0.42, 0]}
            rotation={[poseConfig.rKneeX, 0, 0]}
          >
            <mesh position={[0, -0.2, 0]} raycast={NO_RAYCAST}>
              <capsuleGeometry args={[0.062, 0.28, 6, 12]} />
              <meshStandardMaterial color={style.pants} roughness={0.85} />
            </mesh>
            {/* Foot / Shoe */}
            <mesh position={[0, -0.43, 0.05]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.1, 0.08, 0.22]} />
              <meshStandardMaterial color={style.shoes} roughness={0.8} />
            </mesh>
          </group>
        </group>

        {/* Left & Right Leg Hitboxes (~1.2x clearance) */}
        <ZoneHitbox
          patientId={patient.id}
          zone="LEGS"
          bodyPartKey="LEFT_LEG"
          bodyPartLabel="왼다리"
          position={
            patient.initialPose === 'SITTING'
              ? [-0.14, -0.14, 0.44]
              : patient.initialPose === 'SEMI_SITTING'
                ? [-0.14, -0.28, 0.34]
                : [-0.14, -0.46, 0.04]
          }
          size={
            patient.initialPose === 'SITTING' ||
            patient.initialPose === 'SEMI_SITTING'
              ? [0.28, 0.38, 0.88]
              : [0.28, 0.88, 0.38]
          }
          isHighlighted={activeBodyPartKey === 'LEFT_LEG'}
        />
        <ZoneHitbox
          patientId={patient.id}
          zone="LEGS"
          bodyPartKey="RIGHT_LEG"
          bodyPartLabel="오른다리"
          position={
            patient.initialPose === 'SITTING'
              ? [0.14, -0.14, 0.44]
              : patient.initialPose === 'SEMI_SITTING'
                ? [0.14, -0.28, 0.34]
                : [0.14, -0.46, 0.04]
          }
          size={
            patient.initialPose === 'SITTING' ||
            patient.initialPose === 'SEMI_SITTING'
              ? [0.28, 0.38, 0.88]
              : [0.28, 0.88, 0.38]
          }
          isHighlighted={activeBodyPartKey === 'RIGHT_LEG'}
        />
      </group>

      {/* P4 Expanding Dark Crimson Blood Pool on Asphalt */}
      {vitals.hasArterialBleed && (
        <mesh
          ref={bloodPoolRef}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0.14, 0.017, 0.32]}
          raycast={NO_RAYCAST}
        >
          <circleGeometry args={[0.32, 24]} />
          <meshStandardMaterial
            color="#4a0404"
            roughness={0.14}
            metalness={0.25}
            transparent
            opacity={0.92}
          />
        </mesh>
      )}

      {/* Subtle Ground Triage Ring when Tagged */}
      {tagColor && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.024, 0]}
          raycast={NO_RAYCAST}
        >
          <ringGeometry args={[0.58, 0.68, 32]} />
          <meshStandardMaterial
            color={tagColor}
            emissive={tagColor}
            emissiveIntensity={state.assignedTag === 'BLACK' ? 0.35 : 1.5}
            transparent
            opacity={0.75}
            toneMapped={false}
          />
        </mesh>
      )}
    </group>
  );
}
