/**
 * Pure-TypeScript Remote App Configuration Schema, Defaults & Validators (v1.0.393.1)
 * Zero external runtime dependencies (CB#2 / DEC-0007).
 *
 * Maps directly to MindFlow's 3-Tier Least-Privilege Supabase architecture:
 * - Tier 1 (`public.app_ui_config`): anon + auth readable shell UI
 * - Tier 2 (`public.app_runtime_config`, `public.app_feature_flags`): authenticated-only
 * - Tier 3 (`public.app_config_revisions`): admin-only immutable audit/rollback log
 */

import {
  CLOUDFLARE_LIVE_PROXY_URL,
  RENDER_LIVE_PROXY_URL,
} from '@/config/environment';
import {
  OnboardingConfig,
  DEFAULT_ONBOARDING_CONFIG,
  mergeOnboardingConfig,
} from '@/features/onboarding/config/onboardingConfigSchema';

export type LiveProxyBackend = 'cloudflare' | 'render' | 'custom';
export type ConfigFontFamily = 'sans' | 'poppins' | 'hindi';
export type ConfigThemeMode = 'system' | 'light' | 'dark';
export type ConfigLoadingVariant = 'synaptic' | 'morphing';
export type ConfigLoadingSpeed = 'normal' | 'snappy' | 'relaxed';
export type NoticeSeverity = 'info' | 'warning' | 'error';

export interface LiveTalkProxyConfig {
  activeBackend: LiveProxyBackend;
  cloudflareUrl: string;
  renderUrl: string;
  customUrl: string;
}

export interface IntroConfig {
  active: string;
  duration: number;
  skipDelay: number;
  enabled: boolean;
}

export interface ThemeConfig {
  mode: ConfigThemeMode;
  primaryColor: string;
  fontFamily: ConfigFontFamily;
  festiveAccent?: boolean;
}

export interface LoadingConfig {
  activeVariant: 'synaptic' | 'morphing' | 'inline' | 'skeleton';
  speed: ConfigLoadingSpeed;
  showEmblem: boolean;
}

export interface VersionNoticeConfig {
  enabled: boolean;
  message: string;
  severity: NoticeSeverity;
  dismissible: boolean;
}

export interface BrandingConfig {
  appName: string;
  shortName?: string;
  welcomeText: string;
  tagline: string;
  logoUrl: string | null;
  versionNotice: VersionNoticeConfig;
  onboarding?: OnboardingConfig;
  /** @deprecated Legacy fallback read by older clients until v1.0.393.9 cleanup. Canonical source is Tier 2 `app_runtime_config.payments.upiId`. */
  upi_id?: string;
}

export interface SystemOpsConfig {
  maintenanceEnabled: boolean;
  maintenanceTitle: string;
  maintenanceMessage: string;
  maintenanceEta: string;
  allowAdminBypass: boolean;
  minWebVersion: string;
  minAndroidVersionCode: number;
  updateMessage: string;
  updateUrl: string;
  offlineGraceEnabled: boolean;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  severity: NoticeSeverity;
  displayType: 'banner' | 'modal';
  dismissible: boolean;
  targetRoute: string;
  ctaLabel: string;
  startsAt: string | null;
  endsAt: string | null;
  enabled: boolean;
}

export type HomeSectionId = 'greeting' | 'prepared_mocks' | 'quick_actions' | 'progress';

export interface QuickActionOverride {
  id: 'chapter-practice' | 'custom' | 'english' | 'mistake-notebook';
  label: string;
  badge: string;
  enabled: boolean;
}

export interface DashboardLayoutConfig {
  sectionOrder: HomeSectionId[];
  hiddenSections: HomeSectionId[];
  greetingSubtitle: string;
  campaignAnnouncementId: string | null;
  quickActions: QuickActionOverride[];
}

export interface PaymentsConfig {
  upiId: string;
  payeeName: string;
  verificationSlaText: string;
  instructions: string;
  refundPolicyUrl: string;
  paymentHelpUrl: string;
}

export interface SupportLegalConfig {
  supportEmail: string;
  telegramUrl: string;
  youtubeUrl: string;
  instagramUrl: string;
  whatsappUrl: string;
  playStoreUrl: string;
  termsUrl: string;
  privacyUrl: string;
  deletionUrl: string;
}

