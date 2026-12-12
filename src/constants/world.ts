/**
 * 1:1 Real-World Metric Scale Constants (1 unit = 1 meter)
 */

// Player physical dimensions & movement speeds (m, m/s)
export const STANDING_EYE_HEIGHT = 1.62;
export const CROUCH_EYE_HEIGHT = 0.95;
export const PLAYER_RADIUS = 0.35;

export const WALK_SPEED = 4.2;
export const SPRINT_SPEED = 7.0;
export const CROUCH_SPEED = 2.0;

// Highway road dimensions (4-lane two-way highway, meters)
export const LANE_WIDTH = 3.5;
export const TOTAL_ROAD_WIDTH = 15.0;
export const ROAD_LENGTH = 60.0;

// Central median open gap in the crash zone (Z: -13 ~ +9 is open for crossing)
export const MEDIAN_OPEN_MIN_Z = -13.0;
export const MEDIAN_OPEN_MAX_Z = 9.0;

// Mission timer (seconds)
export const MISSION_DURATION_SEC = 180;

// Green Triage Safe Zone (open area behind the ambulance)
export const SAFE_ZONE_CENTER: [number, number, number] = [-3.4, 0, -16.5];
export const SAFE_ZONE_RADIUS = 3.0;

export interface VehicleCollider {
  id: string;
  label: string;
  type: 'AMBULANCE' | 'SEDAN';
  position: [number, number, number];
  rotationY: number;
  /** Width (X), Height (Y), Length (Z) in meters */
  size: [number, number, number];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * 1 Ambulance + 2 Crashed Sedans (3 vehicles total)
 * Verified non-overlapping layout with wide pedestrian corridors (>= 1.5m).
 */
export const VEHICLE_COLLIDERS: VehicleCollider[] = [
  {
    id: 'ambulance-1',
    label: '119 구급차',
    type: 'AMBULANCE',
    position: [-3.4, 0, -10.5],
    rotationY: 0,
    size: [2.2, 2.5, 5.8],
    minX: -4.5,
    maxX: -2.3,
    minZ: -13.4,
    maxZ: -7.6,
  },
  {
    id: 'car-1',
    label: '사고 승용차 1 (은색)',
    type: 'SEDAN',
    position: [3.1, 0, -3.0],
    rotationY: 0.25,
    size: [1.9, 1.5, 4.5],
    minX: 1.75,
    maxX: 4.45,
    minZ: -5.35,
    maxZ: -0.65,
  },
  {
    id: 'car-2',
    label: '사고 승용차 2 (검정색)',
    type: 'SEDAN',
    position: [-2.8, 0, 3.8],
    rotationY: -0.32,
    size: [1.9, 1.5, 4.5],
    minX: -4.25,
    maxX: -1.35,
    minZ: 1.45,
    maxZ: 6.15,
  },
];
