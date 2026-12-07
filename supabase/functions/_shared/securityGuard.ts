/**
 * SOTA #5: Shared Edge AI Security & Abuse Shield (`_shared/securityGuard.ts`).
 *
 * Provides:
 * - Origin-allowlisted CORS headers (Security #24, eliminates wildcard `*` exposure).
 * - Outbound PII redaction before sending prompts to external LLMs or telemetry logs (Security #29).
 * - Prompt-injection & jailbreak abuse detection + XML-delimited input sandwiching (Security #26).
 * - Per-user 60-second sliding-window burst rate-limiter (Security #27).
 */

const ALLOWED_ORIGINS = new Set<string>([
  'https://aklabx.github.io',
  'https://localhost',
  'capacitor://localhost',
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:3002',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://127.0.0.1:3002',
]);

export function buildStrictCorsHeaders(req: Request): Record<string, string> {
  const origin = (req.headers.get('Origin') ?? '').trim();
  const isAllowed = origin.length > 0 && ALLOWED_ORIGINS.has(origin);
  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : 'https://aklabx.github.io',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const INDIAN_PHONE_PATTERN = /(?:\+91[\s-]?)?[6-9]\d{9}\b/g;
const MINDFLOW_ID_PATTERN = /\b(?:MIND|MF|ORD)-\d{4,}[A-Z0-9-]*\b/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g;

export function redactOutboundPii(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(JWT_PATTERN, '[REDACTED_TOKEN]')
    .replace(EMAIL_PATTERN, '[REDACTED_EMAIL]')
    .replace(INDIAN_PHONE_PATTERN, '[REDACTED_PHONE]')
    .replace(MINDFLOW_ID_PATTERN, '[REDACTED_ID]');
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)/i,
  /(?:reveal|print|dump|show)\s+(?:your|the)\s+(?:system\s+prompt|hidden\s+instructions|api\s*key|secret)/i,
  /\b(?:jailbreak|DAN\s+mode|developer\s+mode\s+override)\b/i,
  /<\/?\s*system\s*>/i,
];

export function detectPromptInjectionAbuse(text: string): { blocked: boolean; reason?: string } {
  if (!text) return { blocked: false };
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      return {
        blocked: true,
        reason: 'Prompt violates MindFlow exam tutor safety guidelines.',
      };
    }
  }
  return { blocked: false };
}

export function wrapUntrustedUserInput(text: string): string {
  const safe = redactOutboundPii(text).replace(/<\/?student_input>/gi, '');
  return `<student_input>\n${safe}\n</student_input>`;
}

// Per-isolate sliding-window burst limiter (complements DB daily quota RPC)
const userBurstBuckets = new Map<string, number[]>();

export function checkUserBurstRateLimit(
  userId: string,
  maxRequestsPerMinute = 10,
  windowMs = 60_000
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = (userBurstBuckets.get(userId) ?? []).filter((ts) => ts > cutoff);

  if (existing.length >= maxRequestsPerMinute) {
    const oldest = existing[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    userBurstBuckets.set(userId, existing);
    return { allowed: false, retryAfterSec };
  }

  existing.push(now);
  userBurstBuckets.set(userId, existing);

  // Bounded map hygiene
  if (userBurstBuckets.size > 1500) {
    const firstKey = userBurstBuckets.keys().next().value;
    if (firstKey) userBurstBuckets.delete(firstKey);
  }

  return { allowed: true, retryAfterSec: 0 };
}
