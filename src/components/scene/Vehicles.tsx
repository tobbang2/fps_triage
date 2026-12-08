import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { VEHICLE_COLLIDERS, VehicleCollider } from '../../constants/world';
import { SHARED_BLOB_SHADOW_GEO, SHARED_BLOB_SHADOW_MAT } from './sharedResources';

const SEDAN_COLORS: Record<string, string> = {
  'car-1': '#9ca3af', // Silver
  'car-2': '#151922', // Black
};

function Wheel({ position }: { position: [number, number, number] }) {
  return (
    <group position={position} rotation={[0, 0, Math.PI / 2]}>
      <mesh>
        <cylinderGeometry args={[0.35, 0.35, 0.24, 14]} />
        <meshStandardMaterial color="#111318" roughness={0.85} />
      </mesh>
      <mesh>
        <cylinderGeometry args={[0.2, 0.2, 0.26, 10]} />
        <meshStandardMaterial color="#64748b" roughness={0.35} metalness={0.8} />
      </mesh>
    </group>
  );
}

const STROBE_CYCLE_SEC = 0.9;
const _strobeState = { red: 0, blue: 0 };

/**
 * Computes irregular 119 emergency double-strobe pulse intensities [0..1]
 * into reusable module-level `_strobeState` to avoid per-frame allocations.
 */
function sampleDoubleStrobe(elapsedTime: number): void {
  const t = elapsedTime % STROBE_CYCLE_SEC;
  const redOn = (t >= 0.0 && t < 0.08) || (t >= 0.14 && t < 0.23);
  const blueOn = (t >= 0.41 && t < 0.49) || (t >= 0.55 && t < 0.65);
  _strobeState.red = redOn ? 1 : 0;
  _strobeState.blue = blueOn ? 1 : 0;
}

/**
 * 119 Ambulance (size: 2.2m W x 2.5m H x 5.8m L)
 * Oriented so at rotationY = 0, front headlights illuminate the crash scene (+Z)
 * and open rear double doors face SAFE_ZONE_CENTER (-Z).
 */
