import { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { createPortal, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { useTriageStore } from '../../store/useTriageStore';
import {
  BodyPartKey,
  BodyZone,
  PatientBoneKey,
  PatientData,
  PatientWound,
  TriageTag,
} from '../../types/triage';
import { registerBodyHitbox, unregisterBodyHitbox } from './hitboxRegistry';
import {
  SHARED_BLOB_SHADOW_GEO,
  SHARED_BLOB_SHADOW_MAT,
  disposeObject3DResources,
  stripHeavyPbrMaps,
} from './sharedResources';

const NO_RAYCAST = () => null;
const TARGET_HUMAN_HEIGHT_M = 1.73;

const MODEL_BASE = `${import.meta.env.BASE_URL}models`;
const MODEL_PATHS = {
  lying: `${MODEL_BASE}/lying.glb`,
  sitting: `${MODEL_BASE}/sitting.glb`,
  walking: `${MODEL_BASE}/walking.glb`,
} as const;

// Preload ONLY the single base skin model (lying/walking are clip-only and disposed immediately)
useGLTF.preload(MODEL_PATHS.sitting);

interface ExtractedClipBundle {
  lyingClip: THREE.AnimationClip | null;
  lyingRootScale: number;
  walkingClip: THREE.AnimationClip | null;
  walkingRootScale: number;
}

let cachedExtraClips: ExtractedClipBundle | null = null;
let extraClipsPromise: Promise<ExtractedClipBundle> | null = null;
const sanitizedBaseScenes = new WeakSet<THREE.Object3D>();

async function loadClipOnlyFromGlb(
  loader: GLTFLoader,
  url: string,
  preferredName: string
): Promise<{ clip: THREE.AnimationClip | null; rootScale: number }> {
  const gltf = await loader.loadAsync(url);
  const rootObj = gltf.scene.getObjectByName('MixamoCharacterRoot');
  const rootScale = rootObj ? rootObj.scale.x || 1 : 1;
  const rawClip =
    gltf.animations.find((a) => a.name === preferredName) ??
    gltf.animations[0] ??
    null;
  const clip = rawClip ? rawClip.clone() : null;

  // Immediately free every mesh geometry, material, and texture from memory/VRAM
  disposeObject3DResources(gltf.scene, {
    disposeGeometries: true,
    disposeMaterials: true,
    disposeTextures: true,
  });
  gltf.scene.clear();
  gltf.animations.length = 0;

  return { clip, rootScale };
}

function useExtraAnimationClips(): ExtractedClipBundle {
  if (cachedExtraClips) return cachedExtraClips;

  if (!extraClipsPromise) {
    const loader = new GLTFLoader();
    extraClipsPromise = Promise.all([
      loadClipOnlyFromGlb(loader, MODEL_PATHS.lying, 'lying'),
      loadClipOnlyFromGlb(loader, MODEL_PATHS.walking, 'walking'),
    ]).then(([lyingRes, walkingRes]) => {
      cachedExtraClips = {
        lyingClip: lyingRes.clip,
        lyingRootScale: lyingRes.rootScale,
        walkingClip: walkingRes.clip,
        walkingRootScale: walkingRes.rootScale,
      };
      return cachedExtraClips;
    });
  }

  throw extraClipsPromise;
}

const TAG_COLORS: Record<TriageTag, string> = {
  RED: '#ef4444',
  YELLOW: '#eab308',
  GREEN: '#22c55e',
  BLACK: '#18181b',
};

const ZONE_DEBUG_COLORS: Record<BodyZone, string> = {
  HEAD: '#38bdf8',
  SHOULDER: '#a855f7',
  CHEST: '#22c55e',
  ABDOMEN: '#eab308',
  ARMS: '#f97316',
  LEGS: '#ef4444',
};

interface AppearancePreset {
  topColor: string;
  topEmissive: string;
  pantsColor: string;
  skinTint: string;
  shoesColor: string;
  hairColor: string;
  vestColor: string | null;
  sashColor: string | null;
  beltColor: string | null;
}

const PATIENT_APPEARANCE_PRESETS: AppearancePreset[] = [
  {
    // P1: Walking patient - sky/cobalt jacket, charcoal pants, cyan messenger sash
    topColor: '#38bdf8',
    topEmissive: '#0369a1',
    pantsColor: '#334155',
    skinTint: '#ffe0c8',
    shoesColor: '#e2e8f0',
    hairColor: '#1c1917',
    vestColor: null,
    sashColor: '#0ea5e9',
    beltColor: null,
  },
  {
    // P2: Lying apnea patient - forest/slate top, dark khaki pants, utility belt
    topColor: '#4ade80',
    topEmissive: '#14532d',
    pantsColor: '#57534e',
    skinTint: '#c99c7b',
    shoesColor: '#1e293b',
    hairColor: '#09090b',
    vestColor: null,
    sashColor: null,
    beltColor: '#78350f',
  },
  {
    // P3: Lying airway patient - rose/crimson top, indigo pants, bright yellow-orange hi-vis vest
    topColor: '#fb7185',
    topEmissive: '#881337',
    pantsColor: '#312e81',
    skinTint: '#ffe8d8',
    shoesColor: '#f8fafc',
    hairColor: '#451a03',
    vestColor: '#facc15',
    sashColor: null,
    beltColor: null,
  },
  {
    // P4: Semi-sitting arterial bleed driver - olive top, slate cargo pants, hi-vis orange vest
    topColor: '#a3e635',
    topEmissive: '#365314',
    pantsColor: '#475569',
    skinTint: '#b2825e',
    shoesColor: '#27272a',
    hairColor: '#18181b',
    vestColor: '#f97316',
    sashColor: null,
    beltColor: '#1e293b',
  },
  {
    // P5: Sitting leg fracture patient - warm amber/mustard top, bright denim pants, crossbody strap
    topColor: '#fbbf24',
    topEmissive: '#92400e',
    pantsColor: '#60a5fa',
    skinTint: '#f4c7a8',
    shoesColor: '#f1f5f9',
    hairColor: '#78350f',
    vestColor: null,
    sashColor: '#e2e8f0',
    beltColor: null,
  },
];

// Physiological skin tint & CRT visualization palette
const SKIN_CYANOSIS_COLOR = new THREE.Color('#8fa4c9');
const SKIN_CYANOSIS_EMISSIVE = new THREE.Color('#3b5180');
const SKIN_PALLOR_COLOR = new THREE.Color('#d8d5ce');
const SKIN_PALLOR_EMISSIVE = new THREE.Color('#8e8b84');
const SKIN_NORMAL_EMISSIVE = new THREE.Color('#000000');
const CRT_BLANCHED_COLOR = new THREE.Color('#f1f5f9');
const CRT_PERFUSED_NORMAL_COLOR = new THREE.Color('#fb7185');
const CRT_PERFUSED_DELAYED_COLOR = new THREE.Color('#e2b8be');

const ALERT_LOOK_RANGE_M = 4.0;

// Module-level reusable math objects to prevent per-frame GC allocations in useFrame
const _scratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _scratchQuat = new THREE.Quaternion();
const _scratchLocalCam = new THREE.Vector3();
const _scratchLocalDir = new THREE.Vector3();
const _scratchHeadPos = new THREE.Vector3();
const _scratchTargetSkin = new THREE.Color();
const _scratchTargetEmissive = new THREE.Color();
const _tmpWorldScale = new THREE.Vector3();
const _tmpBox3 = new THREE.Box3();

function isFiniteQuat(q: THREE.Quaternion): boolean {
  return (
    Number.isFinite(q.x) &&
    Number.isFinite(q.y) &&
    Number.isFinite(q.z) &&
    Number.isFinite(q.w)
  );
}

const BREATH_PUFFS = [
  { phaseOffset: 0.0, driftX: 0.025 },
  { phaseOffset: 0.33, driftX: -0.025 },
  { phaseOffset: 0.66, driftX: 0.018 },
] as const;

const MAX_WOUND_DROPLETS = 3;
const WOUND_DROP_CONFIGS = Array.from({ length: MAX_WOUND_DROPLETS }, (_, i) => ({
  phaseOffset: i / MAX_WOUND_DROPLETS,
  spreadX: (i - (MAX_WOUND_DROPLETS - 1) / 2) * 0.024,
  spreadY: (i % 2 === 0 ? -1 : 1) * 0.015,
}));

type ClipStateName = 'lying' | 'sitting' | 'idle' | 'walking';

export interface DiscoveredBones {
  head: THREE.Object3D | null;
  neck: THREE.Object3D | null;
  spine2: THREE.Object3D | null;
  spine1: THREE.Object3D | null;
  hips: THREE.Object3D | null;
  leftShoulder: THREE.Object3D | null;
  rightShoulder: THREE.Object3D | null;
  leftArm: THREE.Object3D | null;
  leftForeArm: THREE.Object3D | null;
  leftHand: THREE.Object3D | null;
  rightArm: THREE.Object3D | null;
  rightForeArm: THREE.Object3D | null;
  rightHand: THREE.Object3D | null;
  leftUpLeg: THREE.Object3D | null;
  leftLeg: THREE.Object3D | null;
  rightUpLeg: THREE.Object3D | null;
  rightLeg: THREE.Object3D | null;
}

interface PreparedMixamoRig {
  scene: THREE.Group;
  skinMaterials: THREE.MeshStandardMaterial[];
}

function normalizeClip(
  clip: THREE.AnimationClip,
  targetName: ClipStateName,
  positionScale = 1
): THREE.AnimationClip {
  const cloned = clip.clone();
  cloned.name = targetName;
  for (let i = 0; i < cloned.tracks.length; i++) {
    const track = cloned.tracks[i];
    track.name = track.name.replace(/^mixamorig\d*/, 'mixamorig');
    if (
      positionScale !== 1 &&
      track.name.endsWith('.position') &&
      track.values
    ) {
      const vals = track.values;
      for (let j = 0; j < vals.length; j++) {
        vals[j] *= positionScale;
      }
    }
  }
  return cloned;
}

function sanitizeBaseMixamoScene(source: THREE.Object3D): void {
  if (sanitizedBaseScenes.has(source)) return;
  sanitizedBaseScenes.add(source);

  source.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh && !(obj as THREE.SkinnedMesh).isSkinnedMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.raycast = NO_RAYCAST;
    mesh.frustumCulled = false;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!m) continue;
      stripHeavyPbrMaps(m);
      const std = m as THREE.MeshStandardMaterial;
      if (std.isMeshStandardMaterial && std.map) {
        std.map.colorSpace = THREE.SRGBColorSpace;
      }
    }
  });
}

