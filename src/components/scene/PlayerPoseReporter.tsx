import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useTriageStore } from '../../store/useTriageStore';
import { playerPose } from './playerPose';

const tmp = new THREE.Vector3();
const dir = new THREE.Vector3();

/** Writes camera yaw/position and live patient world positions into `playerPose` each frame. */
export function PlayerPoseReporter() {
  const { camera, scene } = useThree();
  useFrame(() => {
    camera.getWorldDirection(dir);
    playerPose.x = camera.position.x;
    playerPose.z = camera.position.z;
    playerPose.yaw = Math.atan2(-dir.x, -dir.z);
    const patients = useTriageStore.getState().patients;
    const out = playerPose.patients;
    out.length = patients.length;
    for (let i = 0; i < patients.length; i++) {
      const p = patients[i];
      const obj = scene.getObjectByName(`patient-entity-${p.id}`);
      if (obj) obj.getWorldPosition(tmp);
      else tmp.set(p.position[0], p.position[1], p.position[2]);
      const m = out[i] ?? (out[i] = { id: p.id, x: 0, z: 0 });
      m.id = p.id;
      m.x = tmp.x;
      m.z = tmp.z;
    }
  });
  return null;
}