function AmbulanceMesh({ collider }: { collider: VehicleCollider }) {
  const redBarMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const blueBarMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const redLightRef = useRef<THREE.PointLight>(null);
  const blueLightRef = useRef<THREE.PointLight>(null);
  const strobeTimeRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0;
    strobeTimeRef.current = (strobeTimeRef.current + dt) % STROBE_CYCLE_SEC;
    sampleDoubleStrobe(strobeTimeRef.current);
    const { red, blue } = _strobeState;

    if (redBarMatRef.current) {
      redBarMatRef.current.emissiveIntensity = red > 0 ? 4.2 : 0.12;
    }
    if (blueBarMatRef.current) {
      blueBarMatRef.current.emissiveIntensity = blue > 0 ? 4.2 : 0.12;
    }
    if (redLightRef.current) {
      redLightRef.current.intensity = red > 0 ? 28 : 0;
    }
    if (blueLightRef.current) {
      blueLightRef.current.intensity = blue > 0 ? 28 : 0;
    }
  });

  const [w, h, l] = collider.size; // 2.2, 2.5, 5.8
  const halfW = w / 2;
  const halfL = l / 2;

  return (
    <group
      name={collider.id}
      position={collider.position}
      rotation={[0, collider.rotationY, 0]}
    >
      {/* Shared Ground Blob Shadow */}
      <mesh
        geometry={SHARED_BLOB_SHADOW_GEO}
        material={SHARED_BLOB_SHADOW_MAT}
        position={[0, 0.01, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[w * 0.68, l * 0.58, 1]}
      />

      {/* Inner rotated group so front faces +Z (crash site) and rear faces -Z (safe zone) */}
      <group rotation={[0, Math.PI, 0]}>
        {/* Rear medical box cabin */}
        <mesh position={[0, 1.44, 0.95]}>
          <boxGeometry args={[w, h - 0.48, 3.65]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.35} metalness={0.15} />
        </mesh>

        {/* Recessed rear interior bay */}
        <mesh position={[0, 1.34, halfL - 0.15]}>
          <boxGeometry args={[w - 0.35, 1.5, 0.25]} />
          <meshStandardMaterial color="#1e293b" roughness={0.85} />
        </mesh>
        <mesh position={[0, 2.02, halfL - 0.24]}>
          <boxGeometry args={[1.25, 0.06, 0.12]} />
          <meshStandardMaterial
            color="#fef3c7"
            emissive="#fde68a"
            emissiveIntensity={1.6}
            toneMapped={false}
          />
        </mesh>

        {/* Open rear double doors */}
        <group position={[-halfW + 0.08, 1.36, halfL - 0.08]} rotation={[0, -2.05, 0]}>
          <mesh position={[0.5, 0, 0]}>
            <boxGeometry args={[1.0, 1.6, 0.08]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.4} />
          </mesh>
          <mesh position={[0.5, 0.24, 0.05]}>
            <boxGeometry args={[0.68, 0.52, 0.02]} />
            <meshStandardMaterial color="#1e293b" roughness={0.2} metalness={0.5} />
          </mesh>
        </group>
        <group position={[halfW - 0.08, 1.36, halfL - 0.08]} rotation={[0, 2.05, 0]}>
          <mesh position={[-0.5, 0, 0]}>
            <boxGeometry args={[1.0, 1.6, 0.08]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.4} />
          </mesh>
          <mesh position={[-0.5, 0.24, 0.05]}>
            <boxGeometry args={[0.68, 0.52, 0.02]} />
            <meshStandardMaterial color="#1e293b" roughness={0.2} metalness={0.5} />
          </mesh>
        </group>

        {/* Front driver cab */}
        <mesh position={[0, 1.12, -1.65]}>
          <boxGeometry args={[w - 0.14, 1.36, 1.65]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.35} metalness={0.15} />
        </mesh>
        {/* Front hood */}
        <mesh position={[0, 0.84, -2.48]}>
          <boxGeometry args={[w - 0.18, 0.7, 0.8]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.35} metalness={0.15} />
        </mesh>
        {/* Windshield */}
        <mesh position={[0, 1.44, -2.26]} rotation={[0.35, 0, 0]}>
          <boxGeometry args={[w - 0.34, 0.62, 0.08]} />
          <meshStandardMaterial color="#0f172a" roughness={0.15} metalness={0.7} />
        </mesh>
        {/* Front bumper */}
        <mesh position={[0, 0.42, -halfL + 0.05]}>
          <boxGeometry args={[w - 0.1, 0.28, 0.22]} />
          <meshStandardMaterial color="#1e293b" roughness={0.7} />
        </mesh>

        {/* Red & Fluorescent Lime-Green Ambulance Decal Stripes */}
        {([-1, 1] as const).map((side) => (
          <group key={`stripe-${side}`} position={[side * (halfW + 0.01), 0, 0]}>
            <mesh position={[0, 1.1, 0.95]}>
              <boxGeometry args={[0.02, 0.22, 3.6]} />
              <meshStandardMaterial color="#dc2626" roughness={0.4} />
            </mesh>
            <mesh position={[0, 1.29, 0.95]}>
              <boxGeometry args={[0.02, 0.11, 3.6]} />
              <meshStandardMaterial
                color="#a3e635"
                emissive="#84cc16"
                emissiveIntensity={0.65}
                roughness={0.35}
              />
            </mesh>
            <mesh position={[0, 1.8, 1.0]}>
              <boxGeometry args={[0.025, 0.44, 0.13]} />
              <meshStandardMaterial color="#dc2626" roughness={0.4} />
            </mesh>
            <mesh position={[0, 1.8, 1.0]}>
              <boxGeometry args={[0.025, 0.13, 0.44]} />
              <meshStandardMaterial color="#dc2626" roughness={0.4} />
            </mesh>
          </group>
        ))}

        {/* Headlights & Volumetric Cones */}
        {([-0.72, 0.72] as const).map((x, i) => (
          <mesh key={`amb-hl-${i}`} position={[x, 0.76, -halfL + 0.03]}>
            <boxGeometry args={[0.3, 0.15, 0.06]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive="#e0f2fe"
              emissiveIntensity={2.2}
              toneMapped={false}
            />
          </mesh>
        ))}
        {([-0.72, 0.72] as const).map((x, i) => (
          <mesh
            key={`amb-cone-${i}`}
            position={[x, 0.64, -halfL - 3.4]}
            rotation={[Math.PI / 2 + 0.06, 0, 0]}
          >
            <coneGeometry args={[1.4, 6.8, 14, 1, true]} />
            <meshBasicMaterial
              color="#dbeafe"
              transparent
              opacity={0.05}
              depthWrite={false}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}

        {/* Roof Emergency Lightbar */}
        <group position={[0, h + 0.04, -0.7]}>
          <mesh>
            <boxGeometry args={[1.6, 0.14, 0.28]} />
            <meshStandardMaterial color="#1f2937" roughness={0.5} metalness={0.6} />
          </mesh>
          <mesh position={[-0.46, 0.02, 0]}>
            <boxGeometry args={[0.6, 0.16, 0.3]} />
            <meshStandardMaterial
              ref={redBarMatRef}
              color="#ff1e27"
              emissive="#ff1e27"
              emissiveIntensity={4.2}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0.46, 0.02, 0]}>
            <boxGeometry args={[0.6, 0.16, 0.3]} />
            <meshStandardMaterial
              ref={blueBarMatRef}
              color="#1e6bff"
              emissive="#1e6bff"
              emissiveIntensity={0.12}
              toneMapped={false}
            />
          </mesh>
          <pointLight
            ref={redLightRef}
            position={[-0.75, 0.42, -0.2]}
            color="#ff1e27"
            intensity={28}
            distance={14}
            decay={1.5}
            castShadow={false}
          />
          <pointLight
            ref={blueLightRef}
            position={[0.75, 0.42, -0.2]}
            color="#1e6bff"
            intensity={0}
            distance={14}
            decay={1.5}
            castShadow={false}
          />
        </group>

        {/* 4 Wheels */}
        <Wheel position={[-halfW + 0.08, 0.35, -1.85]} />
        <Wheel position={[halfW - 0.08, 0.35, -1.85]} />
        <Wheel position={[-halfW + 0.08, 0.35, 1.65]} />
        <Wheel position={[halfW - 0.08, 0.35, 1.65]} />
      </group>
    </group>
  );
}

const STEAM_PUFFS = Array.from({ length: 4 }, (_, i) => ({
  phase: i / 4,
  offsetX: Math.sin(i * 2.3) * 0.25,
  offsetZ: Math.cos(i * 1.7) * 0.22,
  speed: 0.32 + (i % 3) * 0.06,
}));

function EngineSteam({ position }: { position: [number, number, number] }) {
  const groupRef = useRef<THREE.Group>(null);
  const elapsedRef = useRef(0);
  const steamPool = useMemo(
    () => ({
      geo: new THREE.DodecahedronGeometry(0.38, 0),
      mat: new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        roughness: 1,
      }),
    }),
    []
  );

  useEffect(() => {
    return () => {
      steamPool.geo.dispose();
      steamPool.mat.dispose();
    };
  }, [steamPool]);

  useFrame((_, delta) => {
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0;
    if (!groupRef.current) return;
    elapsedRef.current += dt;
    const t = elapsedRef.current;
    const children = groupRef.current.children;
    for (let idx = 0; idx < children.length; idx++) {
      const child = children[idx];
      const p = STEAM_PUFFS[idx];
      const life = (t * p.speed + p.phase) % 1;
      child.position.set(
        p.offsetX + Math.sin(t * 1.1 + idx) * 0.16 * life,
        life * 1.55,
        p.offsetZ + life * 0.2
      );
      child.scale.setScalar(0.22 + life * 0.6);
      if (idx === 0) {
        steamPool.mat.opacity = Math.sin(life * Math.PI) * 0.18;
      }
    }
  });

  return (
    <group ref={groupRef} position={position}>
      {STEAM_PUFFS.map((_, idx) => (
        <mesh key={idx} geometry={steamPool.geo} material={steamPool.mat} />
      ))}
    </group>
  );
}

