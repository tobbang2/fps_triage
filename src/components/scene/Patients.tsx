import { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SAFE_ZONE_CENTER } from '../../constants/world';
import { useTriageStore } from '../../store/useTriageStore';
import { PatientData } from '../../types/triage';
import { PatientRig } from './PatientRig';

// Waypoints for P1 walking from [-5.0, 0, -6.2] cleanly around the ambulance (minX: -4.5) to SAFE_ZONE_CENTER [-3.4, 0, -16.5]
const P1_SAFE_ZONE_WAYPOINTS: [number, number, number][] = [
  [-5.4, 0, -10.5],
  [-5.2, 0, -14.8],
  [SAFE_ZONE_CENTER[0], 0, SAFE_ZONE_CENTER[2]],
];

const LIMP_WALK_SPEED = 1.45; // m/s limping speed

// Module-level reusable vectors to avoid per-frame allocations
const _patientTargetVec = new THREE.Vector3();
const _patientDirVec = new THREE.Vector3();

function PatientInstance({ patient }: { patient: PatientData }) {
  const groupRef = useRef<THREE.Group>(null);
  const waypointIdxRef = useRef(0);
  const [hasArrived, setHasArrived] = useState(false);

  useFrame((_, delta) => {
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0;
    if (!groupRef.current) return;

    if (!patient.vitals.canWalk || !patient.state.isWalkingToSafeZone) {
      if (waypointIdxRef.current !== 0 || hasArrived) {
        waypointIdxRef.current = 0;
        setHasArrived(false);
        groupRef.current.position.set(
          patient.position[0],
          patient.position[1],
          patient.position[2]
        );
        groupRef.current.rotation.y = patient.rotationY;
      }
      return;
    }

    if (hasArrived) return;

    const wp = P1_SAFE_ZONE_WAYPOINTS[waypointIdxRef.current];
    if (!wp) {
      setHasArrived(true);
      return;
    }

    _patientTargetVec.set(wp[0], 0, wp[2]);
    _patientDirVec.subVectors(_patientTargetVec, groupRef.current.position);
    _patientDirVec.y = 0;
    const dist = _patientDirVec.length();

    if (dist < 0.15) {
      waypointIdxRef.current += 1;
      if (waypointIdxRef.current >= P1_SAFE_ZONE_WAYPOINTS.length) {
        setHasArrived(true);
      }
      return;
    }

    _patientDirVec.normalize();
    const step = Math.min(dist, LIMP_WALK_SPEED * dt);
    const nextX = groupRef.current.position.x + _patientDirVec.x * step;
    const nextZ = groupRef.current.position.z + _patientDirVec.z * step;
    if (Number.isFinite(nextX) && Number.isFinite(nextZ)) {
      groupRef.current.position.x = nextX;
      groupRef.current.position.z = nextZ;
    }

    const targetYaw = Math.atan2(_patientDirVec.x, _patientDirVec.z);
    let diff = targetYaw - groupRef.current.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const nextYaw = groupRef.current.rotation.y + diff * Math.min(1, dt * 6);
    if (Number.isFinite(nextYaw)) {
      groupRef.current.rotation.y = nextYaw;
    }
  });

  return (
    <group
      ref={groupRef}
      name={`patient-entity-${patient.id}`}
      position={patient.position}
      rotation={[0, patient.rotationY, 0]}
      userData={{ patientId: patient.id }}
    >
      <PatientRig
        patient={patient}
        isMovingToSafeZone={patient.state.isWalkingToSafeZone}
        hasArrivedSafeZone={hasArrived}
      />
    </group>
  );
}

export function Patients() {
  const patients = useTriageStore((s) => s.patients);

  return (
    <group name="patients-group">
      {patients.map((patient) => (
        <PatientInstance key={patient.id} patient={patient} />
      ))}
    </group>
  );
}
