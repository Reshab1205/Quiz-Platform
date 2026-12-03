import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import * as fs from 'fs';
import * as path from 'path';
import mongoose from 'mongoose';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app-setup';
import { validateEnv } from '../src/config/env.validation';

export function loadApiEnvIntoProcess() {
  const envPath = path.resolve(__dirname, '../.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (!(k in process.env)) {
      process.env[k] = v;
    }
  }
}

export interface TestContext {
  app: INestApplication;
  dbName: string;
  storageDir: string;
  cleanup: () => Promise<void>;
}

export async function createE2eApp(
  envOverrides: Record<string, string> = {},
): Promise<TestContext> {
  loadApiEnvIntoProcess();

  const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const dbName = `quizmaster_test_${suffix}`;
  const storageDir = path.resolve(__dirname, `../storage-test-${suffix}`);

  process.env.NODE_ENV = 'test';
  process.env.MONGODB_DB_NAME = dbName;
  process.env.STORAGE_DIR = storageDir;
  process.env.ALLOW_TEACHER_SIGNUP = 'true';
  process.env.THROTTLE_ACCESS_LIMIT = envOverrides.THROTTLE_ACCESS_LIMIT ?? '100';
  process.env.THROTTLE_LOGIN_LIMIT = envOverrides.THROTTLE_LOGIN_LIMIT ?? '100';
  process.env.THROTTLE_DEFAULT_LIMIT = envOverrides.THROTTLE_DEFAULT_LIMIT ?? '1000';

  for (const [k, v] of Object.entries(envOverrides)) {
    process.env[k] = v;
  }

  const validated = validateEnv({ ...process.env });

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService(validated))
    .compile();

  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();

  const cleanup = async () => {
    await app.close();
    try {
      const uri = process.env.MONGODB_URI!;
      const conn = await mongoose.createConnection(uri, { dbName }).asPromise();
      await conn.dropDatabase();
      await conn.close();
    } catch {
      // ignore cleanup drop errors
    }
    fs.rmSync(storageDir, { recursive: true, force: true });
  };

  return { app, dbName, storageDir, cleanup };
}

export function assertNoForbiddenKeys(obj: unknown, forbiddenKeys: string[]) {
  if (obj === null || obj === undefined || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (const item of obj) assertNoForbiddenKeys(item, forbiddenKeys);
    return;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (forbiddenKeys.includes(k)) {
      throw new Error(`Forbidden key "${k}" leaked in student payload`);
    }
    assertNoForbiddenKeys(v, forbiddenKeys);
  }
}
