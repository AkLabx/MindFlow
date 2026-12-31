/**
 * @file subjectAccents.ts
 * @description Single refined editorial accent color and default `lang_mode` for all
 * 15 MindFlow canonical subjects. Uses type-only import of `CanonicalSubject` so this
 * module stays pure, lightweight, and free of runtime Supabase imports.
 */

import type { CanonicalSubject } from '../services/questionTaxonomyService';
import type { LangMode, SubjectAccentMeta } from '@/types/quizV4';

export const DEFAULT_SUBJECT_ACCENT: SubjectAccentMeta = {
  hex: '#4338ca',
  defaultLangMode: 'BI',
};

export const SUBJECT_ACCENTS: Record<CanonicalSubject, SubjectAccentMeta> = {
  History: { hex: '#b45309', defaultLangMode: 'BI' },
  'Current Affairs': { hex: '#0369a1', defaultLangMode: 'BI' },
  Geography: { hex: '#0f766e', defaultLangMode: 'BI' },
  Polity: { hex: '#6d28d9', defaultLangMode: 'BI' },
  Economics: { hex: '#0f766e', defaultLangMode: 'BI' },
  Biology: { hex: '#15803d', defaultLangMode: 'BI' },
  'Static GK': { hex: '#4338ca', defaultLangMode: 'BI' },
  Physics: { hex: '#1d4ed8', defaultLangMode: 'BI' },
  English: { hex: '#be185d', defaultLangMode: 'EN' },
  Chemistry: { hex: '#0e7490', defaultLangMode: 'BI' },
  'Ecology & Environment': { hex: '#15803d', defaultLangMode: 'BI' },
  Mathematics: { hex: '#1d4ed8', defaultLangMode: 'BI' },
  Computer: { hex: '#334155', defaultLangMode: 'BI' },
  Hindi: { hex: '#c2410c', defaultLangMode: 'HI' },
  Reasoning: { hex: '#4f46e5', defaultLangMode: 'BI' },
};

const NORMALIZED_SUBJECT_ACCENT_MAP: Record<string, SubjectAccentMeta> = Object.fromEntries(
  Object.entries(SUBJECT_ACCENTS).map(([name, meta]) => [name.toLowerCase(), meta])
);

const SUBJECT_ACCENT_ALIASES: Record<string, CanonicalSubject> = {
  'general knowledge': 'Static GK',
  gk: 'Static GK',
  environment: 'Ecology & Environment',
  ecology: 'Ecology & Environment',
  'environment & ecology': 'Ecology & Environment',
  maths: 'Mathematics',
  math: 'Mathematics',
  'quantitative aptitude': 'Mathematics',
  'logical reasoning': 'Reasoning',
  'general intelligence': 'Reasoning',
  'english language': 'English',
  'general english': 'English',
  'hindi language': 'Hindi',
  'general hindi': 'Hindi',
  'computer awareness': 'Computer',
  'computer science': 'Computer',
  'indian polity': 'Polity',
  'indian economy': 'Economics',
};

/**
 * Resolves the editorial accent hex and default `lang_mode` for any subject string,
 * falling back safely to Static GK indigo / `'BI'` for unknown or empty values.
 */
export function getSubjectAccent(subject?: string | null): SubjectAccentMeta {
  const key = String(subject ?? '').trim().toLowerCase();
  if (!key) return DEFAULT_SUBJECT_ACCENT;
  const direct = NORMALIZED_SUBJECT_ACCENT_MAP[key];
  if (direct) return direct;
  const aliasTarget = SUBJECT_ACCENT_ALIASES[key];
  if (aliasTarget) return SUBJECT_ACCENTS[aliasTarget];
  return DEFAULT_SUBJECT_ACCENT;
}

/** Convenience helper returning only the default `lang_mode` for a subject. */
export function getSubjectDefaultLangMode(subject?: string | null): LangMode {
  return getSubjectAccent(subject).defaultLangMode;
}
