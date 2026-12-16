import { getDb } from '../db/connection.js';

export function getUserContext(id) {
  const db = getDb();
  const u = db.prepare('SELECT u.id, u.name, u.email, u.phone, u.is_active AS isActive, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?').get(id);
  if (!u) return null;
  u.facilityIds = (u.role === 'OWNER'
    ? db.prepare('SELECT id FROM facilities').all()
    : db.prepare('SELECT facility_id AS id FROM user_facilities WHERE user_id = ?').all(id)).map((r) => r.id);
  return u;
}
