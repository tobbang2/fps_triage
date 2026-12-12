/** Mutable per-frame pose shared between the 3D scene and the HUD (avoids React re-renders). */
export interface PatientMarker {
  id: string;
  x: number;
  z: number;
}

export const playerPose = {
  x: 0,
  z: 0,
  /** camera yaw in radians; 0 = looking toward -Z (three.js default) */
  yaw: 0,
  patients: [] as PatientMarker[],
};