function applyAppearanceToMaterial(
  mat: THREE.Material,
  meshNameLower: string,
  preset: AppearancePreset
) {
  if (!(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
  const std = mat as THREE.MeshStandardMaterial;
  // Ensure heavy PBR textures stay stripped and base `map` instance is shared
  std.normalMap = null;
  std.roughnessMap = null;
  std.aoMap = null;
  std.metalnessMap = null;
  std.roughness = Math.max(0.72, std.roughness ?? 0.8);
  std.metalness = Math.min(0.1, std.metalness ?? 0.05);
  std.envMapIntensity = 0.75;
  if (std.map) {
    std.map.colorSpace = THREE.SRGBColorSpace;
  }

  if (
    meshNameLower.includes('top') ||
    meshNameLower.includes('shirt') ||
    meshNameLower.includes('sweater') ||
    meshNameLower.includes('collar')
  ) {
    std.color.set(preset.topColor);
    std.emissive.set(preset.topEmissive);
    std.emissiveIntensity = 0.14;
  } else if (
    meshNameLower.includes('bottom') ||
    meshNameLower.includes('pant')
  ) {
    std.color.set(preset.pantsColor);
    std.emissive.set(preset.pantsColor);
    std.emissiveIntensity = 0.05;
  } else if (meshNameLower.includes('body')) {
    std.color.set(preset.skinTint);
  } else if (
    meshNameLower.includes('shoe') ||
    meshNameLower.includes('sneaker')
  ) {
    std.color.set(preset.shoesColor);
  } else if (meshNameLower.includes('hair')) {
    std.color.set(preset.hairColor);
  }

  std.needsUpdate = true;
}

/**
 * Clones the single base Mixamo GLB via SkeletonUtils, clones lightweight
 * MeshStandardMaterials per patient (sharing the exact same `map` Texture
 * instance with no normal/roughness/ao maps), and normalizes character scale.
 */
function prepareClonedMixamoScene(
  source: THREE.Object3D,
  appearanceIndex: number
): PreparedMixamoRig {
  sanitizeBaseMixamoScene(source);
  const cloned = SkeletonUtils.clone(source) as THREE.Group;
  const skinMaterials: THREE.MeshStandardMaterial[] = [];
  const preset =
    PATIENT_APPEARANCE_PRESETS[
      ((appearanceIndex % PATIENT_APPEARANCE_PRESETS.length) +
        PATIENT_APPEARANCE_PRESETS.length) %
        PATIENT_APPEARANCE_PRESETS.length
    ];

  cloned.traverse((obj) => {
    if (obj.name && obj.name.startsWith('mixamorig')) {
      obj.name = obj.name.replace(/^mixamorig\d*/, 'mixamorig');
    }

    if ((obj as THREE.Mesh).isMesh || (obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.raycast = NO_RAYCAST;
      mesh.frustumCulled = false;

      const meshNameLower = (mesh.name || '').toLowerCase();
      const mats = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      const nextMats = mats.map((m) => {
        if (!m) return m;
        // Material.clone() shares the existing `map` Texture instance
        const mat = m.clone();
        applyAppearanceToMaterial(mat, meshNameLower, preset);
        if (
          meshNameLower.includes('body') &&
          (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial
        ) {
          skinMaterials.push(mat as THREE.MeshStandardMaterial);
        }
        return mat;
      });
      mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
    }
  });

  // Normalize character height around ~1.73m when unscaled
  cloned.updateMatrixWorld(true);
  _tmpBox3.setFromObject(cloned);
  const height = _tmpBox3.max.y - _tmpBox3.min.y;
  if (height > 10 || (height > 0.05 && (height < 1.4 || height > 2.2))) {
    const factor = TARGET_HUMAN_HEIGHT_M / height;
    cloned.scale.multiplyScalar(factor);
  }
  cloned.updateMatrixWorld(true);

  return { scene: cloned, skinMaterials };
}

/**
 * Traverses the cloned skeleton and object hierarchy to locate core Mixamo bones
 * using substring `.includes()` matching (independent of `mixamorig` prefix).
 */
function findPatientBones(clonedScene: THREE.Object3D): DiscoveredBones {
  const candidates: THREE.Object3D[] = [];
  const seen = new Set<THREE.Object3D>();

  const collect = (obj: THREE.Object3D | null | undefined) => {
    if (!obj || seen.has(obj)) return;
    seen.add(obj);
    candidates.push(obj);
  };

  clonedScene.traverse((obj) => {
    collect(obj);
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton?.bones) {
      for (const bone of skinned.skeleton.bones) {
        collect(bone);
      }
    }
  });

  const matchBone = (
    predicate: (name: string) => boolean
  ): THREE.Object3D | null => {
    return (
      candidates.find((b) => (b as THREE.Bone).isBone && predicate(b.name)) ??
      candidates.find((b) => predicate(b.name)) ??
      null
    );
  };

  return {
    head: matchBone(
      (n) => n.includes('Head') && !n.includes('End') && !n.includes('Top')
    ),
    neck: matchBone((n) => n.includes('Neck')),
    spine2: matchBone((n) => n.includes('Spine2')),
    spine1: matchBone((n) => n.includes('Spine1')),
    hips: matchBone((n) => n.includes('Hips')),
    leftShoulder: matchBone((n) => n.includes('LeftShoulder')),
    rightShoulder: matchBone((n) => n.includes('RightShoulder')),
    leftArm: matchBone((n) => n.includes('LeftArm')),
    leftForeArm: matchBone((n) => n.includes('LeftForeArm')),
    leftHand: matchBone(
      (n) =>
        n.includes('LeftHand') &&
        !/(Thumb|Index|Middle|Ring|Pinky)/.test(n)
    ),
    rightArm: matchBone((n) => n.includes('RightArm')),
    rightForeArm: matchBone((n) => n.includes('RightForeArm')),
    rightHand: matchBone(
      (n) =>
        n.includes('RightHand') &&
        !/(Thumb|Index|Middle|Ring|Pinky)/.test(n)
    ),
    leftUpLeg: matchBone((n) => n.includes('LeftUpLeg')),
    leftLeg: matchBone((n) => n.includes('LeftLeg')),
    rightUpLeg: matchBone((n) => n.includes('RightUpLeg')),
    rightLeg: matchBone((n) => n.includes('RightLeg')),
  };
}

function getInverseScaleForBone(bone: THREE.Object3D | null): [number, number, number] {
  if (!bone) return [1, 1, 1];
  bone.getWorldScale(_tmpWorldScale);
  return [
    _tmpWorldScale.x > 1e-5 ? 1 / _tmpWorldScale.x : 1,
    _tmpWorldScale.y > 1e-5 ? 1 / _tmpWorldScale.y : 1,
    _tmpWorldScale.z > 1e-5 ? 1 / _tmpWorldScale.z : 1,
  ];
}

function resolveBoneForKey(
  bones: DiscoveredBones,
  key: PatientBoneKey
): THREE.Object3D | null {
  switch (key) {
    case 'head':
      return bones.head;
    case 'spine2':
      return bones.spine2;
    case 'leftArm':
      return bones.leftArm ?? bones.leftForeArm;
    case 'leftForeArm':
      return bones.leftForeArm ?? bones.leftArm;
    case 'rightArm':
      return bones.rightArm ?? bones.rightForeArm;
    case 'rightForeArm':
      return bones.rightForeArm ?? bones.rightArm;
    case 'leftUpLeg':
      return bones.leftUpLeg ?? bones.leftLeg;
    case 'leftLeg':
      return bones.leftLeg ?? bones.leftUpLeg;
    case 'rightUpLeg':
      return bones.rightUpLeg ?? bones.rightLeg;
    case 'rightLeg':
      return bones.rightLeg ?? bones.rightUpLeg;
  }
}

interface RegisteredHitboxMeshProps {
  patientId: string;
  zone: BodyZone;
  bodyPartKey: BodyPartKey;
  bodyPartLabel: string;
  offset: [number, number, number];
  size: [number, number, number];
  isHighlighted: boolean;
  debugShowHitboxes: boolean;
  nameSuffix?: string;
}

function RegisteredHitboxMesh({
  patientId,
  zone,
  bodyPartKey,
  bodyPartLabel,
  offset,
  size,
  isHighlighted,
  debugShowHitboxes,
  nameSuffix = '',
}: RegisteredHitboxMeshProps) {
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

  const debugColor = ZONE_DEBUG_COLORS[zone];
  const isVisible = isHighlighted || debugShowHitboxes;

  return (
    <mesh
      ref={meshRef}
      position={offset}
      visible={isVisible}
      userData={{
        isBodyHitbox: true,
        patientId,
        zone,
        bodyPartKey,
        bodyPartLabel,
      }}
      name={`hitbox-${patientId}-${bodyPartKey}${nameSuffix}`}
    >
      <boxGeometry args={size} />
      {isHighlighted ? (
        <meshStandardMaterial
          color="#22d3ee"
          emissive="#22d3ee"
          emissiveIntensity={1.5}
          transparent
          opacity={0.36}
          depthWrite={false}
          toneMapped={false}
        />
      ) : debugShowHitboxes ? (
        <meshStandardMaterial
          color={debugColor}
          emissive={debugColor}
          emissiveIntensity={0.65}
          transparent
          opacity={0.28}
          depthWrite={false}
          wireframe={false}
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

interface BoneAttachedHitboxProps extends RegisteredHitboxMeshProps {
  bone: THREE.Object3D | null;
}

function BoneAttachedHitbox({
  bone,
  ...meshProps
}: BoneAttachedHitboxProps) {
  const invScale = useMemo(() => getInverseScaleForBone(bone), [bone]);

  if (!bone) return null;

  return createPortal(
    <group scale={invScale}>
      <RegisteredHitboxMesh {...meshProps} />
    </group>,
    bone
  );
}

interface BoneWoundEffectProps {
  wound: PatientWound;
  bone: THREE.Object3D | null;
  isHemostased: boolean;
}

function BoneWoundEffect({
  wound,
  bone,
  isHemostased,
}: BoneWoundEffectProps) {
  const invScale = useMemo(() => getInverseScaleForBone(bone), [bone]);
  const patchRef = useRef<THREE.Mesh>(null);
  const glowRingRef = useRef<THREE.Mesh>(null);
  const dropletsRef = useRef<THREE.Group>(null);
  const elapsedRef = useRef(0);

  const activeDropCount =
    wound.severity === 'arterial' ? 3 : wound.severity === 'venous' ? 3 : 2;

  const isHeadWound = wound.boneKey === 'head';
  const wrapRadius = wound.limbRadius;
  const basePatchScale =
    wound.severity === 'arterial'
      ? 0.055
      : wound.severity === 'venous'
        ? 0.045
        : 0.036;
  const patchScale = isHeadWound ? basePatchScale * 0.55 : basePatchScale;

  // Pooled bleeding geometries & materials (<= 5 fixed meshes total, disposed on unmount)
  const bleedPool = useMemo(() => {
    const patchGeo = new THREE.SphereGeometry(patchScale, 10, 8);
    const patchMat = new THREE.MeshStandardMaterial({
      color: '#991b1b',
      emissive: '#ef4444',
      emissiveIntensity: 1.1,
      roughness: 0.22,
      metalness: 0.15,
    });
    const ringGeo = new THREE.RingGeometry(patchScale * 0.9, patchScale * 1.55, 16);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const dropGeo = new THREE.SphereGeometry(1, 6, 6);
    const dropMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      emissive: '#991b1b',
      emissiveIntensity: 0.85,
      roughness: 0.15,
    });
    return { patchGeo, patchMat, ringGeo, ringMat, dropGeo, dropMat };
  }, [patchScale]);

  useEffect(() => {
    return () => {
      bleedPool.patchGeo.dispose();
      bleedPool.patchMat.dispose();
      bleedPool.ringGeo.dispose();
      bleedPool.ringMat.dispose();
      bleedPool.dropGeo.dispose();
      bleedPool.dropMat.dispose();
    };
  }, [bleedPool]);

  useFrame((_, delta) => {
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0;
    if (isHemostased) return;
    elapsedRef.current += dt;
    const t = elapsedRef.current;
    const pulseFreq =
      wound.severity === 'arterial'
        ? 1.85
        : wound.severity === 'venous'
          ? 1.15
          : 0.75;
    const pulse = (Math.sin(t * pulseFreq * Math.PI * 2) + 1) * 0.5;

    if (patchRef.current) {
      const baseScale =
        wound.severity === 'arterial'
          ? 1.15
          : wound.severity === 'venous'
            ? 0.95
            : 0.75;
      const s = baseScale * (0.9 + pulse * 0.25);
      patchRef.current.scale.set(s, s * 1.25, s);
      bleedPool.patchMat.emissiveIntensity =
        wound.severity === 'arterial' ? 0.8 + pulse * 1.1 : 0.45 + pulse * 0.65;
    }

    if (glowRingRef.current) {
      const ringScale = 0.85 + pulse * 0.5;
      glowRingRef.current.scale.setScalar(ringScale);
      bleedPool.ringMat.opacity = 0.28 + (1 - pulse) * 0.35;
    }

    if (dropletsRef.current) {
      const children = dropletsRef.current.children;
      const reach =
        wound.severity === 'arterial'
          ? 0.19
          : wound.severity === 'venous'
            ? 0.08
            : 0.045;
      const dripAmp = wound.severity === 'arterial' ? 0.14 : 0.09;
      const dropSize = wound.severity === 'arterial' ? 0.019 : 0.013;

      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (i >= activeDropCount) {
          child.visible = false;
          continue;
        }
        child.visible = true;
        const cfg = WOUND_DROP_CONFIGS[i];
        const life = (t * pulseFreq + cfg.phaseOffset) % 1;
        const arcOut = Math.sin(life * Math.PI) * reach;
        const dripDown = -life * dripAmp;
        child.position.set(
          cfg.spreadX * life,
          dripDown + cfg.spreadY * life,
          arcOut + life * 0.04
        );
        child.scale.setScalar(dropSize * (1 - life * 0.45));
      }
    }
  });

  if (!bone) return null;

  return createPortal(
    <group scale={invScale}>
      {/* Pooled Bleeding Group (reused via visible toggle; max 5 fixed meshes) */}
      <group
        position={wound.offset}
        rotation={wound.rotation ?? [0, 0, 0]}
        visible={!isHemostased}
      >
        <mesh
          ref={patchRef}
          geometry={bleedPool.patchGeo}
          material={bleedPool.patchMat}
          raycast={NO_RAYCAST}
        />
        <mesh
          ref={glowRingRef}
          position={[0, 0, 0.012]}
          geometry={bleedPool.ringGeo}
          material={bleedPool.ringMat}
          raycast={NO_RAYCAST}
        />
        <group ref={dropletsRef}>
          {WOUND_DROP_CONFIGS.map((_, idx) => (
            <mesh
              key={`drop-${wound.id}-${idx}`}
              geometry={bleedPool.dropGeo}
              material={bleedPool.dropMat}
              raycast={NO_RAYCAST}
            />
          ))}
        </group>
      </group>

      {isHemostased &&
        (wound.treatmentVisual === 'tourniquet' ? (
          /* CAT Tourniquet Mesh (Black strap + Orange windlass + soaked gauze pad) */
          <group position={[0, wound.offset[1], 0]} rotation={[0, 0, 0]}>
            <mesh raycast={NO_RAYCAST}>
              <cylinderGeometry args={[wrapRadius, wrapRadius, 0.068, 14]} />
              <meshStandardMaterial color="#111827" roughness={0.7} />
            </mesh>
            <mesh position={[0, 0, wrapRadius + 0.008]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.075, 0.038, 0.024]} />
              <meshStandardMaterial
                color="#f97316"
                emissive="#ea580c"
                emissiveIntensity={0.65}
                roughness={0.4}
              />
            </mesh>
            <mesh
              position={[0, -0.045, wrapRadius - 0.008]}
              raycast={NO_RAYCAST}
            >
              <boxGeometry args={[0.075, 0.055, 0.02]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
            </mesh>
          </group>
        ) : isHeadWound ? (
          /* Compact Forehead/Temple Gauze Patch (does not cover whole cranium) */
          <group
            position={wound.offset}
            rotation={wound.rotation ?? [0.05, 0.2, -0.08]}
          >
            <mesh raycast={NO_RAYCAST}>
              <boxGeometry args={[0.048, 0.032, 0.01]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.85} />
            </mesh>
            <mesh position={[0, 0, -0.001]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.068, 0.011, 0.007]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.8} />
            </mesh>
            <mesh position={[0, 0, 0.004]} raycast={NO_RAYCAST}>
              <sphereGeometry args={[0.009, 8, 8]} />
              <meshStandardMaterial color="#7f1d1d" roughness={0.75} />
            </mesh>
          </group>
        ) : (
          /* Limb Elastic Compression Bandage Wrap */
          <group position={[0, wound.offset[1], 0]}>
            <mesh raycast={NO_RAYCAST}>
              <cylinderGeometry
                args={[wrapRadius + 0.008, wrapRadius + 0.008, 0.14, 14]}
              />
              <meshStandardMaterial color="#f8fafc" roughness={0.85} />
            </mesh>
            <mesh position={[0, 0.042, 0]} raycast={NO_RAYCAST}>
              <torusGeometry args={[wrapRadius + 0.008, 0.01, 6, 14]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.8} />
            </mesh>
            <mesh position={[0, -0.042, 0]} raycast={NO_RAYCAST}>
              <torusGeometry args={[wrapRadius + 0.008, 0.01, 6, 14]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.8} />
            </mesh>
            {/* Medical clip */}
            <mesh position={[0, 0, wrapRadius + 0.014]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.032, 0.045, 0.014]} />
              <meshStandardMaterial color="#38bdf8" roughness={0.45} />
            </mesh>
          </group>
        ))}
    </group>,
    bone
  );
}

interface PatientAccessoriesProps {
  bones: DiscoveredBones;
  preset: AppearancePreset;
}

function PatientAccessories({ bones, preset }: PatientAccessoriesProps) {
  const spine2InvScale = useMemo(
    () => getInverseScaleForBone(bones.spine2),
    [bones.spine2]
  );
  const hipsInvScale = useMemo(() => getInverseScaleForBone(bones.hips), [bones.hips]);

  return (
    <>
      {/* Torso Vest / Crossbody Sash */}
      {bones.spine2 &&
        (preset.vestColor || preset.sashColor) &&
        createPortal(
          <group scale={spine2InvScale}>
            {preset.vestColor && (
              <group position={[0, -0.02, 0.008]} scale={[1.15, 1, 0.74]}>
                {/* Tailored hi-vis safety vest shell */}
                <mesh raycast={NO_RAYCAST}>
                  <cylinderGeometry args={[0.145, 0.132, 0.26, 12]} />
                  <meshStandardMaterial
                    color={preset.vestColor}
                    emissive={preset.vestColor}
                    emissiveIntensity={0.22}
                    roughness={0.55}
                  />
                </mesh>
                {/* Reflective horizontal tape stripes */}
                <mesh position={[0, 0.055, 0]} raycast={NO_RAYCAST}>
                  <cylinderGeometry args={[0.147, 0.144, 0.028, 16]} />
                  <meshStandardMaterial
                    color="#f8fafc"
                    emissive="#e2e8f0"
                    emissiveIntensity={0.3}
                    roughness={0.3}
                  />
                </mesh>
                <mesh position={[0, -0.055, 0]} raycast={NO_RAYCAST}>
                  <cylinderGeometry args={[0.139, 0.135, 0.028, 16]} />
                  <meshStandardMaterial
                    color="#f8fafc"
                    emissive="#e2e8f0"
                    emissiveIntensity={0.3}
                    roughness={0.3}
                  />
                </mesh>
              </group>
            )}
            {preset.sashColor && (
              <mesh
                position={[0, -0.02, 0.005]}
                rotation={[0.08, 0, 0.68]}
                scale={[1.05, 1, 0.7]}
                raycast={NO_RAYCAST}
              >
                <torusGeometry args={[0.165, 0.018, 8, 24]} />
                <meshStandardMaterial
                  color={preset.sashColor}
                  emissive={preset.sashColor}
                  emissiveIntensity={0.18}
                  roughness={0.5}
                />
              </mesh>
            )}
          </group>,
          bones.spine2
        )}

      {/* Utility Belt on Hips */}
      {bones.hips &&
        preset.beltColor &&
        createPortal(
          <group scale={hipsInvScale}>
            <mesh position={[0, 0.05, 0]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.34, 0.05, 0.24]} />
              <meshStandardMaterial color={preset.beltColor} roughness={0.65} />
            </mesh>
            <mesh position={[0, 0.05, 0.125]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.06, 0.045, 0.018]} />
              <meshStandardMaterial
                color="#cbd5e1"
                metalness={0.6}
                roughness={0.35}
              />
            </mesh>
          </group>,
          bones.hips
        )}
    </>
  );
}