/**
 * Crashed Sedan (size: 1.9m W x 1.5m H x 4.5m L)
 */
function CrashedSedanMesh({ collider }: { collider: VehicleCollider }) {
  const hazardMatsRef = useRef<THREE.MeshStandardMaterial[]>([]);
  const hazardTimeRef = useRef(0);
  const bodyColor = SEDAN_COLORS[collider.id] ?? '#6b7280';

  const [w, , l] = collider.size; // 1.9, 1.5, 4.5
  const halfW = w / 2;
  const halfL = l / 2;

  useFrame((_, delta) => {
    const dt = Number.isFinite(delta) ? Math.min(Math.max(delta, 0), 0.05) : 0;
    hazardTimeRef.current += dt;
    const on = Math.sin(hazardTimeRef.current * 6.0) > 0;
    const intensity = on ? 2.6 : 0.12;
    for (const mat of hazardMatsRef.current) {
      if (mat) mat.emissiveIntensity = intensity;
    }
  });

  const registerHazardMat = (idx: number) => (el: THREE.MeshStandardMaterial | null) => {
    if (el) hazardMatsRef.current[idx] = el;
  };

  return (
    <group
      name={collider.id}
      position={collider.position}
      rotation={[0, collider.rotationY, 0]}
    >
      {/* Shared Ground Blob Shadow */}
      <mesh
        geometry={SHARED_BLOB_SHADOW_GEO}
        material={SHARED_BLOB_SHADOW_MAT}
        position={[0, 0.01, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[w * 0.68, l * 0.58, 1]}
      />

      {/* Lower main body chassis */}
      <mesh position={[0, 0.58, 0.15]}>
        <boxGeometry args={[w, 0.58, l - 0.35]} />
        <meshStandardMaterial color={bodyColor} roughness={0.35} metalness={0.55} />
      </mesh>

      {/* Passenger cabin */}
      <mesh position={[0, 1.12, 0.25]}>
        <boxGeometry args={[w - 0.24, 0.56, 2.1]} />
        <meshStandardMaterial color={bodyColor} roughness={0.35} metalness={0.55} />
      </mesh>

      {/* Tinted Windows */}
      <mesh position={[0, 1.12, 0.25]}>
        <boxGeometry args={[w - 0.2, 0.42, 2.13]} />
        <meshStandardMaterial color="#0f172a" roughness={0.12} metalness={0.8} />
      </mesh>

      {/* Crumpled front hood */}
      <mesh position={[0.04, 0.9, -1.48]} rotation={[0.16, 0.04, -0.07]}>
        <boxGeometry args={[w - 0.14, 0.1, 1.12]} />
        <meshStandardMaterial color={bodyColor} roughness={0.45} metalness={0.5} />
      </mesh>

      {/* Damaged front bumper */}
      <mesh position={[-0.06, 0.38, -halfL + 0.06]} rotation={[0.08, 0.12, -0.06]}>
        <boxGeometry args={[w - 0.06, 0.28, 0.22]} />
        <meshStandardMaterial color="#1f2937" roughness={0.8} />
      </mesh>

      {/* Rear bumper */}
      <mesh position={[0, 0.38, halfL - 0.06]}>
        <boxGeometry args={[w - 0.04, 0.26, 0.18]} />
        <meshStandardMaterial color="#1f2937" roughness={0.75} />
      </mesh>

      {/* Headlights */}
      {([-0.64, 0.64] as const).map((x, idx) => (
        <mesh key={`hl-${idx}`} position={[x, 0.65, -halfL + 0.08]}>
          <boxGeometry args={[0.3, 0.14, 0.08]} />
          <meshStandardMaterial
            color="#fffbeb"
            emissive="#fef08a"
            emissiveIntensity={2.0}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* Headlight volumetric light cones */}
      {([-0.64, 0.64] as const).map((x, idx) => (
        <mesh
          key={`hl-cone-${idx}`}
          position={[x, 0.5, -halfL - 2.5]}
          rotation={[Math.PI / 2 + 0.07, 0, 0]}
        >
          <coneGeometry args={[1.05, 5.0, 12, 1, true]} />
          <meshBasicMaterial
            color="#fef3c7"
            transparent
            opacity={0.045}
            depthWrite={false}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}

      {/* Red Taillights */}
      {([-0.64, 0.64] as const).map((x, idx) => (
        <mesh key={`tl-${idx}`} position={[x, 0.66, halfL - 0.04]}>
          <boxGeometry args={[0.32, 0.13, 0.06]} />
          <meshStandardMaterial
            color="#ef4444"
            emissive="#dc2626"
            emissiveIntensity={1.6}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* 4 Synchronized Blinking Amber Hazard Lights (#ff8c00) */}
      {[
        [-halfW + 0.08, 0.65, -halfL + 0.12],
        [halfW - 0.08, 0.65, -halfL + 0.12],
        [-halfW + 0.08, 0.66, halfL - 0.08],
        [halfW - 0.08, 0.66, halfL - 0.08],
      ].map((pos, idx) => (
        <mesh key={`hazard-${idx}`} position={pos as [number, number, number]}>
          <boxGeometry args={[0.14, 0.12, 0.12]} />
          <meshStandardMaterial
            ref={registerHazardMat(idx)}
            color="#ff8c00"
            emissive="#ff8c00"
            emissiveIntensity={2.6}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* Rising engine bay steam */}
      <EngineSteam position={[0.05, 0.94, -1.6]} />

      {/* 4 Wheels */}
      <Wheel position={[-halfW + 0.06, 0.35, -1.35]} />
      <Wheel position={[halfW - 0.06, 0.35, -1.35]} />
      <Wheel position={[-halfW + 0.06, 0.35, 1.35]} />
      <Wheel position={[halfW - 0.06, 0.35, 1.35]} />
    </group>
  );
}

/**
 * Skid marks & glass shard decals synced to the 2 crashed sedans (no castShadow)
 */
function CrashDebrisDecals() {
  const glassShards = useMemo(
    () => [
      { pos: [2.2, 0.016, -4.6], rot: 0.4, scale: 0.13 },
      { pos: [3.6, 0.016, -5.1], rot: 1.2, scale: 0.1 },
      { pos: [1.8, 0.016, -2.0], rot: 2.1, scale: 0.14 },
      { pos: [-1.7, 0.016, 1.8], rot: 0.8, scale: 0.12 },
      { pos: [-3.4, 0.016, 1.3], rot: 1.7, scale: 0.13 },
      { pos: [-2.2, 0.016, 5.8], rot: 0.2, scale: 0.1 },
    ],
    []
  );

  return (
    <group name="crash-debris-decals">
      {/* Tire skid marks near car-1 (3.1, -3.0) and car-2 (-2.8, 3.8) */}
      {[
        { pos: [2.4, 0.014, -6.2], rotY: 0.22, len: 4.0 },
        { pos: [3.8, 0.014, -6.4], rotY: 0.22, len: 4.0 },
        { pos: [-3.6, 0.014, 0.8], rotY: -0.28, len: 4.2 },
        { pos: [-2.2, 0.014, 0.5], rotY: -0.28, len: 4.2 },
      ].map((skid, idx) => (
        <mesh
          key={`skid-${idx}`}
          position={skid.pos as [number, number, number]}
          rotation={[-Math.PI / 2, 0, skid.rotY]}
        >
          <planeGeometry args={[0.26, skid.len]} />
          <meshStandardMaterial
            color="#07090d"
            transparent
            opacity={0.72}
            roughness={0.95}
          />
        </mesh>
      ))}

      {glassShards.map((shard, idx) => (
        <mesh
          key={`glass-${idx}`}
          position={shard.pos as [number, number, number]}
          rotation={[-Math.PI / 2, 0, shard.rot]}
        >
          <circleGeometry args={[shard.scale, 5]} />
          <meshStandardMaterial
            color="#bae6fd"
            emissive="#7dd3fc"
            emissiveIntensity={0.4}
            roughness={0.1}
            metalness={0.9}
            transparent
            opacity={0.8}
          />
        </mesh>
      ))}
    </group>
  );
}

export function Vehicles() {
  return (
    <group name="vehicles">
      {VEHICLE_COLLIDERS.map((collider) =>
        collider.type === 'AMBULANCE' ? (
          <AmbulanceMesh key={collider.id} collider={collider} />
        ) : (
          <CrashedSedanMesh key={collider.id} collider={collider} />
        )
      )}
      <CrashDebrisDecals />
    </group>
  );
}
