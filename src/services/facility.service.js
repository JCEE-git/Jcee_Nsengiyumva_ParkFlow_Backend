import { getDb } from '../db/connection.js';
import { assertFacilityAccess, inList } from './access.js';

export function listFacilities(user) {
  const db = getDb();
  return db.prepare(`SELECT f.id, f.name, f.level, f.address, COUNT(s.id) AS totalSlots, COALESCE(SUM(s.status='AVAILABLE'),0) AS available, COALESCE(SUM(s.status='OCCUPIED'),0) AS occupied, COALESCE(SUM(s.status='RESERVED'),0) AS reserved
    FROM facilities f LEFT JOIN slots s ON s.facility_id = f.id WHERE f.id IN ${inList(user.facilityIds)} GROUP BY f.id ORDER BY f.id`).all(...user.facilityIds);
}

export function listSlots(user, facilityId, { status, type }) {
  assertFacilityAccess(user, facilityId);
  return getDb().prepare(`SELECT s.id, s.code, s.vehicle_type AS vehicleType, s.status, v.plate, ps.ticket_no AS ticketNo
    FROM slots s LEFT JOIN parking_sessions ps ON ps.slot_id = s.id AND ps.status = 'ACTIVE' LEFT JOIN vehicles v ON v.id = ps.vehicle_id
    WHERE s.facility_id = ? AND (? IS NULL OR s.status = ?) AND (? IS NULL OR s.vehicle_type = ?) ORDER BY s.code`)
    .all(facilityId, status ?? null, status ?? null, type ?? null, type ?? null);
}

export function listPricing(user, facilityId) {
  assertFacilityAccess(user, facilityId);
  return getDb().prepare('SELECT vehicle_type AS vehicleType, hourly_rate AS hourlyRate, grace_minutes AS graceMinutes, daily_cap AS dailyCap FROM pricing_rules WHERE facility_id = ? ORDER BY vehicle_type').all(facilityId);
}