export interface FeatureFlagRow {
  flag_key: string;
  display_name: string;
  description: string;
  is_enabled: boolean;
  admin_only_beta: boolean;
  starts_at: string | null;
  ends_at: string | null;
  metadata: Record<string, unknown>;
  updated_at: string | null;
  updated_by: string | null;
}

export type ConfigRevisionScope = 'ui_config' | 'runtime_config' | 'feature_flags';

export interface ConfigRevisionRow {
  id: string;
  scope: ConfigRevisionScope;
  section: string;
  config_version: number | null;
  previous_payload: Record<string, unknown> | null;
  next_payload: Record<string, unknown>;
  summary: string | null;
  changed_by: string | null;
  created_at: string;
}

export interface AppConfig {
  id: number;
  version: number;
  intro: IntroConfig;
  theme: ThemeConfig;
  loading: LoadingConfig;
  dashboard: Record<string, any>;
  branding: BrandingConfig;
  system_ops?: SystemOpsConfig;
  announcements?: AnnouncementItem[];
  updated_at?: string;
}

export interface AppRuntimeConfig {
  id: number;
  version: number;
  dashboard: DashboardLayoutConfig;
  onboarding: OnboardingConfig;
  live_talk: LiveTalkProxyConfig;
  payments: PaymentsConfig;
  support_legal: SupportLegalConfig;
  updated_at?: string;
}

// ============================================================================
// Defaults
// ============================================================================

export const DEFAULT_LIVE_TALK_CONFIG: LiveTalkProxyConfig = {
  activeBackend: 'cloudflare',
  cloudflareUrl: CLOUDFLARE_LIVE_PROXY_URL,
  renderUrl: RENDER_LIVE_PROXY_URL,
  customUrl: '',
};

export const DEFAULT_SYSTEM_OPS_CONFIG: SystemOpsConfig = {
  maintenanceEnabled: false,
  maintenanceTitle: 'Under Maintenance',
  maintenanceMessage: 'MindFlow is undergoing a short scheduled upgrade. Please check back soon!',
  maintenanceEta: '',
  allowAdminBypass: true,
  minWebVersion: '1.0.0',
  minAndroidVersionCode: 1,
  updateMessage: 'Please update MindFlow to the latest version to continue learning smoothly.',
  updateUrl: '',
  offlineGraceEnabled: true,
};

export const DEFAULT_DASHBOARD_LAYOUT_CONFIG: DashboardLayoutConfig = {
  sectionOrder: ['greeting', 'prepared_mocks', 'quick_actions', 'progress'],
  hiddenSections: [],
  greetingSubtitle: '',
  campaignAnnouncementId: null,
  quickActions: [
    { id: 'chapter-practice', label: 'Chapter Practice', badge: '', enabled: true },
    { id: 'custom', label: 'Custom Quiz', badge: '', enabled: true },
    { id: 'english', label: 'English Vocab', badge: '', enabled: true },
    { id: 'mistake-notebook', label: 'Mistake Notebook', badge: '', enabled: true },
  ],
};

export const DEFAULT_PAYMENTS_CONFIG: PaymentsConfig = {
  upiId: '',
  payeeName: 'MindFlow Education',
  verificationSlaText: 'Verified within 2–6 hours after UTR submission.',
  instructions: 'Pay via any UPI app and submit your 12-digit UTR reference number.',
  refundPolicyUrl: '',
  paymentHelpUrl: '',
};

export const DEFAULT_SUPPORT_LEGAL_CONFIG: SupportLegalConfig = {
  supportEmail: '',
  telegramUrl: '',
  youtubeUrl: '',
  instagramUrl: '',
  whatsappUrl: '',
  playStoreUrl: '',
  termsUrl: '/terms-of-use',
  privacyUrl: '/privacy-policy',
  deletionUrl: '/delete-account',
};

