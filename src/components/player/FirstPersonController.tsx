import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CROUCH_EYE_HEIGHT,
  CROUCH_SPEED,
  MEDIAN_OPEN_MAX_Z,
  MEDIAN_OPEN_MIN_Z,
  PLAYER_RADIUS,
  ROAD_LENGTH,
  SPRINT_SPEED,
  STANDING_EYE_HEIGHT,
  TOTAL_ROAD_WIDTH,
  VEHICLE_COLLIDERS,
  WALK_SPEED,
} from '../../constants/world';
import { useTriageStore } from '../../store/useTriageStore';
import { ActionKey, BodyZone, TriageTag } from '../../types/triage';

const FOV_NORMAL = 72;
const FOV_INSPECT = 34;
const MOUSE_SENSITIVITY = 0.0022;
const INSPECT_RANGE_M = 3.5;
const ADS_WALK_SPEED = 1.2;
const ADS_SNAP_NDC_RADIUS = 0.45;
const MEDIAN_HALF_WIDTH = 0.31;

// Rescuer headlamp (warm white SpotLight synced to camera + ADS zoom)
const HEADLAMP_COLOR = '#fff4e0';
const HEADLAMP_ANGLE_NORMAL = 0.65;
const HEADLAMP_ANGLE_ADS = 0.32;
const HEADLAMP_INTENSITY_NORMAL = 1.5;
const HEADLAMP_INTENSITY_ADS = 5.8;
const HEADLAMP_PENUMBRA = 0.8;
const HEADLAMP_DISTANCE = 24;
const HEADLAMP_DECAY = 1.0;

const SPAWN_POS: [number, number, number] = [-0.8, STANDING_EYE_HEIGHT, -11.5];
const SPAWN_YAW = Math.PI; // Face +Z directly toward the crash scene

const CENTER_NDC = new THREE.Vector2(0, 0);

const ACTION_KEY_MAP: Record<string, ActionKey> = {
  KeyQ: 'Q',
  KeyW: 'W',
  KeyE: 'E',
  KeyR: 'R',
};

const TAG_KEY_MAP: Record<string, TriageTag> = {
  Digit1: 'RED',
  Digit2: 'YELLOW',
  Digit3: 'GREEN',
  Digit4: 'BLACK',
};

interface SnapTarget {
  yaw: number;
  pitch: number;
  timeRemaining: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function shortestAngleDiff(target: number, current: number): number {
  return Math.atan2(Math.sin(target - current), Math.cos(target - current));
}

/**
 * Checks whether circle (x, z, radius) collides with road boundaries,
 * central concrete median, or any vehicle AABB collider.
 */
function collidesAt(x: number, z: number, radius = PLAYER_RADIUS): boolean {
  const halfRoadW = TOTAL_ROAD_WIDTH / 2;
  const halfRoadL = ROAD_LENGTH / 2;

  if (x < -halfRoadW + radius || x > halfRoadW - radius) {
    return true;
  }
  if (z < -halfRoadL + radius || z > halfRoadL - radius) {
    return true;
  }
  // Central median barrier only on North (Z < -13) and South (Z > +9); center (-13 ~ +9) is open
  const insideMedianZ =
    z < MEDIAN_OPEN_MIN_Z + radius || z > MEDIAN_OPEN_MAX_Z - radius;
  if (insideMedianZ && Math.abs(x) < MEDIAN_HALF_WIDTH + radius) {
    return true;
  }

  for (let i = 0; i < VEHICLE_COLLIDERS.length; i++) {
    const v = VEHICLE_COLLIDERS[i];
    if (
      x > v.minX - radius &&
      x < v.maxX + radius &&
      z > v.minZ - radius &&
      z < v.maxZ + radius
    ) {
      return true;
    }
  }

  return false;
}

function findPatientIdFromObject(obj: THREE.Object3D | null): string | null {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    if (curr.userData && typeof curr.userData.patientId === 'string') {
      return curr.userData.patientId;
    }
    curr = curr.parent;
  }
  return null;
}

