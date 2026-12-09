export type OnboardingStepId =
  | 'hero'
  | 'name'
  | 'exam_wheel'
  | 'wake_crew'
  | 'crew_carousel'
  | 'first_task'
  | 'connect_tools'
  | 'morning_nudge'
  | 'finale';

export const ALL_ONBOARDING_STEP_IDS: OnboardingStepId[] = [
  'hero',
  'name',
  'exam_wheel',
  'wake_crew',
  'crew_carousel',
  'first_task',
  'connect_tools',
  'morning_nudge',
  'finale',
];

/**
 * Canonical study-pillar IDs retained for backward-compatible user_metadata & remote config sync,
 * all hosted by MindFlow's single original 3D mascot: Mindy.
 */
export type CrewCompanionId = 'pyqo' | 'velo' | 'doci' | 'gkia' | 'lexi' | 'mocky';

export interface CrewCompanionConfig {
  id: CrewCompanionId;
  name: string;
  glyph: 'g' | 'o' | 'p' | 'q' | 'd' | 'b';
  colorHex: string;
  pastelBg: string;
  roleBadge: string;
  description: string;
  bestAt: string;
  worksIn: string;
  liveStatus: string;
  hurdleTitle: string;
  sleepingText: string;
  awakeText: string;
}

export interface StarterActionConfig {
  id: string;
  crewId: CrewCompanionId | 'milo';
  crewHandle: string;
  label: string;
  route: string;
}

export interface OnboardingHeroConfig {
  headline: string;
  subtitle: string;
  ctaText: string;
  guideName: string;
  greetings: [string, string];
}

export interface OnboardingConfig {
  enabledSteps: Record<OnboardingStepId, boolean>;
  hero: OnboardingHeroConfig;
  prompts: Record<OnboardingStepId, string>;
  crew: CrewCompanionConfig[];
  starterActions: StarterActionConfig[];
}

/**
 * Mindy's 6 core exam-preparation focus modules mapped to real Indian competitive exam workflows
 * (PYQs, GK & GS, Daily Targets, English Vocab, Mock Speed, and Mistake Notebook).
 */