export const DEFAULT_CONFIG: AppConfig = {
  id: 1,
  version: 1,
  intro: {
    active: 'blue',
    duration: 2000,
    skipDelay: 3000,
    enabled: true,
  },
  theme: {
    mode: 'system',
    primaryColor: '#4f46e5',
    fontFamily: 'sans',
    festiveAccent: false,
  },
  loading: {
    activeVariant: 'synaptic',
    speed: 'normal',
    showEmblem: true,
  },
  dashboard: {
    liveTalk: DEFAULT_LIVE_TALK_CONFIG,
  },
  branding: {
    appName: 'MindFlow',
    shortName: 'MindFlow',
    welcomeText: 'Welcome to MindFlow',
    tagline: 'The ultimate learning platform.',
    logoUrl: null,
    versionNotice: {
      enabled: false,
      message: 'A new version is available.',
      severity: 'info',
      dismissible: true,
    },
    onboarding: DEFAULT_ONBOARDING_CONFIG,
  },
  system_ops: DEFAULT_SYSTEM_OPS_CONFIG,
  announcements: [],
};

export const DEFAULT_RUNTIME_CONFIG: AppRuntimeConfig = {
  id: 1,
  version: 1,
  dashboard: DEFAULT_DASHBOARD_LAYOUT_CONFIG,
  onboarding: DEFAULT_ONBOARDING_CONFIG,
  live_talk: DEFAULT_LIVE_TALK_CONFIG,
  payments: DEFAULT_PAYMENTS_CONFIG,
  support_legal: DEFAULT_SUPPORT_LEGAL_CONFIG,
};

// ============================================================================
// Pure-TS Sanitizers & Validators
// ============================================================================

const HEX_COLOR_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;
const UPI_ID_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/;
const INTERNAL_ROUTE_RE = /^\/(?!\/)[^\s\\]*$/;

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function normalizeHexColor(raw: unknown, fallback = '#4f46e5'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return fallback;
  if (trimmed.length === 4) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

export function isValidHexColor(raw: unknown): boolean {
  return typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim());
}

/**
 * Computes WCAG 2.1 contrast ratio against white (#ffffff) for primary accent sanity warnings.
 */
export function getContrastRatioAgainstWhite(hexColor: string): number {
  const hex = normalizeHexColor(hexColor, '#4f46e5').slice(1);
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return Number(((1.05) / (luminance + 0.05)).toFixed(2));
}

export function isSafeHttpOrInternalUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (INTERNAL_ROUTE_RE.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && parsed.hostname === 'localhost');
  } catch {
    return false;
  }
}

export function sanitizeSafeUrl(raw: unknown, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return isSafeHttpOrInternalUrl(trimmed) ? trimmed : fallback;
}

export function isValidUpiId(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return trimmed.length === 0 || UPI_ID_RE.test(trimmed);
}

export function normalizeLiveProxyWsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let normalized = trimmed.replace(/\/health\/?$/i, '').replace(/\/+$/, '');
  if (normalized.startsWith('https://')) {
    normalized = `wss://${normalized.slice('https://'.length)}`;
  } else if (normalized.startsWith('http://')) {
    normalized = `ws://${normalized.slice('http://'.length)}`;
  }
  return normalized.startsWith('wss://') || normalized.startsWith('ws://') ? normalized : null;
}

export function resolveLiveProxyHealthUrl(wsUrl: string): string {
  const clean = normalizeLiveProxyWsUrl(wsUrl) || CLOUDFLARE_LIVE_PROXY_URL;
  if (clean.startsWith('wss://')) return `https://${clean.slice('wss://'.length)}/health`;
  if (clean.startsWith('ws://')) return `http://${clean.slice('ws://'.length)}/health`;
  return `${clean.replace(/\/+$/, '')}/health`;
}

export function normalizeFontFamily(raw: unknown): ConfigFontFamily {
  if (raw === 'poppins' || raw === 'hindi') return raw;
  return 'sans';
}

export function normalizeIntroConfig(raw: any): IntroConfig {
  const active =
    typeof raw?.active === 'string' && raw.active.trim() ? raw.active.trim() : DEFAULT_CONFIG.intro.active;
  const duration = clampNumber(raw?.duration, 500, 6000, DEFAULT_CONFIG.intro.duration);
  const skipDelay = clampNumber(raw?.skipDelay, 0, duration, DEFAULT_CONFIG.intro.skipDelay > duration ? duration : DEFAULT_CONFIG.intro.skipDelay);
  return {
    active,
    duration,
    skipDelay,
    enabled: raw?.enabled !== false,
  };
}

