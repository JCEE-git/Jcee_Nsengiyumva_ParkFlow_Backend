import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import config from '../config/env.js';
import { getDb } from '../db/connection.js';
import { AppError } from '../utils/AppError.js';
import { audit } from './audit.service.js';
import { getUserContext } from './user.service.js';
import { inList } from './access.js';

const DUMMY_HASH = bcrypt.hashSync('timing-safe-dummy', 10);

export function describeUser(ctx) {
  const facilities = getDb().prepare(`SELECT id, name, level FROM facilities WHERE id IN ${inList(ctx.facilityIds)} ORDER BY id`).all(...ctx.facilityIds);
  return { id: ctx.id, name: ctx.name, email: ctx.email, phone: ctx.phone, role: ctx.role, facilities };
}

export async function login({ identifier, password }, ip) {
  const key = identifier.toLowerCase().replace(/\s/g, '');
  const row = getDb().prepare('SELECT id, password_hash, is_active FROM users WHERE lower(email) = ? OR phone = ?').get(key, key);
  const valid = await bcrypt.compare(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !valid || !row.is_active) {
    audit({ action: 'LOGIN_FAILED', entity: 'user', details: { identifier: key }, ip });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }
  const ctx = getUserContext(row.id);
  audit({ userId: ctx.id, action: 'LOGIN', entity: 'user', entityId: ctx.id, ip });
  const token = jwt.sign({ sub: ctx.id, role: ctx.role }, config.jwtSecret, { algorithm: 'HS256', expiresIn: config.jwtExpiresIn });
  return { token, user: describeUser(ctx) };
}

export async function registerUser(creator, input, ip) {
  const allowed = creator.role === 'OWNER' ? ['OWNER', 'MANAGER', 'ATTENDANT', 'CASHIER'] : ['ATTENDANT', 'CASHIER'];
  if (!allowed.includes(input.role)) throw new AppError(403, 'ROLE_NOT_ALLOWED', `A ${creator.role} cannot create ${input.role} accounts.`);
  if (input.role !== 'OWNER') {
    if (!input.facilityIds.length) throw new AppError(400, 'VALIDATION_ERROR', 'Assign at least one parking facility.', [{ field: 'facilityIds', message: 'Required for this role.' }]);
    for (const f of input.facilityIds) if (!creator.facilityIds.includes(f)) throw new AppError(403, 'FACILITY_FORBIDDEN', `You cannot assign facility ${f}.`);
  }
  const db = getDb();
  if (db.prepare('SELECT 1 FROM users WHERE lower(email) = ? OR (phone IS NOT NULL AND phone = ?)').get(input.email, input.phone ?? null)) {
    throw new AppError(409, 'USER_EXISTS', 'A user with this email or phone already exists.');
  }
  const hash = await bcrypt.hash(input.password, 10);
  const id = db.transaction(() => {
    const role = db.prepare('SELECT id FROM roles WHERE name = ?').get(input.role).id;
    const uid = db.prepare('INSERT INTO users(name,email,phone,password_hash,role_id) VALUES (?,?,?,?,?)').run(input.name, input.email, input.phone ?? null, hash, role).lastInsertRowid;
    if (input.role !== 'OWNER') for (const f of input.facilityIds) db.prepare('INSERT INTO user_facilities VALUES (?,?)').run(uid, f);
    audit({ userId: creator.id, action: 'USER_CREATED', entity: 'user', entityId: uid, details: { role: input.role, email: input.email }, ip });
    return uid;
  })();
  return describeUser(getUserContext(id));
}