export const DEFAULT_CREW_COMPANIONS: CrewCompanionConfig[] = [
  {
    id: 'pyqo',
    name: 'PYQ Radar',
    glyph: 'g',
    colorHex: '#ff7b1c',
    pastelBg: '#fdece2',
    roleBadge: 'PYQ PAPERS',
    description:
      'Mindy collects shift-wise Previous Year Questions and highlights the most repeated exam traps for you.',
    bestAt: 'Repeated PYQs',
    worksIn: 'Shift Papers • Quizzes',
    liveStatus: 'Mindy is sorting latest shift papers',
    hurdleTitle: 'Previous Year Questions (PYQs)',
    sleepingText: 'Optional focus area',
    awakeText: 'Mindy will prioritize PYQs',
  },
  {
    id: 'velo',
    name: 'GK & GS Hooks',
    glyph: 'o',
    colorHex: '#ffc71f',
    pastelBg: '#fef6db',
    roleBadge: 'GK & GS NOTES',
    description:
      'Mindy turns dense Polity, History, Science, and Static GK topics into crisp 5-second memory hooks.',
    bestAt: 'Static GK & GS',
    worksIn: 'Subject Hub • Notes',
    liveStatus: 'Mindy is crafting high-yield GK hooks',
    hurdleTitle: 'GK, GS & Current Affairs',
    sleepingText: 'Optional focus area',
    awakeText: 'Mindy will prep GK memory hooks',
  },
  {
    id: 'doci',
    name: 'Daily Target',
    glyph: 'p',
    colorHex: '#ff4d94',
    pastelBg: '#fde8f1',
    roleBadge: 'DAILY TARGET',
    description:
      'Mindy plans your Smart Daily 15 revision blocks around your forgetting curve and protects your streak.',
    bestAt: 'Your daily plan',
    worksIn: 'Daily Target • Streak',
    liveStatus: 'Mindy is guarding your focus streak',
    hurdleTitle: 'Planning my daily study routine',
    sleepingText: 'Optional focus area',
    awakeText: 'Mindy will plan daily targets',
  },
  {
    id: 'gkia',
    name: 'Vocab Drills',
    glyph: 'q',
    colorHex: '#0dcaf0',
    pastelBg: '#e3f8fc',
    roleBadge: 'ENGLISH VOCAB',
    description:
      'Mindy drills BlackBook-style One Word Substitutions (OWS), Idioms, and Synonyms with root tricks.',
    bestAt: 'OWS & Idioms',
    worksIn: 'English Hub • Flashcards',
    liveStatus: 'Mindy is loading 200+ repeated words',
    hurdleTitle: 'English Vocab (OWS, Idioms & Synonyms)',
    sleepingText: 'Optional focus area',
    awakeText: 'Mindy will drill OWS & Idioms',
  },
  {
    id: 'lexi',
    name: 'Speed Coach',
    glyph: 'd',
    colorHex: '#19b36b',
    pastelBg: '#e3f9ee',
    roleBadge: 'MOCK & SPEED',
    description:
      'Mindy tracks your speed, accuracy, and per-question pacing across full and sectional mock tests.',
    bestAt: 'Speed & Accuracy',
    worksIn: 'Timed Mock Tests',
    liveStatus: 'Mindy is calibrating exam timer',
    hurdleTitle: 'Speed & accuracy in Mock Tests',
    sleepingText: 'Optional focus area',
    awakeText: 'Mindy will coach mock pacing',
  },
  {
    id: 'mocky',
    name: 'Mistake Guard',
    glyph: 'b',
    colorHex: '#7950f2',
    pastelBg: '#eee8fd',
    roleBadge: 'MISTAKE BOOK',
    description:
      'Mindy automatically saves wrong attempts into your Mistake Notebook so you stop losing marks to traps.',
    bestAt: 'Stopping -ve Marks',
    worksIn: 'Mistake Notebook',
    liveStatus: 'Mindy is watching for silly mistakes',
    hurdleTitle: 'Revising my wrong questions',
    sleepingText: 'Optional focus area',
    awakeText: 'Mindy will guard against -ve marks',
  },
];

export const DEFAULT_ONBOARDING_CONFIG: OnboardingConfig = {
  enabledSteps: {
    hero: true,
    name: true,
    exam_wheel: true,
    wake_crew: true,
    crew_carousel: true,
    first_task: true,
    connect_tools: true,
    morning_nudge: true,
    finale: true,
  },
  hero: {
    headline: 'Your exam prep, powered by Mindy.',
    subtitle:
      'Meet Mindy: MindFlow’s cute 3D study companion who drills PYQs, crafts GK & Vocab tricks, and coaches your mock speed right beside you.',
    ctaText: 'Meet Mindy',
    guideName: 'Mindy',
    greetings: ["Hi! I'm Mindy.", 'Ready to study?'],
  },
  prompts: {
    hero: "Hi! I'm Mindy.",
    name: 'Hi! First things first, what should I call you?',
    exam_wheel: 'Lovely to meet you, {name}! Which exam are we targeting?',
    wake_crew: 'What eats up your study week?',
    crew_carousel: "Here's how I help you prepare smarter every day.",
    first_task: 'Go on, ask me for a quick PYQ trick. Zero setup needed!',
    connect_tools: 'Plug me into your study tools. Everything stays synced offline.',
    morning_nudge: 'Morning plan is set. I’ll keep your streak warm!',
    finale: "You're all set, {name}!",
  },
  crew: DEFAULT_CREW_COMPANIONS,
  starterActions: [
    {
      id: 'starter_pyq',
      crewId: 'pyqo',
      crewHandle: '@Mindy',
      label: 'start a 10-question PYQ practice',
      route: '/quiz/config',
    },
    {
      id: 'starter_gk',
      crewId: 'velo',
      crewHandle: '@Mindy',
      label: 'revise high-yield GK & GS topics',
      route: '/dashboard',
    },
    {
      id: 'starter_vocab',
      crewId: 'doci',
      crewHandle: '@Mindy',
      label: 'practice BlackBook Vocab (OWS & Idioms)',
      route: '/english',
    },
  ],
};

