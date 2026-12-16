import fs from 'node:fs';
import config from '../config/env.js';
import { closeDb } from './connection.js';
import { applySchema } from './schema.js';
import { seedDatabase } from './seed.js';

if (process.argv.includes('--reset') && config.dbPath !== ':memory:') {
  for (const f of [config.dbPath, `${config.dbPath}-wal`, `${config.dbPath}-shm`]) fs.rmSync(f, { force: true });
}
applySchema();
console.log(seedDatabase() ? 'Database created and demo data loaded.' : 'Database already contains data; nothing seeded.');
closeDb();
