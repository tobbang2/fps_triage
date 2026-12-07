import { useMemo, useRef, useState } from 'react';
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

function PatientInstance({ patient }: { patient: PatientData }) {
  const groupRef = useRef<THREE.Group>(null);
  const waypointIdxRef = useRef(0);
  const [hasArrived, setHasArrived] = useState(false);

  const targetVec = useMemo(() => new THREE.Vector3(), []);
  const dirVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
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

    targetVec.set(wp[0], 0, wp[2]);
    dirVec.subVectors(targetVec, groupRef.current.position);
    dirVec.y = 0;
    const dist = dirVec.length();

    if (dist < 0.15) {
      waypointIdxRef.current += 1;
      if (waypointIdxRef.current >= P1_SAFE_ZONE_WAYPOINTS.length) {
        setHasArrived(true);
      }
      return;
    }

    dirVec.normalize();
    const step = Math.min(dist, LIMP_WALK_SPEED * dt);
    groupRef.current.position.x += dirVec.x * step;
    groupRef.current.position.z += dirVec.z * step;

    const targetYaw = Math.atan2(dirVec.x, dirVec.z);
    let diff = targetYaw - groupRef.current.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    groupRef.current.rotation.y += diff * Math.min(1, dt * 6);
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
