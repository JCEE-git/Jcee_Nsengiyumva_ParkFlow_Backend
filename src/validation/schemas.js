import { z } from 'zod';
import { normalizePlate, PLATE_RE } from '../utils/plate.js';

const upper = (schema) => z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase().replace(/\s+/g, '_') : v), schema);
const phone = z.preprocess(
  (v) => (typeof v === 'string' ? v.replace(/[\s-]/g, '') || undefined : v),
  z.string().regex(/^\+?\d{9,13}$/, 'Enter a valid phone number.').optional(),
);
const id = z.coerce.number().int().positive();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.');
const VEHICLE = ['CAR', 'MOTORBIKE', 'TRUCK'];

export const idParam = z.object({ id });
export const loginSchema = z.object({ identifier: z.string().trim().min(3).max(120), password: z.string().min(6).max(128) });
export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(120),
  phone,
  password: z.string().min(8).max(128).regex(/[A-Za-z]/, 'Password needs a letter.').regex(/\d/, 'Password needs a number.'),
  role: upper(z.enum(['OWNER', 'MANAGER', 'ATTENDANT', 'CASHIER'])),
  facilityIds: z.array(id).default([]),
});
export const slotQuery = z.object({ status: upper(z.enum(['AVAILABLE', 'OCCUPIED', 'RESERVED'])).optional(), type: upper(z.enum(VEHICLE)).optional() });
export const entrySchema = z.object({
  plate: z.string().trim().transform(normalizePlate).refine((p) => PLATE_RE.test(p), 'Use the Rwandan format, for example RAJ 204 F.'),
  vehicleType: upper(z.enum(VEHICLE)),
  phone,
  slotId: id,
});
export const sessionQuery = z.object({
  status: upper(z.enum(['ACTIVE', 'COMPLETED'])).optional(),
  search: z.string().trim().max(40).optional(),
  facilityId: id.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export const paymentSchema = z.object({
  method: upper(z.enum(['CASH', 'MOBILE_MONEY'])),
  amount: z.coerce.number().int().min(0),
  payerPhone: phone,
}).refine((d) => d.method !== 'MOBILE_MONEY' || !!d.payerPhone, { path: ['payerPhone'], message: 'Phone number is required for Mobile Money.' });
export const voidSchema = z.object({ reason: z.string().trim().min(3).max(200) });
export const paymentQuery = z.object({ status: upper(z.enum(['PENDING', 'SUCCESS', 'FAILED', 'VOIDED'])).optional(), facilityId: id.optional(), from: date.optional(), to: date.optional() });
export const rangeQuery = z.object({ from: date.optional(), to: date.optional(), facilityId: id.optional() });
export const auditQuery = z.object({ action: z.string().trim().max(40).optional(), userId: id.optional(), from: date.optional(), to: date.optional(), limit: z.coerce.number().int().min(1).max(500).default(100) });
