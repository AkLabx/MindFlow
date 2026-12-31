/**
 * @file quizV4.ts
 * @description TypeScript data contracts for MindFlow Relational-SSOT Hybrid v4
 * Polymorphic Quiz Engine. Relational columns (`question`, `question_hi`, `options`,
 * `options_hi`, `correct`, `correct_ids`) remain the Single Source of Truth; JSONB
 * payloads store only non-duplicated rendering, stem structure, distractor, and
 * polymorphic explanation blocks.
 */

/** Localized text: plain string for language-neutral values (years, formulas, numbers) or `{ en, hi }`. */
export type BiText = string | { en?: string; hi?: string };

/** Atomic language code. */
export type Lang = 'en' | 'hi';

/**
 * Per-question language lock stored in `render_meta.lang_mode`:
 * - `BI`: Stem, options, and explanation follow the user's UI language mode.
 * - `EN`: Stem and options lock to English; explanation follows the user's UI language mode.
 * - `HI`: Stem, options, and explanation lock to Devanagari Hindi.
 */
export type LangMode = 'BI' | 'EN' | 'HI';

/** MindFlow global 3-way UI language mode (`DEC-0093`). */
export type UiLangMode = 'en' | 'hi' | 'bilingual';

/** Canonical DB difficulty casing plus `'Unrated'` fallback for adapter consumers. */
export type DifficultyV4 = 'Easy' | 'Medium' | 'Hard' | 'Unrated';

/** Official exam-board key status driving Pro-Rata Mock scaling and Practice denominator exclusion. */
export type OfficialKeyStatus = 'STANDARD' | 'MULTIPLE_ACCEPTED' | 'DELETED_BY_BOARD';

/** Stable lowercase option slot ID mapping onto relational `options[]` (`0 -> 'a'`, ..., `5 -> 'f'`). */
export type OptionIdV4 = 'a' | 'b' | 'c' | 'd' | 'e' | 'f';

/** Lightweight rendering metadata stored in `questions.render_meta` (nullable). */
export interface RenderMetaV4 {
  lang_mode: LangMode;
  has_latex: boolean;
}

/** Structured stem blocks for Statement-Based, Match-the-Following, or Visual stems. */
export type StemBlock =
  | { type: 'statements'; items: BiText[] }
  | { type: 'table'; columns: BiText[]; rows: BiText[][] }
  | { type: 'image'; url: string; alt: BiText };

/** Discriminated union of all 12 polymorphic v4 explanation blocks. */
export type ExplanationBlock =
  | { type: 'concept'; title?: BiText; text: BiText }
  | { type: 'timeline'; title?: BiText; items: Array<{ when: string; what: BiText }> }
  | { type: 'flow'; title?: BiText; nodes: BiText[] }
  | { type: 'table'; title?: BiText; columns: BiText[]; rows: BiText[][] }
  | { type: 'formula'; title?: BiText; latex: string; note?: BiText }
  | { type: 'steps'; title?: BiText; items: BiText[] }
  | { type: 'shortcut'; title?: BiText; text: BiText }
  | {
      type: 'rule';
      title?: BiText;
      text: BiText;
      wrong?: string | null;
      right?: string | null;
      examples?: string[];
    }
  | {
      type: 'words';
      title?: BiText;
      items: Array<{
        word: string;
        meaning: BiText;
        synonyms?: string[];
        antonyms?: string[];
      }>;
    }
  | { type: 'mnemonic'; title?: BiText; text: BiText }
  | { type: 'code'; title?: BiText; language: string; code: string }
  | { type: 'image'; title?: BiText; url: string; alt: BiText };

export type ExplanationBlockType = ExplanationBlock['type'];

/** Per-option distractor explanations keyed by stable option ID (`'a'..'f'`). Stripped in Exam Mode. */
export type OptionsWhyWrongV4 = Partial<Record<OptionIdV4, BiText>>;

/** Structured v4 explanation payload stored in `questions.explanation_v4` (nullable until Phase 6). */
export interface ExplanationV4 {
  hook?: BiText;
  blocks: ExplanationBlock[];
  trap?: BiText;
  takeaway?: BiText;
  quick_check?: { q: BiText; a: BiText };
  ncert_ref?: string | null;
}

/** Subject accent color and default language lock metadata. */
export interface SubjectAccentMeta {
  hex: string;
  defaultLangMode: LangMode;
}

/** Additive v4 fields projected onto `Question` under Relational-SSOT Hybrid v4. */
export interface QuestionV4Fields {
  schema_version?: 1 | 4;
  correct_ids?: string[] | null;
  official_key_status?: OfficialKeyStatus;
  as_of?: string | null;
  verified?: boolean;
  render_meta?: RenderMetaV4 | null;
  stem_blocks?: StemBlock[] | null;
  options_why_wrong?: OptionsWhyWrongV4 | null;
  explanation_v4?: ExplanationV4 | null;
}
