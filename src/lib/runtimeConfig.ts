import { ENV } from '../config/environment';

export const RUNTIME_CONFIG = {
  LIVE_PROXY_URL: ENV.LIVE_PROXY_URL,
  CHAT_AI_URL: `${ENV.SUPABASE_URL}/functions/v1/chat-ai`,
  TTS_AI_URL: `${ENV.SUPABASE_URL}/functions/v1/tts-gateway`,
};
