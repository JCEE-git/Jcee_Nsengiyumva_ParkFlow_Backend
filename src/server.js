import config from './config/env.js';
import { createApp } from './app.js';
import { applySchema } from './db/schema.js';
import { seedDatabase } from './db/seed.js';
import { closeDb } from './db/connection.js';

applySchema();
if (config.autoSeed) seedDatabase();

const server = createApp().listen(config.port, () => console.log(`ParkFlow API listening on port ${config.port} (${config.env})`));
const shutdown = () => server.close(() => { closeDb(); process.exit(0); });
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
