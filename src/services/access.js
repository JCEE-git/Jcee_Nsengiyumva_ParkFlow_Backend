import { AppError } from '../utils/AppError.js';

export const inList = (ids) => `(${ids.map(() => '?').join(',') || 'NULL'})`;

export function assertFacilityAccess(user, facilityId) {
  if (!user.facilityIds.includes(Number(facilityId))) throw new AppError(403, 'FACILITY_FORBIDDEN', 'You are not authorized to access this parking facility.');
}
export function scopeIds(user, facilityId) {
  if (facilityId) { assertFacilityAccess(user, facilityId); return [facilityId]; }
  return user.facilityIds;
}
export const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
export const rangeIso = ({ from, to }) => [from ? `${from}T00:00:00.000Z` : '0000-01-01', to ? `${to}T23:59:59.999Z` : '9999-12-31'];
