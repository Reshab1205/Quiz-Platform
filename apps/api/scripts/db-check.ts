import * as fs from 'fs';
import * as path from 'path';
import mongoose from 'mongoose';

function loadEnv() {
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

function redactUri(uri: string): string {
  return uri.replace(/\/\/[^@]+@/, '//***@');
}

async function main() {
  loadEnv();
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'quizmaster';
  if (!uri) {
    console.error('ERROR: MONGODB_URI is not set in apps/api/.env');
    process.exit(1);
  }
  try {
    await mongoose.connect(uri, {
      dbName,
      serverSelectionTimeoutMS: 10000,
    });
    const admin = mongoose.connection.db!.admin();
    const res = await admin.ping();
    console.log('OK', JSON.stringify(res), 'db:', dbName);
    await mongoose.disconnect();
  } catch (err: unknown) {
    const e = err as { name?: string; message?: string; code?: string | number };
    const safeMsg = (e.message || 'Unknown error').replace(
      /mongodb(\+srv)?:\/\/[^@]+@/gi,
      'mongodb$1://***@',
    );
    console.error(
      `DB_CHECK_FAILED (${redactUri(uri)}): ${e.name || 'Error'} [code=${e.code ?? 'n/a'}] ${safeMsg}`,
    );
    process.exit(1);
  }
}

main();
