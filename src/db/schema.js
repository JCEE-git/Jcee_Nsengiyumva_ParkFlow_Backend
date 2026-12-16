import fs from 'node:fs';
import { getDb } from './connection.js';

export function applySchema() {
  const sql = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  getDb().exec(sql);
}
