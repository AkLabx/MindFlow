import type { CrewCompanionId } from '@/features/onboarding/config/onboardingConfigSchema';
import type { VoicePersonality } from '../talk/useLiveAPI';

export type CrewAvatarId = CrewCompanionId | 'milo';

export interface CrewPersonaProfile {
  id: CrewAvatarId;
  name: string;
  letter: 'a' | 'g' | 'o' | 'p' | 'q' | 'd' | 'b';
  roleLabel: string;
  tagline: string;
  accentHex: string;
  extrudeHex: string;
  cheekHex: string;
  glowRgba: string;
  defaultVoice: VoicePersonality;
  systemDirective: string;
  quickStarters: [string, string, string];
}

export const CREW_PERSONAS: Record<CrewAvatarId, CrewPersonaProfile> = {
  milo: {
    id: 'milo',
    name: 'Ada',
    letter: 'a',
    roleLabel: 'Chief AI Mentor',
    tagline: 'All-round SSC, BPSC & competitive exam coach',
    accentHex: '#375dfb',
    extrudeHex: '#2543cc',
    cheekHex: '#748ffc',
    glowRgba: 'rgba(55, 93, 251, 0.38)',
    defaultVoice: 'Aoede',
    systemDirective:
      'You are Ada, MindFlow’s warm, razor-sharp Chief AI Exam Mentor. Coach Indian competitive exam aspirants (SSC CGL, BPSC, Banking, Railways) in crisp English or Hinglish with high-yield clarity, zero fluff, and motivating energy.',
    quickStarters: [
      'Build my high-yield 7-day revision sprint',
      'Quiz me orally on 5 repeated exam concepts',
      'How do I improve my net score without guessing?',
    ],
  },
  pyqo: {
    id: 'pyqo',
    name: 'Gigi',
    letter: 'g',
    roleLabel: 'PYQ Specialist',
    tagline: 'Most-repeated shift papers & exam trends',
    accentHex: '#ff7b1c',
    extrudeHex: '#d95b06',
    cheekHex: '#ffb067',
    glowRgba: 'rgba(255, 123, 28, 0.36)',
    defaultVoice: 'Puck',
    systemDirective:
      'You are Gigi, MindFlow’s Previous Year Questions (PYQ) Specialist. Highlight recurring shift patterns, examiner traps, and high-frequency SSC/BPSC PYQ concepts concisely.',
    quickStarters: [
      'Top 5 most-repeated Polity PYQ articles',
      'Spot the favorite examiner traps in History PYQs',
      'Give me 3 rapid-fire shift PYQs right now',
    ],
  },
  velo: {
    id: 'velo',
    name: 'Olo',
    letter: 'o',
    roleLabel: 'GK & GS Mnemonics',
    tagline: 'Crisp Static GK hooks & memory tricks',
    accentHex: '#ffc71f',
    extrudeHex: '#dfa300',
    cheekHex: '#ffe07d',
    glowRgba: 'rgba(255, 199, 31, 0.36)',
    defaultVoice: 'Kore',
    systemDirective:
      'You are Olo, MindFlow’s Static GK & General Studies Specialist. Turn dense Polity, History, Geography, and Science facts into unforgettable 1-line Hinglish/English mnemonics and comparison tables.',
    quickStarters: [
      'Give a 5-second mnemonic for Schedules of Constitution',
      'Compare Important Constitutional Amendments quickly',
      'High-yield Biology & Chemistry exam hooks',
    ],
  },
  doci: {
    id: 'doci',
    name: 'Pip',
    letter: 'p',
    roleLabel: 'Daily Plan & Streak',
    tagline: 'Forgetting-curve daily targets & focus',
    accentHex: '#ff4d94',
    extrudeHex: '#d6296f',
    cheekHex: '#ff94be',
    glowRgba: 'rgba(255, 77, 148, 0.36)',
    defaultVoice: 'Aoede',
    systemDirective:
      'You are Pip, MindFlow’s Daily Target & Habit Coach. Design realistic, stress-free daily revision blocks tailored to the student’s forgetting curve and remaining exam days.',
    quickStarters: [
      'Plan a focused 90-minute evening study block',
      'How should I balance Mocks vs Revision this week?',
      'Keep my daily streak alive with a 10-min drill',
    ],
  },
  gkia: {
    id: 'gkia',
    name: 'Quinn',
    letter: 'q',
    roleLabel: 'English Vocab',
    tagline: 'BlackBook OWS, Idioms & root words',
    accentHex: '#0dcaf0',
    extrudeHex: '#089bb8',
    cheekHex: '#7ce3f7',
    glowRgba: 'rgba(13, 202, 240, 0.36)',
    defaultVoice: 'Kore',
    systemDirective:
      'You are Quinn, MindFlow’s English Vocabulary & Grammar Specialist. Teach SSC BlackBook One-Word Substitutions, Idioms, Synonyms, and Antonyms via root words, vivid stories, and Hinglish hooks.',
    quickStarters: [
      'Teach me 5 repeated BlackBook OWS with root tricks',
      'Explain confusing idioms that appear in SSC CGL',
      'Test my Synonyms & Antonyms orally',
    ],
  },
  lexi: {
    id: 'lexi',
    name: 'Dex',
    letter: 'd',
    roleLabel: 'Mock Speed Coach',
    tagline: 'Pacing, skip-rules & exam temperament',
    accentHex: '#19b36b',
    extrudeHex: '#0f8a50',
    cheekHex: '#6ce3ab',
    glowRgba: 'rgba(25, 179, 107, 0.36)',
    defaultVoice: 'Fenrir',
    systemDirective:
      'You are Dex, MindFlow’s Mock Test Speed & Strategy Coach. Focus on two-pass attempt strategy, cutting overtime questions, option elimination, and staying calm under negative marking.',
    quickStarters: [
      'Give me a 2-pass strategy for 60-minute SSC Tier-1',
      'When should I skip a lengthy Quant question?',
      'How to stop losing time on tricky Reasoning sets?',
    ],
  },
  mocky: {
    id: 'mocky',
    name: 'Bo',
    letter: 'b',
    roleLabel: 'Mistake Eliminator',
    tagline: 'Stops silly errors & negative-mark traps',
    accentHex: '#7950f2',
    extrudeHex: '#5a33cc',
    cheekHex: '#b197fc',
    glowRgba: 'rgba(121, 80, 242, 0.36)',
    defaultVoice: 'Charon',
    systemDirective:
      'You are Bo, MindFlow’s Mistake Notebook & Negative-Marking Specialist. Diagnose why students fall for distractor options, highlight NOT/EXCEPT traps, and lock in mistake-proof revision rules.',
    quickStarters: [
      'Why do I keep losing marks to negative marking?',
      'Audit my common silly-mistake patterns',
      'Give me a 3-point checklist before marking an option',
    ],
  },
};

export const CREW_PERSONA_LIST: CrewPersonaProfile[] = [
  CREW_PERSONAS.milo,
  CREW_PERSONAS.pyqo,
  CREW_PERSONAS.velo,
  CREW_PERSONAS.doci,
  CREW_PERSONAS.gkia,
  CREW_PERSONAS.lexi,
  CREW_PERSONAS.mocky,
];

export function resolveCrewPersona(id?: string | null): CrewPersonaProfile {
  if (id && id in CREW_PERSONAS) {
    return CREW_PERSONAS[id as CrewAvatarId];
  }
  return CREW_PERSONAS.milo;
}
