import { useMemo } from 'react';
import {
  LANE_WIDTH,
  MEDIAN_OPEN_MAX_Z,
  MEDIAN_OPEN_MIN_Z,
  ROAD_LENGTH,
  SAFE_ZONE_CENTER,
  TOTAL_ROAD_WIDTH,
} from '../../constants/world';

interface StreetLightProps {
  position: [number, number, number];
  side: -1 | 1;
  lit?: boolean;
  tiltZ?: number;
  tiltX?: number;
}

function StreetLight({
  position,
  side,
  lit = true,
  tiltZ = 0,
  tiltX = 0,
}: StreetLightProps) {
  const armDir = -side;

  return (
    <group position={position} rotation={[tiltX, 0, tiltZ]}>
      <mesh position={[0, 0.2, 0]} receiveShadow>
        <cylinderGeometry args={[0.22, 0.28, 0.4, 8]} />
        <meshStandardMaterial color="#2a2f3a" roughness={0.8} metalness={0.3} />
      </mesh>
      <mesh position={[0, 3.85, 0]}>
        <cylinderGeometry args={[0.08, 0.13, 7.5, 8]} />
        <meshStandardMaterial color="#3c4352" roughness={0.5} metalness={0.7} />
      </mesh>
      <mesh position={[armDir * 1.1, 7.45, 0]} rotation={[0, 0, armDir * -0.12]}>
        <cylinderGeometry args={[0.045, 0.06, 2.3, 8]} />
        <meshStandardMaterial color="#3c4352" roughness={0.5} metalness={0.7} />
      </mesh>
      <mesh position={[armDir * 2.15, 7.55, 0]}>
        <boxGeometry args={[0.65, 0.12, 0.28]} />
        <meshStandardMaterial color="#232833" roughness={0.6} metalness={0.6} />
      </mesh>
      <mesh position={[armDir * 2.15, 7.48, 0]}>
        <boxGeometry args={[0.52, 0.04, 0.2]} />
        {lit ? (
          <meshStandardMaterial
            color="#ffe4b5"
            emissive="#ffcf87"
            emissiveIntensity={2.4}
            toneMapped={false}
          />
        ) : (
          <meshStandardMaterial color="#1f242e" roughness={0.7} />
        )}
      </mesh>
      {lit && (
        <pointLight
          position={[armDir * 2.15, 7.1, 0]}
          color="#ffd699"
          intensity={14}
          distance={20}
          decay={2}
        />
      )}
    </group>
  );
}

function TrafficCone({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.025, 0]} receiveShadow>
        <boxGeometry args={[0.34, 0.05, 0.34]} />
        <meshStandardMaterial color="#1a1d24" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.36, 0]}>
        <coneGeometry args={[0.13, 0.65, 10]} />
        <meshStandardMaterial color="#f97316" roughness={0.45} />
      </mesh>
      <mesh position={[0, 0.42, 0]}>
        <cylinderGeometry args={[0.068, 0.095, 0.13, 10]} />
        <meshStandardMaterial
          color="#f8fafc"
          emissive="#ffffff"
          emissiveIntensity={0.7}
          roughness={0.3}
        />
      </mesh>
    </group>
  );
}

function MedianSegment({ zStart, zEnd }: { zStart: number; zEnd: number }) {
  const length = zEnd - zStart;
  const centerZ = (zStart + zEnd) / 2;

  return (
    <group position={[0, 0, centerZ]}>
      <mesh position={[0, 0.15, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.62, 0.3, length]} />
        <meshStandardMaterial color="#4b515c" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.575, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.34, 0.55, length]} />
        <meshStandardMaterial color="#585f6b" roughness={0.88} />
      </mesh>
    </group>
  );
}