export function normalizeThemeConfig(raw: any): ThemeConfig {
  const mode: ConfigThemeMode =
    raw?.mode === 'light' || raw?.mode === 'dark' ? raw.mode : 'system';
  return {
    mode,
    primaryColor: normalizeHexColor(raw?.primaryColor, DEFAULT_CONFIG.theme.primaryColor),
    fontFamily: normalizeFontFamily(raw?.fontFamily),
    festiveAccent: Boolean(raw?.festiveAccent),
  };
}

export function normalizeLoadingConfig(raw: any): LoadingConfig {
  const validVariants = new Set<LoadingConfig['activeVariant']>(['synaptic', 'morphing', 'inline', 'skeleton']);
  const activeVariant: LoadingConfig['activeVariant'] = validVariants.has(raw?.activeVariant)
    ? raw.activeVariant
    : DEFAULT_CONFIG.loading.activeVariant;
  const speed: ConfigLoadingSpeed =
    raw?.speed === 'snappy' || raw?.speed === 'relaxed' ? raw.speed : 'normal';
  return {
    activeVariant,
    speed,
    showEmblem: raw?.showEmblem !== false,
  };
}

export function mergeLiveTalkConfig(raw: any): LiveTalkProxyConfig {
  const backend: LiveProxyBackend =
    raw?.activeBackend === 'render' || raw?.activeBackend === 'custom'
      ? raw.activeBackend
      : 'cloudflare';

  return {
    activeBackend: backend,
    cloudflareUrl: normalizeLiveProxyWsUrl(raw?.cloudflareUrl) ?? CLOUDFLARE_LIVE_PROXY_URL,
    renderUrl: normalizeLiveProxyWsUrl(raw?.renderUrl) ?? RENDER_LIVE_PROXY_URL,
    customUrl: normalizeLiveProxyWsUrl(raw?.customUrl) ?? (typeof raw?.customUrl === 'string' ? raw.customUrl.trim() : ''),
  };
}

export function resolveLiveProxyUrl(
  liveTalk?: Partial<LiveTalkProxyConfig> | null,
  fallbackUrl: string = CLOUDFLARE_LIVE_PROXY_URL
): string {
  const merged = mergeLiveTalkConfig(liveTalk);
  const safeFallback = normalizeLiveProxyWsUrl(fallbackUrl) ?? CLOUDFLARE_LIVE_PROXY_URL;

  if (merged.activeBackend === 'render') {
    return normalizeLiveProxyWsUrl(merged.renderUrl) ?? RENDER_LIVE_PROXY_URL;
  }
  if (merged.activeBackend === 'custom') {
    return normalizeLiveProxyWsUrl(merged.customUrl) ?? safeFallback;
  }
  return normalizeLiveProxyWsUrl(merged.cloudflareUrl) ?? safeFallback;
}

export function mergeSystemOpsConfig(raw: any): SystemOpsConfig {
  return {
    maintenanceEnabled: Boolean(raw?.maintenanceEnabled),
    maintenanceTitle: typeof raw?.maintenanceTitle === 'string' && raw.maintenanceTitle.trim()
      ? raw.maintenanceTitle.trim()
      : DEFAULT_SYSTEM_OPS_CONFIG.maintenanceTitle,
    maintenanceMessage: typeof raw?.maintenanceMessage === 'string' && raw.maintenanceMessage.trim()
      ? raw.maintenanceMessage.trim()
      : DEFAULT_SYSTEM_OPS_CONFIG.maintenanceMessage,
    maintenanceEta: typeof raw?.maintenanceEta === 'string' ? raw.maintenanceEta.trim() : '',
    allowAdminBypass: raw?.allowAdminBypass !== false,
    minWebVersion: typeof raw?.minWebVersion === 'string' && raw.minWebVersion.trim()
      ? raw.minWebVersion.trim()
      : DEFAULT_SYSTEM_OPS_CONFIG.minWebVersion,
    minAndroidVersionCode: clampNumber(raw?.minAndroidVersionCode, 1, 100000, DEFAULT_SYSTEM_OPS_CONFIG.minAndroidVersionCode),
    updateMessage: typeof raw?.updateMessage === 'string' && raw.updateMessage.trim()
      ? raw.updateMessage.trim()
      : DEFAULT_SYSTEM_OPS_CONFIG.updateMessage,
    updateUrl: sanitizeSafeUrl(raw?.updateUrl, ''),
    offlineGraceEnabled: raw?.offlineGraceEnabled !== false,
  };
}

