import * as THREE from 'three';

/**
 * Single shared unit CircleGeometry + unlit Material for ground blob shadows
 * across all patients and vehicles (zero shadow-map VRAM overhead).
 */
export const SHARED_BLOB_SHADOW_GEO = new THREE.CircleGeometry(1, 16);
export const SHARED_BLOB_SHADOW_MAT = new THREE.MeshBasicMaterial({
  color: '#03050a',
  transparent: true,
  opacity: 0.56,
  depthWrite: false,
});

const MATERIAL_TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'displacementMap',
  'lightMap',
] as const;

/**
 * Strips heavy PBR maps (normal/roughness/ao/metalness/bump/displacement) from a
 * Material and immediately disposes those stripped textures from GPU memory,
 * keeping only the base diffuse `map` for lightweight shared-texture rendering.
 */
export function stripHeavyPbrMaps(mat: THREE.Material): void {
  const std = mat as THREE.MeshStandardMaterial;
  if (!std.isMeshStandardMaterial) return;

  if (std.normalMap) {
    std.normalMap.dispose();
    std.normalMap = null;
  }
  if (std.roughnessMap) {
    std.roughnessMap.dispose();
    std.roughnessMap = null;
  }
  if (std.aoMap) {
    std.aoMap.dispose();
    std.aoMap = null;
  }
  if (std.metalnessMap) {
    std.metalnessMap.dispose();
    std.metalnessMap = null;
  }
  if (std.bumpMap) {
    std.bumpMap.dispose();
    std.bumpMap = null;
  }
  if (std.displacementMap) {
    std.displacementMap.dispose();
    std.displacementMap = null;
  }
  std.needsUpdate = true;
}

/**
 * Disposes all geometries, materials, and (optionally) textures inside a subtree.
 */
export function disposeObject3DResources(
  root: THREE.Object3D,
  options: { disposeGeometries?: boolean; disposeMaterials?: boolean; disposeTextures?: boolean } = {}
): void {
  const {
    disposeGeometries = true,
    disposeMaterials = true,
    disposeTextures = false,
  } = options;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh && !(obj as THREE.SkinnedMesh).isSkinnedMesh) return;

    if (disposeGeometries && mesh.geometry) {
      mesh.geometry.dispose();
    }

    if (disposeMaterials && mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        if (!m) continue;
        if (disposeTextures) {
          const rec = m as unknown as Record<string, THREE.Texture | null | undefined>;
          for (let k = 0; k < MATERIAL_TEXTURE_KEYS.length; k++) {
            const tex = rec[MATERIAL_TEXTURE_KEYS[k]];
            if (tex && typeof tex.dispose === 'function') {
              tex.dispose();
              rec[MATERIAL_TEXTURE_KEYS[k]] = null;
            }
          }
        }
        m.dispose();
      }
    }
  });
}
