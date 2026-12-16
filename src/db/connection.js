import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import config from '../config/env.js';

// Thin wrapper over Node's built-in SQLite (no native compile step needed).
class Db {
  constructor(file) {
    this.raw = new DatabaseSync(file);
    this.raw.exec('PRAGMA foreign_keys = ON');
    if (file !== ':memory:') this.raw.exec('PRAGMA journal_mode = WAL');
  }
  prepare(sql) { return this.raw.prepare(sql); }
  exec(sql) { this.raw.exec(sql); }
  close() { this.raw.close(); }
  // Runs fn atomically: COMMIT on success, ROLLBACK if it throws.
  transaction(fn) {
    return (...args) => {
      this.raw.exec('BEGIN IMMEDIATE');
      try {
        const result = fn(...args);
        this.raw.exec('COMMIT');
        return result;
      } catch (err) {
        try { this.raw.exec('ROLLBACK'); } catch { /* already rolled back */ }
        throw err;
      }
    };
  }
}

let db;
export function getDb() {
  if (!db) {
    if (config.dbPath !== ':memory:') fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
    db = new Db(config.dbPath);
  }
  return db;
}
export function closeDb() {
  if (db) db.close();
  db = undefined;
}
