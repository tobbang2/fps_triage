import { Html } from '@react-three/drei';
import { useTriageStore } from '../../store/useTriageStore';
import { PatientData } from '../../types/triage';

function PatientAnchorMarker({
  patient,
  isHovered,
  isInspected,
}: {
  patient: PatientData;
  isHovered: boolean;
  isInspected: boolean;
}) {
  const isSupine = patient.initialPose === 'SUPINE';
  const isWalking = patient.initialPose === 'WALKING_LIMP';
  const isSitting =
    patient.initialPose === 'SITTING' || patient.initialPose === 'SEMI_SITTING';

  const ringColor = isInspected
    ? '#38bdf8'
    : isHovered
      ? '#22d3ee'
      : '#0ea5e9';
  const bodyColor = isInspected
    ? '#38bdf8'
    : isHovered
      ? '#67e8f9'
      : '#64748b';

  const labelHeight = isWalking ? 2.05 : isSitting ? 1.45 : 0.95;

  return (
    <group
      name={`patient-target-${patient.id}`}
      position={patient.position}
      rotation={[0, patient.rotationY, 0]}
      userData={{ patientId: patient.id }}
    >
      {/* Translucent tactical ground ring */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.03, 0]}
        userData={{ patientId: patient.id }}
      >
        <ringGeometry args={[0.52, 0.66, 32]} />
        <meshStandardMaterial
          color={ringColor}
          emissive={ringColor}
          emissiveIntensity={isHovered || isInspected ? 2.0 : 0.9}
          transparent
          opacity={isHovered || isInspected ? 0.85 : 0.45}
          toneMapped={false}
        />
      </mesh>

      {/* Human silhouette capsule placeholder (oriented by pose) */}
      {isWalking && (
        <group userData={{ patientId: patient.id }}>
          {/* Standing torso/legs capsule */}
          <mesh
            position={[0, 0.85, 0]}
            castShadow
            userData={{ patientId: patient.id }}
          >
            <capsuleGeometry args={[0.24, 1.05, 8, 16]} />
            <meshStandardMaterial
              color={bodyColor}
              transparent
              opacity={0.72}
              roughness={0.45}
            />
          </mesh>
          {/* Head sphere */}
          <mesh
            position={[0, 1.62, 0]}
            castShadow
            userData={{ patientId: patient.id }}
          >
            <sphereGeometry args={[0.14, 14, 14]} />
            <meshStandardMaterial
              color={bodyColor}
              transparent
              opacity={0.82}
              roughness={0.4}
            />
          </mesh>
        </group>
      )}

      {isSupine && (
        <group userData={{ patientId: patient.id }}>
          {/* Supine lying capsule along local Z */}
          <mesh
            position={[0, 0.22, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow
            userData={{ patientId: patient.id }}
          >
            <capsuleGeometry args={[0.22, 1.05, 8, 16]} />
            <meshStandardMaterial
              color={bodyColor}
              transparent
              opacity={0.72}
              roughness={0.45}
            />
          </mesh>
          {/* Head sphere */}
          <mesh
            position={[0, 0.2, -0.78]}
            castShadow
            userData={{ patientId: patient.id }}
          >
            <sphereGeometry args={[0.14, 14, 14]} />
            <meshStandardMaterial
              color={bodyColor}
              transparent
              opacity={0.82}
              roughness={0.4}
            />
          </mesh>
        </group>
      )}

      {isSitting && (
        <group userData={{ patientId: patient.id }}>
          {/* Seated / semi-sitting torso */}
          <mesh
            position={[0, 0.56, -0.08]}
            rotation={[patient.initialPose === 'SEMI_SITTING' ? -0.35 : -0.1, 0, 0]}
            castShadow
            userData={{ patientId: patient.id }}
          >
            <capsuleGeometry args={[0.23, 0.58, 8, 16]} />
            <meshStandardMaterial
              color={bodyColor}
              transparent
              opacity={0.72}
              roughness={0.45}
            />
          </mesh>
          {/* Extended legs */}
          <mesh
            position={[0, 0.18, 0.38]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow
            userData={{ patientId: patient.id }}
          >
            <capsuleGeometry args={[0.16, 0.55, 8, 12]} />
            <meshStandardMaterial
              color={bodyColor}
              transparent
              opacity={0.68}
              roughness={0.45}
            />
          </mesh>
          {/* Head sphere */}
          <mesh
            position={[0, 1.05, -0.15]}
            castShadow
            userData={{ patientId: patient.id }}
          >
            <sphereGeometry args={[0.14, 14, 14]} />
            <meshStandardMaterial
              color={bodyColor}
              transparent
              opacity={0.82}
              roughness={0.4}
            />
          </mesh>
        </group>
      )}

      {/* Invisible generous hit cylinder for comfortable raycast targeting */}
      <mesh
        position={[0, isSupine ? 0.35 : 0.85, 0]}
        userData={{ patientId: patient.id }}
      >
        <cylinderGeometry args={[0.55, 0.55, isSupine ? 0.7 : 1.75, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Top P1~P5 tactical ID badge */}
      <Html
        position={[0, labelHeight, 0]}
        center
        distanceFactor={10}
        zIndexRange={[10, 0]}
        style={{ pointerEvents: 'none', userSelect: 'none' }}
      >
        <div
          className={`px-2 py-0.5 rounded text-xs font-mono font-bold tracking-wider border backdrop-blur-sm whitespace-nowrap transition-colors ${
            isInspected
              ? 'bg-sky-500/30 border-sky-300 text-sky-100'
              : isHovered
                ? 'bg-cyan-500/30 border-cyan-300 text-cyan-100'
                : 'bg-slate-900/75 border-slate-500/60 text-slate-200'
          }`}
        >
          {patient.code}
        </div>
      </Html>
    </group>
  );
}

export function PatientAnchors() {
  const patients = useTriageStore((s) => s.patients);
  const hoveredPatientId = useTriageStore((s) => s.hoveredPatientId);
  const inspectedPatientId = useTriageStore((s) => s.inspectedPatientId);

  return (
    <group name="patient-anchors">
      {patients.map((patient) => (
        <PatientAnchorMarker
          key={patient.id}
          patient={patient}
          isHovered={hoveredPatientId === patient.id}
          isInspected={inspectedPatientId === patient.id}
        />
      ))}
    </group>
  );
}
