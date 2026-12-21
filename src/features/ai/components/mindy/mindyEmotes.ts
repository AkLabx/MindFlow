/**
 * Free Fire–Style Fixed Choreographed Emote Library for Mindy 3D!
 * Every emote drives full humanoid body joints, articulated 5-finger hand poses,
 * facial expressions (winks, brow lifts, smiles), and 3D VFX bursts.
 */

export type MindyEmoteId =
  | 'none'
  | 'wave'
  | 'victory_dance'
  | 'namaste_bow'
  | 'heart_pop'
  | 'thumbs_up'
  | 'thinking_chin'
  | 'peace_pose'
  | 'hero_spin';

export type HandFingerPose = 'open' | 'relaxed' | 'fist' | 'thumb_up' | 'peace_v' | 'flat_namaste' | 'chin_rest';

export interface ArmPose {
  shX: number;
  shY: number;
  shZ: number;
  shOrder?: 'XYZ' | 'ZYX';
  elX: number;
  elY: number;
  elZ: number;
  elOrder?: 'XYZ' | 'ZYX';
  haX: number;
  haY: number;
  haZ: number;
  haOrder?: 'XYZ' | 'YXZ' | 'ZYX';
  fingers: HandFingerPose;
}

export interface LegPose {
  hipX: number;
  hipZ: number;
  kneeX: number;
  ankleX: number;
}

export interface EmoteEvaluation {
  duration: number;
  posX: number;
  posY: number;
  bodyYaw: number;
  pelvisYaw: number;
  pelvisTiltZ: number;
  spineLeanX: number;
  spineTwistY: number;
  headX: number;
  headY: number;
  headZ: number;
  gazeX: number;
  gazeY: number;
  winkLeft: number;
  winkRight: number;
  browLiftL: number;
  browLiftR: number;
  smileBoost: number;
  leftArm: ArmPose;
  rightArm: ArmPose;
  leftLeg: LegPose;
  rightLeg: LegPose;
  vfxBurst?: 'hearts' | 'stars' | 'sparkles';
}

export const EMOTE_META: Record<Exclude<MindyEmoteId, 'none'>, { label: string; duration: number }> = {
  wave: { label: '👋 Hi Wave', duration: 2.2 },
  victory_dance: { label: '🕺 Victory Groove', duration: 3.4 },
  namaste_bow: { label: '🙏 Namaste', duration: 2.8 },
  heart_pop: { label: '💖 Heart Toss', duration: 2.6 },
  thumbs_up: { label: '👍 Super Job', duration: 2.5 },
  thinking_chin: { label: '🤔 Deep Think', duration: 3.0 },
  peace_pose: { label: '✌️ Cute Peace', duration: 2.7 },
  hero_spin: { label: '⭐ Booyah Spin', duration: 2.5 },
};

function env(p: number, rise = 0.18, fall = 0.2): number {
  if (p < rise) return p / rise;
  if (p > 1 - fall) return (1 - p) / fall;
  return 1;
}

function smoothEnv(p: number, rise = 0.18, fall = 0.2): number {
  const e = Math.max(0, Math.min(1, env(p, rise, fall)));
  return e * e * (3 - 2 * e);
}

const REST_LEFT_ARM: ArmPose = {
  shX: -0.06, shY: 0, shZ: -0.19, shOrder: 'XYZ',
  elX: -0.16, elY: 0, elZ: -0.08, elOrder: 'XYZ',
  haX: 0, haY: 0, haZ: 0, haOrder: 'XYZ',
  fingers: 'relaxed',
};

const REST_RIGHT_ARM: ArmPose = {
  shX: -0.14, shY: 0, shZ: 0.22, shOrder: 'XYZ',
  elX: -0.4, elY: 0, elZ: 0.26, elOrder: 'XYZ',
  haX: 0, haY: 0, haZ: 0, haOrder: 'XYZ',
  fingers: 'relaxed',
};

const REST_LEG_L: LegPose = { hipX: 0, hipZ: -0.04, kneeX: 0, ankleX: 0 };
const REST_LEG_R: LegPose = { hipX: 0, hipZ: 0.04, kneeX: 0, ankleX: 0 };

