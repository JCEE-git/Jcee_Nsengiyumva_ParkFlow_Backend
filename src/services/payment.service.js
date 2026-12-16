import crypto from 'node:crypto';
import { getDb } from '../db/connection.js';
import { AppError } from '../utils/AppError.js';
import { audit } from './audit.service.js';
import { assertFacilityAccess, inList, rangeIso } from './access.js';
import { getSession } from './session.service.js';

const CASH_ROLES = ['CASHIER', 'MANAGER', 'OWNER'];
const rand = () => crypto.randomBytes(3).toString('hex').toUpperCase();

// Simulated Mobile Money: phone ending 0000 fails, ending 1111 stays pending, anything else succeeds.
const simulateMobileMoney = (phone) => (phone.endsWith('0000') ? 'FAILED' : phone.endsWith('1111') ? 'PENDING' : 'SUCCESS');

// Completes the session and releases its slot. Always called inside a transaction together with the payment update.
function completeSession(db, sessionId, slotId, exitTime) {
  if (db.prepare("UPDATE parking_sessions SET status = 'COMPLETED', exit_time = ? WHERE id = ? AND status = 'ACTIVE'").run(exitTime, sessionId).changes !== 1) {
    throw new AppError(409, 'SESSION_NOT_ACTIVE', 'This session is already completed.');
  }
  db.prepare("UPDATE slots SET status = 'AVAILABLE' WHERE id = ?").run(slotId);
}

function loadPayment(user, id) {
  const db = getDb();
  const p = db.prepare('SELECT p.*, ps.facility_id, ps.slot_id, ps.checkout_time, ps.ticket_no FROM payments p JOIN parking_sessions ps ON ps.id = p.session_id WHERE p.id = ?').get(id);
  if (!p) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');
  assertFacilityAccess(user, p.facility_id);
  return p;
}
const shape = (p) => ({ id: p.id, sessionId: p.session_id, ticketNo: p.ticket_no, amount: p.amount, method: p.method, reference: p.reference, status: p.status, payerPhone: p.payer_phone, createdAt: p.created_at });

export function createPayment(user, sessionId, { method, amount, payerPhone }, ip) {
  const db = getDb();
  const pid = db.transaction(() => {
    const s = getSession(user, sessionId);
    if (s.status !== 'ACTIVE') throw new AppError(409, 'SESSION_NOT_ACTIVE', 'This session is already completed.');
    if (s.feeAmount == null) throw new AppError(409, 'CHECKOUT_REQUIRED', 'Run checkout to calculate the fee before paying.');
    if (method === 'CASH' && !CASH_ROLES.includes(user.role)) throw new AppError(403, 'CASH_NOT_PERMITTED', 'Only a cashier, manager or owner can accept cash.');
    if (amount !== s.feeAmount) throw new AppError(422, 'AMOUNT_MISMATCH', `Amount must equal the fee due (${s.feeAmount} RWF).`);
    if (db.prepare("SELECT 1 FROM payments WHERE session_id = ? AND status IN ('SUCCESS','PENDING')").get(sessionId)) throw new AppError(409, 'DUPLICATE_PAYMENT', 'This session already has a successful or pending payment.');
    const status = method === 'CASH' ? 'SUCCESS' : simulateMobileMoney(payerPhone);
    const reference = `${method === 'CASH' ? 'CSH' : 'MM'}-${s.ticketNo}-${rand()}`;
    const id = db.prepare('INSERT INTO payments(session_id,amount,method,reference,status,payer_phone,processed_by) VALUES (?,?,?,?,?,?,?)')
      .run(sessionId, amount, method, reference, status, payerPhone ?? null, user.id).lastInsertRowid;
    if (status === 'SUCCESS') completeSession(db, s.id, s.slotId, s.checkoutTime);
    audit({ userId: user.id, action: `PAYMENT_${status}`, entity: 'payment', entityId: id, details: { ticket: s.ticketNo, method, amount, reference }, ip });
    return id;
  })();
  return shape(loadPayment(user, pid));
}

export function confirmPayment(user, id, ip) {
  const db = getDb();
  db.transaction(() => {
    const p = loadPayment(user, id);
    if (p.status !== 'PENDING') throw new AppError(409, 'PAYMENT_NOT_PENDING', `Only PENDING payments can be confirmed (this one is ${p.status}).`);
    db.prepare("UPDATE payments SET status = 'SUCCESS', processed_by = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(user.id, id);
    completeSession(db, p.session_id, p.slot_id, p.checkout_time);
    audit({ userId: user.id, action: 'PAYMENT_CONFIRMED', entity: 'payment', entityId: id, details: { reference: p.reference }, ip });
  })();
  return shape(loadPayment(user, id));
}

export function voidPayment(user, id, reason, ip) {
  const db = getDb();
  db.transaction(() => {
    const p = loadPayment(user, id);
    if (p.status !== 'PENDING') throw new AppError(409, 'PAYMENT_NOT_PENDING', `Only PENDING payments can be voided (this one is ${p.status}).`);
    db.prepare("UPDATE payments SET status = 'VOIDED', void_reason = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(reason, id);
    audit({ userId: user.id, action: 'PAYMENT_VOIDED', entity: 'payment', entityId: id, details: { reference: p.reference, reason }, ip });
  })();
  return shape(loadPayment(user, id));
}

export function listPayments(user, { status, facilityId, from, to }) {
  const ids = facilityId ? (assertFacilityAccess(user, facilityId), [facilityId]) : user.facilityIds;
  const [a, b] = rangeIso({ from, to });
  return getDb().prepare(`SELECT p.id, p.amount, p.method, p.reference, p.status, p.created_at AS createdAt, ps.ticket_no AS ticketNo, v.plate, u.name AS processedBy
    FROM payments p JOIN parking_sessions ps ON ps.id = p.session_id JOIN vehicles v ON v.id = ps.vehicle_id JOIN users u ON u.id = p.processed_by
    WHERE ps.facility_id IN ${inList(ids)} AND p.created_at >= ? AND p.created_at <= ? AND (? IS NULL OR p.status = ?) ORDER BY p.id DESC LIMIT 200`)
    .all(...ids, a, b, status ?? null, status ?? null);
}

export function getReceipt(user, id) {
  const p = loadPayment(user, id);
  if (p.status !== 'SUCCESS') throw new AppError(409, 'RECEIPT_UNAVAILABLE', 'A receipt is only available for successful payments.');
  const r = getDb().prepare(`SELECT ps.ticket_no AS ticketNo, ps.entry_time AS entryTime, ps.exit_time AS exitTime, v.plate, v.vehicle_type AS vehicleType, s.code AS slotCode,
    f.name AS facilityName, f.level AS facilityLevel, u.name AS receivedBy FROM parking_sessions ps JOIN vehicles v ON v.id = ps.vehicle_id JOIN slots s ON s.id = ps.slot_id
    JOIN facilities f ON f.id = ps.facility_id JOIN users u ON u.id = ? WHERE ps.id = ?`).get(p.processed_by, p.session_id);
  const minutes = Math.max(0, Math.ceil((new Date(r.exitTime) - new Date(r.entryTime)) / 60000));
  return { receiptNo: `RCT-${String(p.id).padStart(6, '0')}`, ...r, durationMinutes: minutes, amount: p.amount, currency: 'RWF', method: p.method, reference: p.reference, status: p.status, paidAt: p.updated_at };
}