const LEGACY_COPIED_NAMES = new Set(['Ada', 'Gigi', 'Olo', 'Pip', 'Quinn', 'Dex', 'Bo', 'Dexbo']);

function isLegacyCrewPayload(raw?: Partial<OnboardingConfig> | null): boolean {
  if (!raw || typeof raw !== 'object') return false;
  if (raw.hero?.guideName && LEGACY_COPIED_NAMES.has(raw.hero.guideName)) return true;
  if (raw.hero?.subtitle?.includes('Meet the Letters')) return true;
  if (Array.isArray(raw.crew) && raw.crew.some((c) => c?.name && LEGACY_COPIED_NAMES.has(c.name))) {
    return true;
  }
  return false;
}

/**
 * Deep-merges a partial remote or cached OnboardingConfig with DEFAULT_ONBOARDING_CONFIG.
 * Automatically upgrades legacy copied-letter payloads (Ada/Gigi/Olo/Pip/Quinn/Dex/Bo) to Mindy.
 */
export function mergeOnboardingConfig(
  raw?: Partial<OnboardingConfig> | null
): OnboardingConfig {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_ONBOARDING_CONFIG;
  }

  const legacyTemplate = isLegacyCrewPayload(raw);

  const mergedEnabledSteps: Record<OnboardingStepId, boolean> = {
    ...DEFAULT_ONBOARDING_CONFIG.enabledSteps,
    ...(raw.enabledSteps || {}),
    hero: true,
    exam_wheel: true,
    finale: true,
  };

  if (legacyTemplate) {
    return {
      ...DEFAULT_ONBOARDING_CONFIG,
      enabledSteps: mergedEnabledSteps,
    };
  }

  const rawGreetings = Array.isArray(raw.hero?.greetings) ? raw.hero!.greetings : [];
  const mergedHero: OnboardingHeroConfig = {
    ...DEFAULT_ONBOARDING_CONFIG.hero,
    ...(raw.hero || {}),
    greetings: [
      typeof rawGreetings[0] === 'string' && rawGreetings[0].trim()
        ? rawGreetings[0]
        : DEFAULT_ONBOARDING_CONFIG.hero.greetings[0],
      typeof rawGreetings[1] === 'string' && rawGreetings[1].trim()
        ? rawGreetings[1]
        : DEFAULT_ONBOARDING_CONFIG.hero.greetings[1],
    ],
  };

  const mergedPrompts: Record<OnboardingStepId, string> = {
    ...DEFAULT_ONBOARDING_CONFIG.prompts,
    ...(raw.prompts || {}),
  };

  const rawCrewList = Array.isArray(raw.crew) ? raw.crew : [];
  const mergedCrew: CrewCompanionConfig[] = DEFAULT_CREW_COMPANIONS.map((defaultMember) => {
    const match = rawCrewList.find((c) => c && c.id === defaultMember.id);
    if (!match) return defaultMember;
    return {
      ...defaultMember,
      ...match,
      id: defaultMember.id,
      glyph: defaultMember.glyph,
      colorHex: match.colorHex || defaultMember.colorHex,
      pastelBg: match.pastelBg || defaultMember.pastelBg,
    };
  });

  const rawStarters = Array.isArray(raw.starterActions) ? raw.starterActions : [];
  const mergedStarters: StarterActionConfig[] =
    rawStarters.length === 3
      ? rawStarters.map((item, idx) => ({
          ...DEFAULT_ONBOARDING_CONFIG.starterActions[idx],
          ...item,
        }))
      : DEFAULT_ONBOARDING_CONFIG.starterActions;

  return {
    enabledSteps: mergedEnabledSteps,
    hero: mergedHero,
    prompts: mergedPrompts,
    crew: mergedCrew,
    starterActions: mergedStarters,
  };
}

/**
 * Safely interpolates {name} and {exam} tokens inside conversational prompts.
 */
export function interpolatePrompt(
  template: string,
  vars: { name?: string; exam?: string }
): string {
  const cleanName = vars.name?.trim() || 'friend';
  const cleanExam = vars.exam?.trim() || 'your exam';
  return template
    .replace(/\{name\}/gi, cleanName)
    .replace(/\{exam\}/gi, cleanExam);
}
