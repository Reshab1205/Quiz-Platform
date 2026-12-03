export interface EnvConfig {
  PORT: number;
  NODE_ENV: 'development' | 'production' | 'test';
  MONGODB_URI: string;
  MONGODB_DB_NAME: string;
  JWT_SECRET: string;
  APP_ORIGIN: string;
  STORAGE_DIR: string;
  MAX_UPLOAD_MB: number;
  MAX_IMPORT_ROWS: number;
  ALLOW_TEACHER_SIGNUP: boolean;
  SEED_TEACHER_EMAIL: string;
  SEED_TEACHER_PASSWORD: string;
  SEED_TEACHER_NAME: string;
  THROTTLE_ACCESS_LIMIT: number;
  THROTTLE_LOGIN_LIMIT: number;
  THROTTLE_DEFAULT_LIMIT: number;
}

function parseBool(val: unknown, fallback: boolean): boolean {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'boolean') return val;
  const s = String(val).trim().toLowerCase();
  if (s === 'true' || s === '1') return true;
  if (s === 'false' || s === '0') return false;
  throw new Error(`Invalid boolean env value: ${val}`);
}

function parseIntPositive(val: unknown, fallback: number, name: string): number {
  if (val === undefined || val === null || val === '') return fallback;
  const n = Number(val);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`Invalid positive integer for ${name}: ${val}`);
  }
  return n;
}

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const nodeEnv = String(config.NODE_ENV || 'development') as EnvConfig['NODE_ENV'];
  if (!['development', 'production', 'test'].includes(nodeEnv)) {
    throw new Error(`Invalid NODE_ENV: ${nodeEnv}`);
  }

  const mongodbUri = String(config.MONGODB_URI || '').trim();
  if (!mongodbUri && nodeEnv !== 'test') {
    throw new Error('MONGODB_URI is required');
  }

  const jwtSecret = String(config.JWT_SECRET || '').trim();
  if ((!jwtSecret || jwtSecret.length < 32) && nodeEnv !== 'test') {
    throw new Error('JWT_SECRET must be at least 32 characters');
  }

  return {
    PORT: parseIntPositive(config.PORT, 4000, 'PORT'),
    NODE_ENV: nodeEnv,
    MONGODB_URI: mongodbUri || 'mongodb://127.0.0.1:27017/quizmaster_test',
    MONGODB_DB_NAME: String(config.MONGODB_DB_NAME || 'quizmaster').trim(),
    JWT_SECRET: jwtSecret || 'test-jwt-secret-at-least-32-chars-long',
    APP_ORIGIN: String(
      config.APP_ORIGIN ||
        (config.VERCEL
          ? 'https://quiz-platform-5kgw.vercel.app'
          : 'http://localhost:3000'),
    ).trim(),
    STORAGE_DIR: String(
      config.VERCEL
        ? String(config.STORAGE_DIR || '').startsWith('/tmp')
          ? config.STORAGE_DIR
          : '/tmp/storage'
        : config.STORAGE_DIR || './storage',
    ).trim(),
    MAX_UPLOAD_MB: parseIntPositive(config.MAX_UPLOAD_MB, 10, 'MAX_UPLOAD_MB'),
    MAX_IMPORT_ROWS: parseIntPositive(config.MAX_IMPORT_ROWS, 5000, 'MAX_IMPORT_ROWS'),
    ALLOW_TEACHER_SIGNUP: parseBool(config.ALLOW_TEACHER_SIGNUP, true),
    SEED_TEACHER_EMAIL: String(config.SEED_TEACHER_EMAIL || 'teacher@quizmaster.local').trim().toLowerCase(),
    SEED_TEACHER_PASSWORD: String(config.SEED_TEACHER_PASSWORD || 'QuizMaster@2026'),
    SEED_TEACHER_NAME: String(config.SEED_TEACHER_NAME || 'Demo Teacher').trim(),
    THROTTLE_ACCESS_LIMIT: parseIntPositive(config.THROTTLE_ACCESS_LIMIT, 10, 'THROTTLE_ACCESS_LIMIT'),
    THROTTLE_LOGIN_LIMIT: parseIntPositive(config.THROTTLE_LOGIN_LIMIT, 10, 'THROTTLE_LOGIN_LIMIT'),
    THROTTLE_DEFAULT_LIMIT: parseIntPositive(config.THROTTLE_DEFAULT_LIMIT, 300, 'THROTTLE_DEFAULT_LIMIT'),
  };
}
