import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CrewMascot, MascotVisualState } from '@/features/onboarding/components/MindFlowCrewMascots';
import { CREW_PERSONAS, CrewAvatarId } from '../config/crewPersonas';

export type Avatar3DState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'cheering' | 'sleeping';

export interface CrewAvatar3DProps {
  crewId?: CrewAvatarId;
  agentState?: Avatar3DState;
  size?: number;
  userAnalyser?: AnalyserNode | null;
  aiAnalyser?: AnalyserNode | null;
  audioVolumeRef?: React.MutableRefObject<number>;
  interactive?: boolean;
  className?: string;
}

interface Letter3DLayout {
  eyeLeft: [number, number];
  eyeRight: [number, number];
  mouthCenter: [number, number];
  mouthRx: number;
  mouthRy: number;
}

const LETTER_3D_LAYOUT: Record<CrewAvatarId, Letter3DLayout> = {
  milo: { eyeLeft: [-0.26, 0.34], eyeRight: [0.24, 0.34], mouthCenter: [-0.02, -0.14], mouthRx: 0.27, mouthRy: 0.31 },
  pyqo: { eyeLeft: [-0.24, 0.42], eyeRight: [0.22, 0.42], mouthCenter: [-0.01, -0.02], mouthRx: 0.25, mouthRy: 0.27 },
  velo: { eyeLeft: [-0.24, 0.36], eyeRight: [0.24, 0.36], mouthCenter: [0.0, -0.12], mouthRx: 0.26, mouthRy: 0.3 },
  doci: { eyeLeft: [-0.18, 0.4], eyeRight: [0.28, 0.4], mouthCenter: [0.05, -0.04], mouthRx: 0.25, mouthRy: 0.28 },
  gkia: { eyeLeft: [-0.28, 0.4], eyeRight: [0.18, 0.4], mouthCenter: [-0.05, -0.04], mouthRx: 0.25, mouthRy: 0.28 },
  lexi: { eyeLeft: [-0.26, 0.18], eyeRight: [0.2, 0.18], mouthCenter: [-0.03, -0.28], mouthRx: 0.24, mouthRy: 0.27 },
  mocky: { eyeLeft: [-0.2, 0.18], eyeRight: [0.26, 0.18], mouthCenter: [0.03, -0.28], mouthRx: 0.24, mouthRy: 0.27 },
};

/**
 * Generates an organic puffy 2D THREE.Shape silhouette matching MindFlow's
 * onboarding lowercase letter mascots (`a, g, o, p, q, d, b`) with 0 KB external GLB downloads.
 */
