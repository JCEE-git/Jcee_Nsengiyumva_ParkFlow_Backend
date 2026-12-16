import { getDb } from '../db/connection.js';
import { AppError } from '../utils/AppError.js';
import { audit } from './audit.service.js';
import { assertFacilityAccess, inList, scopeIds } from './access.js';
import { calculateFee } from './fees.js';

const SELECT = `SELECT ps.id, ps.ticket_no AS ticketNo, ps.status, ps.entry_time AS entryTime, ps.checkout_time AS checkoutTime, ps.exit_time AS exitTime,
  ps.photo_path AS photoPath, ps.fee_amount AS feeAmount, ps.facility_id AS facilityId, f.name AS facilityName, f.level AS facilityLevel,
  s.id AS slotId, s.code AS slotCode, v.plate, v.vehicle_type AS vehicleType, v.phone, u.name AS attendantName
  FROM parking_sessions ps JOIN vehicles v ON v.id = ps.vehicle_id JOIN slots s ON s.id = ps.slot_id
  JOIN facilities f ON f.id = ps.facility_id JOIN users u ON u.id = ps.attendant_id`;

export function getSession(user, id) {
  const row = getDb().prepare(`${SELECT} WHERE ps.id = ?`).get(id);
  if (!row) throw new AppError(404, 'SESSION_NOT_FOUND', 'Parking session not found.');
  assertFacilityAccess(user, row.facilityId);
  row.payments = getDb().prepare('SELECT id, amount, method, reference, status, created_at AS createdAt FROM payments WHERE session_id = ? ORDER BY id').all(id);
  return row;
}

export function listSessions(user, { status, search, facilityId, limit }) {
  const ids = scopeIds(user, facilityId);
  const q = search ? `%${search.replace(/[\s]/g, '').toUpperCase()}%` : null;
  return getDb().prepare(`${SELECT} WHERE ps.facility_id IN ${inList(ids)} AND (? IS NULL OR ps.status = ?)
    AND (? IS NULL OR REPLACE(v.plate,' ','') LIKE ? OR UPPER(ps.ticket_no) LIKE ?) ORDER BY ps.entry_time DESC LIMIT ?`)
    .all(...ids, status ?? null, status ?? null, q, q, q, limit);
}

export function registerEntry(user, { plate, vehicleType, phone, slotId }, photoPath, ip) {
  const db = getDb();
  const id = db.transaction(() => {
    const slot = db.prepare('SELECT * FROM slots WHERE id = ?').get(slotId);
    if (!slot) throw new AppError(404, 'SLOT_NOT_FOUND', 'Parking slot not found.');
    assertFacilityAccess(user, slot.facility_id);
    if (slot.status !== 'AVAILABLE') throw new AppError(409, 'SLOT_UNAVAILABLE', `Slot ${slot.code} is ${slot.status.toLowerCase()} and cannot be allocated.`);
    let vehicle = db.prepare('SELECT * FROM vehicles WHERE plate = ?').get(plate);
    if (vehicle) {
      const active = db.prepare("SELECT ticket_no FROM parking_sessions WHERE vehicle_id = ? AND status = 'ACTIVE'").get(vehicle.id);
      if (active) throw new AppError(409, 'DUPLICATE_SESSION', `${plate} already has an active session (${active.ticket_no}).`);
      db.prepare('UPDATE vehicles SET vehicle_type = ?, phone = COALESCE(?, phone) WHERE id = ?').run(vehicleType, phone ?? null, vehicle.id);
    } else {
      vehicle = { id: db.prepare('INSERT INTO vehicles(plate,vehicle_type,phone) VALUES (?,?,?)').run(plate, vehicleType, phone ?? null).lastInsertRowid };
    }
    const next = db.prepare("SELECT COALESCE(MAX(CAST(SUBSTR(ticket_no, 4) AS INTEGER)), 1000) + 1 AS n FROM parking_sessions").get().n;
    const ticket = `PF-${next}`;
    const sid = db.prepare('INSERT INTO parking_sessions(ticket_no,vehicle_id,slot_id,facility_id,attendant_id,entry_time,photo_path) VALUES (?,?,?,?,?,?,?)')
      .run(ticket, vehicle.id, slot.id, slot.facility_id, user.id, new Date().toISOString(), photoPath).lastInsertRowid;
    if (db.prepare("UPDATE slots SET status = 'OCCUPIED' WHERE id = ? AND status = 'AVAILABLE'").run(slot.id).changes !== 1) {
      throw new AppError(409, 'SLOT_UNAVAILABLE', `Slot ${slot.code} was just taken.`);
    }
    audit({ userId: user.id, action: 'VEHICLE_ENTRY', entity: 'session', entityId: sid, details: { ticket, plate, slot: slot.code }, ip });
    return sid;
  })();
  return getSession(user, id);
}

export function checkout(user, id, ip) {
  const db = getDb();
  const s = getSession(user, id);
  if (s.status !== 'ACTIVE') throw new AppError(409, 'SESSION_NOT_ACTIVE', 'This session is already completed.');
  if (db.prepare("SELECT 1 FROM payments WHERE session_id = ? AND status = 'PENDING'").get(id)) throw new AppError(409, 'PAYMENT_PENDING', 'A payment is pending for this session. Confirm or void it first.');
  const rule = db.prepare('SELECT * FROM pricing_rules WHERE facility_id = ? AND vehicle_type = ?').get(s.facilityId, s.vehicleType);
  if (!rule) throw new AppError(422, 'PRICING_NOT_FOUND', 'No pricing rule exists for this vehicle type.');
  const now = new Date().toISOString();
  const billing = calculateFee({ entryTime: s.entryTime, exitTime: now, rule });
  db.transaction(() => {
    db.prepare('UPDATE parking_sessions SET checkout_time = ?, fee_amount = ? WHERE id = ?').run(now, billing.amount, id);
    audit({ userId: user.id, action: 'CHECKOUT', entity: 'session', entityId: id, details: { ticket: s.ticketNo, ...billing }, ip });
  })();
  return { session: getSession(user, id), billing: { ...billing, currency: 'RWF', hourlyRate: rule.hourly_rate, graceMinutes: rule.grace_minutes, dailyCap: rule.daily_cap } };
}
