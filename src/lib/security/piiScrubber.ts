/**
 * Client-side Outbound PII Redactor & Prompt-Safety Helper (Security #26 & #29).
 * Strips accidental personal emails, phone numbers, Student/Order IDs, and bearer tokens
 * before sending AI prompts or telemetry logs.
 */

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const INDIAN_PHONE_PATTERN = /(?:\+91[\s-]?)?[6-9]\d{9}\b/g;
const MINDFLOW_ID_PATTERN = /\b(?:MIND|MF|ORD)-\d{4,}[A-Z0-9-]*\b/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g;

export function sanitizeOutboundAiPrompt(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(JWT_PATTERN, '[REDACTED_TOKEN]')
    .replace(EMAIL_PATTERN, '[REDACTED_EMAIL]')
    .replace(INDIAN_PHONE_PATTERN, '[REDACTED_PHONE]')
    .replace(MINDFLOW_ID_PATTERN, '[REDACTED_ID]');
}
