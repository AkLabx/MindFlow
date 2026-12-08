import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CrewMascot, MascotVisualState } from '@/features/onboarding/components/MindFlowCrewMascots';
import { CREW_PERSONAS, CrewAvatarId } from '../config/crewPersonas';

export type Avatar3DState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'cheering' | 'sleeping' | 'curious';

export interface CrewAvatar3DProps {
  crewId?: CrewAvatarId;
  agentState?: Avatar3DState;
  size?: number;
  /** When true, fills parent container responsively via ResizeObserver instead of fixed size×size pixels */
  responsive?: boolean;
  /** 'stage' renders the deep 3D studio floor, horizon fog, particles, and full ground choreography */
  sceneMode?: 'compact' | 'stage';
  userAnalyser?: AnalyserNode | null;
  aiAnalyser?: AnalyserNode | null;
  audioVolumeRef?: React.MutableRefObject<number>;
  interactive?: boolean;
  onAvatarTap?: () => void;
  className?: string;
}

const GROUND_Y = -1.1;

type ChoreographyAction = 'none' | 'wave' | 'hop' | 'spin' | 'flip';

/**
 * Pure helper computing Mindy's mouth openness strictly from AI speech output.
 * Guarantee: NEVER reads user microphone audio (`userAnalyser`) so Mindy never moves her lips
 * while the user is speaking (`listening` / `idle` / `thinking` / `sleeping`).
 */
export function computeAvatarMouthEnergy(
  state: Avatar3DState,
  aiAnalyser: AnalyserNode | null | undefined,
  freqBuffer: Uint8Array<ArrayBuffer>,
  elapsedSec: number
): { rawEnergy: number; midBandEnergy: number } {
  if (state !== 'speaking') {
    return { rawEnergy: 0, midBandEnergy: 0 };
  }

  if (aiAnalyser) {
    const binCount = aiAnalyser.frequencyBinCount;
    const targetBuf: Uint8Array<ArrayBuffer> =
      freqBuffer.length >= binCount ? freqBuffer : new Uint8Array(new ArrayBuffer(binCount));
    aiAnalyser.getByteFrequencyData(targetBuf.subarray(0, binCount));
    let lowSum = 0;
    let midSum = 0;
    const lowEnd = Math.max(1, Math.floor(binCount * 0.2));
    const midEnd = Math.max(lowEnd + 1, Math.floor(binCount * 0.58));
    for (let i = 0; i < lowEnd; i++) lowSum += targetBuf[i];
    for (let i = lowEnd; i < midEnd; i++) midSum += targetBuf[i];
    return {
      rawEnergy: Math.min(1, (lowSum / (lowEnd * 255)) * 1.45),
      midBandEnergy: Math.min(1, (midSum / ((midEnd - lowEnd) * 255)) * 1.55),
    };
  }

  // Fallback speaking cadence only when Gemini audio output state is active without Analyser hardware
  return {
    rawEnergy: 0.24 + 0.22 * Math.abs(Math.sin(elapsedSec * 9.2)),
    midBandEnergy: 0.18 + 0.18 * Math.abs(Math.cos(elapsedSec * 12.6)),
  };
}

