import { getDb } from '../db/connection.js';
import { inList, rangeIso, scopeIds, startOfToday } from './access.js';

function slotCounts(ids) {
  const s = getDb().prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(status='AVAILABLE'),0) AS available, COALESCE(SUM(status='OCCUPIED'),0) AS occupied, COALESCE(SUM(status='RESERVED'),0) AS reserved FROM slots WHERE facility_id IN ${inList(ids)}`).get(...ids);
  return { ...s, occupancyPercent: s.total ? Math.round((s.occupied / s.total) * 100) : 0 };
}

export function dashboard(user, { facilityId }) {
  const ids = scopeIds(user, facilityId), db = getDb(), l = inList(ids), today = startOfToday();
  const activeSessions = db.prepare(`SELECT COUNT(*) AS n FROM parking_sessions WHERE status = 'ACTIVE' AND facility_id IN ${l}`).get(...ids).n;
  const registeredToday = db.prepare(`SELECT COUNT(*) AS n FROM parking_sessions WHERE entry_time >= ? AND facility_id IN ${l}`).get(today, ...ids).n;
  const pay = db.prepare(`SELECT p.method, COUNT(*) AS count, COALESCE(SUM(p.amount),0) AS total FROM payments p JOIN parking_sessions ps ON ps.id = p.session_id
    WHERE p.status = 'SUCCESS' AND p.created_at >= ? AND ps.facility_id IN ${l} GROUP BY p.method`).all(today, ...ids);
  const pending = db.prepare(`SELECT COUNT(*) AS n FROM payments p JOIN parking_sessions ps ON ps.id = p.session_id WHERE p.status = 'PENDING' AND ps.facility_id IN ${l}`).get(...ids).n;
  return {
    slots: slotCounts(ids), activeSessions, registeredToday,
    revenueToday: { total: pay.reduce((a, r) => a + r.total, 0), currency: 'RWF', byMethod: pay }, pendingPayments: pending,
  };
}

export function report(user, { from, to, facilityId }) {
  const ids = scopeIds(user, facilityId), [a, b] = rangeIso({ from, to });
  const rows = getDb().prepare(`SELECT ps.ticket_no AS ticketNo, v.plate, v.vehicle_type AS vehicleType, s.code AS slotCode, f.id AS facilityId, f.name AS facilityName, f.level AS facilityLevel,
    ps.entry_time AS entryTime, ps.exit_time AS exitTime, ps.status, COALESCE(pay.amount,0) AS amount, pay.method AS paymentMethod
    FROM parking_sessions ps JOIN vehicles v ON v.id = ps.vehicle_id JOIN slots s ON s.id = ps.slot_id JOIN facilities f ON f.id = ps.facility_id
    LEFT JOIN payments pay ON pay.session_id = ps.id AND pay.status = 'SUCCESS'
    WHERE ps.facility_id IN ${inList(ids)} AND ps.entry_time >= ? AND ps.entry_time <= ? ORDER BY ps.entry_time DESC LIMIT 1000`).all(...ids, a, b);
  const byMethod = {};
  for (const r of rows) if (r.paymentMethod) byMethod[r.paymentMethod] = (byMethod[r.paymentMethod] || 0) + r.amount;
  return {
    summary: {
      totalSessions: rows.length, activeSessions: rows.filter((r) => r.status === 'ACTIVE').length, completedSessions: rows.filter((r) => r.status === 'COMPLETED').length,
      revenue: rows.reduce((t, r) => t + r.amount, 0), currency: 'RWF', revenueByMethod: byMethod, ...slotCounts(ids),
    },
    rows,
  };
}