function buildPuffyLetterShape(letter: 'a' | 'g' | 'o' | 'p' | 'q' | 'd' | 'b'): THREE.Shape {
  const s = new THREE.Shape();

  // Helper: convert 0..100 SVG coordinate space -> centered -1.25..1.25 world space (Y flipped up)
  const pt = (x: number, y: number): [number, number] => [((x - 50) / 40), ((50 - y) / 40)];

  const moveTo = (x: number, y: number) => {
    const [wx, wy] = pt(x, y);
    s.moveTo(wx, wy);
  };
  const lineTo = (x: number, y: number) => {
    const [wx, wy] = pt(x, y);
    s.lineTo(wx, wy);
  };
  const bezier = (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => {
    const [wx1, wy1] = pt(x1, y1);
    const [wx2, wy2] = pt(x2, y2);
    const [wx, wy] = pt(x, y);
    s.bezierCurveTo(wx1, wy1, wx2, wy2, wx, wy);
  };

  switch (letter) {
    case 'a':
      moveTo(48, 14);
      bezier(24, 14, 12, 30, 12, 52);
      bezier(12, 75, 26, 88, 47, 88);
      bezier(58, 88, 66, 83, 70, 77);
      bezier(71, 84, 75, 88, 81, 88);
      bezier(87, 88, 90, 83, 90, 74);
      lineTo(90, 36);
      bezier(90, 20, 74, 14, 48, 14);
      break;
    case 'g':
      moveTo(47, 12);
      bezier(25, 12, 13, 25, 13, 44);
      bezier(13, 62, 25, 74, 44, 74);
      bezier(53, 74, 60, 71, 64, 66);
      lineTo(64, 75);
      bezier(64, 83, 57, 87, 47, 87);
      bezier(39, 87, 33, 85, 28, 82);
      bezier(23, 79, 17, 82, 17, 87);
      bezier(17, 93, 29, 98, 48, 98);
      bezier(72, 98, 87, 86, 87, 67);
      lineTo(87, 24);
      bezier(87, 16, 82, 12, 75, 12);
      bezier(69, 12, 65, 15, 64, 20);
      bezier(59, 15, 54, 12, 47, 12);
      break;
    case 'o':
      moveTo(50, 13);
      bezier(25, 13, 12, 29, 12, 51);
      bezier(12, 74, 25, 89, 50, 89);
      bezier(75, 89, 88, 74, 88, 51);
      bezier(88, 29, 75, 13, 50, 13);
      break;
    case 'p':
      moveTo(25, 13);
      bezier(18, 13, 13, 18, 13, 26);
      lineTo(13, 84);
      bezier(13, 92, 18, 96, 26, 96);
      bezier(34, 96, 39, 92, 39, 84);
      lineTo(39, 77);
      bezier(45, 81, 52, 83, 60, 82);
      bezier(77, 79, 88, 65, 88, 47);
      bezier(88, 27, 75, 13, 54, 13);
      bezier(46, 13, 41, 16, 37, 20);
      bezier(35, 15, 31, 13, 25, 13);
      break;
    case 'q':
      moveTo(46, 13);
      bezier(25, 13, 12, 27, 12, 47);
      bezier(12, 65, 23, 79, 40, 82);
      bezier(48, 83, 55, 81, 61, 77);
      lineTo(61, 84);
      bezier(61, 92, 66, 96, 74, 96);
      bezier(82, 96, 87, 92, 87, 84);
      lineTo(87, 26);
      bezier(87, 18, 82, 13, 75, 13);
      bezier(69, 13, 65, 15, 63, 20);
      bezier(59, 16, 54, 13, 46, 13);
      break;
    case 'd':
      moveTo(75, 8);
      bezier(67, 8, 62, 13, 62, 21);
      lineTo(62, 27);
      bezier(56, 23, 49, 21, 41, 22);
      bezier(24, 25, 12, 39, 12, 57);
      bezier(12, 76, 26, 90, 46, 90);
      bezier(55, 90, 61, 87, 65, 82);
      bezier(67, 87, 71, 90, 77, 90);
      bezier(84, 90, 88, 85, 88, 77);
      lineTo(88, 21);
      bezier(88, 13, 83, 8, 75, 8);
      break;
    case 'b':
      moveTo(25, 8);
      bezier(17, 8, 12, 13, 12, 21);
      lineTo(12, 77);
      bezier(12, 85, 16, 90, 23, 90);
      bezier(29, 90, 33, 87, 35, 82);
      bezier(39, 87, 45, 90, 54, 90);
      bezier(74, 90, 88, 76, 88, 57);
      bezier(88, 39, 76, 25, 59, 22);
      bezier(51, 21, 44, 23, 38, 27);
      lineTo(38, 21);
      bezier(38, 13, 33, 8, 25, 8);
      break;
  }

  return s;
}

function mapStateToSvgFallback(state: Avatar3DState): MascotVisualState {
  if (state === 'sleeping') return 'sleeping';
  if (state === 'cheering' || state === 'speaking') return 'cheering';
  if (state === 'thinking' || state === 'listening') return 'curious';
  return 'awake';
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * SOTA #1: Procedural Three.js Claymorphic 3D Avatar Engine ("Ada & The MindFlow Crew").
 *
 * - Extrudes MindFlow's exact onboarding lowercase letter silhouettes (`a, g, o, p, q, d, b`)
 *   into tactile claymorphic 3D meshes (`0 KB` external `.glb` downloads, `0ms` offline ready).
 * - Real-time audio-formant counter-hole mouth viseme dilation, tongue bounce, natural blinking,
 *   pointer 3D gaze-tracking, and thermal/battery-safe visibility & offscreen pausing.
 * - Falls back automatically to crisp SVG `<CrewMascot />` when WebGL is unavailable/lost or
 *   when `prefers-reduced-motion` is enabled.
 */
export const CrewAvatar3D: React.FC<CrewAvatar3DProps> = ({
  crewId = 'milo',
  agentState = 'idle',
  size = 220,
  userAnalyser = null,
  aiAnalyser = null,
  audioVolumeRef,
  interactive = true,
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
  const volumeRef = useRef<React.MutableRefObject<number> | undefined>(audioVolumeRef);
  volumeRef.current = audioVolumeRef;

  useEffect(() => {
    if (webglFailed) return;
    const host = containerRef.current;
    if (!host || typeof window === 'undefined') return;

    const persona = CREW_PERSONAS[crewId] || CREW_PERSONAS.milo;
    const layout = LETTER_3D_LAYOUT[crewId] || LETTER_3D_LAYOUT.milo;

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

    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(size, size);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    const canvas = renderer.domElement;
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    canvas.style.display = 'block';
    canvas.setAttribute('aria-hidden', 'true');
    host.innerHTML = '';
    host.appendChild(canvas);

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglFailed(true);
    };
    canvas.addEventListener('webglcontextlost', handleContextLost, false);

    // Scene & Studio Camera
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
    camera.position.set(0, 0.1, 4.45);

    // Warm/Cool 3-Point Claymorphism Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xc7d2fe, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    keyLight.position.set(2.8, 3.6, 4.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(new THREE.Color(persona.cheekHex), 1.25);
    rimLight.position.set(-3.2, 1.5, -2.5);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0xe0e7ff, 0.9, 12);
    fillLight.position.set(-2.0, -1.5, 3.0);
    scene.add(fillLight);

    // Root Animated Character Group
    const avatarGroup = new THREE.Group();
    scene.add(avatarGroup);

    // Extruded Puffy 3D Letter Body
    const shape = buildPuffyLetterShape(persona.letter);
    const bodyGeometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelSegments: 8,
      steps: 1,
      bevelSize: 0.16,
      bevelThickness: 0.18,
      curveSegments: 28,
    });
    bodyGeometry.center();

    const bodyMaterial = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(persona.accentHex),
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.46,
      clearcoatRoughness: 0.24,
      sheen: 0.35,
      sheenColor: new THREE.Color(persona.cheekHex),
    });
    const bodyMesh = new THREE.Mesh(bodyGeometry, bodyMaterial);
    avatarGroup.add(bodyMesh);

    const frontZ = 0.39;

    // 3D Eyes with White Specular Catchlights
    const eyeGroupLeft = new THREE.Group();
    const eyeGroupRight = new THREE.Group();
    eyeGroupLeft.position.set(layout.eyeLeft[0], layout.eyeLeft[1], frontZ);
    eyeGroupRight.position.set(layout.eyeRight[0], layout.eyeRight[1], frontZ);

    const eyeGeo = new THREE.SphereGeometry(0.105, 20, 20);
    eyeGeo.scale(0.86, 1.12, 0.55);
    const eyeMat = new THREE.MeshPhysicalMaterial({
      color: 0x15162b,
      roughness: 0.12,
      clearcoat: 1.0,
    });

    const catchlightGeo = new THREE.SphereGeometry(0.032, 12, 12);
    const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const leftEyeMesh = new THREE.Mesh(eyeGeo, eyeMat);
    const leftCatch = new THREE.Mesh(catchlightGeo, catchlightMat);
    leftCatch.position.set(-0.03, 0.04, 0.055);
    eyeGroupLeft.add(leftEyeMesh, leftCatch);

    const rightEyeMesh = new THREE.Mesh(eyeGeo, eyeMat);
    const rightCatch = new THREE.Mesh(catchlightGeo, catchlightMat);
    rightCatch.position.set(-0.03, 0.04, 0.055);
    eyeGroupRight.add(rightEyeMesh, rightCatch);

    avatarGroup.add(eyeGroupLeft, eyeGroupRight);

    // Rosy Cheek Blushes
    const cheekGeo = new THREE.SphereGeometry(0.11, 16, 16);
    cheekGeo.scale(1.25, 0.72, 0.3);
    const cheekMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(persona.cheekHex),
      roughness: 0.6,
      transparent: true,
      opacity: 0.88,
    });
    const leftCheek = new THREE.Mesh(cheekGeo, cheekMat);
    leftCheek.position.set(layout.mouthCenter[0] - layout.mouthRx - 0.16, layout.mouthCenter[1] + 0.08, frontZ - 0.02);
    const rightCheek = new THREE.Mesh(cheekGeo, cheekMat);
    rightCheek.position.set(layout.mouthCenter[0] + layout.mouthRx + 0.16, layout.mouthCenter[1] + 0.08, frontZ - 0.02);
    avatarGroup.add(leftCheek, rightCheek);

    // Signature Counter-Hole Mouth + Bouncy Pink Tongue
    const mouthGroup = new THREE.Group();
    mouthGroup.position.set(layout.mouthCenter[0], layout.mouthCenter[1], frontZ - 0.01);

    const mouthGeo = new THREE.SphereGeometry(1, 24, 24);
    mouthGeo.scale(layout.mouthRx, layout.mouthRy, 0.18);
    const mouthMat = new THREE.MeshStandardMaterial({
      color: 0x15162b,
      roughness: 0.4,
    });
    const mouthMesh = new THREE.Mesh(mouthGeo, mouthMat);
    mouthGroup.add(mouthMesh);

    const tongueGeo = new THREE.SphereGeometry(1, 20, 20);
    tongueGeo.scale(layout.mouthRx * 0.68, layout.mouthRy * 0.48, 0.15);
    const tongueMat = new THREE.MeshPhysicalMaterial({
      color: 0xff7096,
      roughness: 0.35,
      clearcoat: 0.5,
    });
    const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
    tongueMesh.position.set(0, -layout.mouthRy * 0.44, 0.08);
    mouthGroup.add(tongueMesh);

    avatarGroup.add(mouthGroup);

    // Subtle Reactive Halo Ring behind the Avatar
    const haloGeo = new THREE.TorusGeometry(1.38, 0.028, 12, 64);
    const haloMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(persona.accentHex),
      transparent: true,
      opacity: 0.22,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.z = -0.45;
    scene.add(haloMesh);

    // Soft Ground Contact Shadow Disc
    const shadowGeo = new THREE.CircleGeometry(0.95, 32);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.14,
    });
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.set(0, -1.32, -0.1);
    scene.add(shadowDisc);

    // Pre-allocated Frequency Buffer (Zero GC Churn inside rAF!)
    let freqBuffer = new Uint8Array(128);

    // Interactive Gaze Target
    const targetLook = { x: 0, y: 0 };
    const currentLook = { x: 0, y: 0 };

    const handlePointerMove = (e: PointerEvent) => {
      if (!interactive) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      targetLook.x = Math.max(-1, Math.min(1, nx));
      targetLook.y = Math.max(-1, Math.min(1, ny));
    };

    const handlePointerLeave = () => {
      targetLook.x = 0;
      targetLook.y = 0;
    };

    if (interactive) {
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      canvas.addEventListener('pointerleave', handlePointerLeave);
    }

    // Visibility & Offscreen IntersectionObserver Pausing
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

    // Animation State
    const clock = new THREE.Clock();
    let nextBlinkAt = 2.6 + Math.random() * 2.8;
    let blinkProgress = 0;
    let smoothedEnergy = 0;
    let smoothedMidBand = 0;

    const renderFrame = () => {
      if (!isVisibleInViewport || !isDocVisible) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(renderFrame);

      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const state = agentStateRef.current;

      // Sample real audio formants from AnalyserNode or volume ref (zero allocations)
      const activeAnalyser =
        state === 'speaking'
          ? aiAnalyserRef.current
          : state === 'listening'
            ? userAnalyserRef.current
            : null;

      let rawEnergy = 0;
      let midBandEnergy = 0;

      if (activeAnalyser) {
        const binCount = activeAnalyser.frequencyBinCount;
        if (freqBuffer.length < binCount) {
          freqBuffer = new Uint8Array(binCount);
        }
        activeAnalyser.getByteFrequencyData(freqBuffer.subarray(0, binCount));
        let lowSum = 0;
        let midSum = 0;
        const lowEnd = Math.max(1, Math.floor(binCount * 0.18));
        const midEnd = Math.max(lowEnd + 1, Math.floor(binCount * 0.55));
        for (let i = 0; i < lowEnd; i++) lowSum += freqBuffer[i];
        for (let i = lowEnd; i < midEnd; i++) midSum += freqBuffer[i];
        rawEnergy = lowSum / (lowEnd * 255);
        midBandEnergy = midSum / ((midEnd - lowEnd) * 255);
      } else if (volumeRef.current && volumeRef.current.current > 0.005) {
        rawEnergy = Math.min(1, volumeRef.current.current * 4.5);
        midBandEnergy = rawEnergy * (0.7 + 0.3 * Math.sin(elapsed * 16));
      } else if (state === 'speaking') {
        // Gentle fallback speech cadence when speaking without analyser hardware
        rawEnergy = 0.25 + 0.22 * Math.abs(Math.sin(elapsed * 9.5));
        midBandEnergy = 0.2 + 0.18 * Math.abs(Math.cos(elapsed * 13.0));
      }

      smoothedEnergy += (rawEnergy - smoothedEnergy) * Math.min(1, dt * 16);
      smoothedMidBand += (midBandEnergy - smoothedMidBand) * Math.min(1, dt * 14);

      // Smooth pointer gaze interpolation
      currentLook.x += (targetLook.x - currentLook.x) * Math.min(1, dt * 6);
      currentLook.y += (targetLook.y - currentLook.y) * Math.min(1, dt * 6);

      // Idle Breathing & State Choreography
      const bobAmp = state === 'cheering' ? 0.14 : state === 'speaking' ? 0.065 : 0.045;
      const bobSpeed = state === 'cheering' ? 5.2 : state === 'speaking' ? 3.4 : 2.1;
      avatarGroup.position.y = Math.sin(elapsed * bobSpeed) * bobAmp;

      // Subtle Squash & Stretch with Audio Energy
      const squash = 1 + smoothedEnergy * 0.065;
      const stretch = 1 - smoothedEnergy * 0.032;
      avatarGroup.scale.set(stretch, squash, 1 + smoothedEnergy * 0.03);

      // 3D Head Tilt & Gaze Orientation
      const stateTiltX =
        state === 'listening' ? 0.12 : state === 'thinking' ? -0.18 : state === 'sleeping' ? 0.25 : 0;
      const stateTiltY =
        state === 'thinking'
          ? Math.sin(elapsed * 1.4) * 0.22
          : state === 'speaking'
            ? Math.sin(elapsed * 2.8) * 0.12
            : 0;

      avatarGroup.rotation.y = currentLook.x * 0.34 + stateTiltY;
      avatarGroup.rotation.x = -currentLook.y * 0.22 + stateTiltX;
      avatarGroup.rotation.z =
        Math.sin(elapsed * 1.6) * 0.045 + (state === 'listening' ? -0.08 : 0);

      // Natural Poisson Blinking
      if (elapsed >= nextBlinkAt) {
        blinkProgress += dt * 11;
        if (blinkProgress >= Math.PI) {
          blinkProgress = 0;
          nextBlinkAt = elapsed + 2.4 + Math.random() * 3.4;
        }
      }
      const blinkScaleY =
        state === 'sleeping'
          ? 0.12
          : Math.max(0.08, 1 - Math.sin(blinkProgress) * 0.92);

      eyeGroupLeft.scale.set(1, blinkScaleY, 1);
      eyeGroupRight.scale.set(1, blinkScaleY, 1);

      // Counter-Hole Mouth Viseme Lip-Sync
      const baseMouthY = state === 'sleeping' ? 0.42 : state === 'thinking' ? 0.65 : 0.85;
      const mouthOpenY = baseMouthY + smoothedEnergy * 0.68;
      const mouthOpenX =
        (state === 'sleeping' ? 0.65 : 0.92) + smoothedMidBand * 0.34 - smoothedEnergy * 0.12;

      mouthGroup.scale.set(
        Math.max(0.45, Math.min(1.45, mouthOpenX)),
        Math.max(0.32, Math.min(1.62, mouthOpenY)),
        1
      );
      tongueMesh.position.y = -layout.mouthRy * 0.44 + smoothedEnergy * 0.06;

      // Reactive Halo & Ground Shadow Sync
      const haloScale = 1 + smoothedEnergy * 0.18 + Math.sin(elapsed * 2.2) * 0.025;
      haloMesh.scale.set(haloScale, haloScale, 1);
      haloMesh.rotation.z = elapsed * (state === 'speaking' ? 0.7 : 0.18);
      haloMat.opacity =
        state === 'speaking'
          ? 0.32 + smoothedEnergy * 0.45
          : state === 'listening'
            ? 0.24 + smoothedEnergy * 0.35
            : 0.14;

      const shadowScale = 1 - avatarGroup.position.y * 0.6;
      shadowDisc.scale.set(shadowScale, shadowScale, 1);

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (interactive) {
        window.removeEventListener('pointermove', handlePointerMove);
        canvas.removeEventListener('pointerleave', handlePointerLeave);
      }
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      intersectionObserver?.disconnect();

      bodyGeometry.dispose();
      bodyMaterial.dispose();
      eyeGeo.dispose();
      eyeMat.dispose();
      catchlightGeo.dispose();
      catchlightMat.dispose();
      cheekGeo.dispose();
      cheekMat.dispose();
      mouthGeo.dispose();
      mouthMat.dispose();
      tongueGeo.dispose();
      tongueMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      renderer.dispose();
    };
  }, [crewId, size, interactive, webglFailed]);

  if (webglFailed) {
    const fallbackSize =
      size >= 160 ? 'hero' : size >= 100 ? 'xl' : size >= 70 ? 'lg' : size >= 48 ? 'md' : 'sm';
    return (
      <div
        className={`inline-flex items-center justify-center ${className}`}
        style={{ width: size, height: size }}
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
      className={`relative inline-flex items-center justify-center select-none touch-none ${className}`}
      style={{ width: size, height: size }}
      data-testid="crew-avatar-3d"
      data-crew-id={crewId}
    />
  );
};

export default CrewAvatar3D;
