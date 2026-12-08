import * as THREE from 'three';

const bodyHitboxSet = new Set<THREE.Mesh>();
let cachedHitboxList: THREE.Mesh[] = [];
let isDirty = false;

/**
 * Registers a transparent 6-part body hitbox mesh for dedicated lightweight raycasting.
 */
export function registerBodyHitbox(mesh: THREE.Mesh): void {
  if (!bodyHitboxSet.has(mesh)) {
    bodyHitboxSet.add(mesh);
    isDirty = true;
  }
}

/**
 * Unregisters a body hitbox mesh when unmounted or replaced.
 */
export function unregisterBodyHitbox(mesh: THREE.Mesh): void {
  if (bodyHitboxSet.delete(mesh)) {
    isDirty = true;
  }
}

/**
 * Returns a cached array of only the 6-part body hitbox meshes (never SkinnedMesh).
 */
export function getBodyHitboxMeshes(): THREE.Mesh[] {
  if (isDirty) {
    cachedHitboxList = Array.from(bodyHitboxSet);
    isDirty = false;
  }
  return cachedHitboxList;
}