export function mergeAnnouncements(raw: any): AnnouncementItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object' && typeof item.id === 'string' && item.id.trim())
    .map((item) => ({
      id: item.id.trim(),
      title: typeof item.title === 'string' ? item.title.trim() : '',
      message: typeof item.message === 'string' ? item.message.trim() : '',
      severity: item.severity === 'warning' || item.severity === 'error' ? item.severity : 'info',
      displayType: item.displayType === 'modal' ? 'modal' : 'banner',
      dismissible: item.dismissible !== false,
      targetRoute: sanitizeSafeUrl(item.targetRoute, ''),
      ctaLabel: typeof item.ctaLabel === 'string' ? item.ctaLabel.trim() : '',
      startsAt: typeof item.startsAt === 'string' && item.startsAt.trim() ? item.startsAt.trim() : null,
      endsAt: typeof item.endsAt === 'string' && item.endsAt.trim() ? item.endsAt.trim() : null,
      enabled: item.enabled !== false,
    }));
}

export function mergeDashboardLayoutConfig(raw: any): DashboardLayoutConfig {
  const validSections: HomeSectionId[] = ['greeting', 'prepared_mocks', 'quick_actions', 'progress'];
  const rawOrder: HomeSectionId[] = Array.isArray(raw?.sectionOrder)
    ? raw.sectionOrder.filter((id: unknown): id is HomeSectionId => validSections.includes(id as HomeSectionId))
    : [];
  const sectionOrder: HomeSectionId[] = [...new Set([...rawOrder, ...validSections])];
  const hiddenSections: HomeSectionId[] = Array.isArray(raw?.hiddenSections)
    ? raw.hiddenSections.filter((id: unknown): id is HomeSectionId => validSections.includes(id as HomeSectionId))
    : [];

  const defaultActions = DEFAULT_DASHBOARD_LAYOUT_CONFIG.quickActions;
  const rawActions = Array.isArray(raw?.quickActions) ? raw.quickActions : [];
  const quickActions = defaultActions.map((def) => {
    const match = rawActions.find((item: any) => item?.id === def.id);
    if (!match) return def;
    return {
      id: def.id,
      label: typeof match.label === 'string' && match.label.trim() ? match.label.trim() : def.label,
      badge: typeof match.badge === 'string' ? match.badge.trim().slice(0, 12) : '',
      enabled: match.enabled !== false,
    };
  });

  return {
    sectionOrder,
    hiddenSections,
    greetingSubtitle: typeof raw?.greetingSubtitle === 'string' ? raw.greetingSubtitle.trim() : '',
    campaignAnnouncementId:
      typeof raw?.campaignAnnouncementId === 'string' && raw.campaignAnnouncementId.trim()
        ? raw.campaignAnnouncementId.trim()
        : null,
    quickActions,
  };
}

export function mergePaymentsConfig(raw: any, legacyUpiId?: string): PaymentsConfig {
  const candidateUpi =
    typeof raw?.upiId === 'string' && raw.upiId.trim()
      ? raw.upiId.trim()
      : typeof legacyUpiId === 'string' && legacyUpiId.trim()
      ? legacyUpiId.trim()
      : '';
  return {
    upiId: isValidUpiId(candidateUpi) ? candidateUpi : '',
    payeeName: typeof raw?.payeeName === 'string' && raw.payeeName.trim()
      ? raw.payeeName.trim()
      : DEFAULT_PAYMENTS_CONFIG.payeeName,
    verificationSlaText: typeof raw?.verificationSlaText === 'string' && raw.verificationSlaText.trim()
      ? raw.verificationSlaText.trim()
      : DEFAULT_PAYMENTS_CONFIG.verificationSlaText,
    instructions: typeof raw?.instructions === 'string' && raw.instructions.trim()
      ? raw.instructions.trim()
      : DEFAULT_PAYMENTS_CONFIG.instructions,
    refundPolicyUrl: sanitizeSafeUrl(raw?.refundPolicyUrl, ''),
    paymentHelpUrl: sanitizeSafeUrl(raw?.paymentHelpUrl, ''),
  };
}

