import * as THREE from 'three';
import {
  classifyAudioToVisemes,
  createZeroMorphWeights,
  sampleTimelineMorphs,
  smoothMorphWeights,
  textToHindiEnglishVisemes,
  type MindyMorphWeights,
  type OculusVisemeName,
} from './hindiVisemeEngine';
import {
  EMOTE_META,
  evaluateEmote,
  type ArmPose,
  type HandFingerPose,
  type MindyEmoteId,
} from './mindyEmotes';

export type { MindyEmoteId, OculusVisemeName, MindyMorphWeights };
export { EMOTE_META };
export type MindyState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'cheering' | 'sleeping' | 'curious';

export interface MindySceneOptions {
  sceneMode?: 'compact' | 'stage';
  interactive?: boolean;
  onAvatarTap?: () => void;
  onContextLost?: () => void;
  getAiAnalyser?: () => AnalyserNode | null | undefined;
  getSubtitleText?: () => string;
}

export interface MindyTelemetry {
  activeViseme: OculusVisemeName | 'sil';
  activeChar: string;
  activeEmote: MindyEmoteId;
  morphs: MindyMorphWeights;
}

export interface MindyController {
  setState: (state: MindyState) => void;
  setSpeechText: (text: string) => void;
  setPinnedViseme: (viseme: OculusVisemeName | null) => void;
  playEmote: (emote: Exclude<MindyEmoteId, 'none'>) => void;
  setEmoteProgress: (emote: Exclude<MindyEmoteId, 'none'>, progress: number) => void;
  replayEntrance: () => void;
  triggerAction: (action: 'wave' | 'hop' | 'spin') => void;
  setCameraPreset: (preset: 'stage' | 'closeup' | 'side' | 'back' | 'run_shot') => void;
  setSimulatedTime: (sec: number) => void;
  onTelemetry: (cb: (t: MindyTelemetry) => void) => void;
  renderNow: () => void;
  dispose: () => void;
}

const GROUND_Y = -1.12;

// ---------------------------------------------------------------------------
// Procedural Canvas Texture Helpers (0 KB external assets!)
// ---------------------------------------------------------------------------

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function createSoftCircleTexture(
  inner: string,
  mid: string,
  midStop = 0.55
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, inner);
  g.addColorStop(midStop, mid);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Rich luminous pastel studio backdrop (soft lavender-sky-blush, joyful & vibrant!) */
function createPastelBackdropTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const g = ctx.createLinearGradient(0, 0, 512, 512);
  g.addColorStop(0, '#c8a8fa');
  g.addColorStop(0.32, '#b6d8fe');
  g.addColorStop(0.66, '#f9c6e2');
  g.addColorStop(1, '#d9c2fb');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // Soft studio bokeh glow pools
  const blobs = [
    { x: 100, y: 120, r: 165, col: 'rgba(244, 114, 182, 0.34)' },
    { x: 405, y: 135, r: 175, col: 'rgba(96, 165, 250, 0.34)' },
    { x: 256, y: 270, r: 195, col: 'rgba(255, 245, 252, 0.45)' },
    { x: 95, y: 395, r: 155, col: 'rgba(110, 231, 183, 0.28)' },
    { x: 425, y: 385, r: 160, col: 'rgba(192, 132, 252, 0.32)' },
  ];
  blobs.forEach((b) => {
    const rg = ctx.createRadialGradient(b.x, b.y, 8, b.x, b.y, b.r);
    rg.addColorStop(0, b.col);
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 512, 512);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Controlled studio PMREM reflections (gentle enough so skin & irises stay rich!) */
function createStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const [c, ctx] = makeCanvas(256, 128);
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#f4e6f8');
  g.addColorStop(0.5, '#cbd5e1');
  g.addColorStop(1, '#a78bfa');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 128);
  // Crisp softbox highlights for eyes & silver headphones
  ctx.fillStyle = 'rgba(255, 252, 244, 0.92)';
  ctx.beginPath();
  ctx.ellipse(82, 34, 28, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(220, 242, 255, 0.85)';
  ctx.beginPath();
  ctx.ellipse(185, 38, 22, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  const equirect = new THREE.CanvasTexture(c);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envRT.texture;
}

/** Deep, soulful, glossy Pixar chestnut-brown iris with crisp pupil & sparkling catchlights */
function createIrisTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const cx = 128;
  const cy = 128;

  // Slightly warm ivory background
  ctx.fillStyle = '#fffaf6';
  ctx.fillRect(0, 0, 256, 256);

  // Outer rich dark-espresso limbal ring
  ctx.fillStyle = '#180a05';
  ctx.beginPath();
  ctx.arc(cx, cy, 120, 0, Math.PI * 2);
  ctx.fill();

  // Deep chocolate iris gradient
  const baseGrad = ctx.createRadialGradient(cx, cy + 8, 18, cx, cy, 112);
  baseGrad.addColorStop(0, '#0a0402');
  baseGrad.addColorStop(0.38, '#281108');
  baseGrad.addColorStop(0.68, '#5c2a12');
  baseGrad.addColorStop(0.88, '#38170a');
  baseGrad.addColorStop(1, '#160904');
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 112, 0, Math.PI * 2);
  ctx.fill();

  // Warm golden-amber lower bounce crescent
  const crescent = ctx.createRadialGradient(cx, cy + 56, 6, cx, cy + 44, 72);
  crescent.addColorStop(0, 'rgba(222, 130, 56, 0.92)');
  crescent.addColorStop(0.5, 'rgba(165, 82, 32, 0.52)');
  crescent.addColorStop(1, 'rgba(92, 42, 18, 0)');
  ctx.fillStyle = crescent;
  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.fill();

  // Fine radial iris fibers
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(245, 170, 95, 0.24)' : 'rgba(18, 6, 3, 0.28)';
    ctx.lineWidth = i % 2 === 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 44, Math.sin(a) * 44);
    ctx.lineTo(Math.cos(a) * 105, Math.sin(a) * 105);
    ctx.stroke();
  }
  ctx.restore();

  // Deep upper lid AO shading
  const topShade = ctx.createLinearGradient(0, 10, 0, 138);
  topShade.addColorStop(0, 'rgba(12, 4, 2, 0.72)');
  topShade.addColorStop(0.55, 'rgba(12, 4, 2, 0.16)');
  topShade.addColorStop(1, 'rgba(12, 4, 2, 0)');
  ctx.fillStyle = topShade;
  ctx.beginPath();
  ctx.arc(cx, cy, 114, 0, Math.PI * 2);
  ctx.fill();

  // Crisp deep jet-black pupil
  ctx.fillStyle = '#070303';
  ctx.beginPath();
  ctx.arc(cx, cy - 1, 52, 0, Math.PI * 2);
  ctx.fill();

  // Sparkling Pixar catchlights (upper-left oval + lower-right dot + tiny glint)
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(cx - 40, cy - 38, 22, 26, -0.32, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(cx + 42, cy + 36, 12, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,244,230,0.72)';
  ctx.beginPath();
  ctx.arc(cx - 8, cy - 62, 7.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft rosy blush with tiny delicate freckles (drawn seamlessly on curved cheek patch) */
function createBlushTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 56);
  g.addColorStop(0, 'rgba(235, 92, 112, 0.62)');
  g.addColorStop(0.5, 'rgba(242, 125, 136, 0.28)');
  g.addColorStop(1, 'rgba(255, 180, 180, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);

  // Cute faint freckles
  const freckles = [
    [46, 56, 2.3], [58, 63, 1.9], [72, 54, 2.1], [82, 66, 1.7], [63, 73, 2.0], [50, 71, 1.6],
  ];
  ctx.fillStyle = 'rgba(155, 76, 60, 0.36)';
  freckles.forEach(([x, y, r]) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Silky hair strands texture — `direction`: 'horizontal' for TubeGeometry UVs, 'vertical' for SphereGeometry UVs! */
function createHairTexture(direction: 'horizontal' | 'vertical'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#3b2016';
  ctx.fillRect(0, 0, 256, 256);

  if (direction === 'horizontal') {
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, '#2a150d');
    g.addColorStop(0.35, '#583121');
    g.addColorStop(0.68, '#4a281b');
    g.addColorStop(1, '#2a150d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    // 220 ultra-fine silky hair fibers (zero thick chunky lines!)
    for (let i = 0; i < 220; i++) {
      const y = (i / 220) * 256;
      ctx.strokeStyle =
        i % 9 === 0
          ? 'rgba(182, 122, 86, 0.34)'
          : i % 3 === 0
            ? 'rgba(22, 9, 5, 0.28)'
            : 'rgba(116, 72, 49, 0.22)';
      ctx.lineWidth = 0.7 + (i % 2) * 0.45;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(85, y + Math.sin(i * 0.7) * 1.6, 170, y - Math.cos(i * 0.7) * 1.6, 256, y);
      ctx.stroke();
    }
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#2a150d');
    g.addColorStop(0.35, '#573121');
    g.addColorStop(0.7, '#452518');
    g.addColorStop(1, '#26130c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 220; i++) {
      const x = (i / 220) * 256;
      ctx.strokeStyle =
        i % 9 === 0
          ? 'rgba(182, 122, 86, 0.3)'
          : i % 3 === 0
            ? 'rgba(22, 9, 5, 0.24)'
            : 'rgba(112, 68, 46, 0.2)';
      ctx.lineWidth = 0.7 + (i % 2) * 0.45;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + Math.sin(i * 0.7) * 1.6, 85, x - Math.cos(i * 0.7) * 1.6, 170, x, 256);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Richer pastel lavender-to-mint fleece gradient hoodie texture */
function createHoodieTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createLinearGradient(0, 256, 0, 0); // LatheGeometry v=0 is bottom, v=1 is top!
  g.addColorStop(0, '#8fe2c2'); // pastel mint bottom/hem
  g.addColorStop(0.36, '#a4e8cf');
  g.addColorStop(0.56, '#c4b0f6'); // soft lilac mid transition
  g.addColorStop(1, '#b594f5'); // vibrant lavender shoulders/hood
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle cozy knit fleece grain
  for (let y = 0; y < 256; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(65,45,105,0.05)';
    ctx.fillRect(0, y, 256, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Richer medium-wash blue denim weave texture */
function createDenimTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, '#3e6da6');
  g.addColorStop(0.5, '#5482ba');
  g.addColorStop(1, '#396194');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (let i = -256; i < 512; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(20,40,75,0.12)';
  for (let i = -256; i < 512; i += 10) {
    ctx.beginPath();
    ctx.moveTo(i + 3, 0);
    ctx.lineTo(i + 259, 256);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Cute embroidered smiling yellow star badge texture */
function createStarBadgeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);

  const drawStar = (cx: number, cy: number, outer: number, inner: number, pts: number) => {
    ctx.beginPath();
    for (let i = 0; i < pts * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i * Math.PI) / pts - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  drawStar(64, 66, 52, 30, 5);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#854d27';
  ctx.stroke();
  ctx.fillStyle = '#fde047';
  ctx.fill();

  ctx.fillStyle = '#4a2e19';
  ctx.beginPath();
  ctx.arc(52, 64, 4.5, 0, Math.PI * 2);
  ctx.arc(76, 64, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(244,63,94,0.6)';
  ctx.beginPath();
  ctx.ellipse(44, 73, 6, 3.2, 0, 0, Math.PI * 2);
  ctx.ellipse(84, 73, 6, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#4a2e19';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(64, 68, 8.5, 0.25, Math.PI - 0.25);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Tapered smooth curved hair strand helper */
function buildTaperedStrand(
  points: THREE.Vector3[],
  baseRadius: number,
  tipRadius: number,
  tubularSegs = 18,
  radialSegs = 12,
  flattenZ = 0.7
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, center);
    const taper =
      t < 0.18
        ? baseRadius * (0.76 + (t / 0.18) * 0.24)
        : baseRadius + (tipRadius - baseRadius) * Math.pow((t - 0.18) / 0.82, 1.3);

    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * (radialSegs + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(center);
      v.multiplyScalar(taper);
      v.z *= flattenZ;
      v.add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function createHeartGeometry(scale = 0.08): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.45 * scale);
  shape.bezierCurveTo(0.8 * scale, 0.1 * scale, 0.9 * scale, 0.9 * scale, 0.35 * scale, 0.9 * scale);
  shape.bezierCurveTo(0.1 * scale, 0.9 * scale, 0, 0.65 * scale, 0, 0.55 * scale);
  shape.bezierCurveTo(0, 0.65 * scale, -0.1 * scale, 0.9 * scale, -0.35 * scale, 0.9 * scale);
  shape.bezierCurveTo(-0.9 * scale, 0.9 * scale, -0.8 * scale, 0.1 * scale, 0, -0.45 * scale);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.28 * scale,
    bevelEnabled: true,
    bevelThickness: 0.16 * scale,
    bevelSize: 0.12 * scale,
    bevelSegments: 4,
    curveSegments: 14,
  });
  geo.center();
  return geo;
}

function createStarGeometry(outer = 0.09, inner = 0.048): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: outer * 0.28,
    bevelEnabled: true,
    bevelThickness: outer * 0.16,
    bevelSize: outer * 0.1,
    bevelSegments: 3,
  });
  geo.center();
  return geo;
}

// ---------------------------------------------------------------------------
// Main Scene Builder
// ---------------------------------------------------------------------------

export function mountMindyGirlScene(host: HTMLElement, options: MindySceneOptions = {}): MindyController {
  const isStage = (options.sceneMode ?? 'stage') === 'stage';
  const interactive = options.interactive ?? true;
  const getDims = () => ({
    w: Math.max(120, host.clientWidth || (isStage ? 480 : 220)),
    h: Math.max(120, host.clientHeight || (isStage ? 560 : 220)),
  });

  const dims = getDims();
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: !isStage,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(dims.w, dims.h, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = isStage;
  if (isStage) {
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  const canvas = renderer.domElement;
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.setAttribute('aria-hidden', 'true');
  host.innerHTML = '';
  host.appendChild(canvas);

  const handleContextLost = (ev: Event) => {
    ev.preventDefault();
    options.onContextLost?.();
  };
  canvas.addEventListener('webglcontextlost', handleContextLost, false);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const scene = new THREE.Scene();
  if (isStage) {
    scene.background = new THREE.Color(0xe6d4fc);
    // Very light pastel haze only far behind (never washes out Mindy!)
    scene.fog = new THREE.FogExp2(0xe6d4fc, 0.018);
  }

  const envMap = track(createStudioEnvMap(renderer));
  scene.environment = envMap;
  // Balanced environment strength (r174 supports scene.environmentIntensity!)
  (scene as unknown as { environmentIntensity: number }).environmentIntensity = 0.34;

  // Bright pastel backdrop sphere (stage mode only so compact cards blend cleanly!)
  if (isStage) {
    const backdropTex = track(createPastelBackdropTexture());
    const backdropGeo = track(new THREE.SphereGeometry(26, 32, 24));
    const backdropMat = track(
      new THREE.MeshBasicMaterial({ map: backdropTex, side: THREE.BackSide, fog: false })
    );
    scene.add(new THREE.Mesh(backdropGeo, backdropMat));
  }

  // Generous camera framing so full top bun + sneakers + studio rings all breathe cleanly!
  const camera = new THREE.PerspectiveCamera(isStage ? 35 : 32, dims.w / dims.h, 0.1, 60);
  const camTarget = isStage ? new THREE.Vector3(0, -0.05, 0) : new THREE.Vector3(0, 0.08, 0);
  let baseCamDist = isStage ? 6.3 : 5.4;
  let baseCamY = isStage ? 0.3 : 0.28;
  camera.position.set(0, baseCamY, baseCamDist);
  camera.lookAt(camTarget);

  // Balanced Pixar-style 4-Point Studio Lighting (Rich sculpting, NO overexposure!)
  const hemiLight = new THREE.HemisphereLight(0xfffaff, 0xc3a6de, 0.72);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff2e2, 1.32);
  keyLight.position.set(2.8, 4.4, 4.2);
  keyLight.castShadow = isStage;
  if (isStage) {
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.camera.left = -3.5;
    keyLight.shadow.camera.right = 3.5;
    keyLight.shadow.camera.top = 3.5;
    keyLight.shadow.camera.bottom = -3.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.radius = 4;
  }
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xbae6fd, 0.44);
  fillLight.position.set(-3.4, 2.0, 3.0);
  scene.add(fillLight);

  const pinkRim = new THREE.DirectionalLight(0xf472b6, 0.56);
  pinkRim.position.set(-2.5, 2.8, -3.5);
  scene.add(pinkRim);

  const mintRim = new THREE.DirectionalLight(0x6ee7b7, 0.34);
  mintRim.position.set(2.8, 1.6, -3.2);
  scene.add(mintRim);

  // Soft luminous pastel studio floor with crisp real drop shadows (stage mode)
  const stageRings: THREE.Mesh[] = [];
  if (isStage) {
    const floorTex = track(
      createSoftCircleTexture('rgba(253, 244, 255, 0.96)', 'rgba(221, 206, 250, 0.55)', 0.55)
    );
    const floorGeo = track(new THREE.CircleGeometry(7.6, 64));
    const floorMat = track(
      new THREE.MeshStandardMaterial({
        map: floorTex,
        color: 0xf7eefe,
        roughness: 0.92,
        metalness: 0.0,
        transparent: true,
      })
    );
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = GROUND_Y;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // Soft pastel concentric stage rings
    const ringColors = [0xf472b6, 0xa78bfa, 0x5eead4];
    [0.85, 1.62, 2.5].forEach((r, i) => {
      const rGeo = track(new THREE.TorusGeometry(r, 0.014, 8, 72));
      const rMat = track(
        new THREE.MeshBasicMaterial({
          color: ringColors[i],
          transparent: true,
          opacity: 0.44 - i * 0.1,
        })
      );
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = GROUND_Y + 0.008;
      scene.add(ring);
      stageRings.push(ring);
    });
  }

  // Soft dynamic contact shadow under sneakers
  const shadowTex = track(
    createSoftCircleTexture('rgba(88, 60, 128, 0.45)', 'rgba(112, 85, 158, 0.16)', 0.5)
  );
  const contactShadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  const contactShadow = new THREE.Mesh(track(new THREE.CircleGeometry(0.68, 32)), contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = GROUND_Y + 0.004;
  scene.add(contactShadow);

  // True 360° Full-Depth 3D Floating Hearts, Stars, Twinkle Sparkles & Orbs
  // (Distributed ALL AROUND Mindy: foreground + sides + high above + deep background, clear face cone!)
  const floatGroup = new THREE.Group();
  floatGroup.visible = isStage;
  scene.add(floatGroup);
  const heartGeo = track(createHeartGeometry(0.14));
  const starGeo = track(createStarGeometry(0.125, 0.068));
  const sparkleGeo = track(createStarGeometry(0.095, 0.024));
  const orbGeo = track(new THREE.SphereGeometry(0.052, 16, 14));

  const floatMats = [
    track(new THREE.MeshPhysicalMaterial({ color: 0xf9a8d4, roughness: 0.2, clearcoat: 0.65, emissive: 0xf472b6, emissiveIntensity: 0.26 })),
    track(new THREE.MeshPhysicalMaterial({ color: 0xfde047, roughness: 0.2, clearcoat: 0.65, emissive: 0xfacc15, emissiveIntensity: 0.24 })),
    track(new THREE.MeshPhysicalMaterial({ color: 0x7dd3fc, roughness: 0.2, clearcoat: 0.65, emissive: 0x38bdf8, emissiveIntensity: 0.24 })),
    track(new THREE.MeshPhysicalMaterial({ color: 0xc084fc, roughness: 0.2, clearcoat: 0.65, emissive: 0xa855f7, emissiveIntensity: 0.24 })),
    track(new THREE.MeshPhysicalMaterial({ color: 0x6ee7b7, roughness: 0.2, clearcoat: 0.65, emissive: 0x34d399, emissiveIntensity: 0.22 })),
    track(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, clearcoat: 0.8, emissive: 0xfff7ed, emissiveIntensity: 0.55 })),
  ];

  const floatItems: Array<{ mesh: THREE.Mesh; baseY: number; baseX: number; speed: number; phase: number; rotSpeed: number }> = [];
  const floatSpecs = [
    // FOREGROUND (z > +0.9 — true 3D depth parallax IN FRONT of Mindy around edges!)
    { kind: 'heart', pos: [-1.18, -0.34, 1.35], scale: 0.72, matIdx: 0 },
    { kind: 'star', pos: [1.18, 0.94, 1.38], scale: 0.68, matIdx: 2 },
    { kind: 'sparkle', pos: [-1.26, 0.88, 1.48], scale: 0.82, matIdx: 5 },
    { kind: 'sparkle', pos: [1.28, -0.24, 1.42], scale: 0.76, matIdx: 1 },
    { kind: 'orb', pos: [-0.92, -0.78, 1.55], scale: 0.78, matIdx: 4 },
    { kind: 'heart', pos: [1.46, 0.34, 1.02], scale: 0.62, matIdx: 3 },
    { kind: 'sparkle', pos: [0.68, 1.42, 1.05], scale: 0.65, matIdx: 5 },
    { kind: 'orb', pos: [-1.45, 0.24, 0.98], scale: 0.66, matIdx: 2 },

    // MIDGROUND FLANKING (z = -0.35 .. +0.35 — right beside her!)
    { kind: 'star', pos: [-1.48, 1.24, 0.12], scale: 0.88, matIdx: 1 },
    { kind: 'heart', pos: [1.62, -0.45, -0.18], scale: 0.84, matIdx: 0 },
    { kind: 'sparkle', pos: [-1.05, 1.5, -0.22], scale: 0.78, matIdx: 5 },
    { kind: 'orb', pos: [1.58, 1.18, 0.28], scale: 0.82, matIdx: 4 },

    // BACKGROUND (z < -1.3 — deep studio atmosphere behind her!)
    { kind: 'heart', pos: [-1.72, 0.68, -1.65], scale: 1.05, matIdx: 0 },
    { kind: 'star', pos: [-1.52, 1.38, -2.5], scale: 0.94, matIdx: 1 },
    { kind: 'star', pos: [1.68, 1.06, -1.95], scale: 0.9, matIdx: 2 },
    { kind: 'heart', pos: [1.85, 0.22, -1.45], scale: 0.92, matIdx: 0 },
    { kind: 'heart', pos: [-1.68, -0.34, -1.45], scale: 0.86, matIdx: 3 },
    { kind: 'star', pos: [1.52, -0.32, -2.15], scale: 0.82, matIdx: 1 },
    { kind: 'sparkle', pos: [-0.35, 1.72, -1.75], scale: 0.92, matIdx: 5 },
    { kind: 'orb', pos: [-1.42, 0.2, -2.6], scale: 0.98, matIdx: 4 },
    { kind: 'orb', pos: [1.36, 1.38, -2.7], scale: 0.85, matIdx: 0 },
    { kind: 'star', pos: [-2.05, 0.06, -2.8], scale: 0.78, matIdx: 2 },
  ];
  floatSpecs.forEach((s, i) => {
    const geo =
      s.kind === 'heart'
        ? heartGeo
        : s.kind === 'star'
          ? starGeo
          : s.kind === 'sparkle'
            ? sparkleGeo
            : orbGeo;
    const m = new THREE.Mesh(geo, floatMats[s.matIdx]);
    m.position.set(s.pos[0], s.pos[1], s.pos[2]);
    m.scale.setScalar(s.scale);
    m.rotation.set(0.18 * Math.sin(i), 0.42 * i, 0.14 * Math.cos(i));
    floatGroup.add(m);
    floatItems.push({
      mesh: m,
      baseY: s.pos[1],
      baseX: s.pos[0],
      speed: 1.0 + (i % 4) * 0.22,
      phase: i * 1.15,
      rotSpeed: (i % 2 === 0 ? 1 : -1) * (s.kind === 'sparkle' ? 0.95 : 0.48),
    });
  });

  // 3D Emote VFX Burst Pool (hearts on Heart Toss, stars on Victory/Booyah/ThumbsUp, sparkles on Namaste/Peace!)
  const vfxPool: Array<{
    mesh: THREE.Mesh;
    kind: 'hearts' | 'stars' | 'sparkles';
    life: number;
    maxLife: number;
    vel: THREE.Vector3;
    spin: number;
  }> = [];
  const vfxSpecs: Array<{ kind: 'hearts' | 'stars' | 'sparkles'; geo: THREE.BufferGeometry; mat: THREE.Material }> = [
    { kind: 'hearts', geo: heartGeo, mat: floatMats[0] },
    { kind: 'stars', geo: starGeo, mat: floatMats[1] },
    { kind: 'sparkles', geo: sparkleGeo, mat: floatMats[5] },
  ];
  vfxSpecs.forEach((vs) => {
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(vs.geo, vs.mat);
      m.visible = false;
      scene.add(m);
      vfxPool.push({ mesh: m, kind: vs.kind, life: 0, maxLife: 1.15, vel: new THREE.Vector3(), spin: (i % 2 === 0 ? 1 : -1) * 3.2 });
    }
  });
  let lastBurstKey = '';
  const spawnVfxBurst = (kind: 'hearts' | 'stars' | 'sparkles', originX: number, originY: number, originZ: number) => {
    let count = 0;
    for (const p of vfxPool) {
      if (p.kind !== kind) continue;
      const a = (count / 8) * Math.PI * 2 + 0.25;
      p.life = p.maxLife;
      p.mesh.visible = true;
      p.mesh.position.set(originX + Math.cos(a) * 0.22, originY + 0.35 + (count % 3) * 0.14, originZ + 0.42);
      p.mesh.scale.setScalar(0.85);
      p.vel.set(Math.cos(a) * 1.15, 0.95 + (count % 3) * 0.35, 0.55 + Math.sin(a) * 0.45);
      count++;
    }
  };

  // Run dust puffs pool (pastel clouds behind shoes as Mindy sprints in!)
  const dustPool: Array<{ mesh: THREE.Mesh; life: number; maxLife: number; vel: THREE.Vector3 }> = [];
  const dustMatBase = track(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
  const dustGeo = track(new THREE.SphereGeometry(0.105, 12, 10));
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(dustGeo, dustMatBase.clone());
    track(m.material as THREE.Material);
    m.visible = false;
    scene.add(m);
    dustPool.push({ mesh: m, life: 0, maxLife: 0.6, vel: new THREE.Vector3() });
  }
  let dustCursor = 0;
  let lastDustSpawn = 0;
  const spawnDust = (x: number, z: number) => {
    const p = dustPool[dustCursor % dustPool.length];
    dustCursor++;
    p.life = p.maxLife;
    p.mesh.visible = true;
    p.mesh.position.set(x + (Math.random() - 0.5) * 0.2, GROUND_Y + 0.08, z - 0.34);
    p.mesh.scale.setScalar(0.55 + Math.random() * 0.35);
    p.vel.set((Math.random() - 0.5) * 0.3, 0.35 + Math.random() * 0.22, -0.55 - Math.random() * 0.3);
  };

  // -------------------------------------------------------------------------
  // Character Materials (Warm, Velvety, Richly Colored!)
  // -------------------------------------------------------------------------
  const irisTex = track(createIrisTexture());
  const blushTex = track(createBlushTexture());
  const hairStrandTex = track(createHairTexture('horizontal'));
  const hairCapTex = track(createHairTexture('vertical'));
  const hoodieTex = track(createHoodieTexture());
  const denimTex = track(createDenimTexture());
  const starBadgeTex = track(createStarBadgeTexture());

  // Warm peachy human skin tone (NOT chalk white!)
  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf7c2a8,
      roughness: 0.72,
      metalness: 0.0,
      sheen: 0.38,
      sheenColor: new THREE.Color(0xff9b85),
      sheenRoughness: 0.8,
      envMapIntensity: 0.22,
    })
  );
  const earInnerMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe69c88, roughness: 0.88 })
  );
  const noseMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xefa692,
      roughness: 0.56,
      sheen: 0.32,
      sheenColor: new THREE.Color(0xff8e8e),
      envMapIntensity: 0.25,
    })
  );
  const hairStrandMat = track(
    new THREE.MeshPhysicalMaterial({
      map: hairStrandTex,
      color: 0xffffff,
      roughness: 0.48,
      metalness: 0.04,
      sheen: 0.55,
      sheenColor: new THREE.Color(0x9a6549),
      sheenRoughness: 0.48,
      envMapIntensity: 0.4,
    })
  );
  const hairCapMat = track(
    new THREE.MeshPhysicalMaterial({
      map: hairCapTex,
      color: 0xffffff,
      roughness: 0.5,
      metalness: 0.04,
      sheen: 0.52,
      sheenColor: new THREE.Color(0x9a6549),
      sheenRoughness: 0.5,
      envMapIntensity: 0.38,
    })
  );
  const browLashMat = track(
    new THREE.MeshStandardMaterial({ color: 0x2a140c, roughness: 0.65 })
  );
  const browMat = track(
    new THREE.MeshStandardMaterial({ color: 0x563423, roughness: 0.58, envMapIntensity: 0.25 })
  );
  const hoodieMat = track(
    new THREE.MeshPhysicalMaterial({
      map: hoodieTex,
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.0,
      sheen: 0.45,
      sheenColor: new THREE.Color(0xede9fe),
      sheenRoughness: 0.9,
      envMapIntensity: 0.25,
    })
  );
  const lilacRibMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xb191f2,
      roughness: 0.88,
      sheen: 0.42,
      sheenColor: new THREE.Color(0xddd6fe),
      envMapIntensity: 0.25,
    })
  );
  const mintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x8de4c6,
      roughness: 0.84,
      sheen: 0.42,
      sheenColor: new THREE.Color(0xd1fae5),
      envMapIntensity: 0.25,
    })
  );
  const cordMat = track(new THREE.MeshStandardMaterial({ color: 0xf5f0ff, roughness: 0.72 }));
  const silverMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd0d7e3, roughness: 0.2, metalness: 0.86, envMapIntensity: 0.95 })
  );
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.34, metalness: 0.68, envMapIntensity: 0.8 })
  );
  const cushionMat = track(
    new THREE.MeshStandardMaterial({ color: 0xc084fc, roughness: 0.75 })
  );
  const denimMat = track(
    new THREE.MeshPhysicalMaterial({
      map: denimTex,
      color: 0xffffff,
      roughness: 0.9,
      sheen: 0.22,
      sheenColor: new THREE.Color(0x93c5fd),
      envMapIntensity: 0.22,
    })
  );
  const denimCuffMat = track(
    new THREE.MeshStandardMaterial({ color: 0x73a0d1, roughness: 0.92 })
  );
  const shoeWhiteMat = track(new THREE.MeshStandardMaterial({ color: 0xfcfafe, roughness: 0.55 }));
  const shoePinkMat = track(new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.5 }));
  const shoeBlueMat = track(new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.5 }));
  const shoeYellowMat = track(new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.5 }));

  const lipMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe66f7c,
      roughness: 0.38,
      clearcoat: 0.3,
      clearcoatRoughness: 0.35,
      envMapIntensity: 0.35,
    })
  );
  const mouthCavityMat = track(new THREE.MeshBasicMaterial({ color: 0x4a1220 }));
  const teethMat = track(new THREE.MeshStandardMaterial({ color: 0xfffaf7, roughness: 0.35 }));
  const tongueMat = track(new THREE.MeshStandardMaterial({ color: 0xf4728c, roughness: 0.52 }));

  // -------------------------------------------------------------------------
  // Character Rig Hierarchy
  // -------------------------------------------------------------------------
  const characterRoot = new THREE.Group();
  scene.add(characterRoot);

  const pelvisGroup = new THREE.Group();
  pelvisGroup.position.set(0, -0.34, 0);
  characterRoot.add(pelvisGroup);

  // --- LEGS & CHUNKY PASTEL HIGH-TOP SNEAKERS ---
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.145, -0.06, 0);

    const thigh = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.115, 0.2, 8, 18)),
      denimMat
    );
    thigh.position.y = -0.15;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.3, 0);
    hip.add(knee);

    const shin = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.106, 0.095, 0.28, 18)),
      denimMat
    );
    shin.position.y = -0.14;
    shin.castShadow = true;
    knee.add(shin);

    const cuff = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.098, 0.032, 10, 22)),
      denimCuffMat
    );
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.27;
    cuff.castShadow = true;
    knee.add(cuff);

    // Embroidered pastel star & heart patches on jeans!
    if (side === -1) {
      const starPatch = new THREE.Mesh(
        track(createStarGeometry(0.056, 0.03)),
        track(new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.7 }))
      );
      starPatch.position.set(-0.08, -0.18, 0.088);
      starPatch.rotation.set(0, -0.62, 0.18);
      hip.add(starPatch);
    } else {
      const heartPatch = new THREE.Mesh(
        track(createHeartGeometry(0.056)),
        track(new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.7 }))
      );
      heartPatch.position.set(0.075, -0.16, 0.094);
      heartPatch.rotation.set(0, 0.55, -0.15);
      hip.add(heartPatch);
    }

    const sock = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.078, 0.082, 0.08, 16)),
      shoeWhiteMat
    );
    sock.position.y = -0.32;
    knee.add(sock);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.34, 0.02);
    knee.add(ankle);

    const sole = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.195, 0.068, 0.32)),
      shoeWhiteMat
    );
    sole.position.set(0, -0.046, 0.045);
    sole.castShadow = true;
    ankle.add(sole);

    const toeSole = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.098, 0.098, 0.068, 18)),
      shoeWhiteMat
    );
    toeSole.position.set(0, -0.046, 0.2);
    ankle.add(toeSole);

    const midStripe = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.2, 0.02, 0.3)),
      shoePinkMat
    );
    midStripe.position.set(0, -0.022, 0.05);
    ankle.add(midStripe);

    const upperGeo = track(new THREE.SphereGeometry(0.105, 18, 14));
    upperGeo.scale(0.95, 0.78, 1.48);
    const upper = new THREE.Mesh(upperGeo, shoeBlueMat);
    upper.position.set(0, 0.02, 0.075);
    upper.castShadow = true;
    ankle.add(upper);

    const shoeCollar = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.09, 0.098, 0.095, 18)),
      shoePinkMat
    );
    shoeCollar.position.set(0, 0.055, -0.01);
    ankle.add(shoeCollar);

    const toeCap = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.092, 16, 12)),
      shoeWhiteMat
    );
    toeCap.scale.set(0.98, 0.64, 0.92);
    toeCap.position.set(0, 0.008, 0.175);
    ankle.add(toeCap);

    [shoePinkMat, shoeYellowMat, shoeBlueMat].forEach((lm, idx) => {
      const lace = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.012, 0.082, 4, 8)),
        lm
      );
      lace.rotation.z = Math.PI / 2;
      lace.position.set(0, 0.088 - idx * 0.018, 0.08 + idx * 0.028);
      ankle.add(lace);
    });

    pelvisGroup.add(hip);
    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  const hipSeatGeo = track(new THREE.SphereGeometry(0.24, 20, 16));
  hipSeatGeo.scale(1.12, 0.66, 0.88);
  const hipSeat = new THREE.Mesh(hipSeatGeo, denimMat);
  hipSeat.position.set(0, -0.01, -0.01);
  hipSeat.castShadow = true;
  pelvisGroup.add(hipSeat);

  // --- OVERSIZED PASTEL LAVENDER-TO-MINT HOODIE ---
  const spineGroup = new THREE.Group();
  spineGroup.position.set(0, 0.02, 0);
  pelvisGroup.add(spineGroup);

  const torsoPts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.255, 0.02),
    new THREE.Vector2(0.295, 0.16),
    new THREE.Vector2(0.28, 0.34),
    new THREE.Vector2(0.23, 0.48),
    new THREE.Vector2(0.15, 0.56),
    new THREE.Vector2(0.01, 0.58),
  ];
  const torsoGeo = track(new THREE.LatheGeometry(torsoPts, 32));
  torsoGeo.scale(1.06, 1.0, 0.84);
  const torsoMesh = new THREE.Mesh(torsoGeo, hoodieMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  spineGroup.add(torsoMesh);

  const hem = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.255, 0.044, 12, 32)),
    lilacRibMat
  );
  hem.rotation.x = Math.PI / 2;
  hem.scale.set(1.06, 0.84, 0.88);
  hem.position.set(0, 0.032, 0);
  hem.castShadow = true;
  spineGroup.add(hem);

  // Front Kangaroo Pocket (sleek, hugging the curved hoodie belly!)
  const pocket = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.3, 0.145, 0.028)),
    mintMat
  );
  pocket.position.set(0, 0.165, 0.244);
  pocket.rotation.x = 0.04;
  const pocketEdge = new THREE.Mesh(
    track(new THREE.CapsuleGeometry(0.016, 0.272, 8, 14)),
    mintMat
  );
  pocketEdge.rotation.z = Math.PI / 2;
  pocketEdge.position.set(0, 0.236, 0.241);
  spineGroup.add(pocket, pocketEdge);

  // Cute Smiling Yellow Star Chest Badge
  const badgeMat = track(
    new THREE.MeshStandardMaterial({
      map: starBadgeTex,
      transparent: true,
      alphaTest: 0.12,
      roughness: 0.72,
    })
  );
  const starBadge = new THREE.Mesh(track(new THREE.PlaneGeometry(0.125, 0.125)), badgeMat);
  starBadge.position.set(0.125, 0.39, 0.232);
  starBadge.rotation.set(-0.22, 0.24, -0.06);
  spineGroup.add(starBadge);

  // Cozy Hood Collar & Back Draped Hood
  const hoodCollar = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.17, 0.066, 14, 32)),
    lilacRibMat
  );
  hoodCollar.rotation.x = Math.PI / 2 + 0.14;
  hoodCollar.scale.set(1.12, 0.94, 0.88);
  hoodCollar.position.set(0, 0.525, -0.02);
  hoodCollar.castShadow = true;
  spineGroup.add(hoodCollar);

  const hoodBackGeo = track(new THREE.SphereGeometry(0.245, 24, 18));
  hoodBackGeo.scale(1.14, 0.74, 0.78);
  const hoodBack = new THREE.Mesh(hoodBackGeo, lilacRibMat);
  hoodBack.position.set(0, 0.44, -0.175);
  hoodBack.rotation.x = 0.28;
  hoodBack.castShadow = true;
  spineGroup.add(hoodBack);

  // Hanging Drawstrings sitting cleanly IN FRONT of the hoodie chest!
  const makeDrawstring = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.072, 0.50, 0.225);
    const cord = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.01, 0.01, 0.19, 8)),
      cordMat
    );
    cord.position.set(0, -0.095, 0.015);
    cord.rotation.x = -0.08;
    const tip = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.013, 0.013, 0.032, 8)),
      silverMat
    );
    tip.position.set(0, -0.195, 0.024);
    pivot.add(cord, tip);
    spineGroup.add(pivot);
    return pivot;
  };
  const leftCord = makeDrawstring(-1);
  const rightCord = makeDrawstring(1);

  // Prominent Brushed-Silver & Soft-Lavender Neck Headphones resting cleanly OVER hood collar!
  const headphonesGroup = new THREE.Group();
  headphonesGroup.position.set(0, 0.585, 0.035);
  headphonesGroup.rotation.x = 0.26;
  headphonesGroup.scale.setScalar(1.22);
  spineGroup.add(headphonesGroup);

  const bandCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.155, -0.015, 0.075),
    new THREE.Vector3(-0.18, 0.015, -0.055),
    new THREE.Vector3(0, 0.05, -0.19),
    new THREE.Vector3(0.18, 0.015, -0.055),
    new THREE.Vector3(0.155, -0.015, 0.075),
  ]);
  const bandMesh = new THREE.Mesh(
    track(new THREE.TubeGeometry(bandCurve, 26, 0.024, 10, false)),
    darkMetalMat
  );
  headphonesGroup.add(bandMesh);

  [-1, 1].forEach((side) => {
    const cupGroup = new THREE.Group();
    cupGroup.position.set(side * 0.145, -0.025, 0.12);
    cupGroup.rotation.set(0.32, side * -0.45, side * 0.42);

    const outer = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.088, 0.082, 0.05, 22)),
      silverMat
    );
    outer.rotation.z = Math.PI / 2;
    const cap = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.064, 16, 12)),
      darkMetalMat
    );
    cap.scale.set(0.34, 1, 1);
    cap.position.x = side * 0.026;
    const pad = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.068, 0.024, 10, 22)),
      cushionMat
    );
    pad.rotation.y = Math.PI / 2;
    pad.position.x = -side * 0.026;
    cupGroup.add(outer, cap, pad);
    headphonesGroup.add(cupGroup);
  });

  // --- ARTICULATED ARMS, PUFFY SLEEVES & EXPRESSIVE SKIN HANDS ---
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.285, 0.45, 0.0);

    const puffShoulder = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.114, 16, 14)),
      lilacRibMat
    );
    puffShoulder.castShadow = true;
    shoulder.add(puffShoulder);

    const upperSleeve = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.09, 0.17, 8, 16)),
      lilacRibMat
    );
    upperSleeve.position.y = -0.13;
    upperSleeve.castShadow = true;
    shoulder.add(upperSleeve);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.25, 0);
    shoulder.add(elbow);

    const forearmSleeve = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.092, 0.14, 8, 16)),
      mintMat
    );
    forearmSleeve.position.y = -0.11;
    forearmSleeve.castShadow = true;
    elbow.add(forearmSleeve);

    const wristCuff = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.072, 0.026, 10, 20)),
      lilacRibMat
    );
    wristCuff.rotation.x = Math.PI / 2;
    wristCuff.position.y = -0.215;
    elbow.add(wristCuff);

    const hand = new THREE.Group();
    hand.position.set(0, -0.275, 0.01);

    const palm = new THREE.Mesh(track(new THREE.SphereGeometry(0.064, 14, 12)), skinMat);
    palm.scale.set(1.0, 1.08, 0.65);
    hand.add(palm);

    // Individually pivoted Thumb + 4 Fingers (for crisp Free Fire Thumbs Up, Peace V, Fist, Namaste & Open Wave!)
    const thumbPivot = new THREE.Group();
    thumbPivot.position.set(-side * 0.048, -0.002, 0.014);
    const thumbMesh = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.017, 0.046, 6, 10)),
      skinMat
    );
    thumbMesh.position.set(-side * 0.016, -0.012, 0.005);
    thumbMesh.rotation.z = -side * 0.72;
    thumbPivot.add(thumbMesh);
    hand.add(thumbPivot);

    // Order left-to-right relative to hand anatomy: index is closest to thumb (-side side)!
    const fingerSpecs = [
      { name: 'index', x: -side * 0.036, len: 0.058, baseAng: side * -0.15 },
      { name: 'middle', x: -side * 0.012, len: 0.068, baseAng: side * -0.05 },
      { name: 'ring', x: side * 0.013, len: 0.062, baseAng: side * 0.05 },
      { name: 'pinky', x: side * 0.036, len: 0.048, baseAng: side * 0.15 },
    ];
    const fingerPivots: THREE.Group[] = [];
    fingerSpecs.forEach((f) => {
      const knuckle = new THREE.Group();
      knuckle.position.set(f.x, -0.046, 0.004);
      knuckle.rotation.z = f.baseAng;
      const seg = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.0148, f.len, 6, 10)),
        skinMat
      );
      seg.position.set(0, -f.len * 0.56, 0);
      knuckle.add(seg);
      hand.add(knuckle);
      fingerPivots.push(knuckle);
    });

    elbow.add(hand);
    spineGroup.add(shoulder);
    return { shoulder, elbow, hand, thumbPivot, fingerPivots, side };
  };

  const applyFingerPose = (
    arm: { thumbPivot: THREE.Group; fingerPivots: THREE.Group[]; side: -1 | 1 },
    pose: HandFingerPose
  ) => {
    const s = arm.side;
    const [idx, mid, ring, pinky] = arm.fingerPivots;
    const baseZ = [s * -0.15, s * -0.05, s * 0.05, s * 0.15];
    if (pose === 'open') {
      arm.thumbPivot.rotation.set(0, 0, s * -0.18);
      arm.fingerPivots.forEach((fp, i) => fp.rotation.set(0, 0, baseZ[i] * 1.25));
    } else if (pose === 'flat_namaste') {
      arm.thumbPivot.rotation.set(0, 0, s * 0.58);
      arm.fingerPivots.forEach((fp) => fp.rotation.set(0, 0, 0));
    } else if (pose === 'fist') {
      arm.thumbPivot.rotation.set(-0.7, 0, s * 0.62);
      arm.fingerPivots.forEach((fp, i) => fp.rotation.set(-1.75, 0, baseZ[i] * 0.3));
    } else if (pose === 'thumb_up') {
      // Crisp Thumbs Up: 4 fingers curled tightly into fist, thumb sticking STRAIGHT OUT & UP!
      arm.thumbPivot.rotation.set(0.0, 0, s * -1.15);
      arm.fingerPivots.forEach((fp, i) => fp.rotation.set(-1.95, 0, baseZ[i] * 0.2));
    } else if (pose === 'peace_v') {
      // Crisp Victory Peace V-Sign: index & middle straight & splayed in V, ring/pinky/thumb curled!
      arm.thumbPivot.rotation.set(-0.75, 0, s * 0.72);
      idx.rotation.set(0, 0, s * -0.28);
      mid.rotation.set(0, 0, s * 0.22);
      ring.rotation.set(-1.82, 0, baseZ[2] * 0.3);
      pinky.rotation.set(-1.82, 0, baseZ[3] * 0.3);
    } else if (pose === 'chin_rest') {
      arm.thumbPivot.rotation.set(-0.2, 0, s * -0.32);
      idx.rotation.set(-0.35, 0, baseZ[0] * 0.7);
      mid.rotation.set(-1.15, 0, baseZ[1] * 0.4);
      ring.rotation.set(-1.55, 0, baseZ[2] * 0.3);
      pinky.rotation.set(-1.65, 0, baseZ[3] * 0.3);
    } else {
      // relaxed
      arm.thumbPivot.rotation.set(-0.12, 0, 0);
      arm.fingerPivots.forEach((fp, i) => fp.rotation.set(-0.24, 0, baseZ[i] * 0.85));
    }
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- NECK & SCULPTED CUTE PIXAR-CHIBI HEAD ---
  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.54, 0.0);
  spineGroup.add(neckGroup);

  const neckMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.072, 0.088, 0.14, 16)),
    skinMat
  );
  neckMesh.position.y = 0.06;
  neckGroup.add(neckMesh);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.445, 0.01);
  neckGroup.add(headGroup);

  const headGeo = track(new THREE.SphereGeometry(0.41, 44, 38));
  {
    const pos = headGeo.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      v.x *= 1.07;
      v.y *= 1.0;
      v.z *= 0.99;
      // Soft cute cheek fullness
      if (v.y < 0.02 && v.y > -0.24 && v.z > 0.05) {
        const cheekBell = Math.exp(-Math.pow((v.y + 0.1) / 0.11, 2));
        const sideBell = Math.exp(-Math.pow((Math.abs(v.x) - 0.21) / 0.14, 2));
        v.x += Math.sign(v.x) * cheekBell * sideBell * 0.025;
        v.z += cheekBell * sideBell * 0.02;
      }
      // Sweet gently tapered chin
      if (v.y < -0.18) {
        const chinT = Math.min(1, (-0.18 - v.y) / 0.23);
        v.x *= 1 - chinT * 0.22;
        v.z *= 1 - chinT * 0.08;
      }
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    headGeo.computeVertexNormals();
  }
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Cute sculpted ears
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(track(new THREE.SphereGeometry(0.08, 16, 14)), skinMat);
    ear.scale.set(0.45, 0.96, 0.7);
    ear.position.set(side * 0.432, -0.02, -0.02);
    ear.rotation.z = side * -0.16;
    const innerEar = new THREE.Mesh(track(new THREE.SphereGeometry(0.046, 12, 10)), earInnerMat);
    innerEar.scale.set(0.35, 0.74, 0.52);
    innerEar.position.set(side * 0.448, -0.02, 0.0);
    headGroup.add(ear, innerEar);
  });

  // Soft Cute Human Button Nose (grouped for subtle sound-reactive scrunch/pulse!)
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, -0.072, 0.402);
  const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 18, 16)), noseMat);
  nose.scale.set(1.06, 0.72, 0.88);
  noseGroup.add(nose);
  // Subtle delicate side nostril wings
  [-1, 1].forEach((side) => {
    const wing = new THREE.Mesh(track(new THREE.SphereGeometry(0.017, 12, 10)), noseMat);
    wing.scale.set(0.95, 0.65, 0.78);
    wing.position.set(side * 0.024, -0.008, -0.008);
    noseGroup.add(wing);
  });
  headGroup.add(noseGroup);

  // Rosy Blush + Freckle Patches (saved refs for sound-reactive happy cheek lift & glow!)
  const blushMat = track(
    new THREE.MeshBasicMaterial({
      map: blushTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.8,
    })
  );
  const blushPatches: THREE.Mesh[] = [];
  [-1, 1].forEach((side) => {
    const patch = new THREE.Mesh(track(new THREE.PlaneGeometry(0.21, 0.14)), blushMat);
    patch.position.set(side * 0.222, -0.092, 0.388);
    patch.rotation.set(0.06, side * 0.58, side * -0.08);
    headGroup.add(patch);
    blushPatches.push(patch);
  });

  // --- BIG DEEP GLOSSY PIXAR EYES + SYMMETRIC WINGED LASHES + SMOOTH BLINK ---
  const irisMat = track(
    new THREE.MeshPhysicalMaterial({
      map: irisTex,
      color: 0xffffff,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 0.42,
    })
  );
  const scleraMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfffaf6, roughness: 0.2, envMapIntensity: 0.2 })
  );

  const buildEye = (side: -1 | 1) => {
    const eyeSocket = new THREE.Group();
    eyeSocket.position.set(side * 0.155, 0.036, 0.346);
    eyeSocket.rotation.y = side * 0.2;

    const sclera = new THREE.Mesh(track(new THREE.SphereGeometry(0.105, 24, 20)), scleraMat);
    sclera.scale.set(1.04, 1.08, 0.5);
    eyeSocket.add(sclera);

    const irisPivot = new THREE.Group();
    eyeSocket.add(irisPivot);
    const irisBall = new THREE.Mesh(track(new THREE.SphereGeometry(0.091, 24, 20)), irisMat);
    irisBall.scale.set(0.99, 1.04, 0.44);
    irisBall.position.set(-side * 0.008, 0.0, 0.024);
    irisPivot.add(irisBall);

    // Soft graceful upper lash curve hugging the lid with delicate feathered outer flick!
    const lashCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-side * 0.095, 0.026, 0.052),
      new THREE.Vector3(-side * 0.038, 0.091, 0.058),
      new THREE.Vector3(side * 0.042, 0.09, 0.055),
      new THREE.Vector3(side * 0.098, 0.038, 0.038),
      new THREE.Vector3(side * 0.118, 0.056, 0.022),
    ]);
    const lash = new THREE.Mesh(
      track(new THREE.TubeGeometry(lashCurve, 22, 0.0135, 8, false)),
      browLashMat
    );
    eyeSocket.add(lash);

    // Subtle feathered outer lashes symmetrically on both eyes
    const flick1 = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.0052, 0.026, 4, 6)),
      browLashMat
    );
    flick1.position.set(side * 0.106, 0.072, 0.03);
    flick1.rotation.z = -side * 0.92;
    const flick2 = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.0042, 0.02, 4, 6)),
      browLashMat
    );
    flick2.position.set(side * 0.116, 0.052, 0.025);
    flick2.rotation.z = -side * 1.18;
    eyeSocket.add(flick1, flick2);

    // Soft skin eyelid blink shutter (hidden completely when wide open so zero ugly crescent!)
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.018, 0.008);
    const lidGeo = track(
      new THREE.SphereGeometry(0.116, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.5)
    );
    lidGeo.scale(1.06, 1.08, 0.62);
    const lidMesh = new THREE.Mesh(lidGeo, skinMat);
    lidMesh.position.y = -0.02;
    lidPivot.add(lidMesh);
    lidPivot.visible = false;
    eyeSocket.add(lidPivot);

    // Sweet soft gentle arched Pixar eyebrows (positioned cleanly below bangs, warm chestnut!)
    const browPivot = new THREE.Group();
    browPivot.position.set(0, 0.132, 0.034);
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-side * 0.074, 0.014, 0.028),
      new THREE.Vector3(side * 0.008, 0.024, 0.036),
      new THREE.Vector3(side * 0.084, 0.001, 0.016),
    ]);
    const browMesh = new THREE.Mesh(
      track(new THREE.TubeGeometry(browCurve, 14, 0.0112, 8, false)),
      browMat
    );
    browPivot.add(browMesh);
    eyeSocket.add(browPivot);

    // Keep eyes bright, sparkling & awake (NO sleepy under-eye bag spheres!)
    headGroup.add(eyeSocket);
    return { eyeSocket, irisPivot, lidPivot, browPivot };
  };

  const leftEye = buildEye(-1);
  const rightEye = buildEye(1);

  // --- SCULPTED REALISTIC HUMAN LIPS (Cupid's Bow + Plump Lower Pillow + Seamless Morphing!) ---
  const createHumanLipTexture = (): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(128, 64);
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, '#c86872');
    g.addColorStop(0.42, '#dd7a84');
    g.addColorStop(0.75, '#e89298');
    g.addColorStop(1, '#d97c84');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 64);
    // Subtle natural vertical lip micro-lines
    for (let i = 0; i < 28; i++) {
      ctx.strokeStyle = 'rgba(130, 48, 60, 0.14)';
      ctx.lineWidth = 1.2;
      const x = (i / 28) * 128;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + Math.sin(i) * 2, 64);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const lipTex = track(createHumanLipTexture());
  const humanLipMat = track(
    new THREE.MeshPhysicalMaterial({
      map: lipTex,
      color: 0xf498a0,
      roughness: 0.38,
      metalness: 0.0,
      clearcoat: 0.38,
      clearcoatRoughness: 0.34,
      envMapIntensity: 0.3,
      sheen: 0.25,
      sheenColor: new THREE.Color(0xffc2c8),
    })
  );
  const lipCreaseMat = track(
    new THREE.MeshStandardMaterial({ color: 0x7c303e, roughness: 0.72 })
  );

  // Build sculpted tapered human lip pillow with natural Cupid's bow & warm smiling upturned corners!
  const buildHumanLipGeo = (kind: 'upper' | 'lower' | 'crease'): THREE.BufferGeometry => {
    const segsU = 36;
    const segsR = 14;
    const width = 0.088;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segsU; i++) {
      const u = (i / segsU) * 2 - 1; // -1 .. +1
      const x = u * width;
      // Gentle match to cheek sphere so ALL of upper/lower lip stays visible cleanly in AA/EE/OO!
      const faceCurveZ = -u * u * 0.012;
      const smileLift = Math.pow(Math.abs(u), 1.6) * 0.018;
      let y = 0;
      let z = faceCurveZ;
      if (kind === 'upper') {
        const bow = Math.cos(u * Math.PI * 1.9) * 0.004 * (1 - u * u) - Math.exp(-u * u * 18) * 0.0034;
        y = 0.0082 * (1 - Math.pow(Math.abs(u), 1.5)) + smileLift + bow;
        z += 0.013 * (1 - u * u * 0.65);
      } else if (kind === 'lower') {
        y = -0.0108 * (1 - Math.pow(Math.abs(u), 1.65)) + smileLift;
        z += 0.0135 * (1 - u * u * 0.65);
      } else {
        y = smileLift + Math.exp(-u * u * 16) * 0.001;
        z += 0.012 * (1 - u * u * 0.65);
      }
      pts.push(new THREE.Vector3(x, y, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, segsU, 1, segsR, false);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const c = new THREE.Vector3();
    const v = new THREE.Vector3();

    for (let i = 0; i <= segsU; i++) {
      const t = i / segsU;
      const u = t * 2 - 1;
      curve.getPointAt(t, c);
      // Natural fullness profile: plump center pillow -> delicate feather-sharp lip corners!
      const envelope = Math.pow(Math.max(0.0, 1 - u * u), 0.72);
      const baseR =
        kind === 'upper'
          ? 0.001 + envelope * 0.0108
          : kind === 'lower'
            ? 0.001 + envelope * 0.0132
            : 0.0008 + Math.pow(Math.max(0.0, 1 - u * u), 0.5) * 0.0026;
      const zFlat = kind === 'crease' ? 0.65 : 0.72;
      const yStretch = kind === 'lower' ? 0.92 : kind === 'upper' ? 0.88 : 0.65;

      for (let j = 0; j <= segsR; j++) {
        const idx = i * (segsR + 1) + j;
        v.fromBufferAttribute(pos, idx).sub(c);
        v.x *= baseR * 0.8;
        v.y *= baseR * yStretch;
        v.z *= baseR * zFlat;
        v.add(c);
        pos.setXYZ(idx, v.x, v.y, v.z);
      }
    }
    geo.computeVertexNormals();
    return geo;
  };

  // Flush against curved chin/face surface (entire smiling lip arch visible from front AND side!)
  const mouthAnchor = new THREE.Group();
  mouthAnchor.position.set(0, -0.172, 0.371);
  headGroup.add(mouthAnchor);

  // Subtle under-lip chin hollow shadow (classic Pixar sculpting cue!)
  const underLipTex = track(
    createSoftCircleTexture('rgba(135, 68, 62, 0.22)', 'rgba(135, 68, 62, 0.06)', 0.5)
  );
  const underLipShadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.115, 0.036)),
    track(new THREE.MeshBasicMaterial({ map: underLipTex, transparent: true, depthWrite: false }))
  );
  underLipShadow.position.set(0, -0.032, 0.002);
  mouthAnchor.add(underLipShadow);

  // Inner mouth cavity + curved ivory upper teeth + soft pink tongue (revealed smoothly as lips part!)
  const innerMouthGroup = new THREE.Group();
  innerMouthGroup.visible = false;
  innerMouthGroup.position.set(0, -0.002, -0.006);
  mouthAnchor.add(innerMouthGroup);

  const cavity = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.062, 22, 16)),
    mouthCavityMat
  );
  cavity.scale.set(0.95, 0.72, 0.3);
  cavity.position.z = -0.004;
  innerMouthGroup.add(cavity);

  // Separate Upper Teeth, Lower Teeth & Articulated Tongue (for true 14-Oculus-Viseme precision!)
  const upperTeeth = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.09, 0.015, 0.014)),
    teethMat
  );
  upperTeeth.position.set(0, 0.015, 0.008);
  innerMouthGroup.add(upperTeeth);

  const lowerTeeth = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.082, 0.012, 0.013)),
    teethMat
  );
  lowerTeeth.position.set(0, -0.018, 0.006);
  lowerTeeth.visible = false;
  innerMouthGroup.add(lowerTeeth);

  const tonguePivot = new THREE.Group();
  tonguePivot.position.set(0, -0.02, 0.008);
  const tongue = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.039, 16, 12)),
    tongueMat
  );
  tongue.scale.set(1.04, 0.5, 0.45);
  tonguePivot.add(tongue);
  innerMouthGroup.add(tonguePivot);

  // Soft realistic gloss highlight speck on lower lip center
  const lipGlossMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffeef2,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );

  // Unified morphing Upper Lip, Lower Lip & Crisp Parting Crease!
  const upperLipPivot = new THREE.Group();
  const upperLipMesh = new THREE.Mesh(track(buildHumanLipGeo('upper')), humanLipMat);
  upperLipPivot.add(upperLipMesh);
  mouthAnchor.add(upperLipPivot);

  const lowerLipPivot = new THREE.Group();
  const lowerLipMesh = new THREE.Mesh(track(buildHumanLipGeo('lower')), humanLipMat);
  const lowerLipGloss = new THREE.Mesh(track(new THREE.SphereGeometry(0.014, 10, 8)), lipGlossMat);
  lowerLipGloss.scale.set(1.6, 0.35, 0.25);
  lowerLipGloss.position.set(0, -0.008, 0.02);
  lowerLipPivot.add(lowerLipMesh, lowerLipGloss);
  mouthAnchor.add(lowerLipPivot);

  const lipCreaseMesh = new THREE.Mesh(track(buildHumanLipGeo('crease')), lipCreaseMat);
  mouthAnchor.add(lipCreaseMesh);

  // Delicate tiny corner dimple dots matching smiling lip ends
  [-1, 1].forEach((side) => {
    const dimple = new THREE.Mesh(track(new THREE.SphereGeometry(0.004, 8, 6)), lipCreaseMat);
    dimple.position.set(side * 0.088, 0.018, -0.008);
    mouthAnchor.add(dimple);
  });

  // --- SILKY CHESTNUT HAIR (NO ZEBRA STRIPES, NO CHIN RIM, FRONT RAINBOW CLIP!) ---
  const hairGroup = new THREE.Group();
  headGroup.add(hairGroup);

  // Smoothly sculpted crown hair cap (feather transition around temples & nape, ZERO sharp step!)
  const hairCapGeo = track(new THREE.SphereGeometry(0.448, 44, 34));
  {
    const pos = hairCapGeo.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      v.x *= 1.05;
      v.y *= 1.02;
      v.z *= 1.03;
      // Smoothstep feather pushing front face opening backward cleanly
      if (v.z > -0.04) {
        const zFac = Math.min(1, (v.z + 0.04) / 0.34);
        const yFac = Math.max(0, Math.min(1, (0.31 - v.y) / 0.44));
        const smoothZ = zFac * zFac * (3 - 2 * zFac);
        const smoothY = yFac * yFac * (3 - 2 * yFac);
        v.z -= smoothZ * smoothY * 0.34;
      }
      // Gently tuck lowest front edge behind jaw without harsh ridge
      if (v.y < -0.22 && v.z > -0.22) {
        const lowT = Math.min(1, (-0.22 - v.y) / 0.24);
        const smoothLow = lowT * lowT * (3 - 2 * lowT);
        v.x *= 1 - smoothLow * 0.24;
        v.y += smoothLow * 0.09;
      }
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    hairCapGeo.computeVertexNormals();
  }
  const hairCap = new THREE.Mesh(hairCapGeo, hairCapMat);
  hairCap.position.set(0, 0.06, -0.065);
  hairCap.castShadow = true;
  hairGroup.add(hairCap);

  // --- FINE MULTI-STRAND SILKY BANGS (24 delicate tapered ribbons, zero chunky sausages!) ---
  const addFineStrand = (
    parent: THREE.Object3D,
    pts: THREE.Vector3[],
    baseR: number,
    tipR: number,
    flatZ = 0.44
  ) => {
    const s = new THREE.Mesh(
      track(buildTaperedStrand(pts, baseR, tipR, 18, 8, flatZ)),
      hairStrandMat
    );
    s.castShadow = true;
    parent.add(s);
  };

  // Helper to fan a group of fine silky hair strands smoothly across a sweeping ribbon path
  const addStrandFan = (
    rootPt: THREE.Vector3,
    mid1: THREE.Vector3,
    mid2: THREE.Vector3,
    tipPt: THREE.Vector3,
    count: number,
    spreadX: number,
    spreadY: number,
    baseR: number
  ) => {
    for (let i = 0; i < count; i++) {
      const f = count === 1 ? 0 : (i / (count - 1)) * 2 - 1; // -1..+1
      const jitter = Math.sin(i * 2.4 + count) * 0.008;
      const pts = [
        new THREE.Vector3(rootPt.x + f * spreadX * 0.65, rootPt.y + f * spreadY * 0.2, rootPt.z + Math.abs(f) * -0.01),
        new THREE.Vector3(mid1.x + f * spreadX * 0.9, mid1.y + f * spreadY * 0.45 + jitter, mid1.z + (1 - Math.abs(f)) * 0.016),
        new THREE.Vector3(mid2.x + f * spreadX * 0.98, mid2.y + f * spreadY * 0.52 + jitter, mid2.z + (1 - Math.abs(f)) * 0.014),
        new THREE.Vector3(tipPt.x + f * spreadX * 1.12, tipPt.y + f * spreadY * 0.58 - Math.abs(f) * 0.012, tipPt.z + (1 - Math.abs(f)) * 0.006),
      ];
      addFineStrand(hairGroup, pts, baseR * (0.86 + (i % 2) * 0.22), baseR * 0.22, 0.42);
    }
  };

  // Main sweeping side bangs (left-parted right sweep, lush zero-gap silky strand bunches!)
  addStrandFan(
    new THREE.Vector3(-0.16, 0.43, 0.19),
    new THREE.Vector3(-0.01, 0.34, 0.39),
    new THREE.Vector3(0.14, 0.25, 0.415),
    new THREE.Vector3(0.27, 0.16, 0.365),
    10, 0.092, 0.036, 0.034
  );
  // Soft left-side temple sweep
  addStrandFan(
    new THREE.Vector3(-0.16, 0.43, 0.17),
    new THREE.Vector3(-0.29, 0.34, 0.34),
    new THREE.Vector3(-0.37, 0.19, 0.31),
    new THREE.Vector3(-0.4, 0.03, 0.24),
    7, 0.068, 0.03, 0.032
  );
  // Delicate forehead inner fringe wisps
  addStrandFan(
    new THREE.Vector3(-0.09, 0.42, 0.22),
    new THREE.Vector3(-0.17, 0.32, 0.405),
    new THREE.Vector3(-0.21, 0.23, 0.415),
    new THREE.Vector3(-0.24, 0.17, 0.39),
    6, 0.052, 0.022, 0.027
  );
  // Right temple sweeping cluster
  addStrandFan(
    new THREE.Vector3(0.1, 0.43, 0.19),
    new THREE.Vector3(0.27, 0.34, 0.35),
    new THREE.Vector3(0.38, 0.18, 0.30),
    new THREE.Vector3(0.42, 0.01, 0.22),
    7, 0.07, 0.028, 0.032
  );
  // Airy center-right peek wisps
  addStrandFan(
    new THREE.Vector3(-0.01, 0.43, 0.24),
    new THREE.Vector3(0.03, 0.33, 0.425),
    new THREE.Vector3(0.01, 0.24, 0.435),
    new THREE.Vector3(-0.04, 0.18, 0.42),
    4, 0.032, 0.014, 0.023
  );

  // Softly blended back-nape volume tucked inside silhouette curve (zero harsh seam!)
  const napeHair = new THREE.Mesh(track(new THREE.SphereGeometry(0.39, 28, 22)), hairCapMat);
  napeHair.scale.set(1.03, 0.96, 0.88);
  napeHair.position.set(0, -0.015, -0.19);
  napeHair.castShadow = true;
  hairGroup.add(napeHair);

  // Delicate ultra-fine cheek-framing hair wisps hugging gently in front of ears (clean & silky!)
  const makeSideWisp = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.422, 0.12, 0.085);
    const wispSpecs = [
      { ox: 0.0, oz: 0.0, len: 0.26, curve: 0.02, r: 0.017 },
      { ox: -side * 0.012, oz: 0.016, len: 0.22, curve: 0.024, r: 0.013 },
      { ox: side * 0.01, oz: -0.012, len: 0.24, curve: 0.014, r: 0.012 },
    ];
    wispSpecs.forEach((ws) => {
      const pts = [
        new THREE.Vector3(ws.ox, 0.01, ws.oz),
        new THREE.Vector3(ws.ox + side * 0.008, -ws.len * 0.38, ws.oz + 0.02),
        new THREE.Vector3(ws.ox - side * 0.01, -ws.len * 0.72, ws.oz + 0.032),
        new THREE.Vector3(ws.ox - side * (0.03 + ws.curve), -ws.len, ws.oz + 0.018),
      ];
      addFineStrand(pivot, pts, ws.r, 0.0032, 0.48);
    });
    hairGroup.add(pivot);
    return pivot;
  };
  const leftWisp = makeSideWisp(-1);
  const rightWisp = makeSideWisp(1);

  // Fluffy Multi-Strand Messy Top Bun (18 delicate interwoven fine ribbons + flyaways!)
  const bunPivot = new THREE.Group();
  bunPivot.position.set(0, 0.47, -0.1);
  hairGroup.add(bunPivot);

  const tie = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.145, 0.032, 10, 22)),
    lilacRibMat
  );
  tie.rotation.x = Math.PI / 2 - 0.15;
  tie.position.set(0, 0.015, 0);
  bunPivot.add(tie);

  const bunCore = new THREE.Mesh(track(new THREE.SphereGeometry(0.2, 24, 20)), hairCapMat);
  bunCore.scale.set(1.12, 0.9, 1.04);
  bunCore.position.set(0, 0.14, -0.02);
  bunCore.castShadow = true;
  bunPivot.add(bunCore);

  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const elev = (i % 3) * 0.035;
    const rad = 0.195 + (i % 2) * 0.018;
    const coilPts = [
      new THREE.Vector3(Math.cos(a) * rad * 0.92, 0.065 + elev * 0.4, Math.sin(a) * rad * 0.88 - 0.02),
      new THREE.Vector3(Math.cos(a + 0.58) * rad * 1.1, 0.165 + elev, Math.sin(a + 0.58) * rad * 1.04 - 0.02),
      new THREE.Vector3(Math.cos(a + 1.25) * rad * 0.65, 0.255 + elev * 0.5, Math.sin(a + 1.25) * rad * 0.62 - 0.02),
    ];
    addFineStrand(bunPivot, coilPts, 0.026 + (i % 2) * 0.006, 0.008, 0.5);
  }
  // Tiny delicate messy bun flyaways
  for (let i = 0; i < 4; i++) {
    const a = i * 1.55 + 0.4;
    const pts = [
      new THREE.Vector3(Math.cos(a) * 0.17, 0.18, Math.sin(a) * 0.17 - 0.02),
      new THREE.Vector3(Math.cos(a + 0.3) * 0.24, 0.27, Math.sin(a + 0.3) * 0.22 - 0.02),
      new THREE.Vector3(Math.cos(a + 0.6) * 0.22, 0.32, Math.sin(a + 0.6) * 0.19 - 0.02),
    ];
    addFineStrand(bunPivot, pts, 0.011, 0.003, 0.55);
  }

  // Prominent Cute Pastel Rainbow Flower Hair Clip — ALL 5 petals clearly above bangs!
  const clipGroup = new THREE.Group();
  clipGroup.position.set(0.285, 0.282, 0.428);
  clipGroup.rotation.set(-0.22, 0.42, -0.18);
  clipGroup.scale.setScalar(1.26);
  const petalColors = [0xf472b6, 0xfde047, 0x34d399, 0x38bdf8, 0xc084fc];
  const petalGeo = track(new THREE.SphereGeometry(0.036, 12, 10));
  petalGeo.scale(0.86, 1.38, 0.46);
  petalColors.forEach((col, i) => {
    const a = (i / 5) * Math.PI * 2;
    const pMat = track(
      new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.22, clearcoat: 0.7 })
    );
    const petal = new THREE.Mesh(petalGeo, pMat);
    petal.position.set(Math.cos(a) * 0.044, Math.sin(a) * 0.044, 0);
    petal.rotation.z = a - Math.PI / 2;
    clipGroup.add(petal);
  });
  const clipCenter = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.026, 12, 10)),
    track(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.15, clearcoat: 0.85 }))
  );
  clipCenter.position.z = 0.016;
  clipGroup.add(clipCenter);
  hairGroup.add(clipGroup);

  // -------------------------------------------------------------------------
  // Animation State, 18-Morph Hindi/English Lip-Sync, 8 Free Fire Emotes!
  // -------------------------------------------------------------------------
  let currentState: MindyState = 'idle';
  let elapsed = 0;
  let simOverride: number | null = null;
  let entranceActive = isStage;
  let entranceElapsed = 0;
  const ENTRANCE_RUN_DURATION = 2.45;
  const ENTRANCE_WAVE_END = 4.15;

  let activeEmote: MindyEmoteId = isStage ? 'none' : 'wave';
  let emoteElapsed = 0;
  let emotePinnedProgress: number | null = null;

  let speechText = 'नमस्ते! मैं Mindy हूँ — बताओ आज क्या पढ़ना है?';
  let speechTimeline = textToHindiEnglishVisemes(speechText);
  let lastExternalSubtitle = '';
  let externalSubTimeline = textToHindiEnglishVisemes('');
  let externalSubClock = 0;
  const audioFreqBuf = new Uint8Array(new ArrayBuffer(256));
  let speechClock = 0;
  let pinnedViseme: OculusVisemeName | null = null;
  const currentMorphs: MindyMorphWeights = createZeroMorphWeights();
  let telemetryCb: ((t: MindyTelemetry) => void) | null = null;
  let lastTelemetrySent = 0;

  let orbitYaw = 0;
  let orbitPitch = 0.04;
  let targetYaw = 0;
  let targetPitch = 0.04;
  let isDragging = false;
  let lastPtr = { x: 0, y: 0 };
  let dragDist = 0;
  const pointerLook = { x: 0, y: 0 };
  const currentLook = { x: 0, y: 0 };
  let nextBlinkAt = 2.5;
  let blinkProg = 0;
  let tapIdx = 0;

  const playEmote = (emote: Exclude<MindyEmoteId, 'none'>) => {
    entranceActive = false;
    emotePinnedProgress = null;
    activeEmote = emote;
    emoteElapsed = 0;
    lastBurstKey = '';
  };

  const triggerAction = (action: 'wave' | 'hop' | 'spin') => {
    playEmote(action === 'wave' ? 'wave' : action === 'hop' ? 'victory_dance' : 'hero_spin');
  };

  const handleDown = (e: PointerEvent) => {
    isDragging = true;
    dragDist = 0;
    lastPtr = { x: e.clientX, y: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  };
  const handleMove = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      pointerLook.x = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
      pointerLook.y = Math.max(-1, Math.min(1, -(((e.clientY - rect.top) / rect.height) * 2 - 1)));
    }
    if (isDragging) {
      const dx = e.clientX - lastPtr.x;
      const dy = e.clientY - lastPtr.y;
      dragDist += Math.hypot(dx, dy);
      lastPtr = { x: e.clientX, y: e.clientY };
      targetYaw = Math.max(-3.14, Math.min(3.14, targetYaw + dx * 0.011));
      targetPitch = Math.max(-0.28, Math.min(0.45, targetPitch + dy * 0.008));
    }
  };
  const handleUp = () => {
    if (isDragging && dragDist < 10) {
      const seq: Array<Exclude<MindyEmoteId, 'none'>> = [
        'wave', 'heart_pop', 'peace_pose', 'thumbs_up', 'victory_dance', 'namaste_bow', 'hero_spin',
      ];
      playEmote(seq[tapIdx % seq.length]);
      tapIdx++;
      options.onAvatarTap?.();
    }
    isDragging = false;
  };
  if (interactive) {
    canvas.addEventListener('pointerdown', handleDown);
    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerup', handleUp);
  }

  const ro = new ResizeObserver(() => {
    const d = getDims();
    camera.aspect = d.w / d.h;
    camera.updateProjectionMatrix();
    renderer.setSize(d.w, d.h, false);
  });
  ro.observe(host);

  const applyArmPose = (
    arm: typeof leftArm,
    pose: ArmPose
  ) => {
    arm.shoulder.rotation.order = pose.shOrder ?? 'XYZ';
    arm.shoulder.rotation.set(pose.shX, pose.shY, pose.shZ);
    arm.elbow.rotation.order = pose.elOrder ?? 'XYZ';
    arm.elbow.rotation.set(pose.elX, pose.elY, pose.elZ);
    arm.hand.rotation.order = pose.haOrder ?? 'XYZ';
    arm.hand.rotation.set(pose.haX, pose.haY, pose.haZ);
    applyFingerPose(arm, pose.fingers);
  };

  // Biomechanical 8-keyframe periodic running gait:
  // hipX: negative = thigh swings FORWARD (+Z); positive = thigh extends BACKWARD (-Z)
  // kneeX: positive = shin bends BACKWARD (real human knee flexion!)
  // ankleX: negative = toe up (dorsiflex); positive = push-off toe point
  const RUN_FRAMES: Array<[number, number, number]> = [
    // [hipX, kneeX, ankleX]
    [-0.6, 0.24, -0.2],   // 0: Heel strike forward
    [-0.18, 0.5, 0.0],    // 1: Early loading (knee bends absorbing impact!)
    [0.28, 0.36, 0.16],   // 2: Mid-stance drive under pelvis
    [0.74, 0.62, 0.5],    // 3: Powerful toe-off push behind!
    [0.58, 1.56, 0.45],   // 4: Peak trailing heel-kick (knee sharply folded back!)
    [-0.16, 1.62, 0.18],  // 5: Swing pass-through (heel tucked right up behind!)
    [-0.92, 1.15, -0.05], // 6: High-knee forward drive!
    [-0.86, 0.52, -0.2],  // 7: Terminal swing extending shin toward ground
  ];
  const sampleRunLeg = (phase: number) => {
    const wrapped = ((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const f = (wrapped / (Math.PI * 2)) * RUN_FRAMES.length;
    const i0 = Math.floor(f) % RUN_FRAMES.length;
    const i1 = (i0 + 1) % RUN_FRAMES.length;
    const frac = f - Math.floor(f);
    // Smooth cosine blend for silky continuous running joints
    const s = (1 - Math.cos(frac * Math.PI)) * 0.5;
    const a = RUN_FRAMES[i0];
    const b = RUN_FRAMES[i1];
    return {
      hipX: a[0] + (b[0] - a[0]) * s,
      kneeX: a[1] + (b[1] - a[1]) * s,
      ankleX: a[2] + (b[2] - a[2]) * s,
    };
  };
  const LEG_L1 = 0.3;
  const LEG_L2 = 0.34;
  const SOLE_OFFSET = 0.08;
  const HIP_OFFSET_Y = -0.06;
  const BASE_PELVIS_Y = -0.34;

  const applyFrameAt = (dt: number, t: number) => {
    // 0. Update Dust Puffs & Emote 3D VFX Bursts
    dustPool.forEach((p) => {
      if (p.life > 0) {
        p.life -= dt;
        if (p.life <= 0) {
          p.mesh.visible = false;
        } else {
          p.mesh.position.addScaledVector(p.vel, dt);
          const ratio = p.life / p.maxLife;
          p.mesh.scale.setScalar((1 - ratio) * 1.35 + 0.4);
          (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio * 0.58;
        }
      }
    });
    vfxPool.forEach((p) => {
      if (p.life > 0) {
        p.life -= dt;
        if (p.life <= 0) {
          p.mesh.visible = false;
        } else {
          p.vel.y -= 1.25 * dt;
          p.mesh.position.addScaledVector(p.vel, dt);
          p.mesh.rotation.y += p.spin * dt;
          p.mesh.rotation.z += p.spin * 0.4 * dt;
          const ratio = p.life / p.maxLife;
          const s = ratio > 0.8 ? (1 - ratio) / 0.2 : ratio;
          p.mesh.scale.setScalar(Math.max(0.05, s * 1.05));
        }
      }
    });

    orbitYaw += (targetYaw - orbitYaw) * Math.min(1, dt * 8);
    orbitPitch += (targetPitch - orbitPitch) * Math.min(1, dt * 8);
    currentLook.x += (pointerLook.x - currentLook.x) * Math.min(1, dt * 6);
    currentLook.y += (pointerLook.y - currentLook.y) * Math.min(1, dt * 6);

    camera.position.set(
      Math.sin(orbitYaw) * Math.cos(orbitPitch) * baseCamDist,
      baseCamY + Math.sin(orbitPitch) * baseCamDist,
      Math.cos(orbitYaw) * Math.cos(orbitPitch) * baseCamDist
    );
    camera.lookAt(camTarget);

    let posX = 0;
    let posY = 0;
    let posZ = 0;
    let bodyLeanX = 0;
    let bodyYaw = 0;
    let pelvisTwistY = 0;
    let pelvisTiltZ = 0;
    let spineTwistY = 0;
    let runBlend = 0;
    let runCycle = 0;
    let plantedDropCorrection = 0;
    let emoteEval: ReturnType<typeof evaluateEmote> | null = null;

    if (entranceActive) {
      entranceElapsed += dt;
      if (entranceElapsed < ENTRANCE_RUN_DURATION) {
        const p = entranceElapsed / ENTRANCE_RUN_DURATION;
        const travel = p < 0.8 ? (p / 0.8) * 0.88 : 0.88 + 0.12 * (1 - Math.pow(1 - (p - 0.8) / 0.2, 2));
        posZ = -5.8 + travel * 5.8;
        posX = Math.sin(p * Math.PI) * -0.38;
        runBlend = p < 0.8 ? 1 : (1 - p) / 0.2;
        runCycle = entranceElapsed * 9.8;
        bodyLeanX = 0.22 * runBlend;
        bodyYaw = (1 - p) * 0.16;
        pelvisTwistY = Math.sin(runCycle) * 0.14 * runBlend;
        pelvisTiltZ = Math.cos(runCycle) * 0.04 * runBlend;
        spineTwistY = -pelvisTwistY * 1.55;

        if (entranceElapsed - lastDustSpawn > 0.14 && runBlend > 0.35) {
          lastDustSpawn = entranceElapsed;
          spawnDust(posX, posZ);
        }
      } else if (entranceElapsed < ENTRANCE_WAVE_END) {
        const wp = (entranceElapsed - ENTRANCE_RUN_DURATION) / (ENTRANCE_WAVE_END - ENTRANCE_RUN_DURATION);
        emoteEval = evaluateEmote('wave', wp, t);
      } else {
        entranceActive = false;
      }
    } else if (activeEmote !== 'none') {
      const meta = EMOTE_META[activeEmote];
      let p = 0;
      if (emotePinnedProgress !== null) {
        p = emotePinnedProgress;
      } else {
        emoteElapsed += dt;
        p = Math.min(1, emoteElapsed / meta.duration);
      }
      emoteEval = evaluateEmote(activeEmote, p, t);
      if (emoteEval.vfxBurst) {
        const bKey = `${activeEmote}:${emoteEval.vfxBurst}`;
        if (lastBurstKey !== bKey) {
          lastBurstKey = bKey;
          spawnVfxBurst(emoteEval.vfxBurst, posX, posY, posZ);
        }
      }
      if (emotePinnedProgress === null && p >= 1) {
        activeEmote = 'none';
      }
    }

    if (emoteEval) {
      posX += emoteEval.posX;
      posY += emoteEval.posY;
      bodyYaw += emoteEval.bodyYaw;
      pelvisTwistY += emoteEval.pelvisYaw;
      pelvisTiltZ += emoteEval.pelvisTiltZ;
      bodyLeanX += emoteEval.spineLeanX;
      spineTwistY += emoteEval.spineTwistY;
    }

    // 1. Legs: Real Knee-Bending Running Gait OR Free Fire Emote Stance OR Gentle Idle!
    if (runBlend > 0.02) {
      const lRun = sampleRunLeg(runCycle);
      const rRun = sampleRunLeg(runCycle + Math.PI);

      leftLeg.hip.rotation.x = lRun.hipX * runBlend;
      leftLeg.knee.rotation.x = lRun.kneeX * runBlend;
      leftLeg.ankle.rotation.x = lRun.ankleX * runBlend;
      leftLeg.hip.rotation.z = 0;

      rightLeg.hip.rotation.x = rRun.hipX * runBlend;
      rightLeg.knee.rotation.x = rRun.kneeX * runBlend;
      rightLeg.ankle.rotation.x = rRun.ankleX * runBlend;
      rightLeg.hip.rotation.z = 0;

      const dropL =
        LEG_L1 * Math.cos(leftLeg.hip.rotation.x) +
        LEG_L2 * Math.cos(leftLeg.hip.rotation.x + leftLeg.knee.rotation.x) +
        SOLE_OFFSET;
      const dropR =
        LEG_L1 * Math.cos(rightLeg.hip.rotation.x) +
        LEG_L2 * Math.cos(rightLeg.hip.rotation.x + rightLeg.knee.rotation.x) +
        SOLE_OFFSET;
      const plantedPelvisWorldY = GROUND_Y - HIP_OFFSET_Y + Math.max(dropL, dropR);
      const flightPhase = Math.max(0, Math.abs(Math.sin(runCycle)) - 0.62) / 0.38;
      const subtleFlight = flightPhase * flightPhase * 0.036 * runBlend;
      plantedDropCorrection = (plantedPelvisWorldY - BASE_PELVIS_Y) * runBlend + subtleFlight;
    } else if (emoteEval) {
      leftLeg.hip.rotation.x = emoteEval.leftLeg.hipX;
      leftLeg.hip.rotation.z = emoteEval.leftLeg.hipZ;
      leftLeg.knee.rotation.x = emoteEval.leftLeg.kneeX;
      leftLeg.ankle.rotation.x = emoteEval.leftLeg.ankleX;

      rightLeg.hip.rotation.x = emoteEval.rightLeg.hipX;
      rightLeg.hip.rotation.z = emoteEval.rightLeg.hipZ;
      rightLeg.knee.rotation.x = emoteEval.rightLeg.kneeX;
      rightLeg.ankle.rotation.x = emoteEval.rightLeg.ankleX;
    } else {
      leftLeg.hip.rotation.x = Math.sin(t * 1.4) * 0.018;
      leftLeg.hip.rotation.z = -0.04;
      leftLeg.knee.rotation.x = 0;
      leftLeg.ankle.rotation.x = 0;
      rightLeg.hip.rotation.x = -Math.sin(t * 1.4) * 0.018;
      rightLeg.hip.rotation.z = 0.04;
      rightLeg.knee.rotation.x = 0;
      rightLeg.ankle.rotation.x = 0;
    }

    const breathe = Math.sin(t * 2.2) * 0.014;
    const speakBounce = currentState === 'speaking' ? Math.sin(t * 4.2) * 0.014 : 0;

    characterRoot.position.set(
      posX,
      plantedDropCorrection + posY + breathe * (1 - runBlend) + speakBounce,
      posZ
    );
    characterRoot.rotation.y = bodyYaw + currentLook.x * 0.14 * (1 - runBlend);
    pelvisGroup.rotation.y = pelvisTwistY;
    pelvisGroup.rotation.z = pelvisTiltZ;
    spineGroup.rotation.y = spineTwistY;
    spineGroup.rotation.x = bodyLeanX + (currentState === 'listening' ? 0.05 : 0);

    contactShadow.position.set(posX, GROUND_Y + 0.004, posZ);
    const shScale = Math.max(0.65, 1.0 - Math.max(0, posY) * 0.35 - Math.max(0, plantedDropCorrection) * 0.25);
    contactShadow.scale.set(shScale, shScale, 1);

    // 2. 18-Named-Morph-Target Hindi/English Lip-Sync & Expression Evaluation!
    let targetMorphs = createZeroMorphWeights();
    let activeViseme: OculusVisemeName | 'sil' = 'sil';
    let activeChar = '';

    if (pinnedViseme) {
      targetMorphs[pinnedViseme] = 1.0;
      targetMorphs.jawOpen =
        pinnedViseme === 'viseme_PP' ? 0.0 :
        pinnedViseme === 'viseme_FF' ? 0.18 :
        pinnedViseme === 'viseme_SS' ? 0.2 :
        pinnedViseme === 'viseme_TH' ? 0.28 :
        pinnedViseme === 'viseme_CH' ? 0.3 :
        pinnedViseme === 'viseme_DD' || pinnedViseme === 'viseme_nn' || pinnedViseme === 'viseme_RR' ? 0.36 :
        pinnedViseme === 'viseme_I' ? 0.38 :
        pinnedViseme === 'viseme_U' ? 0.44 :
        pinnedViseme === 'viseme_kk' ? 0.5 :
        pinnedViseme === 'viseme_E' ? 0.58 :
        pinnedViseme === 'viseme_O' ? 0.65 : 0.92;
      targetMorphs.browInnerUp = 0.55;
      activeViseme = pinnedViseme;
      activeChar = pinnedViseme.replace('viseme_', '');
      // Apply instantly for pinned inspection!
      Object.assign(currentMorphs, targetMorphs);
    } else if (currentState === 'speaking') {
      speechClock += dt;
      const extSub = options.getSubtitleText?.() ?? '';
      if (extSub && extSub !== lastExternalSubtitle) {
        // Align phoneme sequence strictly to the newly streamed suffix so words never replay from start
        const delta =
          extSub.startsWith(lastExternalSubtitle) && lastExternalSubtitle.length > 0
            ? extSub.slice(lastExternalSubtitle.length)
            : extSub;
        lastExternalSubtitle = extSub;
        if (delta.trim()) {
          externalSubTimeline = textToHindiEnglishVisemes(delta);
          externalSubClock = 0;
        }
      }
      externalSubClock += dt;

      const aiAnalyser = options.getAiAnalyser?.();
      if (aiAnalyser) {
        const audioSample = classifyAudioToVisemes(aiAnalyser, audioFreqBuf);
        if (audioSample.energy > 0.05) {
          targetMorphs = { ...audioSample.target };
          activeViseme = audioSample.dominant;
          activeChar = audioSample.dominant.replace('viseme_', '');
          // Blend live Hindi/English subtitle phoneme articulation gated by real voice energy!
          if (lastExternalSubtitle && externalSubClock <= externalSubTimeline.totalDurationSec + 0.15) {
            const txtSample = sampleTimelineMorphs(externalSubTimeline, externalSubClock);
            for (const k of Object.keys(targetMorphs) as Array<keyof MindyMorphWeights>) {
              if (k === 'eyeBlinkLeft' || k === 'eyeBlinkRight') continue;
              if (k === 'jawOpen') {
                targetMorphs[k] = Math.min(0.95, Math.max(audioSample.target.jawOpen, txtSample.target.jawOpen * audioSample.energy * 1.15));
              } else if (k === 'browInnerUp') {
                targetMorphs[k] = Math.min(1, Math.max(audioSample.target.browInnerUp, txtSample.target.browInnerUp * audioSample.energy));
              } else {
                targetMorphs[k] = Math.min(1, audioSample.target[k] * 0.48 + txtSample.target[k] * audioSample.energy * 0.92);
              }
            }
            if (txtSample.activeCue?.viseme && txtSample.activeCue.viseme !== 'sil') {
              activeViseme = txtSample.activeCue.viseme;
              activeChar = txtSample.activeCue.label;
            }
          }
        } else {
          // Real audio is silent between words -> softly rest closed lips!
          targetMorphs.viseme_PP = 0.25;
          activeViseme = 'sil';
          activeChar = '';
        }
      } else {
        const sample = sampleTimelineMorphs(
          lastExternalSubtitle ? externalSubTimeline : speechTimeline,
          simOverride !== null ? t : lastExternalSubtitle ? externalSubClock : speechClock
        );
        targetMorphs = sample.target;
        activeViseme = sample.activeCue?.viseme ?? 'sil';
        activeChar = sample.activeCue?.label ?? '';
      }

      if (simOverride !== null) {
        Object.assign(currentMorphs, targetMorphs);
      } else {
        smoothMorphWeights(currentMorphs, targetMorphs, dt, 24);
      }
    } else {
      lastExternalSubtitle = '';
      if (simOverride !== null) {
        Object.assign(currentMorphs, targetMorphs);
      } else {
        smoothMorphWeights(currentMorphs, targetMorphs, dt, 18);
      }
    }

    // Natural Blink + Independent Left/Right Emote Winks -> eyeBlinkLeft & eyeBlinkRight!
    if (simOverride === null && t >= nextBlinkAt) {
      blinkProg += dt * 11;
      if (blinkProg >= Math.PI) {
        blinkProg = 0;
        nextBlinkAt = t + 2.6 + Math.random() * 2.8;
      }
    }
    const autoBlink = currentState === 'sleeping' ? 0.92 : simOverride === null ? Math.sin(blinkProg) : 0;
    currentMorphs.eyeBlinkLeft = Math.max(autoBlink, emoteEval?.winkLeft ?? 0);
    currentMorphs.eyeBlinkRight = Math.max(autoBlink, emoteEval?.winkRight ?? 0);

    // 3. Apply All 14 Oculus Visemes + jawOpen to Sculpted Human Lips, Upper/Lower Teeth & Tongue!
    const m = currentMorphs;
    const wPP = m.viseme_PP;
    const wFF = m.viseme_FF;
    const wTH = m.viseme_TH;
    const wDD = m.viseme_DD;
    const wNN = m.viseme_nn;
    const wKK = m.viseme_kk;
    const wSS = m.viseme_SS;
    const wCH = m.viseme_CH;
    const wRR = m.viseme_RR;
    const wAA = m.viseme_aa;
    const wE = m.viseme_E;
    const wI = m.viseme_I;
    const wO = m.viseme_O;
    const wU = m.viseme_U;

    const roundness = Math.min(1, wO * 0.85 + wU * 1.15 + wRR * 0.45 + wCH * 0.35);
    const wideness = Math.min(1, wE * 0.85 + wI * 1.0 + wSS * 0.72 + (emoteEval?.smileBoost ?? 0) * 0.14);
    const effectiveOpen = Math.max(0, m.jawOpen * (1 - wPP * 0.96));

    const widthScale = Math.max(0.56, 1.0 + wideness * 0.17 - roundness * 0.38 - wPP * 0.08);
    const puckerZ = roundness * 0.017 + wCH * 0.008 + effectiveOpen * 0.005 - wPP * 0.006;
    const jawDrop = effectiveOpen * 0.042 + wO * 0.008;
    const upperLift = wFF * 0.007 + wSS * 0.004 + wI * 0.004 + effectiveOpen * 0.002 - wPP * 0.004;
    // FF tucks lower lip cleanly UNDER upper teeth!
    const lowerTuckZ = -wFF * 0.015;
    const lowerLiftFF = wFF * 0.009;

    upperLipPivot.position.set(0, upperLift, puckerZ);
    upperLipPivot.scale.set(
      widthScale,
      1.0 + effectiveOpen * 0.12 + wU * 0.25 - wPP * 0.12,
      1.0 + roundness * 0.2
    );

    lowerLipPivot.position.set(0, -jawDrop + lowerLiftFF + wPP * 0.004, puckerZ * 0.86 + lowerTuckZ);
    lowerLipPivot.scale.set(
      widthScale,
      1.0 + effectiveOpen * 0.18 + roundness * 0.28 - wPP * 0.12,
      1.0 + roundness * 0.22
    );

    const isClosed = effectiveOpen < 0.08 && wFF < 0.35 && wSS < 0.35;
    lipCreaseMesh.visible = isClosed;
    lipCreaseMesh.scale.set(widthScale, 1.0 + wPP * 0.25, 1.0);

    innerMouthGroup.visible = !isClosed;
    if (!isClosed) {
      innerMouthGroup.scale.set(
        Math.max(0.52, widthScale * 1.15),
        Math.max(0.26, effectiveOpen * 0.92 + wFF * 0.22 + wSS * 0.26 + wO * 0.16),
        1.0
      );
      innerMouthGroup.position.set(0, -jawDrop * 0.4 + upperLift * 0.3, -0.002 + puckerZ * 0.45);

      // Upper teeth visible on FF, SS, I, E, TH, DD, aa (hidden on deep rounded U!)
      upperTeeth.visible = wU < 0.65 && (wFF > 0.2 || wSS > 0.2 || wTH > 0.2 || wI > 0.2 || effectiveOpen > 0.22);
      upperTeeth.position.set(0, 0.017 - wFF * 0.004, 0.008 + wFF * 0.006);

      // Separate Lower Teeth cleanly exposed on SS / CH / I / E / wide aa!
      lowerTeeth.visible = wSS > 0.25 || wCH > 0.3 || wI > 0.35 || (effectiveOpen > 0.55 && wU < 0.4);
      lowerTeeth.position.set(0, wSS > 0.35 ? -0.002 : -0.018, 0.006);

      // Articulated Tongue: peeks forward on TH, curls UP on DD/nn/RR, pulls back on kk!
      const tongueLift = wDD * 0.018 + wNN * 0.016 + wRR * 0.015 + wTH * 0.012;
      const tongueForward = wTH * 0.016 - wKK * 0.01;
      tonguePivot.visible = wSS < 0.6 && wFF < 0.6;
      tonguePivot.position.set(0, -0.02 + tongueLift, 0.008 + tongueForward);
      tonguePivot.rotation.x = -(wDD + wRR + wNN) * 0.38;
    }
    underLipShadow.position.y = -0.032 - jawDrop * 0.92;

    // 4. Articulated Arms + 5-Finger Hand Poses!
    if (runBlend > 0.02) {
      const s = Math.sin(runCycle);
      applyArmPose(leftArm, {
        shX: (-s * 0.92 - 0.08) * runBlend, shY: 0, shZ: -0.22, shOrder: 'XYZ',
        elX: (-1.18 - Math.max(0, s) * 0.26) * runBlend, elY: 0, elZ: 0, elOrder: 'XYZ',
        haX: 0, haY: 0, haZ: 0, haOrder: 'XYZ',
        fingers: 'fist',
      });
      applyArmPose(rightArm, {
        shX: (s * 0.92 - 0.08) * runBlend, shY: 0, shZ: 0.22, shOrder: 'XYZ',
        elX: (-1.18 - Math.max(0, -s) * 0.26) * runBlend, elY: 0, elZ: 0, elOrder: 'XYZ',
        haX: 0, haY: 0, haZ: 0, haOrder: 'XYZ',
        fingers: 'fist',
      });
    } else if (emoteEval) {
      applyArmPose(leftArm, emoteEval.leftArm);
      applyArmPose(rightArm, emoteEval.rightArm);
    } else if (currentState === 'speaking') {
      const emp = currentMorphs.browInnerUp;
      applyArmPose(leftArm, {
        shX: -0.38 + Math.cos(t * 3.5) * 0.18, shY: 0, shZ: -0.25 - Math.sin(t * 4.0) * (0.14 + emp * 0.12), shOrder: 'XYZ',
        elX: -0.64 - emp * 0.24, elY: 0, elZ: -0.15, elOrder: 'XYZ',
        haX: 0, haY: 0, haZ: Math.sin(t * 5.0) * 0.14, haOrder: 'XYZ',
        fingers: 'open',
      });
      applyArmPose(rightArm, {
        shX: -0.32 + Math.sin(t * 3.0) * 0.16, shY: 0, shZ: 0.25 + Math.cos(t * 3.6) * (0.14 + emp * 0.1), shOrder: 'XYZ',
        elX: -0.58 - emp * 0.2, elY: 0, elZ: 0.15, elOrder: 'XYZ',
        haX: 0, haY: 0, haZ: -Math.sin(t * 4.6) * 0.12, haOrder: 'XYZ',
        fingers: 'open',
      });
    } else {
      applyArmPose(leftArm, {
        shX: -0.06, shY: 0, shZ: -0.19 - Math.sin(t * 1.9) * 0.03, shOrder: 'XYZ',
        elX: -0.16, elY: 0, elZ: -0.08, elOrder: 'XYZ',
        haX: 0, haY: 0, haZ: 0, haOrder: 'XYZ',
        fingers: 'relaxed',
      });
      applyArmPose(rightArm, {
        shX: -0.16, shY: 0, shZ: 0.22 + Math.sin(t * 1.9) * 0.03, shOrder: 'XYZ',
        elX: -0.42, elY: 0, elZ: 0.28, elOrder: 'XYZ',
        haX: 0, haY: 0, haZ: 0, haOrder: 'XYZ',
        fingers: 'relaxed',
      });
    }

    // 5. Secondary Physics: Bun, Wisps & Hoodie Drawstrings
    const bounceVel = runBlend * Math.sin(runCycle * 2) * 0.14;
    bunPivot.rotation.x = -bounceVel + Math.sin(t * 2.3) * 0.02;
    bunPivot.rotation.z = Math.cos(t * 1.7) * 0.025 + runBlend * Math.sin(runCycle) * 0.08;

    leftWisp.rotation.z = Math.sin(t * 2.2) * 0.035 + runBlend * 0.18;
    rightWisp.rotation.z = -Math.sin(t * 2.2 + 0.5) * 0.035 - runBlend * 0.18;
    leftWisp.rotation.x = runBlend * 0.28;
    rightWisp.rotation.x = runBlend * 0.28;

    leftCord.rotation.x = runBlend * 0.42 + Math.sin(t * 3.1) * 0.02;
    rightCord.rotation.x = runBlend * 0.42 + Math.cos(t * 2.8) * 0.02;
    leftCord.rotation.z = runBlend * Math.sin(runCycle) * 0.2;
    rightCord.rotation.z = -runBlend * Math.sin(runCycle) * 0.2;

    // 6. Expressive Head, Gaze, Independent Left/Right Eye Blinks/Winks, Nose & Brows!
    const emphasis = currentMorphs.browInnerUp;
    const curiosity = currentState === 'speaking' ? Math.sin(t * 1.7) : currentState === 'listening' ? 0.65 : 0;
    const listenTilt = currentState === 'listening' ? 0.1 : 0;
    const speakNodX = currentState === 'speaking' ? -emphasis * 0.06 + Math.sin(t * 3.8) * 0.025 : 0;
    const speakTiltZ = currentState === 'speaking' ? curiosity * 0.05 : 0;

    headGroup.rotation.y =
      (emoteEval?.headY ?? 0) +
      currentLook.x * 0.22 * (1 - runBlend) +
      (currentState === 'thinking' ? Math.sin(t * 1.8) * 0.18 : 0) +
      pelvisTwistY * 0.65;
    headGroup.rotation.x =
      (emoteEval?.headX ?? 0) - currentLook.y * 0.12 * (1 - runBlend) + speakNodX - bodyLeanX * 0.62;
    headGroup.rotation.z =
      (emoteEval?.headZ ?? 0) + listenTilt + speakTiltZ + Math.sin(t * 1.6) * 0.02;

    const saccX = currentState === 'speaking' ? Math.sin(t * 2.7) * 0.008 + Math.sin(t * 6.3) * 0.003 : 0;
    const saccY = currentState === 'speaking' ? Math.cos(t * 3.2) * 0.006 : 0;
    const gX = (emoteEval?.gazeX ?? currentLook.x) * 0.015 + saccX;
    const gY = (emoteEval?.gazeY ?? currentLook.y) * 0.012 + saccY;
    leftEye.irisPivot.position.set(gX, gY, 0);
    rightEye.irisPivot.position.set(gX, gY, 0);

    // Independent Left & Right Eye Blinks / Playful Winks (`eyeBlinkLeft`, `eyeBlinkRight`)!
    const bL = currentMorphs.eyeBlinkLeft;
    const bR = currentMorphs.eyeBlinkRight;
    leftEye.lidPivot.visible = bL > 0.06;
    rightEye.lidPivot.visible = bR > 0.06;
    if (bL > 0.06) leftEye.lidPivot.rotation.x = -1.15 + bL * 1.32;
    if (bR > 0.06) rightEye.lidPivot.rotation.x = -1.15 + bR * 1.32;

    const happySquint = Math.max((emoteEval?.smileBoost ?? 0) * 0.55, currentState === 'speaking' ? emphasis * 0.45 : 0);
    leftEye.eyeSocket.scale.y = 1.0 - happySquint * 0.07;
    rightEye.eyeSocket.scale.y = 1.0 - happySquint * 0.07;

    // Eyebrows (`browInnerUp` + emote nuance!)
    const leftBrowLift =
      (emoteEval?.browLiftL ?? 0) +
      emphasis * 0.036 +
      Math.max(0, curiosity) * 0.014 +
      (currentState === 'listening' ? 0.016 : 0);
    const rightBrowLift =
      (emoteEval?.browLiftR ?? 0) +
      emphasis * 0.036 +
      Math.max(0, -curiosity) * 0.014 +
      (currentState === 'listening' ? 0.012 : 0);
    leftEye.browPivot.position.y = 0.132 + leftBrowLift * 0.65;
    rightEye.browPivot.position.y = 0.132 + rightBrowLift * 0.65;
    leftEye.browPivot.rotation.z = emphasis * 0.14 + curiosity * 0.04;
    rightEye.browPivot.rotation.z = -emphasis * 0.14 + curiosity * 0.04;

    // Sound-reactive Nose lift & nostril micro-pulse!
    const nosePulse = emphasis * 0.08 + (emoteEval?.smileBoost ?? 0) * 0.04;
    noseGroup.position.y = -0.072 + nosePulse * 0.075;
    noseGroup.scale.set(1.0 + nosePulse * 0.72, 1.0 - nosePulse * 0.2, 1.0 + nosePulse * 0.25);

    // Blush cheek warmth boost!
    const cheekBoost = Math.max(emphasis, (emoteEval?.smileBoost ?? 0) * 0.8);
    blushMat.opacity = 0.74 + cheekBoost * 0.24;
    blushPatches.forEach((bp) => {
      bp.position.y = -0.092 + cheekBoost * 0.012;
      bp.scale.setScalar(1.0 + cheekBoost * 0.06);
    });

    stageRings.forEach((ring, i) => {
      const p = 1 + Math.sin(t * 1.6 - i * 0.8) * 0.02;
      ring.scale.set(p, p, 1);
    });
    floatItems.forEach((it) => {
      it.mesh.position.y = it.baseY + Math.sin(t * it.speed + it.phase) * 0.085;
      it.mesh.rotation.y += dt * it.rotSpeed * 0.4;
    });

    // Emit throttled HUD telemetry (~15 Hz)
    if (telemetryCb && (simOverride !== null || t - lastTelemetrySent > 0.06)) {
      lastTelemetrySent = t;
      telemetryCb({
        activeViseme,
        activeChar,
        activeEmote,
        morphs: { ...currentMorphs },
      });
    }

    renderer.render(scene, camera);
  };

  let rafId = 0;
  let lastNow = performance.now();
  const loop = (now: number) => {
    rafId = requestAnimationFrame(loop);
    if (simOverride !== null) return;
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    elapsed += dt;
    applyFrameAt(dt, elapsed);
  };
  rafId = requestAnimationFrame(loop);

  return {
    setState(s: MindyState) {
      currentState = s;
      if (s === 'speaking') {
        pinnedViseme = null;
        speechClock = 0;
      }
    },
    setSpeechText(text: string) {
      speechText = text;
      speechTimeline = textToHindiEnglishVisemes(text);
      speechClock = 0;
    },
    setPinnedViseme(v: OculusVisemeName | null) {
      pinnedViseme = v;
      if (v) {
        entranceActive = false;
        activeEmote = 'none';
        emotePinnedProgress = null;
        currentState = 'speaking';
      }
      applyFrameAt(0.016, elapsed);
    },
    playEmote,
    setEmoteProgress(emote, progress) {
      entranceActive = false;
      activeEmote = emote;
      emotePinnedProgress = progress;
      lastBurstKey = '';
      simOverride = progress * EMOTE_META[emote].duration;
      // Pre-step VFX particles cleanly if this emote spawns a burst so hearts/stars shine visibly!
      const evalPeek = evaluateEmote(emote, progress, simOverride);
      vfxPool.forEach((p) => { p.life = 0; p.mesh.visible = false; });
      if (evalPeek.vfxBurst) {
        spawnVfxBurst(evalPeek.vfxBurst, 0, evalPeek.posY, 0);
        for (let k = 0; k < 10; k++) {
          vfxPool.forEach((p) => {
            if (p.life > 0) {
              p.life -= 0.03;
              p.vel.y -= 1.25 * 0.03;
              p.mesh.position.addScaledVector(p.vel, 0.03);
              p.mesh.rotation.y += p.spin * 0.03;
            }
          });
        }
        lastBurstKey = `${emote}:${evalPeek.vfxBurst}`;
      }
      applyFrameAt(0.016, simOverride);
    },
    replayEntrance() {
      simOverride = null;
      emotePinnedProgress = null;
      activeEmote = 'none';
      entranceActive = true;
      entranceElapsed = 0;
      lastBurstKey = '';
    },
    triggerAction,
    setCameraPreset(preset) {
      if (preset === 'stage') {
        targetYaw = 0; targetPitch = 0.04; baseCamDist = 6.3; baseCamY = 0.3; camTarget.set(0, -0.05, 0);
      } else if (preset === 'closeup') {
        targetYaw = 0.06; targetPitch = 0.05; baseCamDist = 2.02; baseCamY = 0.72; camTarget.set(0, 0.56, 0.06);
      } else if (preset === 'side') {
        targetYaw = 1.28; targetPitch = 0.06; baseCamDist = 4.65; baseCamY = 0.22; camTarget.set(0, 0.05, 0);
      } else if (preset === 'back') {
        targetYaw = 2.95; targetPitch = 0.1; baseCamDist = 4.55; baseCamY = 0.32; camTarget.set(0, 0.1, 0);
      } else if (preset === 'run_shot') {
        targetYaw = 1.18; targetPitch = 0.06; baseCamDist = 4.4; baseCamY = 0.08; camTarget.set(-0.2, -0.22, -2.55);
      }
      orbitYaw = targetYaw;
      orbitPitch = targetPitch;
    },
    setSimulatedTime(sec: number) {
      simOverride = sec;
      emotePinnedProgress = null;
      entranceActive = sec < ENTRANCE_WAVE_END;
      entranceElapsed = sec;
      elapsed = sec;
      applyFrameAt(0.016, sec);
    },
    onTelemetry(cb) {
      telemetryCb = cb;
    },
    renderNow() {
      applyFrameAt(0.016, elapsed);
    },
    dispose() {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', handleContextLost, false);
      if (interactive) {
        canvas.removeEventListener('pointerdown', handleDown);
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
      }
      disposables.forEach((d) => { try { d.dispose(); } catch {} });
      renderer.dispose();
    },
  };
}