export function HighwayEnvironment() {
  const halfRoadW = TOTAL_ROAD_WIDTH / 2;
  const halfRoadL = ROAD_LENGTH / 2;

  const dashPositions = useMemo(() => {
    const dashes: number[] = [];
    for (let z = -halfRoadL + 2; z <= halfRoadL - 2; z += 5.5) {
      dashes.push(z);
    }
    return dashes;
  }, [halfRoadL]);

  const guardrailPosts = useMemo(() => {
    const posts: number[] = [];
    for (let z = -halfRoadL + 1; z <= halfRoadL - 1; z += 3.0) {
      posts.push(z);
    }
    return posts;
  }, [halfRoadL]);

  const streetLights = useMemo<StreetLightProps[]>(
    () => [
      { position: [-halfRoadW - 0.85, 0, -22], side: -1, lit: true },
      { position: [-halfRoadW - 0.85, 0, -6], side: -1, lit: true },
      {
        position: [-halfRoadW - 0.85, 0, 8],
        side: -1,
        lit: false,
        tiltZ: 0.24,
        tiltX: -0.08,
      },
      { position: [-halfRoadW - 0.85, 0, 22], side: -1, lit: true },
      { position: [halfRoadW + 0.85, 0, -22], side: 1, lit: true },
      {
        position: [halfRoadW + 0.85, 0, -5],
        side: 1,
        lit: true,
        tiltZ: -0.12,
        tiltX: 0.06,
      },
      { position: [halfRoadW + 0.85, 0, 10], side: 1, lit: true },
      { position: [halfRoadW + 0.85, 0, 24], side: 1, lit: false },
    ],
    [halfRoadW]
  );

  const safeZoneCones: [number, number, number][] = [
    [-1.85, 0, -1.35],
    [1.85, 0, -1.35],
    [-1.85, 0, 1.35],
    [1.85, 0, 1.35],
  ];

  return (
    <group name="highway-environment">
      {/* Dawn twilight sky & exponential fog */}
      <color attach="background" args={['#090e1a']} />
      <fogExp2 attach="fog" args={['#090e1a', 0.022]} />

      {/* Wet dew-damp asphalt (single-pass standard PBR for smooth performance) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[TOTAL_ROAD_WIDTH, ROAD_LENGTH]} />
        <meshStandardMaterial
          color="#161b26"
          roughness={0.28}
          metalness={0.12}
        />
      </mesh>

      {/* Outer dark shoulder extending into fog */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[-halfRoadW - 20, -0.04, 0]}
        receiveShadow
      >
        <planeGeometry args={[40, ROAD_LENGTH + 40]} />
        <meshStandardMaterial color="#0b0f17" roughness={0.95} />
      </mesh>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[halfRoadW + 20, -0.04, 0]}
        receiveShadow
      >
        <planeGeometry args={[40, ROAD_LENGTH + 40]} />
        <meshStandardMaterial color="#0b0f17" roughness={0.95} />
      </mesh>

      {/* Central Concrete Barrier: North (-30 ~ -13) & South (+9 ~ +30), open center (-13 ~ +9) */}
      <MedianSegment zStart={-halfRoadL} zEnd={MEDIAN_OPEN_MIN_Z} />
      <MedianSegment zStart={MEDIAN_OPEN_MAX_Z} zEnd={halfRoadL} />

      {/* Road Markings */}
      <group position={[0, 0.012, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-0.5, 0, 0]}>
          <planeGeometry args={[0.14, ROAD_LENGTH]} />
          <meshStandardMaterial color="#eab308" roughness={0.6} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.5, 0, 0]}>
          <planeGeometry args={[0.14, ROAD_LENGTH]} />
          <meshStandardMaterial color="#eab308" roughness={0.6} />
        </mesh>

        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[-(LANE_WIDTH * 2), 0, 0]}
        >
          <planeGeometry args={[0.16, ROAD_LENGTH]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.6} />
        </mesh>
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[LANE_WIDTH * 2, 0, 0]}
        >
          <planeGeometry args={[0.16, ROAD_LENGTH]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.6} />
        </mesh>

        {dashPositions.map((z) => (
          <group key={z}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-LANE_WIDTH, 0, z]}>
              <planeGeometry args={[0.14, 2.4]} />
              <meshStandardMaterial color="#d1d5db" roughness={0.6} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[LANE_WIDTH, 0, z]}>
              <planeGeometry args={[0.14, 2.4]} />
              <meshStandardMaterial color="#d1d5db" roughness={0.6} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Left & Right Guardrails */}
      {([-1, 1] as const).map((side) => {
        const x = side * (halfRoadW + 0.25);
        return (
          <group key={`guardrail-${side}`}>
            <mesh position={[x, 0.58, 0]} receiveShadow>
              <boxGeometry args={[0.12, 0.28, ROAD_LENGTH]} />
              <meshStandardMaterial
                color="#64748b"
                roughness={0.45}
                metalness={0.75}
              />
            </mesh>
            {guardrailPosts.map((z) => (
              <mesh key={z} position={[x + side * 0.08, 0.38, z]}>
                <boxGeometry args={[0.09, 0.76, 0.09]} />
                <meshStandardMaterial
                  color="#475569"
                  roughness={0.6}
                  metalness={0.6}
                />
              </mesh>
            ))}
          </group>
        );
      })}

      {/* Streetlights */}
      {streetLights.map((sl, idx) => (
        <StreetLight key={`streetlight-${idx}`} {...sl} />
      ))}

      {/* Green Triage Safe Zone (4m x 3m translucent mat + 4 corner cones) */}
      <group position={SAFE_ZONE_CENTER} name="green-triage-safe-zone">
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]}>
          <planeGeometry args={[4.0, 3.0]} />
          <meshStandardMaterial
            color="#10b981"
            emissive="#059669"
            emissiveIntensity={0.45}
            transparent
            opacity={0.32}
            roughness={0.4}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.021, -1.46]}>
          <planeGeometry args={[4.0, 0.08]} />
          <meshStandardMaterial
            color="#34d399"
            emissive="#10b981"
            emissiveIntensity={1.4}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.021, 1.46]}>
          <planeGeometry args={[4.0, 0.08]} />
          <meshStandardMaterial
            color="#34d399"
            emissive="#10b981"
            emissiveIntensity={1.4}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-1.96, 0.021, 0]}>
          <planeGeometry args={[0.08, 3.0]} />
          <meshStandardMaterial
            color="#34d399"
            emissive="#10b981"
            emissiveIntensity={1.4}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[1.96, 0.021, 0]}>
          <planeGeometry args={[0.08, 3.0]} />
          <meshStandardMaterial
            color="#34d399"
            emissive="#10b981"
            emissiveIntensity={1.4}
            toneMapped={false}
          />
        </mesh>
        {safeZoneCones.map((conePos, i) => (
          <TrafficCone key={`safe-cone-${i}`} position={conePos} />
        ))}
      </group>
    </group>
  );
}