export function mergeSupportLegalConfig(raw: any): SupportLegalConfig {
  return {
    supportEmail: typeof raw?.supportEmail === 'string' ? raw.supportEmail.trim() : '',
    telegramUrl: sanitizeSafeUrl(raw?.telegramUrl, ''),
    youtubeUrl: sanitizeSafeUrl(raw?.youtubeUrl, ''),
    instagramUrl: sanitizeSafeUrl(raw?.instagramUrl, ''),
    whatsappUrl: sanitizeSafeUrl(raw?.whatsappUrl, ''),
    playStoreUrl: sanitizeSafeUrl(raw?.playStoreUrl, ''),
    termsUrl: sanitizeSafeUrl(raw?.termsUrl, DEFAULT_SUPPORT_LEGAL_CONFIG.termsUrl),
    privacyUrl: sanitizeSafeUrl(raw?.privacyUrl, DEFAULT_SUPPORT_LEGAL_CONFIG.privacyUrl),
    deletionUrl: sanitizeSafeUrl(raw?.deletionUrl, DEFAULT_SUPPORT_LEGAL_CONFIG.deletionUrl),
  };
}

export function mergeAppConfig(raw: any): AppConfig {
  const legacyLiveTalk = mergeLiveTalkConfig(raw?.dashboard?.liveTalk);
  return {
    id: typeof raw?.id === 'number' ? raw.id : 1,
    version: typeof raw?.version === 'number' ? raw.version : 1,
    intro: normalizeIntroConfig(raw?.intro),
    theme: normalizeThemeConfig(raw?.theme),
    loading: normalizeLoadingConfig(raw?.loading),
    dashboard: {
      ...(raw?.dashboard && typeof raw.dashboard === 'object' ? raw.dashboard : {}),
      liveTalk: legacyLiveTalk,
    },
    branding: {
      ...DEFAULT_CONFIG.branding,
      ...(raw?.branding && typeof raw.branding === 'object' ? raw.branding : {}),
      logoUrl:
        typeof raw?.branding?.logoUrl === 'string' && raw.branding.logoUrl.trim()
          ? sanitizeSafeUrl(raw.branding.logoUrl, '') || null
          : null,
      versionNotice: {
        ...DEFAULT_CONFIG.branding.versionNotice,
        ...(raw?.branding?.versionNotice && typeof raw.branding.versionNotice === 'object'
          ? raw.branding.versionNotice
          : {}),
      },
      onboarding: mergeOnboardingConfig(raw?.branding?.onboarding),
    },
    system_ops: mergeSystemOpsConfig(raw?.system_ops),
    announcements: mergeAnnouncements(raw?.announcements),
    updated_at: raw?.updated_at,
  };
}

export function mergeRuntimeConfig(raw: any, legacyUi?: Partial<AppConfig> | null): AppRuntimeConfig {
  const liveTalkSource =
    raw?.live_talk && Object.keys(raw.live_talk).length > 0
      ? raw.live_talk
      : legacyUi?.dashboard?.liveTalk;
  const onboardingSource =
    raw?.onboarding && Object.keys(raw.onboarding).length > 0
      ? raw.onboarding
      : legacyUi?.branding?.onboarding;
  const legacyUpi =
    typeof legacyUi?.branding?.upi_id === 'string' ? legacyUi.branding.upi_id : undefined;

  return {
    id: typeof raw?.id === 'number' ? raw.id : 1,
    version: typeof raw?.version === 'number' ? raw.version : 1,
    dashboard: mergeDashboardLayoutConfig(raw?.dashboard),
    onboarding: mergeOnboardingConfig(onboardingSource),
    live_talk: mergeLiveTalkConfig(liveTalkSource),
    payments: mergePaymentsConfig(raw?.payments, legacyUpi),
    support_legal: mergeSupportLegalConfig(raw?.support_legal),
    updated_at: raw?.updated_at,
  };
}