export function FirstPersonController() {
  const { camera, gl, scene } = useThree();
  const phase = useTriageStore((s) => s.phase);

  const eulerRef = useRef(new THREE.Euler(-0.04, SPAWN_YAW, 0, 'YXZ'));
  const keysRef = useRef<Record<string, boolean>>({});
  const lastMouseRef = useRef<{ x: number; y: number } | null>(null);
  const currentEyeYRef = useRef(STANDING_EYE_HEIGHT);
  const bobTimerRef = useRef(0);
  const bobOffsetRef = useRef(0);

  // One-shot smooth alignment target when entering ADS near a patient
  const snapTargetRef = useRef<SnapTarget | null>(null);

  // Reusable math objects
  const raycasterRef = useRef(new THREE.Raycaster());
  const patientWorldPosRef = useRef(new THREE.Vector3());
  const projectedVecRef = useRef(new THREE.Vector3());

  // Headlamp SpotLight + world target Object3D
  const headlampRef = useRef<THREE.SpotLight>(null);
  const headlampTarget = useMemo(() => new THREE.Object3D(), []);
  const headlampDirRef = useRef(new THREE.Vector3());

  useEffect(() => {
    if (headlampRef.current) {
      headlampRef.current.target = headlampTarget;
    }
  }, [headlampTarget]);

  useEffect(() => {
    if (phase === 'READY') {
      camera.position.set(SPAWN_POS[0], SPAWN_POS[1], SPAWN_POS[2]);
      eulerRef.current.set(-0.04, SPAWN_YAW, 0, 'YXZ');
      camera.quaternion.setFromEuler(eulerRef.current);
      currentEyeYRef.current = STANDING_EYE_HEIGHT;
      bobTimerRef.current = 0;
      bobOffsetRef.current = 0;
      snapTargetRef.current = null;
      keysRef.current = {};
      lastMouseRef.current = null;

      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = FOV_NORMAL;
        camera.updateProjectionMatrix();
      }
    } else if (phase === 'FINISHED') {
      if (document.pointerLockElement) {
        try {
          document.exitPointerLock();
        } catch {
          // Ignore exitPointerLock errors in restricted environments
        }
      }
      useTriageStore.getState().setPointerLocked(false);
      keysRef.current = {};
      lastMouseRef.current = null;
      snapTargetRef.current = null;
    }
  }, [camera, phase]);

  useEffect(() => {
    const domElement = gl.domElement;

    const handlePointerLockChange = () => {
      const locked = document.pointerLockElement === domElement;
      useTriageStore.getState().setPointerLocked(locked);
      if (!locked) {
        keysRef.current = {};
        lastMouseRef.current = null;
      }
    };

    const engageFpsControl = () => {
      const store = useTriageStore.getState();
      if (store.phase === 'READY') {
        store.startMission();
      }
      if (document.pointerLockElement === domElement) {
        store.setPointerLocked(true);
        return;
      }
      let settled = false;
      const activateFallbackIfUnlocked = () => {
        if (settled) return;
        settled = true;
        if (document.pointerLockElement !== domElement) {
          useTriageStore.getState().setPointerLocked(true);
        }
      };
      try {
        const maybePromise = domElement.requestPointerLock?.() as unknown as
          | Promise<void>
          | undefined;
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise
            .then(() => {
              settled = true;
              useTriageStore.getState().setPointerLocked(true);
            })
            .catch(() => {
              activateFallbackIfUnlocked();
            });
        }
        window.setTimeout(activateFallbackIfUnlocked, 120);
      } catch {
        activateFallbackIfUnlocked();
      }
    };

    const handleCanvasClick = (e: MouseEvent) => {
      if (e.target !== domElement) return;
      const store = useTriageStore.getState();
      if (store.phase !== 'PLAYING') return;
      if (!store.isPointerLocked) {
        engageFpsControl();
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (useTriageStore.getState().phase === 'PLAYING') {
        e.preventDefault();
      }
    };

    /**
     * Finds the best patient within 3.5m whose body center lies within the
     * screen-center radius, for a single smooth initial ADS alignment.
     */
    const findSnapPatient = () => {
      const store = useTriageStore.getState();
      let bestId: string | null = null;
      let bestNdcDist = ADS_SNAP_NDC_RADIUS;
      let bestTargetPos: THREE.Vector3 | null = null;

      camera.updateMatrixWorld();

      for (const patient of store.patients) {
        const entity = scene.getObjectByName(`patient-entity-${patient.id}`);
        if (entity) {
          entity.getWorldPosition(patientWorldPosRef.current);
        } else {
          patientWorldPosRef.current.set(
            patient.position[0],
            patient.position[1],
            patient.position[2]
          );
        }

        const centerY =
          patient.initialPose === 'WALKING_LIMP'
            ? 0.92
            : patient.initialPose === 'SUPINE'
              ? 0.22
              : 0.48;
        patientWorldPosRef.current.y = centerY;

        const dist = camera.position.distanceTo(patientWorldPosRef.current);
        if (dist > INSPECT_RANGE_M) continue;

        projectedVecRef.current.copy(patientWorldPosRef.current).project(camera);
        // Must be in front of camera
        if (projectedVecRef.current.z < -1 || projectedVecRef.current.z > 1) {
          continue;
        }

        const ndcDist = Math.hypot(
          projectedVecRef.current.x,
          projectedVecRef.current.y
        );
        if (ndcDist <= bestNdcDist) {
          bestNdcDist = ndcDist;
          bestId = patient.id;
          bestTargetPos = patientWorldPosRef.current.clone();
        }
      }

      if (!bestId || !bestTargetPos) return null;

      const dx = bestTargetPos.x - camera.position.x;
      const dy = bestTargetPos.y - camera.position.y;
      const dz = bestTargetPos.z - camera.position.z;
      const horizDist = Math.hypot(dx, dz);

      const yaw = Math.atan2(-dx, -dz);
      const pitch = clamp(
        Math.atan2(dy, horizDist),
        -Math.PI / 2 + 0.08,
        Math.PI / 2 - 0.08
      );

      return { patientId: bestId, yaw, pitch };
    };

    const handleMouseDown = (e: MouseEvent) => {
      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl?.closest('button, a, input, select, [data-hud-interactive="true"]')
      ) {
        return;
      }

      const store = useTriageStore.getState();
      if (store.phase !== 'PLAYING' || !store.isPointerLocked) return;

      if (e.button === 0) {
        if (store.isInspecting && store.inspectedPatientId) {
          snapTargetRef.current = null;
          store.assignTriageTag(store.inspectedPatientId, store.selectedTag);
        } else if (!store.isInspecting && store.hoveredPatientId) {
          store.assignTriageTag(store.hoveredPatientId, store.selectedTag);
        }
        return;
      }

      if (e.button !== 2) return;
      e.preventDefault();

      if (!store.isInspecting) {
        const snap = findSnapPatient();
        if (snap) {
          snapTargetRef.current = {
            yaw: snap.yaw,
            pitch: snap.pitch,
            timeRemaining: 0.22,
          };
          store.enterInspection(snap.patientId);
        } else {
          snapTargetRef.current = null;
          store.enterInspection(null);
        }
      } else {
        snapTargetRef.current = null;
        store.exitInspection();
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      const store = useTriageStore.getState();
      if (!store.isPointerLocked) return;

      const isNativeLocked = document.pointerLockElement === domElement;
      let dx = e.movementX || 0;
      let dy = e.movementY || 0;

      if (!isNativeLocked && dx === 0 && dy === 0) {
        if (lastMouseRef.current) {
          dx = e.clientX - lastMouseRef.current.x;
          dy = e.clientY - lastMouseRef.current.y;
        }
        lastMouseRef.current = { x: e.clientX, y: e.clientY };
      }

      if (dx === 0 && dy === 0) return;

      // Immediately release one-shot snap on any manual mouse movement
      snapTargetRef.current = null;

      const currentFov =
        camera instanceof THREE.PerspectiveCamera ? camera.fov : FOV_NORMAL;
      const sensitivity = MOUSE_SENSITIVITY * (currentFov / FOV_NORMAL);

      eulerRef.current.y -= dx * sensitivity;
      eulerRef.current.x = clamp(
        eulerRef.current.x - dy * sensitivity,
        -Math.PI / 2 + 0.08,
        Math.PI / 2 - 0.08
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
      const store = useTriageStore.getState();

      // Escape exits fallback pointer lock
      if (e.code === 'Escape' && !e.repeat) {
        if (store.isPointerLocked && document.pointerLockElement !== domElement) {
          store.setPointerLocked(false);
          keysRef.current = {};
          lastMouseRef.current = null;
        }
        return;
      }

      // H: Toggle SEE / HIDE clinical hints mode
      if (e.code === 'KeyH' && !e.repeat) {
        if (store.phase === 'PLAYING' || store.phase === 'READY') {
          store.toggleClinicalHints();
        }
        return;
      }

      // L: Toggle rescuer headlamp On/Off
      if (e.code === 'KeyL' && !e.repeat) {
        if (store.phase === 'PLAYING' || store.phase === 'READY') {
          store.toggleHeadlamp();
        }
        return;
      }

      // F9: Toggle debug bone-attached hitbox visibility
      if (e.code === 'F9' && !e.repeat) {
        store.toggleDebugHitboxes();
        return;
      }

      if (store.phase !== 'PLAYING' || !store.isPointerLocked) return;

      // F: Vocal walk directive for walking-wounded (P1 -> Safe Zone)
      if (e.code === 'KeyF' && !e.repeat) {
        store.triggerVocalWalkDirective();
        return;
      }

      // 1~4: Select triage tag & immediately tag patient if inspecting or aimed within 3.5m
      const mappedTag = TAG_KEY_MAP[e.code];
      if (mappedTag && !e.repeat) {
        store.setSelectedTag(mappedTag);
        if (store.isInspecting && store.inspectedPatientId) {
          snapTargetRef.current = null;
          store.assignTriageTag(store.inspectedPatientId, mappedTag);
        } else if (store.hoveredPatientId) {
          store.assignTriageTag(store.hoveredPatientId, mappedTag);
        }
        return;
      }

      // Q / W / E / R: Execute zone-specific clinical action during ADS inspection mode
      const actionKey = ACTION_KEY_MAP[e.code];
      if (actionKey && !e.repeat && store.isInspecting) {
        if (store.inspectedPatientId && store.hoveredZone) {
          store.performZoneAction(
            store.inspectedPatientId,
            store.hoveredZone,
            actionKey
          );
        }
        return;
      }

      // C / Ctrl: Crouch toggle / hold (works in both normal and ADS inspection modes)
      if (e.code === 'KeyC' && !e.repeat) {
        store.setCrouching(!store.isCrouching);
      } else if (
        (e.code === 'ControlLeft' || e.code === 'ControlRight') &&
        !e.repeat
      ) {
        store.setCrouching(true);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;

      if (e.code === 'ControlLeft' || e.code === 'ControlRight') {
        useTriageStore.getState().setCrouching(false);
      }
    };

    document.addEventListener('pointerlockchange', handlePointerLockChange);
    domElement.addEventListener('click', handleCanvasClick);
    window.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      document.removeEventListener('pointerlockchange', handlePointerLockChange);
      domElement.removeEventListener('click', handleCanvasClick);
      window.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [camera, gl, scene]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useTriageStore.getState();

    // 0. Advance mission countdown timer when actively playing and pointer-locked
    if (store.phase === 'PLAYING' && store.isPointerLocked) {
      store.tickTimer(dt);
    }

    const perspCam =
      camera instanceof THREE.PerspectiveCamera ? camera : null;

    // 1. One-shot smooth initial alignment toward nearby patient on ADS entry
    if (snapTargetRef.current) {
      const snap = snapTargetRef.current;
      const alpha = 1 - Math.exp(-14 * dt);
      const yawDiff = shortestAngleDiff(snap.yaw, eulerRef.current.y);
      const pitchDiff = snap.pitch - eulerRef.current.x;

      eulerRef.current.y += yawDiff * alpha;
      eulerRef.current.x = clamp(
        eulerRef.current.x + pitchDiff * alpha,
        -Math.PI / 2 + 0.08,
        Math.PI / 2 - 0.08
      );
      snap.timeRemaining -= dt;

      if (
        snap.timeRemaining <= 0 ||
        (Math.abs(yawDiff) < 0.005 && Math.abs(pitchDiff) < 0.005)
      ) {
        snapTargetRef.current = null;
      }
    }

    // 2. Apply free FPS camera rotation
    camera.quaternion.setFromEuler(eulerRef.current);

    // 3. Smooth FOV interpolation (72 <-> 34)
    const targetFov = store.isInspecting ? FOV_INSPECT : FOV_NORMAL;
    if (perspCam && Math.abs(perspCam.fov - targetFov) > 0.02) {
      perspCam.fov = THREE.MathUtils.lerp(
        perspCam.fov,
        targetFov,
        1 - Math.exp(-12 * dt)
      );
      perspCam.updateProjectionMatrix();
    }

    // 4. WASD movement (normal speed or 1.2m/s tactical ADS walk)
    let moveForward = 0;
    let moveRight = 0;
    const isSprinting =
      !store.isInspecting &&
      Boolean(keysRef.current['ShiftLeft'] || keysRef.current['ShiftRight']);

    if (store.phase === 'PLAYING' && store.isPointerLocked) {
      if (keysRef.current['KeyW'] || keysRef.current['ArrowUp']) moveForward += 1;
      if (keysRef.current['KeyS'] || keysRef.current['ArrowDown']) moveForward -= 1;
      if (keysRef.current['KeyD'] || keysRef.current['ArrowRight']) moveRight += 1;
      if (keysRef.current['KeyA'] || keysRef.current['ArrowLeft']) moveRight -= 1;
    }

    const inputLen = Math.hypot(moveForward, moveRight);
    const isMoving = inputLen > 0.01;

    if (isMoving) {
      const normFwd = moveForward / inputLen;
      const normRight = moveRight / inputLen;

      const yaw = eulerRef.current.y;
      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);

      const speed = store.isInspecting
        ? ADS_WALK_SPEED
        : store.isCrouching
          ? CROUCH_SPEED
          : isSprinting
            ? SPRINT_SPEED
            : WALK_SPEED;

      const dx = (fwdX * normFwd + rightX * normRight) * speed * dt;
      const dz = (fwdZ * normFwd + rightZ * normRight) * speed * dt;

      const nextX = camera.position.x + dx;
      if (!collidesAt(nextX, camera.position.z)) {
        camera.position.x = nextX;
      }

      const nextZ = camera.position.z + dz;
      if (!collidesAt(camera.position.x, nextZ)) {
        camera.position.z = nextZ;
      }
    }

    // 5. Crouch eye height interpolation & subtle head bob
    const targetEyeY = store.isCrouching
      ? CROUCH_EYE_HEIGHT
      : STANDING_EYE_HEIGHT;
    currentEyeYRef.current = THREE.MathUtils.lerp(
      currentEyeYRef.current,
      targetEyeY,
      1 - Math.exp(-10 * dt)
    );

    if (isMoving) {
      const bobFreq = store.isInspecting
        ? 5.0
        : store.isCrouching
          ? 6.5
          : isSprinting
            ? 12.5
            : 9.0;
      const bobAmp = store.isInspecting
        ? 0.004
        : store.isCrouching
          ? 0.018
          : isSprinting
            ? 0.048
            : 0.03;
      bobTimerRef.current += dt * bobFreq;
      bobOffsetRef.current = THREE.MathUtils.lerp(
        bobOffsetRef.current,
        Math.sin(bobTimerRef.current) * bobAmp,
        1 - Math.exp(-12 * dt)
      );
    } else {
      bobOffsetRef.current = THREE.MathUtils.lerp(
        bobOffsetRef.current,
        0,
        1 - Math.exp(-14 * dt)
      );
    }

    camera.position.y = currentEyeYRef.current + bobOffsetRef.current;

    // 5.5 Update rescuer headlamp position, world direction target, and ADS beam lerp
    if (headlampRef.current) {
      headlampRef.current.position.set(
        camera.position.x,
        camera.position.y + 0.05,
        camera.position.z
      );
      camera.getWorldDirection(headlampDirRef.current);
      headlampTarget.position
        .copy(camera.position)
        .addScaledVector(headlampDirRef.current, 10);
      headlampTarget.updateMatrixWorld();

      const targetAngle = store.isInspecting
        ? HEADLAMP_ANGLE_ADS
        : HEADLAMP_ANGLE_NORMAL;
      const targetIntensity = !store.isHeadlampOn
        ? 0
        : store.isInspecting
          ? HEADLAMP_INTENSITY_ADS
          : HEADLAMP_INTENSITY_NORMAL;

      const beamAlpha = 1 - Math.exp(-10 * dt);
      headlampRef.current.angle = THREE.MathUtils.lerp(
        headlampRef.current.angle,
        targetAngle,
        beamAlpha
      );
      headlampRef.current.intensity = THREE.MathUtils.lerp(
        headlampRef.current.intensity,
        targetIntensity,
        beamAlpha
      );
    }

    // 6. Always raycast from screen center (0, 0) within 3.5m
    const patientsGroup = scene.getObjectByName('patients-group');
    if (patientsGroup) {
      patientsGroup.updateMatrixWorld(true);
      const raycaster = raycasterRef.current;
      raycaster.setFromCamera(CENTER_NDC, camera);
      raycaster.near = 0.05;
      raycaster.far = INSPECT_RANGE_M;

      const hits = raycaster.intersectObjects(patientsGroup.children, true);

      if (store.isInspecting) {
        let detectedZone: BodyZone | null = null;
        let detectedPatientId: string | null = null;
        let fallbackPatientId: string | null = null;

        for (let i = 0; i < hits.length; i++) {
          const obj = hits[i].object;
          const pid = findPatientIdFromObject(obj);
          if (!fallbackPatientId && pid) {
            fallbackPatientId = pid;
          }
          const z = obj.userData?.zone as BodyZone | undefined;
          if (z && pid) {
            detectedZone = z;
            detectedPatientId = pid;
            break;
          }
        }

        const syncedPatientId = detectedPatientId ?? fallbackPatientId;
        if (syncedPatientId && syncedPatientId !== store.inspectedPatientId) {
          store.setInspectedPatientId(syncedPatientId);
        }

        if (detectedZone !== store.hoveredZone) {
          store.setHoveredZone(detectedZone);
        }
      } else {
        let detectedId: string | null = null;
        for (let i = 0; i < hits.length; i++) {
          const pid = findPatientIdFromObject(hits[i].object);
          if (pid) {
            detectedId = pid;
            break;
          }
        }
        if (detectedId !== store.hoveredPatientId) {
          store.setHoveredPatientId(detectedId);
        }
      }
    } else if (store.isInspecting && store.hoveredZone !== null) {
      store.setHoveredZone(null);
    }
  });

  return (
    <>
      <primitive object={headlampTarget} />
      <spotLight
        ref={headlampRef}
        color={HEADLAMP_COLOR}
        angle={HEADLAMP_ANGLE_NORMAL}
        intensity={HEADLAMP_INTENSITY_NORMAL}
        penumbra={HEADLAMP_PENUMBRA}
        distance={HEADLAMP_DISTANCE}
        decay={HEADLAMP_DECAY}
        castShadow={false}
      />
    </>
  );
}