interface CrtPerfusionIndicatorProps {
  bone: THREE.Object3D | null;
  crtSeconds: number;
  isActive: boolean;
  triggerCount: number;
}

function CrtPerfusionIndicator({
  bone,
  crtSeconds,
  isActive,
  triggerCount,
}: CrtPerfusionIndicatorProps) {
  const invScale = useMemo(() => getInverseScaleForBone(bone), [bone]);
  const groupRef = useRef<THREE.Group>(null);
  const padMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const cycleTimerRef = useRef(0);
  const forcedCyclesLeftRef = useRef(0);
  const lastTriggerRef = useRef(triggerCount);

  useEffect(() => {
    if (triggerCount > lastTriggerRef.current) {
      lastTriggerRef.current = triggerCount;
      cycleTimerRef.current = 0;
      forcedCyclesLeftRef.current = 2;
    }
  }, [triggerCount]);

  useFrame((_, delta) => {
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0;
    const shouldShow = isActive || forcedCyclesLeftRef.current > 0;

    if (groupRef.current) {
      groupRef.current.visible = shouldShow;
    }
    if (!shouldShow) {
      cycleTimerRef.current = 0;
      return;
    }

    const blanchDur = 0.35;
    const refillDur = Math.max(0.6, crtSeconds);
    const holdDur = 0.45;
    const totalCycle = blanchDur + refillDur + holdDur;

    cycleTimerRef.current += dt;
    if (cycleTimerRef.current >= totalCycle) {
      cycleTimerRef.current = cycleTimerRef.current % totalCycle;
      if (forcedCyclesLeftRef.current > 0) {
        forcedCyclesLeftRef.current -= 1;
      }
    }

    const t = cycleTimerRef.current;
    const isDelayed = crtSeconds > 2.0;
    const targetPink = isDelayed
      ? CRT_PERFUSED_DELAYED_COLOR
      : CRT_PERFUSED_NORMAL_COLOR;

    let refillProgress = 0;
    if (t < blanchDur) {
      refillProgress = 0; // Actively blanched (compressed)
    } else if (t < blanchDur + refillDur) {
      const linear = (t - blanchDur) / refillDur;
      // Delayed perfusion stays pale longer before slowly creeping back
      refillProgress = isDelayed ? Math.pow(linear, 1.85) : Math.pow(linear, 0.72);
    } else {
      refillProgress = 1;
    }

    if (padMatRef.current) {
      padMatRef.current.color.lerpColors(
        CRT_BLANCHED_COLOR,
        targetPink,
        refillProgress
      );
      padMatRef.current.emissive.lerpColors(
        CRT_BLANCHED_COLOR,
        targetPink,
        refillProgress
      );
      padMatRef.current.emissiveIntensity =
        0.45 + refillProgress * (isDelayed ? 0.3 : 1.05);
    }

    if (ringRef.current && ringMatRef.current) {
      const pulseScale =
        t < blanchDur ? 0.78 : 0.88 + refillProgress * 0.36;
      ringRef.current.scale.setScalar(pulseScale);
      ringMatRef.current.color.lerpColors(
        CRT_BLANCHED_COLOR,
        targetPink,
        refillProgress
      );
      ringMatRef.current.opacity = t < blanchDur ? 0.85 : 0.4 + refillProgress * 0.45;
    }
  });

  if (!bone) return null;

  return createPortal(
    <group scale={invScale}>
      <group ref={groupRef} position={[0, 0.085, 0.028]} visible={false}>
        {/* Nailbed / Fingertip Capillary Refill Indicator Pad */}
        <mesh raycast={NO_RAYCAST}>
          <sphereGeometry args={[0.022, 12, 10]} />
          <meshStandardMaterial
            ref={padMatRef}
            color="#f1f5f9"
            emissive="#f1f5f9"
            emissiveIntensity={0.65}
            roughness={0.35}
            toneMapped={false}
          />
        </mesh>
        {/* Outer Perfusion Pulse Ring */}
        <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]} raycast={NO_RAYCAST}>
          <ringGeometry args={[0.026, 0.038, 20]} />
          <meshBasicMaterial
            ref={ringMatRef}
            color="#f1f5f9"
            transparent
            opacity={0.7}
            side={THREE.DoubleSide}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>,
    bone
  );
}

