-- ParkFlow schema (SQLite). Timestamps are ISO-8601 UTC strings. Money is stored as integer RWF.
CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (name IN ('OWNER','MANAGER','ATTENDANT','CASHIER'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  role_id INTEGER NOT NULL REFERENCES roles(id),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS facilities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  level TEXT,
  address TEXT,
  UNIQUE (name, level)
);

CREATE TABLE IF NOT EXISTS user_facilities (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  facility_id INTEGER NOT NULL REFERENCES facilities(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, facility_id)
);

CREATE TABLE IF NOT EXISTS slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  facility_id INTEGER NOT NULL REFERENCES facilities(id),
  code TEXT NOT NULL,
  vehicle_type TEXT NOT NULL DEFAULT 'CAR' CHECK (vehicle_type IN ('CAR','MOTORBIKE','TRUCK')),
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE','OCCUPIED','RESERVED')),
  UNIQUE (facility_id, code)
);
CREATE INDEX IF NOT EXISTS idx_slots_facility_status ON slots (facility_id, status);

CREATE TABLE IF NOT EXISTS vehicles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plate TEXT NOT NULL UNIQUE,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('CAR','MOTORBIKE','TRUCK')),
  phone TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS pricing_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  facility_id INTEGER NOT NULL REFERENCES facilities(id),
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('CAR','MOTORBIKE','TRUCK')),
  hourly_rate INTEGER NOT NULL CHECK (hourly_rate >= 0),
  grace_minutes INTEGER NOT NULL DEFAULT 10 CHECK (grace_minutes >= 0),
  daily_cap INTEGER NOT NULL CHECK (daily_cap >= 0),
  UNIQUE (facility_id, vehicle_type)
);

CREATE TABLE IF NOT EXISTS parking_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_no TEXT NOT NULL UNIQUE,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id),
  slot_id INTEGER NOT NULL REFERENCES slots(id),
  facility_id INTEGER NOT NULL REFERENCES facilities(id),
  attendant_id INTEGER NOT NULL REFERENCES users(id),
  entry_time TEXT NOT NULL,
  checkout_time TEXT,
  exit_time TEXT,
  photo_path TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','COMPLETED')),
  fee_amount INTEGER CHECK (fee_amount IS NULL OR fee_amount >= 0),
  CHECK (exit_time IS NULL OR exit_time >= entry_time)
);
-- A vehicle or a slot can have only one ACTIVE session at a time.
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_vehicle ON parking_sessions (vehicle_id) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_slot ON parking_sessions (slot_id) WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS idx_sessions_facility_entry ON parking_sessions (facility_id, entry_time);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES parking_sessions(id),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  method TEXT NOT NULL CHECK (method IN ('CASH','MOBILE_MONEY')),
  reference TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('PENDING','SUCCESS','FAILED','VOIDED')),
  payer_phone TEXT,
  void_reason TEXT,
  processed_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- Prevent duplicate successful (or in-flight) payments for one session.
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_success_payment ON payments (session_id) WHERE status = 'SUCCESS';
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_pending_payment ON payments (session_id) WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS idx_payments_created ON payments (created_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  details TEXT,
  ip TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs (action);