function mapStateToSvgFallback(state: Avatar3DState): MascotVisualState {
  if (state === 'sleeping') return 'sleeping';
  if (state === 'cheering' || state === 'speaking') return 'cheering';
  if (state === 'thinking' || state === 'listening') return 'curious';
  return 'waving';
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function createSoftCircleTexture(
  innerColor: string,
  midColor: string,
  midStop = 0.55
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(midStop, midColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural Three.js Cute Chibi Companion Bot ("Mindy") & 3D Studio Stage Engine.
 *
 * - 0 KB external `.glb` downloads, 0ms offline hydration.
 * - Distinct articulated head, torso, shoulder+elbow arms with cute hands/thumbs, and legs with chunky shoes.
 * - Full-depth 3D perspective studio ground with concentric rings, horizon fog, dynamic shadow & sparkles.
 * - Strict Mouth Isolation: Mindy's sculpted 3D smiling mouth ONLY animates on AI playback (`state === 'speaking'`).
 * - Lively ground choreography (hello wave, ground hops, 360° spins, acrobatic flips) + drag orbit & tap.
 */
export const CrewAvatar3D: React.FC<CrewAvatar3DProps> = ({
  crewId = 'milo',
  agentState = 'idle',
  size = 220,
  responsive = false,
  sceneMode = 'compact',
  userAnalyser = null,
  aiAnalyser = null,
  interactive = true,
  onAvatarTap,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState<boolean>(() => prefersReducedMotion());

  const agentStateRef = useRef<Avatar3DState>(agentState);
  agentStateRef.current = agentState;
  const userAnalyserRef = useRef<AnalyserNode | null>(userAnalyser);
  userAnalyserRef.current = userAnalyser;
  const aiAnalyserRef = useRef<AnalyserNode | null>(aiAnalyser);
  aiAnalyserRef.current = aiAnalyser;
  const onAvatarTapRef = useRef(onAvatarTap);
  onAvatarTapRef.current = onAvatarTap;

  useEffect(() => {
    if (webglFailed) return;
    const host = containerRef.current;
    if (!host || typeof window === 'undefined') return;

    const persona = CREW_PERSONAS[crewId] || CREW_PERSONAS.milo;
    const isStage = sceneMode === 'stage';

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    const getHostDims = () => {
      if (!responsive) {
        return { w: size, h: size };
      }
      const w = Math.max(240, host.clientWidth || size);
      const h = Math.max(240, host.clientHeight || size);
      return { w, h };
    };

    const initialDims = getHostDims();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(initialDims.w, initialDims.h, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    const canvas = renderer.domElement;
    canvas.style.width = responsive ? '100%' : `${size}px`;
    canvas.style.height = responsive ? '100%' : `${size}px`;
    canvas.style.display = 'block';
    canvas.setAttribute('aria-hidden', 'true');
    host.innerHTML = '';
    host.appendChild(canvas);

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglFailed(true);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost, false);

    // Scene & Perspective Depth Camera
    const scene = new THREE.Scene();
    if (isStage) {
      scene.fog = new THREE.FogExp2(0x020617, 0.135);
    }

    const camera = new THREE.PerspectiveCamera(
      isStage ? 39 : 34,
      initialDims.w / initialDims.h,
      0.1,
      40
    );
    const baseCamPos = isStage
      ? new THREE.Vector3(0, 0.95, 6.15)
      : new THREE.Vector3(0, 0.18, 4.95);
    const camLookAt = isStage
      ? new THREE.Vector3(0, -0.18, 0)
      : new THREE.Vector3(0, -0.02, 0);
    camera.position.copy(baseCamPos);
    camera.lookAt(camLookAt);

    // 3-Point + Floor-Bounce Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x1e1b4b, 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.9);
    keyLight.position.set(3.2, 4.5, 4.4);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(new THREE.Color(persona.cheekHex), 1.45);
    rimLight.position.set(-3.4, 2.0, -3.2);
    scene.add(rimLight);

    const floorBounceLight = new THREE.PointLight(new THREE.Color(persona.accentHex), 1.6, 8);
    floorBounceLight.position.set(0, GROUND_Y + 0.35, 0.6);
    scene.add(floorBounceLight);

    // -----------------------------------------------------------------------
    // 1. 3D Studio Floor Environment (Full depth & perspective ground plane)
    // -----------------------------------------------------------------------
    const stageEnvGroup = new THREE.Group();
    scene.add(stageEnvGroup);

    const shadowTex = createSoftCircleTexture('rgba(2, 6, 23, 0.65)', 'rgba(2, 6, 23, 0.22)');
    if (shadowTex) track(shadowTex);

    const shadowDiscMat = track(
      new THREE.MeshBasicMaterial({
        map: shadowTex ?? undefined,
        color: shadowTex ? 0xffffff : 0x020617,
        transparent: true,
        opacity: isStage ? 0.8 : 0.42,
        depthWrite: false,
      })
    );
    const shadowDiscGeo = track(new THREE.CircleGeometry(0.92, 32));
    const shadowDisc = new THREE.Mesh(shadowDiscGeo, shadowDiscMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.set(0, GROUND_Y + 0.005, 0);
    stageEnvGroup.add(shadowDisc);

    const stageRings: THREE.Mesh[] = [];
    let sparklesPoints: THREE.Points | null = null;
    let sparklesGeo: THREE.BufferGeometry | null = null;

    if (isStage) {
      // Matte Studio Floor fading smoothly to zero alpha well inside canvas bounds
      const floorTex = createSoftCircleTexture(
        'rgba(30, 41, 82, 0.72)',
        'rgba(15, 23, 52, 0.14)',
        0.52
      );
      if (floorTex) track(floorTex);
      const floorGeo = track(new THREE.CircleGeometry(4.1, 64));
      const floorMat = track(
        new THREE.MeshBasicMaterial({
          map: floorTex ?? undefined,
          color: 0xffffff,
          transparent: true,
          depthWrite: false,
        })
      );
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = GROUND_Y;
      stageEnvGroup.add(floorMesh);

      // Subtle Radial Perspective Spokes on Ground
      const spokeVertices: number[] = [];
      const spokeCount = 16;
      for (let i = 0; i < spokeCount; i++) {
        const theta = (i / spokeCount) * Math.PI * 2;
        spokeVertices.push(Math.cos(theta) * 0.85, 0, Math.sin(theta) * 0.85);
        spokeVertices.push(Math.cos(theta) * 3.55, 0, Math.sin(theta) * 3.55);
      }
      const spokeGeo = track(new THREE.BufferGeometry());
      spokeGeo.setAttribute('position', new THREE.Float32BufferAttribute(spokeVertices, 3));
      const spokeMat = track(
        new THREE.LineBasicMaterial({
          color: new THREE.Color(persona.accentHex),
          transparent: true,
          opacity: 0.2,
        })
      );
      const spokes = new THREE.LineSegments(spokeGeo, spokeMat);
      spokes.position.y = GROUND_Y + 0.008;
      stageEnvGroup.add(spokes);

      // Glowing Concentric Stage Rings on Ground
      const ringSpecs = [
        { r: 1.05, tube: 0.016, opacity: 0.48 },
        { r: 2.05, tube: 0.012, opacity: 0.28 },
        { r: 3.35, tube: 0.01, opacity: 0.16 },
      ];
      ringSpecs.forEach((spec, idx) => {
        const rGeo = track(new THREE.TorusGeometry(spec.r, spec.tube, 8, 72));
        const rMat = track(
          new THREE.MeshBasicMaterial({
            color: idx === 0 ? new THREE.Color(persona.cheekHex) : new THREE.Color(persona.accentHex),
            transparent: true,
            opacity: spec.opacity,
          })
        );
        const rMesh = new THREE.Mesh(rGeo, rMat);
        rMesh.rotation.x = Math.PI / 2;
        rMesh.position.y = GROUND_Y + 0.012;
        stageEnvGroup.add(rMesh);
        stageRings.push(rMesh);
      });

      // Ambient 3D Floating Studio Dust Sparkles
      const particleCount = 44;
      const pPositions = new Float32Array(particleCount * 3);
      for (let i = 0; i < particleCount; i++) {
        pPositions[i * 3] = (Math.random() - 0.5) * 7.5;
        pPositions[i * 3 + 1] = GROUND_Y + 0.25 + Math.random() * 3.4;
        pPositions[i * 3 + 2] = -3.8 + Math.random() * 5.2;
      }
      sparklesGeo = track(new THREE.BufferGeometry());
      sparklesGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
      const sparkTex = createSoftCircleTexture('rgba(255,255,255,0.95)', 'rgba(165,180,252,0.35)');
      if (sparkTex) track(sparkTex);
      const sparklesMat = track(
        new THREE.PointsMaterial({
          size: 0.12,
          map: sparkTex ?? undefined,
          color: 0xc7d2fe,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      sparklesPoints = new THREE.Points(sparklesGeo, sparklesMat);
      scene.add(sparklesPoints);
    }

    // -----------------------------------------------------------------------
    // 2. Cute Chibi Companion Bot ("Mindy") Articulated 3D Character Rig
    // -----------------------------------------------------------------------
    const characterRoot = new THREE.Group();
    scene.add(characterRoot);

    const bodyTiltGroup = new THREE.Group();
    characterRoot.add(bodyTiltGroup);

    // Materials (Claymorphic Pearl-White + MindFlow Indigo-Violet + Warm Coral Smile)
    const shellMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xf8faff,
        roughness: 0.28,
        metalness: 0.04,
        clearcoat: 0.65,
        clearcoatRoughness: 0.2,
      })
    );
    const accentMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(persona.accentHex),
        roughness: 0.3,
        metalness: 0.08,
        clearcoat: 0.52,
        sheen: 0.4,
        sheenColor: new THREE.Color(persona.cheekHex),
      })
    );
    const darkAccentMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(persona.extrudeHex),
        roughness: 0.35,
        metalness: 0.12,
        clearcoat: 0.4,
      })
    );
    const visorMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x0f172a,
        roughness: 0.14,
        metalness: 0.15,
        clearcoat: 0.95,
        clearcoatRoughness: 0.08,
      })
    );
    const glowMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(persona.cheekHex),
        emissiveIntensity: 0.9,
        roughness: 0.2,
      })
    );

    // --- LEGS & CHUNKY SHOES (Distinctly Visible!) ---
    const createLeg = (side: -1 | 1) => {
      const hipJoint = new THREE.Group();
      hipJoint.position.set(side * 0.22, -0.56, 0);

      const legGeo = track(new THREE.CapsuleGeometry(0.105, 0.22, 8, 16));
      const legMesh = new THREE.Mesh(legGeo, shellMat);
      legMesh.position.set(0, -0.17, 0);
      hipJoint.add(legMesh);

      const cuffGeo = track(new THREE.TorusGeometry(0.11, 0.024, 10, 20));
      const cuffMesh = new THREE.Mesh(cuffGeo, accentMat);
      cuffMesh.rotation.x = Math.PI / 2;
      cuffMesh.position.set(0, -0.29, 0);
      hipJoint.add(cuffMesh);

      // Cute Chunky Shoe
      const shoeGroup = new THREE.Group();
      shoeGroup.position.set(0, -0.42, 0.06);

      const shoeUpperGeo = track(new THREE.SphereGeometry(0.145, 18, 16));
      shoeUpperGeo.scale(0.92, 0.72, 1.38);
      const shoeUpper = new THREE.Mesh(shoeUpperGeo, accentMat);
      shoeGroup.add(shoeUpper);

      const soleGeo = track(new THREE.CylinderGeometry(0.14, 0.148, 0.055, 20));
      soleGeo.scale(0.92, 1, 1.38);
      const soleMesh = new THREE.Mesh(soleGeo, shellMat);
      soleMesh.position.set(0, -0.075, 0);
      shoeGroup.add(soleMesh);

      hipJoint.add(shoeGroup);
      return hipJoint;
    };

    const leftHipJoint = createLeg(-1);
    const rightHipJoint = createLeg(1);
    bodyTiltGroup.add(leftHipJoint, rightHipJoint);

    // --- CHUBBY TORSO + GLOWING MINDFLOW CORE ---
    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, -0.22, 0);
    bodyTiltGroup.add(torsoGroup);

    const torsoGeo = track(new THREE.SphereGeometry(0.45, 28, 24));
    torsoGeo.scale(1.02, 1.08, 0.88);
    const torsoMesh = new THREE.Mesh(torsoGeo, shellMat);
    torsoGroup.add(torsoMesh);

    const collarGeo = track(new THREE.TorusGeometry(0.31, 0.055, 12, 32));
    const collarMesh = new THREE.Mesh(collarGeo, accentMat);
    collarMesh.rotation.x = Math.PI / 2;
    collarMesh.position.set(0, 0.39, 0.01);
    torsoGroup.add(collarMesh);

    // Glowing MindFlow Chest Core Badge
    const chestBezelGeo = track(new THREE.CylinderGeometry(0.155, 0.155, 0.05, 24));
    const chestBezel = new THREE.Mesh(chestBezelGeo, darkAccentMat);
    chestBezel.rotation.x = Math.PI / 2;
    chestBezel.position.set(0, 0.03, 0.37);
    torsoGroup.add(chestBezel);

    const chestCoreGeo = track(new THREE.SphereGeometry(0.115, 20, 18));
    chestCoreGeo.scale(1, 1, 0.4);
    const chestCore = new THREE.Mesh(chestCoreGeo, glowMat);
    chestCore.position.set(0, 0.03, 0.39);
    torsoGroup.add(chestCore);

    // Cute Back Jet/Backpack Pod (adds awesome 3D silhouette when Mindy spins/flips!)
    const backpackGeo = track(new THREE.CapsuleGeometry(0.17, 0.18, 10, 18));
    backpackGeo.scale(1.15, 1, 0.65);
    const backpackMesh = new THREE.Mesh(backpackGeo, accentMat);
    backpackMesh.position.set(0, 0.04, -0.36);
    torsoGroup.add(backpackMesh);

    // --- ARTICULATED ARMS + ELBOWS + CUTE HANDS WITH THUMB & FINGERS ---
    const createArm = (side: -1 | 1) => {
      const shoulderJoint = new THREE.Group();
      shoulderJoint.position.set(side * 0.49, 0.08, 0);

      const shoulderBallGeo = track(new THREE.SphereGeometry(0.115, 16, 16));
      const shoulderBall = new THREE.Mesh(shoulderBallGeo, accentMat);
      shoulderJoint.add(shoulderBall);

      const upperArmGeo = track(new THREE.CapsuleGeometry(0.082, 0.18, 8, 14));
      const upperArm = new THREE.Mesh(upperArmGeo, shellMat);
      upperArm.position.set(0, -0.14, 0);
      shoulderJoint.add(upperArm);

      const elbowJoint = new THREE.Group();
      elbowJoint.position.set(0, -0.26, 0);
      shoulderJoint.add(elbowJoint);

      const forearmGeo = track(new THREE.CapsuleGeometry(0.076, 0.14, 8, 14));
      const forearm = new THREE.Mesh(forearmGeo, shellMat);
      forearm.position.set(0, -0.1, 0);
      elbowJoint.add(forearm);

      // Cute Hand Group (Palm + Thumb + Rounded Finger Tips)
      const handGroup = new THREE.Group();
      handGroup.position.set(0, -0.22, 0.02);

      const palmGeo = track(new THREE.SphereGeometry(0.108, 16, 16));
      palmGeo.scale(1.0, 1.05, 0.82);
      const palmMesh = new THREE.Mesh(palmGeo, accentMat);
      handGroup.add(palmMesh);

      const thumbGeo = track(new THREE.CapsuleGeometry(0.032, 0.055, 6, 10));
      const thumbMesh = new THREE.Mesh(thumbGeo, accentMat);
      thumbMesh.position.set(-side * 0.095, 0.02, 0.03);
      thumbMesh.rotation.z = side * 0.72;
      handGroup.add(thumbMesh);

      const fingerGeo = track(new THREE.SphereGeometry(0.034, 10, 10));
      [-0.045, 0, 0.045].forEach((fx, fIdx) => {
        const tip = new THREE.Mesh(fingerGeo, accentMat);
        tip.position.set(fx, -0.095 - (fIdx === 1 ? 0.015 : 0), 0.01);
        handGroup.add(tip);
      });

      elbowJoint.add(handGroup);
      return { shoulderJoint, elbowJoint, handGroup };
    };

    const leftArm = createArm(-1);
    const rightArm = createArm(1);
    bodyTiltGroup.add(leftArm.shoulderJoint, rightArm.shoulderJoint);

    // --- CUTE CHIBI HEAD + VISOR + EYES + SCULPTED 3D SMILING MOUTH ---
    const neckJoint = new THREE.Group();
    neckJoint.position.set(0, 0.24, 0);
    bodyTiltGroup.add(neckJoint);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.45, 0);
    neckJoint.add(headGroup);

    const headGeo = track(new THREE.SphereGeometry(0.58, 36, 30));
    headGeo.scale(1.14, 0.94, 0.96);
    const headMesh = new THREE.Mesh(headGeo, shellMat);
    headGroup.add(headMesh);

    // Cute Headphone / Ear Pods + LED Rings
    const earPodGeo = track(new THREE.CylinderGeometry(0.165, 0.165, 0.11, 24));
    const earRingGeo = track(new THREE.TorusGeometry(0.145, 0.02, 10, 28));
    [-1, 1].forEach((side) => {
      const pod = new THREE.Mesh(earPodGeo, accentMat);
      pod.rotation.z = Math.PI / 2;
      pod.position.set(side * 0.65, 0.02, 0);
      headGroup.add(pod);

      const ring = new THREE.Mesh(earRingGeo, glowMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(side * 0.705, 0.02, 0);
      headGroup.add(ring);
    });

    // Cute Top Antenna + Luminous Bud
    const antennaGroup = new THREE.Group();
    antennaGroup.position.set(0, 0.54, -0.02);
    const stemGeo = track(new THREE.CylinderGeometry(0.022, 0.032, 0.2, 12));
    const stemMesh = new THREE.Mesh(stemGeo, darkAccentMat);
    stemMesh.position.y = 0.09;
    const tipGeo = track(new THREE.SphereGeometry(0.082, 18, 18));
    const tipMesh = new THREE.Mesh(tipGeo, glowMat);
    tipMesh.position.y = 0.22;
    antennaGroup.add(stemMesh, tipMesh);
    headGroup.add(antennaGroup);

    // Dark Glass Visor Screen
    const visorGeo = track(new THREE.SphereGeometry(0.53, 32, 24));
    visorGeo.scale(0.95, 0.7, 0.4);
    const visorMesh = new THREE.Mesh(visorGeo, visorMat);
    visorMesh.position.set(0, -0.01, 0.37);
    headGroup.add(visorMesh);

    // Sparkling Expressive 3D Eyes + Catchlights
    const eyeGeo = track(new THREE.SphereGeometry(0.112, 22, 20));
    eyeGeo.scale(0.92, 1.12, 0.42);
    const eyeMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x0b1020,
        roughness: 0.08,
        clearcoat: 1.0,
      })
    );
    const eyeRimGeo = track(new THREE.TorusGeometry(0.108, 0.012, 8, 28));
    const eyeRimMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.58,
      })
    );
    const catchBigGeo = track(new THREE.SphereGeometry(0.035, 12, 12));
    const catchSmallGeo = track(new THREE.SphereGeometry(0.017, 10, 10));
    const catchMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));

    const buildEye = (x: number) => {
      const eg = new THREE.Group();
      eg.position.set(x, 0.055, 0.56);
      const ball = new THREE.Mesh(eyeGeo, eyeMat);
      const rim = new THREE.Mesh(eyeRimGeo, eyeRimMat);
      rim.position.z = 0.032;
      const c1 = new THREE.Mesh(catchBigGeo, catchMat);
      c1.position.set(-0.032, 0.042, 0.046);
      const c2 = new THREE.Mesh(catchSmallGeo, catchMat);
      c2.position.set(0.032, -0.035, 0.045);
      eg.add(ball, rim, c1, c2);
      return eg;
    };

    const eyeGroupLeft = buildEye(-0.205);
    const eyeGroupRight = buildEye(0.205);
    headGroup.add(eyeGroupLeft, eyeGroupRight);

    // Soft Rosy Cheek Blushes
    const cheekGeo = track(new THREE.SphereGeometry(0.085, 16, 16));
    cheekGeo.scale(1.3, 0.72, 0.25);
    const cheekMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xfb7185,
        transparent: true,
        opacity: 0.7,
      })
    );
    const leftCheek = new THREE.Mesh(cheekGeo, cheekMat);
    leftCheek.position.set(-0.33, -0.07, 0.54);
    const rightCheek = new THREE.Mesh(cheekGeo, cheekMat);
    rightCheek.position.set(0.33, -0.07, 0.54);
    headGroup.add(leftCheek, rightCheek);

    // Cute Sculpted 3D Mouth:
    // 1. Resting sweet closed smile arc (`smileArc`) — shown whenever AI is NOT speaking!
    // 2. Sculpted speaking lips + inner cavity + pink tongue (`openMouthGroup`) — shown ONLY when `state === 'speaking'`!
    const mouthAnchor = new THREE.Group();
    mouthAnchor.position.set(0, -0.145, 0.575);
    headGroup.add(mouthAnchor);

    const smileArcGeo = track(new THREE.TorusGeometry(0.088, 0.017, 10, 26, Math.PI * 0.78));
    const lipMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xfb7185,
        emissive: 0xf43f5e,
        emissiveIntensity: 0.28,
        roughness: 0.3,
        clearcoat: 0.4,
      })
    );
    const smileArcMesh = new THREE.Mesh(smileArcGeo, lipMat);
    // Rotate so arc forms a sweet upward U-smile
    smileArcMesh.rotation.z = Math.PI + Math.PI * 0.11;
    smileArcMesh.position.y = 0.035;
    mouthAnchor.add(smileArcMesh);

    const openMouthGroup = new THREE.Group();
    openMouthGroup.visible = false;
    mouthAnchor.add(openMouthGroup);

    const lipRingGeo = track(new THREE.TorusGeometry(0.082, 0.016, 10, 24));
    const lipRingMesh = new THREE.Mesh(lipRingGeo, lipMat);
    openMouthGroup.add(lipRingMesh);

    const cavityGeo = track(new THREE.SphereGeometry(0.078, 18, 16));
    cavityGeo.scale(1.02, 0.85, 0.2);
    const cavityMat = track(new THREE.MeshBasicMaterial({ color: 0x1e0b18 }));
    const cavityMesh = new THREE.Mesh(cavityGeo, cavityMat);
    cavityMesh.position.z = -0.008;
    openMouthGroup.add(cavityMesh);

    const tongueGeo = track(new THREE.SphereGeometry(0.052, 14, 14));
    tongueGeo.scale(1.05, 0.58, 0.25);
    const tongueMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xfda4af,
        roughness: 0.3,
        clearcoat: 0.4,
      })
    );
    const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
    tongueMesh.position.set(0, -0.032, 0.004);
    openMouthGroup.add(tongueMesh);

    // -----------------------------------------------------------------------
    // 3. Interactive Pointer Drag Orbit + Tap Trigger
    // -----------------------------------------------------------------------
    let isDragging = false;
    let pointerDownPos = { x: 0, y: 0 };
    let lastPointerPos = { x: 0, y: 0 };
    let totalDragDist = 0;

    const targetOrbit = { yaw: 0, pitch: 0 };
    const currentOrbit = { yaw: 0, pitch: 0 };
    const pointerLook = { x: 0, y: 0 };
    const currentLook = { x: 0, y: 0 };

    // Choreography Engine State
    let activeAction: ChoreographyAction = 'wave';
    let actionElapsed = 0;
    let actionDuration = 2.55;
    let nextChoreoAt = 3.4;
    let tapActionCycle = 0;

    let hopStartPos = { x: 0, z: 0 };
    let hopEndPos = { x: 0, z: 0 };
    let currentPos = { x: 0, z: 0 };
    let flipDir = 1;
    let spinDir = 1;

    const triggerAction = (kind: ChoreographyAction) => {
      activeAction = kind;
      actionElapsed = 0;
      if (kind === 'wave') {
        actionDuration = 2.35;
      } else if (kind === 'hop') {
        actionDuration = 0.82;
        hopStartPos = { ...currentPos };
        // Hop toward a playful nearby ground point, returning toward center if already far
        const nearCenter = Math.hypot(currentPos.x, currentPos.z) < 0.25;
        if (nearCenter && isStage) {
          hopEndPos = {
            x: (Math.random() > 0.5 ? 1 : -1) * (0.42 + Math.random() * 0.42),
            z: (Math.random() - 0.5) * 0.55,
          };
        } else {
          hopEndPos = { x: 0, z: 0 };
        }
      } else if (kind === 'spin') {
        actionDuration = 0.95;
        spinDir = Math.random() > 0.5 ? 1 : -1;
      } else if (kind === 'flip') {
        actionDuration = 1.05;
        flipDir = Math.random() > 0.5 ? 1 : -1;
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (!interactive) return;
      isDragging = true;
      totalDragDist = 0;
      pointerDownPos = { x: e.clientX, y: e.clientY };
      lastPointerPos = { x: e.clientX, y: e.clientY };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture edge cases
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!interactive) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
        pointerLook.x = Math.max(-1, Math.min(1, nx));
        pointerLook.y = Math.max(-1, Math.min(1, ny));
      }

      if (isDragging) {
        const dx = e.clientX - lastPointerPos.x;
        const dy = e.clientY - lastPointerPos.y;
        totalDragDist += Math.hypot(dx, dy);
        lastPointerPos = { x: e.clientX, y: e.clientY };
        targetOrbit.yaw = Math.max(-1.05, Math.min(1.05, targetOrbit.yaw + dx * 0.011));
        targetOrbit.pitch = Math.max(-0.26, Math.min(0.28, targetOrbit.pitch + dy * 0.007));
      }
    };

    const handlePointerUp = () => {
      if (!interactive) return;
      if (isDragging && totalDragDist < 10) {
        // Quick tap on Mindy cycles playful reactions!
        const tapSequence: ChoreographyAction[] = isStage
          ? ['wave', 'spin', 'flip', 'hop']
          : ['wave', 'spin', 'wave'];
        const chosen = tapSequence[tapActionCycle % tapSequence.length];
        tapActionCycle += 1;
        triggerAction(chosen);
        onAvatarTapRef.current?.();
      }
      isDragging = false;
    };

    const handlePointerLeave = () => {
      pointerLook.x = 0;
      pointerLook.y = 0;
      isDragging = false;
    };

    if (interactive) {
      canvas.addEventListener('pointerdown', handlePointerDown);
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      window.addEventListener('pointerup', handlePointerUp);
      canvas.addEventListener('pointerleave', handlePointerLeave);
    }

    // ResizeObserver for Responsive Full-Stage 3D Canvas
    let resizeObserver: ResizeObserver | null = null;
    if (responsive && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        const dims = getHostDims();
        camera.aspect = dims.w / dims.h;
        camera.updateProjectionMatrix();
        renderer.setSize(dims.w, dims.h, false);
      });
      resizeObserver.observe(host);
    }

    // Visibility & Offscreen Pausing
    let isVisibleInViewport = true;
    let isDocVisible = typeof document === 'undefined' ? true : !document.hidden;
    let rafId = 0;

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          isVisibleInViewport = entries[0]?.isIntersecting ?? true;
          if (isVisibleInViewport && isDocVisible && rafId === 0) {
            rafId = requestAnimationFrame(renderFrame);
          }
        },
        { threshold: 0.05 }
      );
      intersectionObserver.observe(host);
    }

    const handleVisibilityChange = () => {
      isDocVisible = !document.hidden;
      if (isDocVisible && isVisibleInViewport && rafId === 0) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Animation Buffers & Loop
    const freqBuffer = new Uint8Array(128);
    const clock = new THREE.Clock();
    let nextBlinkAt = 2.4 + Math.random() * 2.5;
    let blinkProgress = 0;
    let smoothedMouthEnergy = 0;
    let smoothedMidEnergy = 0;
    let prevState: Avatar3DState = agentStateRef.current;

    const renderFrame = () => {
      if (!isVisibleInViewport || !isDocVisible) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(renderFrame);

      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const state = agentStateRef.current;

      // Trigger cheerful wave whenever entering cheering or initial speaking greeting
      if (state !== prevState) {
        if (state === 'cheering') {
          triggerAction('wave');
        } else if (state === 'listening' && (activeAction === 'flip' || activeAction === 'hop')) {
          // Stay attentive & calm when user starts speaking
          activeAction = 'none';
        }
        prevState = state;
      }

      // 1. STRICT MOUTH ENERGY (ONLY reads `aiAnalyser` during `state === 'speaking'`!)
      const mouthSample = computeAvatarMouthEnergy(
        state,
        aiAnalyserRef.current,
        freqBuffer,
        elapsed
      );
      smoothedMouthEnergy += (mouthSample.rawEnergy - smoothedMouthEnergy) * Math.min(1, dt * 18);
      smoothedMidEnergy += (mouthSample.midBandEnergy - smoothedMidEnergy) * Math.min(1, dt * 16);

      // 2. Smooth Drag Orbit + Pointer Gaze Interpolation
      if (!isDragging) {
        targetOrbit.yaw *= Math.max(0, 1 - dt * 2.4);
        targetOrbit.pitch *= Math.max(0, 1 - dt * 2.4);
      }
      currentOrbit.yaw += (targetOrbit.yaw - currentOrbit.yaw) * Math.min(1, dt * 9);
      currentOrbit.pitch += (targetOrbit.pitch - currentOrbit.pitch) * Math.min(1, dt * 9);

      currentLook.x += (pointerLook.x - currentLook.x) * Math.min(1, dt * 6);
      currentLook.y += (pointerLook.y - currentLook.y) * Math.min(1, dt * 6);

      // Update camera 3D perspective orbit around Mindy
      if (isStage) {
        const camDist = baseCamPos.z;
        camera.position.x = Math.sin(currentOrbit.yaw) * camDist;
        camera.position.z = Math.cos(currentOrbit.yaw) * camDist;
        camera.position.y = baseCamPos.y + currentOrbit.pitch * 1.4;
        camera.lookAt(camLookAt);
      }

      // 3. Autonomous Stage Choreography Scheduling
      if (activeAction === 'none' && elapsed >= nextChoreoAt) {
        if (state === 'speaking') {
          const choices: ChoreographyAction[] = isStage
            ? ['hop', 'wave', 'spin', 'flip', 'hop']
            : ['wave', 'spin'];
          triggerAction(choices[Math.floor(Math.random() * choices.length)]);
          nextChoreoAt = elapsed + 4.4 + Math.random() * 2.4;
        } else if (state === 'idle' || state === 'cheering') {
          const choices: ChoreographyAction[] = isStage
            ? ['wave', 'hop', 'spin', 'flip']
            : ['wave', 'hop'];
          triggerAction(choices[Math.floor(Math.random() * choices.length)]);
          nextChoreoAt = elapsed + 4.8 + Math.random() * 3.0;
        } else {
          nextChoreoAt = elapsed + 2.5;
        }
      }

      // 4. Evaluate Active Choreography Motion
      let actionY = 0;
      let actionSpinY = 0;
      let actionFlipX = 0;
      let actionSquashY = 1;
      let waveAmount = 0;
      let legSwing = 0;

      if (activeAction !== 'none') {
        actionElapsed += dt;
        const p = Math.min(1, actionElapsed / actionDuration);

        if (activeAction === 'wave') {
          // Smooth raise + cheerful hand wave oscillation + finish cleanly
          const env = p < 0.18 ? p / 0.18 : p > 0.82 ? (1 - p) / 0.18 : 1;
          waveAmount = env;
          actionY = Math.sin(p * Math.PI * 2) * 0.06 * env;
        } else if (activeAction === 'hop') {
          if (p < 0.15) {
            // Anticipation crouch
            const crouch = p / 0.15;
            actionSquashY = 1 - crouch * 0.12;
          } else if (p < 0.85) {
            const airP = (p - 0.15) / 0.7;
            currentPos.x = hopStartPos.x + (hopEndPos.x - hopStartPos.x) * airP;
            currentPos.z = hopStartPos.z + (hopEndPos.z - hopStartPos.z) * airP;
            actionY = Math.sin(airP * Math.PI) * 0.72;
            legSwing = Math.sin(airP * Math.PI) * 0.45;
            actionSquashY = 1 + Math.sin(airP * Math.PI) * 0.08;
          } else {
            // Landing squash bounce
            currentPos.x = hopEndPos.x;
            currentPos.z = hopEndPos.z;
            const landP = (p - 0.85) / 0.15;
            actionSquashY = 1 - Math.sin(landP * Math.PI) * 0.13;
          }
        } else if (activeAction === 'spin') {
          const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
          actionSpinY = ease * Math.PI * 2 * spinDir;
          actionY = Math.sin(p * Math.PI) * 0.42;
        } else if (activeAction === 'flip') {
          if (p < 0.16) {
            const crouch = p / 0.16;
            actionSquashY = 1 - crouch * 0.16;
          } else if (p < 0.86) {
            const airP = (p - 0.16) / 0.7;
            const easeAir = airP < 0.5 ? 2 * airP * airP : 1 - Math.pow(-2 * airP + 2, 2) / 2;
            actionY = Math.sin(airP * Math.PI) * 1.02;
            actionFlipX = easeAir * Math.PI * 2 * flipDir;
            legSwing = Math.sin(airP * Math.PI) * 0.55;
          } else {
            const landP = (p - 0.86) / 0.14;
            actionSquashY = 1 - Math.sin(landP * Math.PI) * 0.15;
          }
        }

        if (p >= 1) {
          activeAction = 'none';
        }
      }

      // 5. Apply Body Transform, Squash & Stretch, Facing & Hover
      const idleBob =
        state === 'listening'
          ? Math.sin(elapsed * 2.4) * 0.025
          : state === 'speaking'
            ? Math.sin(elapsed * 3.8) * 0.045
            : Math.sin(elapsed * 2.2) * 0.032;

      characterRoot.position.set(currentPos.x, idleBob + actionY, currentPos.z);
      const invXZ = 1 / Math.sqrt(Math.max(0.75, actionSquashY));
      characterRoot.scale.set(invXZ, actionSquashY, invXZ);

      // Rotate character toward drag/gaze gently + spin + flip
      const dragPreviewYaw = isStage ? 0 : currentOrbit.yaw;
      characterRoot.rotation.y = dragPreviewYaw + currentLook.x * 0.24 + actionSpinY;
      bodyTiltGroup.rotation.x = actionFlipX;

      // Ground contact shadow stays anchored directly under Mindy on the floor!
      shadowDisc.position.set(currentPos.x, GROUND_Y + 0.005, currentPos.z);
      const heightRatio = Math.max(0, Math.min(1, (idleBob + actionY) / 1.1));
      const shadowScale = 1 - heightRatio * 0.42;
      shadowDisc.scale.set(shadowScale, shadowScale, 1);
      shadowDiscMat.opacity = (isStage ? 0.8 : 0.42) * (1 - heightRatio * 0.48);

      // 6. Head Tilt, Gaze & Attentive Nodding (Listening vs Speaking)
      const listenTiltZ = state === 'listening' ? 0.11 : 0;
      const listenLeanX = state === 'listening' ? 0.07 + Math.sin(elapsed * 3.1) * 0.03 : 0;
      const thinkYaw = state === 'thinking' ? Math.sin(elapsed * 1.8) * 0.2 : 0;
      const speakBobX = state === 'speaking' ? Math.sin(elapsed * 5.2) * 0.045 : 0;

      headGroup.rotation.y = currentLook.x * 0.22 + thinkYaw;
      headGroup.rotation.x = -currentLook.y * 0.16 + listenLeanX + speakBobX;
      headGroup.rotation.z = listenTiltZ + Math.sin(elapsed * 1.9) * 0.03;

      // Springy Antenna Lag
      antennaGroup.rotation.z = -headGroup.rotation.z * 0.8 + Math.sin(elapsed * 4.5) * 0.06;
      antennaGroup.rotation.x = Math.cos(elapsed * 3.8) * 0.05;

      // 7. Articulated Arms & Hello Wave Animation
      // Right Arm: waves enthusiastically during `waveAction`, gestures warmly while speaking, relaxes otherwise
      if (waveAmount > 0.02) {
        rightArm.shoulderJoint.rotation.z = 2.15 * waveAmount + 0.22 * (1 - waveAmount);
        rightArm.shoulderJoint.rotation.x = -0.35 * waveAmount;
        rightArm.elbowJoint.rotation.z = 0.55 * waveAmount + Math.sin(elapsed * 12.5) * 0.38 * waveAmount;
        rightArm.handGroup.rotation.z = Math.sin(elapsed * 13.0) * 0.28 * waveAmount;
      } else if (state === 'speaking') {
        const gestureAmp = 0.28 + smoothedMouthEnergy * 0.45;
        rightArm.shoulderJoint.rotation.z = 0.34 + Math.sin(elapsed * 4.4) * gestureAmp;
        rightArm.shoulderJoint.rotation.x = -0.42 + Math.cos(elapsed * 3.7) * 0.24;
        rightArm.elbowJoint.rotation.z = 0.42 + Math.sin(elapsed * 5.1) * 0.22;
        rightArm.handGroup.rotation.z = Math.sin(elapsed * 5.8) * 0.14;
      } else {
        rightArm.shoulderJoint.rotation.z = 0.22 + Math.sin(elapsed * 2.1) * 0.05;
        rightArm.shoulderJoint.rotation.x = state === 'listening' ? -0.15 : 0;
        rightArm.elbowJoint.rotation.z = 0.15;
        rightArm.handGroup.rotation.z = 0;
      }

      // Left Arm: spreads gracefully on jumps/flips, gestures gently when speaking
      if (activeAction === 'flip' || activeAction === 'hop' || activeAction === 'spin') {
        leftArm.shoulderJoint.rotation.z = -1.25;
        leftArm.shoulderJoint.rotation.x = -0.25;
        leftArm.elbowJoint.rotation.z = -0.3;
      } else if (state === 'speaking') {
        const gestureAmp = 0.22 + smoothedMidEnergy * 0.38;
        leftArm.shoulderJoint.rotation.z = -0.32 - Math.cos(elapsed * 3.9) * gestureAmp;
        leftArm.shoulderJoint.rotation.x = -0.36 + Math.sin(elapsed * 3.4) * 0.22;
        leftArm.elbowJoint.rotation.z = -0.38 - Math.cos(elapsed * 4.6) * 0.2;
      } else {
        leftArm.shoulderJoint.rotation.z = -0.22 - Math.sin(elapsed * 2.1) * 0.05;
        leftArm.shoulderJoint.rotation.x = state === 'listening' ? -0.15 : 0;
        leftArm.elbowJoint.rotation.z = -0.15;
      }

      // 8. Articulated Legs (Playful kick/tuck during hops/flips, grounded otherwise)
      leftHipJoint.rotation.x = legSwing + Math.sin(elapsed * 2.2) * (state === 'speaking' ? 0.05 : 0);
      rightHipJoint.rotation.x = -legSwing * 0.65 - Math.sin(elapsed * 2.2) * (state === 'speaking' ? 0.05 : 0);

      // 9. Natural Poisson Blinking & Happy Wave Squint
      if (elapsed >= nextBlinkAt) {
        blinkProgress += dt * 12;
        if (blinkProgress >= Math.PI) {
          blinkProgress = 0;
          nextBlinkAt = elapsed + 2.3 + Math.random() * 3.2;
        }
      }
      const waveSquint = waveAmount > 0.35 ? 0.78 : 1;
      const blinkScaleY =
        state === 'sleeping'
          ? 0.14
          : Math.max(0.08, (1 - Math.sin(blinkProgress) * 0.92) * waveSquint);

      eyeGroupLeft.scale.set(1, blinkScaleY, 1);
      eyeGroupRight.scale.set(1, blinkScaleY, 1);

      // 10. Sculpted Mouth: Sweet Closed Smile when NOT speaking; Lip-Sync ONLY when `state === 'speaking'`!
      const isSpeakingNow = state === 'speaking' && smoothedMouthEnergy > 0.02;
      smileArcMesh.visible = !isSpeakingNow;
      openMouthGroup.visible = isSpeakingNow;
      if (isSpeakingNow) {
        const openY = Math.max(0.24, Math.min(1.45, 0.24 + smoothedMouthEnergy * 1.15));
        const openX = Math.max(0.75, Math.min(1.3, 0.9 + smoothedMidEnergy * 0.35));
        openMouthGroup.scale.set(openX, openY, 1);
      }

      // 11. State-Reactive Glow Colors (Ear Rings, Chest Core, Floor Rings & Bounce Light)
      const glowTargetColor =
        state === 'speaking'
          ? 0x818cf8
          : state === 'listening'
            ? 0x34d399
            : state === 'thinking'
              ? 0xfbbf24
              : 0x38bdf8;
      glowMat.emissive.setHex(glowTargetColor);
      floorBounceLight.color.setHex(glowTargetColor);
      floorBounceLight.position.x = currentPos.x;
      floorBounceLight.position.z = currentPos.z + 0.5;
      floorBounceLight.intensity = state === 'speaking' ? 1.85 + smoothedMouthEnergy * 0.8 : 1.35;

      // Subtle Stage Ring Pulse & Floating Sparkles Drift
      stageRings.forEach((ring, idx) => {
        const pulse = 1 + Math.sin(elapsed * 1.8 - idx * 0.7) * 0.025;
        ring.scale.set(pulse, pulse, 1);
      });

      if (sparklesPoints && sparklesGeo) {
        sparklesPoints.rotation.y = elapsed * 0.045;
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (interactive) {
        canvas.removeEventListener('pointerdown', handlePointerDown);
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        canvas.removeEventListener('pointerleave', handlePointerLeave);
      }
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();

      disposables.forEach((item) => {
        try {
          item.dispose();
        } catch {
          // Ignore disposal errors
        }
      });
      renderer.dispose();
    };
  }, [crewId, size, responsive, sceneMode, interactive, webglFailed]);

  if (webglFailed) {
    const fallbackSize =
      size >= 160 ? 'hero' : size >= 100 ? 'xl' : size >= 70 ? 'lg' : size >= 48 ? 'md' : 'sm';
    return (
      <div
        className={`inline-flex items-center justify-center ${responsive ? 'w-full h-full' : ''} ${className}`}
        style={responsive ? undefined : { width: size, height: size }}
        data-testid="crew-avatar-3d-fallback"
      >
        <CrewMascot
          id={crewId}
          size={fallbackSize}
          state={mapStateToSvgFallback(agentState)}
          disableFlightAnchor
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex items-center justify-center select-none ${
        interactive ? 'touch-none cursor-grab active:cursor-grabbing' : 'touch-none'
      } ${responsive ? 'w-full h-full' : ''} ${className}`}
      style={responsive ? undefined : { width: size, height: size }}
      data-testid="crew-avatar-3d"
      data-crew-id={crewId}
      data-scene-mode={sceneMode}
    />
  );
};

export default CrewAvatar3D;