export interface MixamoPatientModelProps {
  patient: PatientData;
  isMovingToSafeZone?: boolean;
  hasArrivedSafeZone?: boolean;
}

export function MixamoPatientModel({
  patient,
  isMovingToSafeZone = false,
  hasArrivedSafeZone = false,
}: MixamoPatientModelProps) {
  const isInspecting = useTriageStore((s) => s.isInspecting);
  const inspectedPatientId = useTriageStore((s) => s.inspectedPatientId);
  const hoveredBodyPart = useTriageStore((s) => s.hoveredBodyPart);
  const debugShowHitboxes = useTriageStore((s) => s.debugShowHitboxes);
  const actionLogs = useTriageStore((s) => s.actionLogs);

  const isThisInspected = isInspecting && inspectedPatientId === patient.id;
  const activeBodyPartKey =
    isThisInspected && hoveredBodyPart?.patientId === patient.id
      ? hoveredBodyPart.bodyPartKey
      : null;

  const { vitals, state, wounds, appearanceIndex } = patient;
  const tagColor = state.assignedTag ? TAG_COLORS[state.assignedTag] : null;
  const preset =
    PATIENT_APPEARANCE_PRESETS[
      ((appearanceIndex % PATIENT_APPEARANCE_PRESETS.length) +
        PATIENT_APPEARANCE_PRESETS.length) %
        PATIENT_APPEARANCE_PRESETS.length
    ];

  // Load single base skin model (sitting.glb) & extract AnimationClips only from lying/walking GLBs
  const sittingGltf = useGLTF(MODEL_PATHS.sitting);
  const extraClips = useExtraAnimationClips();
  const baseRootScale = useMemo(() => {
    const rootObj = sittingGltf.scene.getObjectByName('MixamoCharacterRoot');
    return rootObj ? rootObj.scale.x || 1 : 1;
  }, [sittingGltf.scene]);

  // Independent cloned rig per patient via SkeletonUtils.clone + per-patient material tinting (shared texture map)
  const preparedRig = useMemo(
    () => prepareClonedMixamoScene(sittingGltf.scene, appearanceIndex),
    [sittingGltf.scene, appearanceIndex]
  );
  const clonedScene = preparedRig.scene;
  const skinMaterials = preparedRig.skinMaterials;

  // Discover skeleton bones via `.includes()` matching
  const bones = useMemo(() => findPatientBones(clonedScene), [clonedScene]);

  const baseSkinColor = useMemo(
    () => new THREE.Color(preset.skinTint),
    [preset.skinTint]
  );
  const baseSpine2Scale = useMemo(
    () =>
      bones.spine2
        ? bones.spine2.scale.clone()
        : new THREE.Vector3(1, 1, 1),
    [bones.spine2]
  );

  // Track CRT trigger count (ARMS_W / ARMS_Q) and Alert nod / Voice-Pain shudder (SHOULDER_Q)
  const nodTimerRef = useRef(0);
  const lastLogCountRef = useRef(actionLogs.length);
  const crtTriggerVersion = useMemo(() => {
    let count = 0;
    for (const log of actionLogs) {
      if (
        log.patientCode === patient.code &&
        log.zone === 'ARMS' &&
        (log.actionLabel.includes('W') || log.actionLabel.includes('Q'))
      ) {
        count += 1;
      }
    }
    return count;
  }, [actionLogs, patient.code]);

  useEffect(() => {
    if (actionLogs.length > lastLogCountRef.current) {
      const recent = actionLogs.slice(lastLogCountRef.current);
      for (const entry of recent) {
        if (
          entry.patientCode === patient.code &&
          entry.zone === 'SHOULDER' &&
          entry.actionLabel.includes('Q')
        ) {
          if (vitals.avpu === 'ALERT' || vitals.avpu === 'VOICE_PAIN') {
            nodTimerRef.current = 1.4;
          }
        }
      }
      lastLogCountRef.current = actionLogs.length;
    } else if (actionLogs.length < lastLogCountRef.current) {
      // Mission reset
      lastLogCountRef.current = actionLogs.length;
      nodTimerRef.current = 0;
    }
  }, [actionLogs, patient.code, vitals.avpu]);

  const headInvScale = useMemo(() => getInverseScaleForBone(bones.head), [bones.head]);
  const leftHandInvScale = useMemo(
    () => getInverseScaleForBone(bones.leftHand ?? bones.leftForeArm),
    [bones.leftHand, bones.leftForeArm]
  );
  const leftLegInvScale = useMemo(
    () => getInverseScaleForBone(bones.leftLeg),
    [bones.leftLeg]
  );

  // Build non-colliding normalized AnimationClips (rescaling Hips translation to baseRootScale)
  const clips = useMemo(() => {
    const out: THREE.AnimationClip[] = [];

    if (extraClips.lyingClip) {
      const posScale =
        baseRootScale > 1e-6 ? extraClips.lyingRootScale / baseRootScale : 1;
      out.push(normalizeClip(extraClips.lyingClip, 'lying', posScale));
    }

    const rawSitting =
      sittingGltf.animations.find((a) => a.name === 'sitting') ??
      sittingGltf.animations[0];
    if (rawSitting) out.push(normalizeClip(rawSitting, 'sitting', 1));

    const rawIdle = sittingGltf.animations.find((a) => a.name === 'idle');
    if (rawIdle) out.push(normalizeClip(rawIdle, 'idle', 1));

    if (extraClips.walkingClip) {
      const posScale =
        baseRootScale > 1e-6 ? extraClips.walkingRootScale / baseRootScale : 1;
      out.push(normalizeClip(extraClips.walkingClip, 'walking', posScale));
    }

    return out;
  }, [
    baseRootScale,
    extraClips.lyingClip,
    extraClips.lyingRootScale,
    extraClips.walkingClip,
    extraClips.walkingRootScale,
    sittingGltf.animations,
  ]);

  const rootRef = useRef<THREE.Group>(null);
  const modelHolderRef = useRef<THREE.Group>(null);
  const mixer = useMemo(() => new THREE.AnimationMixer(clonedScene), [clonedScene]);
  const actions = useMemo(() => {
    const map: Partial<Record<ClipStateName, THREE.AnimationAction>> = {};
    for (const clip of clips) {
      map[clip.name as ClipStateName] = mixer.clipAction(clip, clonedScene);
    }
    return map;
  }, [clips, mixer, clonedScene]);
  const activeActionRef = useRef<THREE.AnimationAction | null>(null);

  // Target clip state driven by patient pose & walking command
  const targetClip: ClipStateName = useMemo(() => {
    if (patient.initialPose === 'SUPINE') return 'lying';
    if (patient.initialPose === 'WALKING_LIMP') {
      return isMovingToSafeZone && !hasArrivedSafeZone ? 'walking' : 'idle';
    }
    return 'sitting';
  }, [patient.initialPose, isMovingToSafeZone, hasArrivedSafeZone]);

  // Smooth fadeIn / fadeOut animation transitions
  useEffect(() => {
    const nextAction = actions[targetClip];
    if (!nextAction) return;

    const prevAction = activeActionRef.current;
    if (prevAction && prevAction !== nextAction) {
      prevAction.fadeOut(0.28);
    }

    nextAction.reset();
    nextAction.setLoop(THREE.LoopRepeat, Infinity);

    if (targetClip === 'sitting') {
      nextAction.timeScale = 0.42;
    } else if (targetClip === 'idle') {
      nextAction.timeScale = 0.45;
    } else {
      nextAction.timeScale = 1.0;
    }

    if (!prevAction) {
      nextAction.setEffectiveWeight(1).play();
    } else {
      nextAction.fadeIn(0.28).play();
    }
    activeActionRef.current = nextAction;
  }, [actions, targetClip]);

  // Cleanup AnimationMixer, cloned materials (preserving shared map texture), and pooled breath resources
  const breathPool = useMemo(
    () => ({
      geo: new THREE.DodecahedronGeometry(0.45, 0),
      mat: new THREE.MeshBasicMaterial({
        color: '#e2e8f0',
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
      }),
    }),
    []
  );

  useEffect(() => {
    return () => {
      activeActionRef.current = null;
      mixer.stopAllAction();
      mixer.uncacheRoot(clonedScene);
      disposeObject3DResources(clonedScene, {
        disposeGeometries: false, // Geometries are shared with sittingGltf.scene
        disposeMaterials: true,
        disposeTextures: false, // Base `map` Texture is shared across all 5 patients
      });
      breathPool.geo.dispose();
      breathPool.mat.dispose();
    };
  }, [clonedScene, mixer, breathPool]);

  const breathGroupRef = useRef<THREE.Group>(null);
  const bloodPoolRef = useRef<THREE.Mesh>(null);
  const bloodRadiusRef = useRef(0.32);

  useEffect(() => {
    if (actionLogs.length === 0 && !state.tourniquetApplied) {
      bloodRadiusRef.current = 0.32;
    }
  }, [actionLogs.length, state.tourniquetApplied]);

  // Base quaternions captured right after mixer.update(delta) so frozen clips (e.g. lying apnea) never accumulate offsets
  const basePoseQuatsRef = useRef({
    spine2: new THREE.Quaternion(),
    leftShoulder: new THREE.Quaternion(),
    rightShoulder: new THREE.Quaternion(),
    neck: new THREE.Quaternion(),
    head: new THREE.Quaternion(),
  });

  useEffect(() => {
    if (bones.spine2) basePoseQuatsRef.current.spine2.copy(bones.spine2.quaternion);
    if (bones.leftShoulder) basePoseQuatsRef.current.leftShoulder.copy(bones.leftShoulder.quaternion);
    if (bones.rightShoulder) basePoseQuatsRef.current.rightShoulder.copy(bones.rightShoulder.quaternion);
    if (bones.neck) basePoseQuatsRef.current.neck.copy(bones.neck.quaternion);
    if (bones.head) basePoseQuatsRef.current.head.copy(bones.head.quaternion);
  }, [bones]);

  // Procedural physiological animation state refs (applied additively right after mixer.update)
  const breathPhaseRef = useRef((appearanceIndex * 1.37) % (Math.PI * 2));
  const breathBlendRef = useRef(vitals.breathsPerMinInitial > 0 ? 1 : 0);
  const headYawOffsetRef = useRef(0);
  const headPitchOffsetRef = useRef(0);
  const headRollOffsetRef = useRef(0);
  const neckPitchOffsetRef = useRef(0);
  const neckYawOffsetRef = useRef(0);
  const neckRollOffsetRef = useRef(0);

  /**
   * 1. Restores the previous frame's base bone quaternions (preventing Three.js PropertyMixer caching
   *    from leaving additive offsets on frozen clips such as supine apnea),
   * 2. Calls `mixer.update(dt)` first to reset all bones to the base animation pose,
   * 3. Snapshots the fresh base pose,
   * 4. Computes camera local direction via `parent.worldToLocal` and applies clamped additive offsets.
   */
  useFrame(({ clock, camera }, delta) => {
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0;
    const t = Number.isFinite(clock.elapsedTime) ? clock.elapsedTime : 0;
    const effectiveRR = state.airwayOpened
      ? vitals.breathsPerMinAfterAirway
      : vitals.breathsPerMinInitial;

    const baseQuats = basePoseQuatsRef.current;

    // 0. Restore base pose before mixer.update so frozen tracks never retain previous frame's additive rotation
    if (bones.spine2) {
      bones.spine2.scale.copy(baseSpine2Scale);
      bones.spine2.quaternion.copy(baseQuats.spine2);
    }
    if (bones.leftShoulder) bones.leftShoulder.quaternion.copy(baseQuats.leftShoulder);
    if (bones.rightShoulder) bones.rightShoulder.quaternion.copy(baseQuats.rightShoulder);
    if (bones.neck) bones.neck.quaternion.copy(baseQuats.neck);
    if (bones.head) bones.head.quaternion.copy(baseQuats.head);

    // 1. Modulate lying clip playback: freeze on apnea so base clip never mimics breathing
    if (targetClip === 'lying' && actions.lying) {
      if (effectiveRR === 0) {
        actions.lying.timeScale = 0;
      } else {
        actions.lying.timeScale = THREE.MathUtils.clamp(
          effectiveRR / 26,
          0.55,
          1.35
        );
      }
    }

    // Advance mixer FIRST so bones reflect the exact base clip pose for this frame
    mixer.update(dt);

    // Snapshot updated base pose quaternions from mixer evaluation
    if (bones.spine2) baseQuats.spine2.copy(bones.spine2.quaternion);
    if (bones.leftShoulder) baseQuats.leftShoulder.copy(bones.leftShoulder.quaternion);
    if (bones.rightShoulder) baseQuats.rightShoulder.copy(bones.rightShoulder.quaternion);
    if (bones.neck) baseQuats.neck.copy(bones.neck.quaternion);
    if (bones.head) baseQuats.head.copy(bones.head.quaternion);

    // 2. START Respiration (RPM) -> Additive Spine2 chest expansion/pitch + Tachypnea shoulder heave
    const targetBreathBlend = effectiveRR > 0 ? 1 : 0;
    breathBlendRef.current = THREE.MathUtils.lerp(
      breathBlendRef.current,
      targetBreathBlend,
      1 - Math.exp(-3.5 * dt)
    );

    let breathWave = 0;
    const isTachypnea = effectiveRR > 30;

    if (effectiveRR > 0) {
      const freqHz = effectiveRR / 60;
      breathPhaseRef.current =
        (breathPhaseRef.current + dt * freqHz * Math.PI * 2) % (Math.PI * 2);
      const rawSine = (Math.sin(breathPhaseRef.current) + 1) * 0.5; // 0..1
      // Tachypnea (>30 RPM): sharper rapid shallow chest rise; Normal (10-30 RPM): smooth full cycle
      breathWave = (isTachypnea ? Math.pow(rawSine, 1.35) : rawSine) * breathBlendRef.current;
    }

    if (bones.spine2) {
      const expandX = isTachypnea ? 0.058 : 0.046;
      const expandZ = isTachypnea ? 0.088 : 0.072;
      const sx = baseSpine2Scale.x * (1 + breathWave * expandX);
      const sy = baseSpine2Scale.y;
      const sz = baseSpine2Scale.z * (1 + breathWave * expandZ);
      if (Number.isFinite(sx) && Number.isFinite(sy) && Number.isFinite(sz)) {
        bones.spine2.scale.set(sx, sy, sz);
      }

      if (Number.isFinite(breathWave) && breathWave > 1e-4) {
        const pitchAmp = isTachypnea ? -0.052 : -0.034;
        const spinePitch = breathWave * pitchAmp;
        if (Number.isFinite(spinePitch)) {
          _scratchEuler.set(spinePitch, 0, 0, 'YXZ');
          _scratchQuat.setFromEuler(_scratchEuler);
          if (isFiniteQuat(_scratchQuat)) {
            bones.spine2.quaternion.multiply(_scratchQuat);
          }
        }
      }
    }

    // Accessory shoulder heaving on Tachypnea (RPM > 30) — subtle on elevated normal (24 RPM)
    const shoulderAmp = isTachypnea
      ? 0.095
      : effectiveRR >= 22
        ? 0.02
        : 0;
    if (shoulderAmp > 0 && Number.isFinite(breathWave) && breathWave > 1e-4) {
      if (bones.leftShoulder) {
        const lPitch = -breathWave * shoulderAmp * 0.45;
        const lRoll = -breathWave * shoulderAmp;
        if (Number.isFinite(lPitch) && Number.isFinite(lRoll)) {
          _scratchEuler.set(lPitch, 0, lRoll, 'YXZ');
          _scratchQuat.setFromEuler(_scratchEuler);
          if (isFiniteQuat(_scratchQuat)) {
            bones.leftShoulder.quaternion.multiply(_scratchQuat);
          }
        }
      }
      if (bones.rightShoulder) {
        const rPitch = -breathWave * shoulderAmp * 0.45;
        const rRoll = breathWave * shoulderAmp;
        if (Number.isFinite(rPitch) && Number.isFinite(rRoll)) {
          _scratchEuler.set(rPitch, 0, rRoll, 'YXZ');
          _scratchQuat.setFromEuler(_scratchEuler);
          if (isFiniteQuat(_scratchQuat)) {
            bones.rightShoulder.quaternion.multiply(_scratchQuat);
          }
        }
      }
    }

    // 3. Perfusion & Hypoxia Skin Tone Tinting (Cyanosis #8fa4c9 / Pallor #d8d5ce / Recovery lerp)
    if (skinMaterials.length > 0) {
      const isCyanotic = effectiveRR === 0;
      const isPallor =
        !isCyanotic &&
        vitals.crtSeconds > 2.0 &&
        (vitals.hasArterialBleed || !vitals.hasRadialPulse);

      let targetEmissiveIntensity = 0;
      let skinLerpRate = 1.6;

      if (isCyanotic) {
        // Hypoxic / airway-obstructed cyanosis: dark bluish-purple tint (#8fa4c9)
        _scratchTargetSkin.copy(baseSkinColor).lerp(SKIN_CYANOSIS_COLOR, 0.88);
        _scratchTargetEmissive.copy(SKIN_CYANOSIS_EMISSIVE);
        targetEmissiveIntensity = 0.16;
        skinLerpRate = 2.4;
      } else if (isPallor) {
        // Hemorrhagic shock pallor: cold desaturated pale (#d8d5ce)
        const pallorStrength = state.tourniquetApplied ? 0.72 : 0.9;
        _scratchTargetSkin.copy(baseSkinColor).lerp(SKIN_PALLOR_COLOR, pallorStrength);
        _scratchTargetEmissive.copy(SKIN_PALLOR_EMISSIVE);
        targetEmissiveIntensity = 0.07;
        skinLerpRate = 1.4;
      } else {
        // Normal or recovering oxygenation after airway opened (e.g. P3 HEAD_Q)
        _scratchTargetSkin.copy(baseSkinColor);
        _scratchTargetEmissive.copy(SKIN_NORMAL_EMISSIVE);
        targetEmissiveIntensity = 0;
        // Gradual realistic re-oxygenation recovery when airway was opened
        skinLerpRate = state.airwayOpened && vitals.breathsPerMinInitial === 0 ? 0.55 : 2.0;
      }

      const skinAlpha = 1 - Math.exp(-skinLerpRate * dt);
      for (let i = 0; i < skinMaterials.length; i++) {
        const mat = skinMaterials[i];
        mat.color.lerp(_scratchTargetSkin, skinAlpha);
        mat.emissive.lerp(_scratchTargetEmissive, skinAlpha);
        mat.emissiveIntensity = THREE.MathUtils.lerp(
          mat.emissiveIntensity,
          targetEmissiveIntensity,
          skinAlpha
        );
      }
    }

    // 4. AVPU Consciousness -> Additive Neck & Head Bone Reactions (strictly clamped)
    const MAX_YAW_RAD = 0.6;
    const MAX_PITCH_RAD = 0.35;

    let targetNeckPitch = 0;
    let targetNeckYaw = 0;
    let targetNeckRoll = 0;
    let targetHeadPitch = 0;
    let targetHeadYaw = 0;
    let targetHeadRoll = 0;
    let headLerpSpeed = 4.2;

    if (vitals.avpu === 'ALERT') {
      // Conscious & follows commands: convert camera world position to Head's parent (Neck) local space
      const refBone = bones.head ?? bones.neck ?? rootRef.current;
      const parentBone =
        bones.head?.parent ?? bones.neck?.parent ?? rootRef.current;
      if (refBone && parentBone) {
        parentBone.updateWorldMatrix(true, false);
        refBone.updateWorldMatrix(true, false);
        refBone.getWorldPosition(_scratchHeadPos);
        const dist = _scratchHeadPos.distanceTo(camera.position);

        if (dist <= ALERT_LOOK_RANGE_M || isThisInspected) {
          _scratchLocalCam.copy(camera.position);
          parentBone.worldToLocal(_scratchLocalCam);

          if (bones.head && parentBone === bones.head.parent) {
            _scratchLocalDir.subVectors(_scratchLocalCam, bones.head.position);
          } else {
            _scratchLocalDir.copy(_scratchLocalCam);
          }

          const rawYaw = Math.atan2(_scratchLocalDir.x, _scratchLocalDir.z);
          const horizDist = Math.hypot(_scratchLocalDir.x, _scratchLocalDir.z);
          const rawPitch = -Math.atan2(
            _scratchLocalDir.y,
            Math.max(0.05, horizDist)
          );

          if (Number.isFinite(rawYaw) && Number.isFinite(rawPitch)) {
            const clampedYaw = THREE.MathUtils.clamp(
              rawYaw,
              -MAX_YAW_RAD,
              MAX_YAW_RAD
            );
            const clampedPitch = THREE.MathUtils.clamp(
              rawPitch,
              -MAX_PITCH_RAD,
              MAX_PITCH_RAD
            );

            targetNeckYaw = clampedYaw * 0.4;
            targetHeadYaw = clampedYaw * 0.6;
            targetNeckPitch = clampedPitch * 0.4;
            targetHeadPitch = clampedPitch * 0.6;
          }
        }
      }

      // Affirmative nod response when SHOULDER_Q (command check) is performed
      if (nodTimerRef.current > 0) {
        nodTimerRef.current = Math.max(0, nodTimerRef.current - dt);
        const nod = Math.sin(nodTimerRef.current * Math.PI * 4.2) * 0.16;
        targetHeadPitch = THREE.MathUtils.clamp(
          targetHeadPitch + nod,
          -MAX_PITCH_RAD,
          MAX_PITCH_RAD
        );
        targetNeckPitch = THREE.MathUtils.clamp(
          targetNeckPitch + nod * 0.45,
          -MAX_PITCH_RAD,
          MAX_PITCH_RAD
        );
      }
      headLerpSpeed = 4.0;
    } else if (vitals.avpu === 'VOICE_PAIN') {
      // Altered mental status / dazed (P4): limply tilted head with slow irregular groaning sway
      const swayA = Math.sin(t * 0.71 + appearanceIndex) * 0.055;
      const swayB = Math.sin(t * 1.27 + appearanceIndex * 2.1) * 0.032;
      const groanPitch = Math.sin(t * 0.53) * 0.04;

      targetNeckPitch = 0.18 + groanPitch * 0.5;
      targetNeckYaw = -0.1 + swayA * 0.5;
      targetNeckRoll = 0.2 + swayB * 0.6;

      targetHeadPitch = 0.14 + groanPitch;
      targetHeadYaw = -0.14 + swayA;
      targetHeadRoll = 0.14 + swayB;

      if (nodTimerRef.current > 0) {
        nodTimerRef.current = Math.max(0, nodTimerRef.current - dt);
        const shudder = Math.sin(nodTimerRef.current * Math.PI * 3.0) * 0.08;
        targetHeadRoll += shudder;
      }
      headLerpSpeed = 2.6;
    } else {
      // UNRESPONSIVE (P2, P3): zero reaction to player approach/headlamp; gravity droop
      if (patient.initialPose === 'SUPINE') {
        if (state.airwayOpened) {
          // Head-tilt / chin-lift maneuver visibly opens the airway
          targetNeckPitch = -0.2;
          targetHeadPitch = -0.15;
          targetNeckRoll = 0;
          targetHeadRoll = 0;
          targetHeadYaw = 0;
        } else {
          // Limp slumped chin-to-chest / rolled-side unconscious posture
          targetNeckPitch = 0.18;
          targetHeadPitch = 0.14;
          targetNeckRoll = 0.15;
          targetHeadRoll = 0.16;
          targetHeadYaw = 0.2;
        }
      } else {
        targetNeckPitch = 0.2;
        targetHeadPitch = 0.15;
        targetNeckRoll = 0.15;
        targetHeadRoll = 0.14;
      }
      headLerpSpeed = 3.2;
    }

    const headAlpha = 1 - Math.exp(-headLerpSpeed * dt);
    neckPitchOffsetRef.current = THREE.MathUtils.clamp(
      THREE.MathUtils.lerp(
        neckPitchOffsetRef.current,
        targetNeckPitch,
        headAlpha
      ),
      -MAX_PITCH_RAD,
      MAX_PITCH_RAD
    );
    neckYawOffsetRef.current = THREE.MathUtils.clamp(
      THREE.MathUtils.lerp(neckYawOffsetRef.current, targetNeckYaw, headAlpha),
      -MAX_YAW_RAD,
      MAX_YAW_RAD
    );
    neckRollOffsetRef.current = THREE.MathUtils.lerp(
      neckRollOffsetRef.current,
      targetNeckRoll,
      headAlpha
    );
    headPitchOffsetRef.current = THREE.MathUtils.clamp(
      THREE.MathUtils.lerp(
        headPitchOffsetRef.current,
        targetHeadPitch,
        headAlpha
      ),
      -MAX_PITCH_RAD,
      MAX_PITCH_RAD
    );
    headYawOffsetRef.current = THREE.MathUtils.clamp(
      THREE.MathUtils.lerp(headYawOffsetRef.current, targetHeadYaw, headAlpha),
      -MAX_YAW_RAD,
      MAX_YAW_RAD
    );
    headRollOffsetRef.current = THREE.MathUtils.lerp(
      headRollOffsetRef.current,
      targetHeadRoll,
      headAlpha
    );

    if (
      bones.neck &&
      Number.isFinite(neckPitchOffsetRef.current) &&
      Number.isFinite(neckYawOffsetRef.current) &&
      Number.isFinite(neckRollOffsetRef.current)
    ) {
      _scratchEuler.set(
        neckPitchOffsetRef.current,
        neckYawOffsetRef.current,
        neckRollOffsetRef.current,
        'YXZ'
      );
      _scratchQuat.setFromEuler(_scratchEuler);
      if (isFiniteQuat(_scratchQuat)) {
        bones.neck.quaternion.multiply(_scratchQuat);
      }
    }
    if (
      bones.head &&
      Number.isFinite(headPitchOffsetRef.current) &&
      Number.isFinite(headYawOffsetRef.current) &&
      Number.isFinite(headRollOffsetRef.current)
    ) {
      _scratchEuler.set(
        headPitchOffsetRef.current,
        headYawOffsetRef.current,
        headRollOffsetRef.current,
        'YXZ'
      );
      _scratchQuat.setFromEuler(_scratchEuler);
      if (isFiniteQuat(_scratchQuat)) {
        bones.head.quaternion.multiply(_scratchQuat);
      }
    }

    // 5. Dawn breath vapor particles anchored directly inside Head bone (pooled)
    if (breathGroupRef.current) {
      if (effectiveRR > 0) {
        breathGroupRef.current.visible = true;
        const freqHz = effectiveRR / 60;
        const exhaleCycle = (t * freqHz) % 1;
        const children = breathGroupRef.current.children;
        for (let i = 0; i < children.length; i++) {
          const child = children[i];
          const puff = BREATH_PUFFS[i];
          const life = (exhaleCycle + puff.phaseOffset) % 1;
          const isExhale = life < 0.65;
          child.visible = isExhale;
          if (isExhale) {
            const p = life / 0.65;
            child.position.set(puff.driftX * p, p * 0.08, p * 0.28);
            child.scale.setScalar(0.03 + p * 0.1);
            if (i === 0) {
              breathPool.mat.opacity = Math.sin(p * Math.PI) * 0.34;
            }
          }
        }
      } else {
        breathGroupRef.current.visible = false;
      }
    }

    // 6. Expanding blood pool on asphalt for arterial bleed (stops when tourniquet applied)
    if (vitals.hasArterialBleed) {
      if (!state.tourniquetApplied) {
        bloodRadiusRef.current = Math.min(
          0.78,
          bloodRadiusRef.current + dt * 0.012
        );
      }
      if (bloodPoolRef.current) {
        bloodPoolRef.current.scale.setScalar(bloodRadiusRef.current / 0.32);
      }
    }
  });

  const leftArmPrimaryBone = bones.leftForeArm ?? bones.leftArm;
  const rightArmPrimaryBone = bones.rightForeArm ?? bones.rightArm;
  const wristbandBone = bones.leftHand ?? bones.leftForeArm;

  const blobShadowPos: [number, number, number] =
    patient.initialPose === 'SUPINE'
      ? [0, 0.012, 0.12]
      : patient.initialPose === 'WALKING_LIMP'
        ? [0, 0.012, 0]
        : [0, 0.012, 0.14];
  const blobShadowScale: [number, number, number] =
    patient.initialPose === 'SUPINE'
      ? [0.42, 0.95, 1]
      : patient.initialPose === 'WALKING_LIMP'
        ? [0.44, 0.44, 1]
        : [0.52, 0.68, 1];

  return (
    <group ref={rootRef} name={`patient-rig-${patient.id}`}>
      {/* Shared Ground Blob Shadow (single CircleGeometry across all entities) */}
      <mesh
        geometry={SHARED_BLOB_SHADOW_GEO}
        material={SHARED_BLOB_SHADOW_MAT}
        position={blobShadowPos}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={blobShadowScale}
        raycast={NO_RAYCAST}
      />

      {/* Cloned Mixamo Skinned Character */}
      <group ref={modelHolderRef}>
        <primitive object={clonedScene} />
      </group>

      {/* Bone-Attached 6-Part Body Hitboxes (with 1/rootScale inverse compensation & ~1.2x limb clearance) */}
      <BoneAttachedHitbox
        bone={bones.head}
        patientId={patient.id}
        zone="HEAD"
        bodyPartKey="HEAD"
        bodyPartLabel="머리"
        offset={[0, 0.1, 0.01]}
        size={[0.32, 0.36, 0.32]}
        isHighlighted={activeBodyPartKey === 'HEAD'}
        debugShowHitboxes={debugShowHitboxes}
      />
      <BoneAttachedHitbox
        bone={bones.spine2}
        patientId={patient.id}
        zone="CHEST"
        bodyPartKey="CHEST"
        bodyPartLabel="가슴"
        offset={[0, 0.0, 0.02]}
        size={[0.42, 0.38, 0.34]}
        isHighlighted={activeBodyPartKey === 'CHEST'}
        debugShowHitboxes={debugShowHitboxes}
      />

      {/* Left Arm Hitboxes (Forearm + Upper Arm, ~1.2x radius clearance) */}
      <BoneAttachedHitbox
        bone={leftArmPrimaryBone}
        patientId={patient.id}
        zone="ARMS"
        bodyPartKey="LEFT_ARM"
        bodyPartLabel="왼팔"
        offset={[0, 0.1, 0]}
        size={[0.3, 0.4, 0.3]}
        isHighlighted={activeBodyPartKey === 'LEFT_ARM'}
        debugShowHitboxes={debugShowHitboxes}
        nameSuffix="-L-fore"
      />
      {bones.leftArm && bones.leftForeArm && (
        <BoneAttachedHitbox
          bone={bones.leftArm}
          patientId={patient.id}
          zone="ARMS"
          bodyPartKey="LEFT_ARM"
          bodyPartLabel="왼팔"
          offset={[0, 0.13, 0]}
          size={[0.3, 0.3, 0.3]}
          isHighlighted={activeBodyPartKey === 'LEFT_ARM'}
          debugShowHitboxes={debugShowHitboxes}
          nameSuffix="-L-upper"
        />
      )}

      {/* Right Arm Hitboxes (Forearm + Upper Arm, ~1.2x radius clearance) */}
      <BoneAttachedHitbox
        bone={rightArmPrimaryBone}
        patientId={patient.id}
        zone="ARMS"
        bodyPartKey="RIGHT_ARM"
        bodyPartLabel="오른팔"
        offset={[0, 0.1, 0]}
        size={[0.3, 0.4, 0.3]}
        isHighlighted={activeBodyPartKey === 'RIGHT_ARM'}
        debugShowHitboxes={debugShowHitboxes}
        nameSuffix="-R-fore"
      />
      {bones.rightArm && bones.rightForeArm && (
        <BoneAttachedHitbox
          bone={bones.rightArm}
          patientId={patient.id}
          zone="ARMS"
          bodyPartKey="RIGHT_ARM"
          bodyPartLabel="오른팔"
          offset={[0, 0.13, 0]}
          size={[0.3, 0.3, 0.3]}
          isHighlighted={activeBodyPartKey === 'RIGHT_ARM'}
          debugShowHitboxes={debugShowHitboxes}
          nameSuffix="-R-upper"
        />
      )}

      {/* Left Leg Hitboxes (Thigh + Shin, ~1.2x radius clearance) */}
      <BoneAttachedHitbox
        bone={bones.leftUpLeg}
        patientId={patient.id}
        zone="LEGS"
        bodyPartKey="LEFT_LEG"
        bodyPartLabel="왼다리"
        offset={[0, 0.2, 0]}
        size={[0.31, 0.42, 0.31]}
        isHighlighted={activeBodyPartKey === 'LEFT_LEG'}
        debugShowHitboxes={debugShowHitboxes}
        nameSuffix="-L-thigh"
      />
      <BoneAttachedHitbox
        bone={bones.leftLeg}
        patientId={patient.id}
        zone="LEGS"
        bodyPartKey="LEFT_LEG"
        bodyPartLabel="왼다리"
        offset={[0, 0.2, 0]}
        size={[0.3, 0.42, 0.3]}
        isHighlighted={activeBodyPartKey === 'LEFT_LEG'}
        debugShowHitboxes={debugShowHitboxes}
        nameSuffix="-L-shin"
      />

      {/* Right Leg Hitboxes (Thigh + Shin, ~1.2x radius clearance) */}
      <BoneAttachedHitbox
        bone={bones.rightUpLeg}
        patientId={patient.id}
        zone="LEGS"
        bodyPartKey="RIGHT_LEG"
        bodyPartLabel="오른다리"
        offset={[0, 0.2, 0]}
        size={[0.31, 0.42, 0.31]}
        isHighlighted={activeBodyPartKey === 'RIGHT_LEG'}
        debugShowHitboxes={debugShowHitboxes}
        nameSuffix="-R-thigh"
      />
      <BoneAttachedHitbox
        bone={bones.rightLeg}
        patientId={patient.id}
        zone="LEGS"
        bodyPartKey="RIGHT_LEG"
        bodyPartLabel="오른다리"
        offset={[0, 0.2, 0]}
        size={[0.3, 0.42, 0.3]}
        isHighlighted={activeBodyPartKey === 'RIGHT_LEG'}
        debugShowHitboxes={debugShowHitboxes}
        nameSuffix="-R-shin"
      />

      {/* Per-Patient Distinctive Wearable Accessories */}
      <PatientAccessories bones={bones} preset={preset} />

      {/* Bone-Anchored Wounds / Bleeding Effects & Hemostasis Bandages/Tourniquets */}
      {wounds.map((wound) => {
        const isHemostased = wound.hemostasisActions.some((act) =>
          state.performedActions.includes(act)
        );
        return (
          <BoneWoundEffect
            key={wound.id}
            wound={wound}
            bone={resolveBoneForKey(bones, wound.boneKey)}
            isHemostased={isHemostased}
          />
        );
      })}

      {/* Dawn Breath Vapor Particles anchored to Head Bone (pooled 3 meshes) */}
      {bones.head &&
        createPortal(
          <group scale={headInvScale}>
            <group
              ref={breathGroupRef}
              position={[0, 0.04, 0.12]}
              visible={false}
            >
              {BREATH_PUFFS.map((_, idx) => (
                <mesh
                  key={`breath-${idx}`}
                  geometry={breathPool.geo}
                  material={breathPool.mat}
                  raycast={NO_RAYCAST}
                />
              ))}
            </group>
          </group>,
          bones.head
        )}

      {/* CRT Capillary Refill Visual Indicators on Hands (ADS on ARMS or ARMS_W/Q) */}
      <CrtPerfusionIndicator
        bone={bones.leftHand ?? bones.leftForeArm}
        crtSeconds={vitals.crtSeconds}
        isActive={
          isThisInspected &&
          (activeBodyPartKey === 'LEFT_ARM' ||
            activeBodyPartKey === 'RIGHT_ARM')
        }
        triggerCount={crtTriggerVersion}
      />
      <CrtPerfusionIndicator
        bone={bones.rightHand ?? bones.rightForeArm}
        crtSeconds={vitals.crtSeconds}
        isActive={
          isThisInspected &&
          (activeBodyPartKey === 'LEFT_ARM' ||
            activeBodyPartKey === 'RIGHT_ARM')
        }
        triggerCount={crtTriggerVersion}
      />

      {/* Triage Wristband on Left Wrist/Hand Bone */}
      {tagColor &&
        wristbandBone &&
        createPortal(
          <group scale={leftHandInvScale}>
            <mesh
              position={bones.leftHand ? [0, 0.01, 0] : [0, 0.22, 0]}
              raycast={NO_RAYCAST}
            >
              <cylinderGeometry args={[0.052, 0.052, 0.045, 12]} />
              <meshStandardMaterial
                color={tagColor}
                emissive={tagColor}
                emissiveIntensity={state.assignedTag === 'BLACK' ? 0.2 : 1.5}
                toneMapped={false}
              />
            </mesh>
          </group>,
          wristbandBone
        )}

      {/* P5 Orange Emergency Leg Splint anchored directly to Left Shin Bone */}
      {state.splintApplied &&
        bones.leftLeg &&
        createPortal(
          <group scale={leftLegInvScale}>
            <group position={[0, 0.2, 0]}>
              <mesh position={[-0.075, 0, 0]} raycast={NO_RAYCAST}>
                <boxGeometry args={[0.03, 0.38, 0.11]} />
                <meshStandardMaterial color="#f97316" roughness={0.45} />
              </mesh>
              <mesh position={[0.075, 0, 0]} raycast={NO_RAYCAST}>
                <boxGeometry args={[0.03, 0.38, 0.11]} />
                <meshStandardMaterial color="#f97316" roughness={0.45} />
              </mesh>
              {([-0.12, 0.02, 0.14] as const).map((yOff, idx) => (
                <mesh key={`strap-${idx}`} position={[0, yOff, 0]} raycast={NO_RAYCAST}>
                  <cylinderGeometry args={[0.088, 0.088, 0.028, 12]} />
                  <meshStandardMaterial color="#111827" roughness={0.8} />
                </mesh>
              ))}
            </group>
          </group>,
          bones.leftLeg
        )}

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
