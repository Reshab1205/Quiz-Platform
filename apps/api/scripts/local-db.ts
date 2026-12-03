import { MongoMemoryReplSet } from 'mongodb-memory-server';
import * as fs from 'fs';
import * as path from 'path';

async function main() {
  const dbPath = path.resolve(__dirname, '../.local-mongo-data');
  fs.mkdirSync(dbPath, { recursive: true });
  const replSet = await MongoMemoryReplSet.create({
    replSet: {
      count: 1,
      storageEngine: 'wiredTiger',
      dbName: process.env.MONGODB_DB_NAME || 'quizmaster',
    },
    instanceOpts: [
      {
        port: 27027,
        dbPath,
      },
    ],
  });
  const uri = replSet.getUri();
  console.log(`Local MongoDB ReplicaSet listening at: ${uri}`);
  console.log('Set MONGODB_URI in apps/api/.env to this URI if Atlas is unreachable.');

  const shutdown = async () => {
    await replSet.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
