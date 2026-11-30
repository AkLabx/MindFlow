import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import webPush from "https://esm.sh/web-push@3.6.6";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ServiceAccountCreds {
  project_id: string;
  client_email: string;
  private_key: string;
}

let cachedGoogleToken: { token: string; expiresAtMs: number } | null = null;

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const clean = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\\n/g, "")
    .replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getFcmAccessToken(creds: ServiceAccountCreds): Promise<string> {
  if (cachedGoogleToken && Date.now() < cachedGoogleToken.expiresAtMs) {
    return cachedGoogleToken.token;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimB64 = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const signingInput = `${headerB64}.${claimB64}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(creds.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(signingInput)
  );
  const jwt = `${signingInput}.${base64UrlEncode(new Uint8Array(sig))}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Google OAuth token exchange failed: ${tokenRes.status} ${errText}`);
  }

  const tokenJson = await tokenRes.json();
  cachedGoogleToken = {
    token: tokenJson.access_token,
    expiresAtMs: Date.now() + Math.max(60, (tokenJson.expires_in || 3600) - 120) * 1000,
  };
  return cachedGoogleToken.token;
}

function buildMessagePreview(msg: {
  text_content?: string | null;
  media_type?: string | null;
  file_name?: string | null;
}): string {
  if (msg.media_type === "image") {
    const caption = (msg.text_content || "").trim();
    return caption ? `📷 ${caption.slice(0, 120)}` : "📷 Photo";
  }
  if (msg.media_type === "voice") return "🎤 Voice note";
  if (msg.media_type === "file") return `📎 ${msg.file_name || "Attachment"}`;
  const text = (msg.text_content || "").trim();
  return text.length > 140 ? `${text.slice(0, 137)}...` : text || "New message";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      });
    }

    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    const {
      data: { user: caller },
      error: authErr,
    } = await supabaseAdmin.auth.getUser(token);

    if (authErr || !caller) {
      return new Response(JSON.stringify({ error: "Invalid session" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      });
    }

    const body = await req.json().catch(() => ({}));
    const messageId = typeof body?.message_id === "string" ? body.message_id : "";
    if (!UUID_REGEX.test(messageId)) {
      return new Response(JSON.stringify({ error: "Invalid message_id" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }

    // Atomic single-dispatch claim scoped strictly to caller's own message
    const { data: claimedMsg } = await supabaseAdmin
      .from("chat_room_messages")
      .update({ push_dispatched_at: new Date().toISOString() })
      .eq("id", messageId)
      .eq("sender_id", caller.id)
      .is("deleted_at", null)
      .is("push_dispatched_at", null)
      .select("id, room_id, sender_id, text_content, media_type, file_name")
      .maybeSingle();

    if (!claimedMsg) {
      return new Response(JSON.stringify({ deduped: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    const { data: senderProfile } = await supabaseAdmin
      .from("public_profiles")
      .select("full_name, username")
      .eq("id", caller.id)
      .maybeSingle();

    const senderName =
      senderProfile?.full_name ||
      (senderProfile?.username ? `@${senderProfile.username}` : "MindFlow Student");
    const fullPreview = buildMessagePreview(claimedMsg);

    const { data: participants } = await supabaseAdmin
      .from("chat_participants")
      .select("user_id, muted_until")
      .eq("room_id", claimedMsg.room_id)
      .neq("user_id", caller.id);

    const nowMs = Date.now();
    const candidateRecipientIds = (participants || [])
      .filter((p) => !p.muted_until || new Date(p.muted_until).getTime() <= nowMs)
      .map((p) => p.user_id);

    if (candidateRecipientIds.length === 0) {
      return new Response(JSON.stringify({ sent: 0, reason: "no_unmuted_recipients" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    // Filter out blocked pairs
    const { data: blocks } = await supabaseAdmin
      .from("user_blocks")
      .select("blocker_id, blocked_id")
      .or(`blocker_id.eq.${caller.id},blocked_id.eq.${caller.id}`);

    const blockedSet = new Set<string>();
    for (const b of blocks || []) {
      blockedSet.add(b.blocker_id === caller.id ? b.blocked_id : b.blocker_id);
    }

    const activeRecipientIds = candidateRecipientIds.filter((uid) => !blockedSet.has(uid));
    if (activeRecipientIds.length === 0) {
      return new Response(JSON.stringify({ sent: 0, reason: "blocked" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    // Read recipient notification & lockscreen privacy settings
    const { data: prefRows } = await supabaseAdmin
      .from("notification_preferences")
      .select("user_id, push_enabled, categories, chat_privacy")
      .in("user_id", activeRecipientIds);

    const prefMap = new Map((prefRows || []).map((r) => [r.user_id, r]));
    const allowedRecipientIds = activeRecipientIds.filter((uid) => {
      const pref = prefMap.get(uid);
      if (pref && pref.push_enabled === false) return false;
      const cats = pref?.categories as Record<string, boolean> | undefined;
      if (cats && cats.chat_messages === false) return false;
      return true;
    });

    if (allowedRecipientIds.length === 0) {
      return new Response(JSON.stringify({ sent: 0, reason: "opted_out" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    const formatPayloadForUser = (uid: string) => {
      const pref = prefMap.get(uid);
      const mode = pref?.chat_privacy?.lockscreen_preview || "full";
      if (mode === "hidden") {
        return { title: "MindFlow", body: "You have a new message" };
      }
      if (mode === "sender_only") {
        return { title: senderName, body: "Sent you a message" };
      }
      return { title: senderName, body: fullPreview };
    };

    let fcmSent = 0;
    let webSent = 0;

    // 1. Android / iOS FCM HTTP v1 Delivery
    const saRaw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
    if (saRaw) {
      try {
        const creds = JSON.parse(saRaw) as ServiceAccountCreds;
        if (creds?.project_id && creds?.client_email && creds?.private_key) {
          const { data: deviceTokens } = await supabaseAdmin
            .from("device_push_tokens")
            .select("id, user_id, platform, token")
            .in("user_id", allowedRecipientIds)
            .is("revoked_at", null);

          if (deviceTokens && deviceTokens.length > 0) {
            const accessToken = await getFcmAccessToken(creds);
            const fcmEndpoint = `https://fcm.googleapis.com/v1/projects/${creds.project_id}/messages:send`;

            await Promise.allSettled(
              deviceTokens.map(async (dt) => {
                const { title, body: msgBody } = formatPayloadForUser(dt.user_id);
                const res = await fetch(fcmEndpoint, {
                  method: "POST",
                  headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({
                    message: {
                      token: dt.token,
                      notification: { title, body: msgBody },
                      data: {
                        route: `/messages/${claimedMsg.room_id}`,
                        roomId: claimedMsg.room_id,
                        messageId: claimedMsg.id,
                      },
                      android: {
                        priority: "HIGH",
                        ttl: "2419200s",
                        collapse_key: `chat-${claimedMsg.room_id}`,
                        notification: {
                          channel_id: "mindflow_chat_messages",
                          tag: `chat-${claimedMsg.room_id}`,
                          sound: "default",
                          default_sound: true,
                          default_vibrate_timings: true,
                          notification_priority: "PRIORITY_MAX",
                        },
                      },
                    },
                  }),
                });

                if (res.ok) {
                  fcmSent += 1;
                } else {
                  const errText = await res.text().catch(() => "");
                  console.warn("[send-chat-push] FCM send warning:", res.status, errText);
                  if (
                    (res.status === 404 || res.status === 400) &&
                    (errText.includes("UNREGISTERED") || errText.includes("INVALID_ARGUMENT"))
                  ) {
                    await supabaseAdmin
                      .from("device_push_tokens")
                      .update({ revoked_at: new Date().toISOString() })
                      .eq("id", dt.id);
                  }
                }
              })
            );
          }
        }
      } catch (fcmErr) {
        console.error("[send-chat-push] FCM dispatch error:", fcmErr);
      }
    }

    // 2. PWA / Desktop Web Push Delivery
    const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY") || Deno.env.get("VITE_VAPID_PUBLIC_KEY");
    const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
    if (vapidPublicKey && vapidPrivateKey) {
      webPush.setVapidDetails("mailto:admin@mindflow.app", vapidPublicKey, vapidPrivateKey);

      const { data: webSubs } = await supabaseAdmin
        .from("push_subscriptions")
        .select("id, user_id, endpoint, auth, p256dh")
        .in("user_id", allowedRecipientIds);

      if (webSubs && webSubs.length > 0) {
        await Promise.allSettled(
          webSubs.map(async (sub) => {
            const { title, body: msgBody } = formatPayloadForUser(sub.user_id);
            const payload = JSON.stringify({
              title,
              body: msgBody,
              icon: "mindflow-logo-192x192.png",
              badge: "mindflow-icon.svg",
              tag: `chat-${claimedMsg.room_id}`,
              data: {
                route: `/messages/${claimedMsg.room_id}`,
                roomId: claimedMsg.room_id,
                messageId: claimedMsg.id,
              },
            });
            try {
              await webPush.sendNotification(
                { endpoint: sub.endpoint, keys: { auth: sub.auth, p256dh: sub.p256dh } },
                payload
              );
              webSent += 1;
            } catch (pushErr: any) {
              console.warn(
                "[send-chat-push] Web Push send warning:",
                pushErr?.statusCode,
                pushErr?.message
              );
              if (pushErr?.statusCode === 404 || pushErr?.statusCode === 410) {
                await supabaseAdmin.from("push_subscriptions").delete().eq("id", sub.id);
              }
            }
          })
        );
      }
    }

    return new Response(
      JSON.stringify({
        sent: fcmSent + webSent,
        fcmSent,
        webSent,
        fcmConfigured: Boolean(saRaw),
        webConfigured: Boolean(vapidPublicKey && vapidPrivateKey),
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error("[send-chat-push] Internal Error:", error);
    return new Response(JSON.stringify({ error: error?.message || "Internal error" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
