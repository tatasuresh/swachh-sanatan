import crypto from 'node:crypto';

const env = (k: string, d = '') => (process.env[k] ?? d).trim();

export const config = {
  port: Number(env('PORT', '3000')),
  databaseUrl: env('DATABASE_URL', 'postgres://swachh:swachh@localhost:5432/swachh'),
  dbSsl: env('PGSSL', '') === 'true' || /sslmode=require/.test(env('DATABASE_URL')),
  wisprKey: env('WISPR_API_KEY'),
  wisprUrl: env('WISPR_API_URL', 'https://platform-api.wisprflow.ai/api/v1/dash/api'),
  openaiKey: env('OPENAI_API_KEY'),
  openaiBase: env('OPENAI_BASE_URL', 'https://api.openai.com/v1'),
  openaiModel: env('OPENAI_MODEL', 'gpt-4.1-mini'),
  openaiVisionModel: env('OPENAI_VISION_MODEL', env('OPENAI_MODEL', 'gpt-4.1-mini')),
  openaiSttModel: env('OPENAI_STT_MODEL', 'gpt-4o-transcribe'),
  openaiTtsModel: env('OPENAI_TTS_MODEL', 'gpt-4o-mini-tts'),
  openaiTtsVoice: env('OPENAI_TTS_VOICE', 'coral'),
  adminPassword: env('ADMIN_PASSWORD', 'admin123'),
  sessionSecret: env('SESSION_SECRET') || crypto.randomBytes(32).toString('hex'),
  seedSample: env('SEED_SAMPLE_DATA', 'true') !== 'false',
  staticDir: env('STATIC_DIR', ''),
};

export const features = () => ({
  wispr: Boolean(config.wisprKey),
  openai: Boolean(config.openaiKey),
});
