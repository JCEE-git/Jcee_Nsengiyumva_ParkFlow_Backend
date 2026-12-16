import { getDb } from '../db/connection.js';
import { scopeIds, rangeIso } from './access.js';

export function audit({ userId = null, action, entity = null, entityId = null, details = null, ip = null }) {
  getDb().prepare('INSERT INTO audit_logs(user_id,action,entity,entity_id,details,ip) VALUES (?,?,?,?,?,?)')
    .run(userId, action, entity, entityId == null ? null : String(entityId), details ? JSON.stringify(details) : null, ip);
}

export function listAudit(_user, { action, userId, from, to, limit }) {
  const [a, b] = rangeIso({ from, to });
  const rows = getDb().prepare(`SELECT l.id, l.action, l.entity, l.entity_id AS entityId, l.details, l.ip, l.created_at AS createdAt, u.id AS userId, u.name AS userName, r.name AS userRole
    FROM audit_logs l LEFT JOIN users u ON u.id = l.user_id LEFT JOIN roles r ON r.id = u.role_id
    WHERE l.created_at >= ? AND l.created_at <= ? AND (? IS NULL OR l.action = ?) AND (? IS NULL OR l.user_id = ?)
    ORDER BY l.id DESC LIMIT ?`).all(a, b, action ?? null, action ?? null, userId ?? null, userId ?? null, limit);
  return rows.map((r) => ({ ...r, details: r.details ? JSON.parse(r.details) : null }));
}
export { scopeIds };
