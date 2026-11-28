import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SYNTHETIC_EMAIL_DOMAIN = "noemail.mindflow.internal";
const USERNAME_REGEX = /^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$/;
const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "root",
  "support",
  "help",
  "mindflow",
  "official",
  "staff",
  "moderator",
  "mod",
  "system",
  "security",
  "billing",
  "payments",
  "api",
  "auth",
  "login",
  "signin",
  "signup",
  "register",
  "logout",
  "profile",
  "settings",
  "dashboard",
  "account",
  "accounts",
  "about",
  "privacy",
  "terms",
  "contact",
  "null",
  "undefined",
  "anonymous",
  "guest",
  "me",
  "user",
  "users",
  "student",
  "team",
  "info",
  "noreply",
  "test",
]);

// Lightweight per-isolate sliding-window rate limiter (8 signups / 10 min per IP)
const RATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 8;
const rateLimitBuckets = new Map<string, number[]>();

function isRateLimited(clientKey: string): boolean {
  const now = Date.now();
  const timestamps = (rateLimitBuckets.get(clientKey) ?? []).filter(
    (ts) => now - ts < RATE_WINDOW_MS
  );
  if (timestamps.length >= MAX_REQUESTS_PER_WINDOW) {
    rateLimitBuckets.set(clientKey, timestamps);
    return true;
  }
  timestamps.push(now);
  rateLimitBuckets.set(clientKey, timestamps);
  if (rateLimitBuckets.size > 2000) {
    for (const [key, list] of rateLimitBuckets.entries()) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) {
        rateLimitBuckets.delete(key);
      }
    }
  }
  return false;
}

function validatePasswordPolicy(password: string): string | null {
  if (!password || password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    return "Password must include uppercase, lowercase, a number, and a symbol.";
  }
  return null;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  try {
    const forwardedFor = req.headers.get("x-forwarded-for") || req.headers.get("cf-connecting-ip") || "unknown";
    const clientIp = forwardedFor.split(",")[0]?.trim() || "unknown";
    if (isRateLimited(clientIp)) {
      return jsonResponse(
        { error: "Too many account creation attempts. Please wait a few minutes and try again." },
        429
      );
    }

    const payload = await req.json().catch(() => null);
    if (!payload || typeof payload !== "object") {
      return jsonResponse({ error: "Invalid request payload." }, 400);
    }

    const fullName = String((payload as Record<string, unknown>).full_name || "").trim();
    const rawUsername = String((payload as Record<string, unknown>).username || "").trim().toLowerCase();
    const password = String((payload as Record<string, unknown>).password || "");
    const termsVersion = String((payload as Record<string, unknown>).terms_accepted_version || "").trim();
    const ageConfirmed = String((payload as Record<string, unknown>).age_confirmed || "").trim();

    if (!fullName || fullName.length > 100) {
      return jsonResponse({ error: "Please enter a valid full name." }, 400);
    }

    if (
      !rawUsername ||
      rawUsername.includes("@") ||
      rawUsername.length < 3 ||
      rawUsername.length > 24 ||
      rawUsername.includes("..") ||
      !USERNAME_REGEX.test(rawUsername)
    ) {
      return jsonResponse(
        { error: "Username must be 3–24 lowercase letters, numbers, underscores, or dots." },
        400
      );
    }

    if (RESERVED_USERNAMES.has(rawUsername)) {
      return jsonResponse(
        { error: "This username is reserved. Please pick another." },
        400
      );
    }

    const passwordErr = validatePasswordPolicy(password);
    if (passwordErr) {
      return jsonResponse({ error: passwordErr }, 400);
    }

    if (!termsVersion || !ageConfirmed) {
      return jsonResponse(
        { error: "Please confirm you are 18+ and accept the Terms of Use & Privacy Policy." },
        400
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Server auth configuration is unavailable." }, 500);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Check username availability upfront for fast 409 response
    const { data: existingProfile, error: lookupError } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("username", rawUsername)
      .maybeSingle();

    if (lookupError) {
      return jsonResponse({ error: "Could not verify username availability. Please try again." }, 500);
    }

    if (existingProfile?.id) {
      return jsonResponse(
        { error: `@${rawUsername} is already taken. Please choose another username.`, code: "username_taken" },
        409
      );
    }

    const syntheticEmail = `${crypto.randomUUID()}@${SYNTHETIC_EMAIL_DOMAIN}`;
    const acceptedAt = new Date().toISOString();

    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: syntheticEmail,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        username: rawUsername,
        username_confirmed: true,
        email_verified_real: false,
        auth_tier: "basic_username",
        terms_accepted_version: termsVersion,
        terms_accepted_at: acceptedAt,
        age_confirmed: ageConfirmed,
      },
    });

    if (createError || !created?.user) {
      const msg = String(createError?.message || "Could not create account.");
      if (msg.toLowerCase().includes("duplicate") || msg.toLowerCase().includes("unique")) {
        return jsonResponse(
          { error: `@${rawUsername} is already taken. Please choose another username.`, code: "username_taken" },
          409
        );
      }
      return jsonResponse({ error: msg }, 400);
    }

    return jsonResponse(
      {
        ok: true,
        user_id: created.user.id,
        username: rawUsername,
        auth_email: syntheticEmail,
        auth_tier: "basic_username",
      },
      201
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected signup error.";
    return jsonResponse({ error: message }, 500);
  }
});
