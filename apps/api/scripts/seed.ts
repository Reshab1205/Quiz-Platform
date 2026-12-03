import * as fs from 'fs';
import * as path from 'path';
import * as bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { TeacherSchema } from '../src/schemas/teacher.schema';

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
    if (!(k in process.env)) process.env[k] = v;
  }
}

async function main() {
  loadEnv();
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'quizmaster';
  if (!uri) {
    throw new Error('MONGODB_URI is required');
  }

  const email = (process.env.SEED_TEACHER_EMAIL || 'teacher@quizmaster.local')
    .trim()
    .toLowerCase();
  const password = process.env.SEED_TEACHER_PASSWORD || 'QuizMaster@2026';
  const name = (process.env.SEED_TEACHER_NAME || 'Demo Teacher').trim();

  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10000 });
  const TeacherModel = mongoose.model('Teacher', TeacherSchema);

  const passwordHash = await bcrypt.hash(password, 12);
  const res = await TeacherModel.findOneAndUpdate(
    { email },
    {
      $set: { email, name, passwordHash, timezone: 'UTC', failedLoginCount: 0, lockedUntil: null },
      $setOnInsert: { tokenVersion: 1 },
    },
    { upsert: true, new: true },
  );

  console.log(`Seeded teacher: ${res.email} (id=${res._id})`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