/**
 * Evaluates a Free Fire–style fixed choreographed emote at normalized progress `p` (0..1).
 * Note coordinate conventions in Mindy's character space (+Z faces camera, -X is viewer-LEFT):
 *  - `leftArm` is viewer-LEFT (character's physical right arm)
 *  - `rightArm` is viewer-RIGHT (character's physical left arm)
 */
export function evaluateEmote(emote: Exclude<MindyEmoteId, 'none'>, p: number, t: number): EmoteEvaluation {
  const duration = EMOTE_META[emote].duration;
  const e = smoothEnv(p, 0.16, 0.18);

  const base: EmoteEvaluation = {
    duration,
    posX: 0,
    posY: 0,
    bodyYaw: 0,
    pelvisYaw: 0,
    pelvisTiltZ: 0,
    spineLeanX: 0,
    spineTwistY: 0,
    headX: 0,
    headY: 0,
    headZ: 0,
    gazeX: 0,
    gazeY: 0,
    winkLeft: 0,
    winkRight: 0,
    browLiftL: 0,
    browLiftR: 0,
    smileBoost: 0,
    leftArm: { ...REST_LEFT_ARM },
    rightArm: { ...REST_RIGHT_ARM },
    leftLeg: { ...REST_LEG_L },
    rightLeg: { ...REST_LEG_R },
  };

  if (emote === 'wave') {
    base.posY = Math.sin(p * Math.PI * 2) * 0.025 * e;
    base.headZ = -0.06 * e;
    base.browLiftL = 0.018 * e;
    base.browLiftR = 0.018 * e;
    base.smileBoost = 0.7 * e;
    base.leftArm = {
      shX: -0.56 * e, shY: 0, shZ: -1.72 * e - 0.18 * (1 - e), shOrder: 'ZYX',
      elX: -0.26 * e, elY: 0, elZ: -0.92 * e + Math.sin(t * 10.5) * 0.18 * e, elOrder: 'ZYX',
      haX: 0.2 * e, haY: 0.85 * e, haZ: Math.sin(t * 11.2) * 0.22 * e, haOrder: 'YXZ',
      fingers: 'open',
    };
    return base;
  }

  if (emote === 'victory_dance') {
    // Rhythmic Free Fire celebratory dance groove!
    const beat = p * Math.PI * 6; // 3 full lively double-bounce cycles
    const sway = Math.sin(beat);
    const bounce = Math.abs(Math.sin(beat));
    base.posX = sway * 0.12 * e;
    base.posY = bounce * 0.09 * e;
    base.pelvisTiltZ = sway * 0.14 * e;
    base.pelvisYaw = sway * 0.22 * e;
    base.spineTwistY = -sway * 0.26 * e;
    base.headZ = -sway * 0.12 * e;
    base.headX = Math.sin(beat * 2) * 0.07 * e;
    base.browLiftL = 0.024 * e;
    base.browLiftR = 0.024 * e;
    base.smileBoost = 1.0 * e;

    // Alternating celebratory fist pumps in front!
    const lPump = (0.5 + 0.5 * Math.sin(beat)) * e;
    const rPump = (0.5 - 0.5 * Math.sin(beat)) * e;
    base.leftArm = {
      shX: -0.75 * e - lPump * 0.5, shY: 0, shZ: -0.85 * e - lPump * 0.95, shOrder: 'ZYX',
      elX: -0.35 * e, elY: 0, elZ: -0.75 * e - lPump * 0.35, elOrder: 'ZYX',
      haX: 0, haY: 0.5 * e, haZ: sway * 0.22 * e, haOrder: 'YXZ',
      fingers: 'fist',
    };
    base.rightArm = {
      shX: -0.75 * e - rPump * 0.5, shY: 0, shZ: 0.85 * e + rPump * 0.95, shOrder: 'ZYX',
      elX: -0.35 * e, elY: 0, elZ: 0.75 * e + rPump * 0.35, elOrder: 'ZYX',
      haX: 0, haY: -0.5 * e, haZ: -sway * 0.22 * e, haOrder: 'YXZ',
      fingers: 'fist',
    };
    base.leftLeg = { hipX: -bounce * 0.25 * e, hipZ: -0.06, kneeX: bounce * 0.45 * e, ankleX: 0 };
    base.rightLeg = { hipX: -(1 - bounce) * 0.2 * e, hipZ: 0.06, kneeX: (1 - bounce) * 0.38 * e, ankleX: 0 };
    if (p > 0.18 && p < 0.72) base.vfxBurst = 'stars';
    return base;
  }

  if (emote === 'namaste_bow') {
    // Warm respectful Indian Namaste: palms & fingertips pressed flush at heart/chest (x=0) + gentle bow + peaceful blink!
    const bow = smoothEnv(p, 0.28, 0.28);
    base.spineLeanX = 0.2 * bow;
    base.headX = 0.14 * bow;
    base.winkLeft = bow > 0.5 ? ((bow - 0.5) / 0.5) * 0.95 : 0;
    base.winkRight = base.winkLeft;
    base.smileBoost = 0.85 * e;
    const inv = 1 - e;
    // Exact FK-solved Euler angles placing inner palms flush at x=±0.005 (z=0.335, y=0.355) & fingertips meeting at x=±0.001 (y=0.491)!
    base.leftArm = {
      shX: -0.06 * inv + -1.0066 * e, shY: -0.0393 * e, shZ: -0.19 * inv + 0.0248 * e, shOrder: 'XYZ',
      elX: -0.16 * inv + -0.3447 * e, elY: -0.175 * e, elZ: -0.08 * inv + 1.14 * e, elOrder: 'XYZ',
      haX: 1.0068 * e, haY: 2.4874 * e, haZ: -0.7995 * e, haOrder: 'YXZ',
      fingers: 'flat_namaste',
    };
    base.rightArm = {
      shX: -0.14 * inv + -1.0066 * e, shY: 0.0393 * e, shZ: 0.22 * inv + -0.0248 * e, shOrder: 'XYZ',
      elX: -0.4 * inv + -0.3447 * e, elY: 0.175 * e, elZ: 0.26 * inv + -1.14 * e, elOrder: 'XYZ',
      haX: 1.0068 * e, haY: -2.4874 * e, haZ: 0.7995 * e, haOrder: 'YXZ',
      fingers: 'flat_namaste',
    };
    if (p > 0.35 && p < 0.75) base.vfxBurst = 'sparkles';
    return base;
  }

  if (emote === 'heart_pop') {
    // Cute Free Fire Heart Kiss / Toss: palm comes near lips then gracefully opens forward with wink & floating 3D hearts!
    const kissPhase = p < 0.44 ? smoothEnv(p / 0.44, 0.35, 0.1) : 0;
    const tossPhase = p >= 0.4 ? smoothEnv((p - 0.4) / 0.6, 0.18, 0.28) : 0;
    base.headZ = -0.1 * e;
    base.headY = 0.1 * tossPhase;
    base.winkRight = tossPhase > 0.2 ? Math.min(1, tossPhase * 1.15) : kissPhase * 0.5;
    base.browLiftL = 0.022 * tossPhase;
    base.smileBoost = 1.0 * e;

    base.leftArm = {
      shX: (-1.05 * kissPhase - 1.25 * tossPhase) * e,
      shY: 0.22 * kissPhase,
      shZ: (-0.52 * kissPhase - 0.36 * tossPhase) * e,
      shOrder: 'XYZ',
      elX: (-1.45 * kissPhase - 0.35 * tossPhase) * e,
      elY: 0,
      elZ: 0.45 * kissPhase - 0.15 * tossPhase,
      elOrder: 'XYZ',
      haX: 0.35 * tossPhase,
      haY: 0.45 * tossPhase,
      haZ: 0,
      haOrder: 'YXZ',
      fingers: 'open',
    };
    base.rightArm = {
      shX: -0.12 * e, shY: 0, shZ: 0.58 * e, shOrder: 'XYZ',
      elX: -0.35 * e, elY: 0, elZ: -0.95 * e, elOrder: 'XYZ',
      haX: 0, haY: 0, haZ: 0, haOrder: 'XYZ',
      fingers: 'relaxed',
    };
    if (p > 0.42 && p < 0.78) base.vfxBurst = 'hearts';
    return base;
  }

  if (emote === 'thumbs_up') {
    // Confident "Super Job!" pose: left hand on hip, viewer-left arm forward with unmistakable THUMB UP!
    base.bodyYaw = 0.16 * e;
    base.headY = -0.12 * e;
    base.headZ = -0.06 * e;
    base.browLiftL = 0.026 * e;
    base.browLiftR = 0.026 * e;
    base.smileBoost = 0.95 * e;
    base.leftArm = {
      shX: -1.16 * e, shY: -0.1 * e, shZ: -0.38 * e, shOrder: 'XYZ',
      elX: -0.78 * e, elY: 0, elZ: 0.06 * e, elOrder: 'XYZ',
      haX: -0.08 * e, haY: -0.25 * e, haZ: -1.55 * e, haOrder: 'YXZ',
      fingers: 'thumb_up',
    };
    base.rightArm = {
      shX: -0.08 * e, shY: 0, shZ: 0.62 * e, shOrder: 'XYZ',
      elX: -0.22 * e, elY: 0, elZ: -1.05 * e, elOrder: 'XYZ',
      haX: 0, haY: 0, haZ: 0, haOrder: 'XYZ',
      fingers: 'fist',
    };
    base.leftLeg = { hipX: -0.14 * e, hipZ: -0.08 * e, kneeX: 0.16 * e, ankleX: 0 };
    base.rightLeg = { hipX: 0.08 * e, hipZ: 0.06 * e, kneeX: 0, ankleX: 0 };
    if (p > 0.25 && p < 0.72) base.vfxBurst = 'stars';
    return base;
  }

  if (emote === 'thinking_chin') {
    // Classic curious "Deep Think" pose: hand resting right under her chin, eyes looking up-left, raised left brow!
    base.headZ = 0.15 * e;
    base.headX = -0.06 * e;
    base.headY = -0.12 * e;
    base.gazeX = -0.75 * e;
    base.gazeY = 0.65 * e;
    base.browLiftL = 0.032 * e;
    base.browLiftR = -0.008 * e;
    base.leftArm = {
      shX: -1.24 * e, shY: 0.28 * e, shZ: -0.24 * e, shOrder: 'XYZ',
      elX: -1.96 * e, elY: 0, elZ: 0.45 * e, elOrder: 'XYZ',
      haX: 0.28 * e, haY: 0.35 * e, haZ: 0.15 * e, haOrder: 'YXZ',
      fingers: 'chin_rest',
    };
    base.rightArm = {
      shX: -0.48 * e, shY: -0.25 * e, shZ: 0.28 * e, shOrder: 'XYZ',
      elX: -1.16 * e, elY: 0, elZ: -0.82 * e, elOrder: 'XYZ',
      haX: 0, haY: 0, haZ: 0, haOrder: 'XYZ',
      fingers: 'relaxed',
    };
    return base;
  }

  if (emote === 'peace_pose') {
    // Stylish anime/Free Fire Cute V-Sign Victory Pose + quick playful hop & wink!
    const hop = p < 0.26 ? Math.sin((p / 0.26) * Math.PI) * 0.22 : 0;
    base.posY = hop;
    base.bodyYaw = -0.18 * e;
    base.pelvisTiltZ = 0.1 * e;
    base.headZ = -0.14 * e;
    base.headY = 0.16 * e;
    base.winkLeft = p > 0.24 && p < 0.82 ? Math.min(1, e * 1.2) : 0;
    base.browLiftR = 0.025 * e;
    base.smileBoost = 1.0 * e;

    // Viewer-left hand raised cleanly in front of cheek flashing a crisp V-sign!
    base.leftArm = {
      shX: -0.58 * e, shY: 0, shZ: -1.62 * e - 0.18 * (1 - e), shOrder: 'ZYX',
      elX: -0.28 * e, elY: 0, elZ: -1.04 * e, elOrder: 'ZYX',
      haX: 0.18 * e, haY: 0.88 * e, haZ: 0.15 * e, haOrder: 'YXZ',
      fingers: 'peace_v',
    };
    base.rightArm = {
      shX: -0.1 * e, shY: 0, shZ: 0.65 * e, shOrder: 'XYZ',
      elX: -0.22 * e, elY: 0, elZ: -1.05 * e, elOrder: 'XYZ',
      haX: 0, haY: 0, haZ: 0, haOrder: 'XYZ',
      fingers: 'relaxed',
    };
    // Stylish knee pop
    base.rightLeg = { hipX: -0.35 * e, hipZ: 0.1 * e, kneeX: 0.68 * e, ankleX: 0.25 * e };
    if (p > 0.24 && p < 0.72) base.vfxBurst = 'sparkles';
    return base;
  }

  // hero_spin (⭐ Free Fire "BOOYAH!" Jump Spin + Hero Victory Fist Raise!)
  if (p < 0.16) {
    // Anticipation crouch
    const c = p / 0.16;
    base.posY = -0.12 * c;
    base.spineLeanX = 0.22 * c;
    base.leftLeg = { hipX: -0.45 * c, hipZ: -0.08, kneeX: 0.88 * c, ankleX: -0.25 * c };
    base.rightLeg = { hipX: -0.45 * c, hipZ: 0.08, kneeX: 0.88 * c, ankleX: -0.25 * c };
    base.leftArm = { ...REST_LEFT_ARM, shX: 0.55 * c, shZ: -0.45 * c, elX: -0.7 * c, fingers: 'fist' };
    base.rightArm = { ...REST_RIGHT_ARM, shX: 0.55 * c, shZ: 0.45 * c, elX: -0.7 * c, fingers: 'fist' };
  } else if (p < 0.56) {
    // Explosive aerial 360° spin!
    const ap = (p - 0.16) / 0.4;
    const easeSpin = ap < 0.5 ? 2 * ap * ap : 1 - Math.pow(-2 * ap + 2, 2) / 2;
    base.posY = Math.sin(ap * Math.PI) * 0.68;
    base.bodyYaw = easeSpin * Math.PI * 2;
    base.leftArm = { shX: -0.35, shY: 0, shZ: -1.45, shOrder: 'ZYX', elX: -0.2, elY: 0, elZ: -0.3, elOrder: 'ZYX', haX: 0, haY: 0, haZ: 0, haOrder: 'XYZ', fingers: 'open' };
    base.rightArm = { shX: -0.35, shY: 0, shZ: 1.45, shOrder: 'ZYX', elX: -0.2, elY: 0, elZ: 0.3, elOrder: 'ZYX', haX: 0, haY: 0, haZ: 0, haOrder: 'XYZ', fingers: 'open' };
    base.leftLeg = { hipX: -0.42 * Math.sin(ap * Math.PI), hipZ: -0.06, kneeX: 0.9 * Math.sin(ap * Math.PI), ankleX: 0.3 };
    base.rightLeg = { hipX: 0.25 * Math.sin(ap * Math.PI), hipZ: 0.06, kneeX: 0.55 * Math.sin(ap * Math.PI), ankleX: 0.3 };
    if (ap > 0.45 && ap < 0.58) base.vfxBurst = 'stars';
  } else {
    // Triumphant BOOYAH landing + double arms raised high in V-victory!
    const lp = (p - 0.56) / 0.44;
    const settle = smoothEnv(lp, 0.16, 0.22);
    const landBounce = lp < 0.18 ? -Math.sin((lp / 0.18) * Math.PI) * 0.1 : 0;
    base.posY = landBounce;
    base.browLiftL = 0.03 * settle;
    base.browLiftR = 0.03 * settle;
    base.smileBoost = 1.0 * settle;
    base.leftArm = {
      shX: -0.45 * settle, shY: 0, shZ: -2.42 * settle, shOrder: 'ZYX',
      elX: -0.15 * settle, elY: 0, elZ: -0.25 * settle, elOrder: 'ZYX',
      haX: 0, haY: 0.6 * settle, haZ: 0, haOrder: 'YXZ',
      fingers: 'fist',
    };
    base.rightArm = {
      shX: -0.45 * settle, shY: 0, shZ: 2.42 * settle, shOrder: 'ZYX',
      elX: -0.15 * settle, elY: 0, elZ: 0.25 * settle, elOrder: 'ZYX',
      haX: 0, haY: -0.6 * settle, haZ: 0, haOrder: 'YXZ',
      fingers: 'fist',
    };
    if (lp > 0.08 && lp < 0.72) base.vfxBurst = 'stars';
  }

  return base;
}
