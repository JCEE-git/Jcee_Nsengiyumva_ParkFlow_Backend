import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { closeDb } from '../src/db/connection.js';
import { applySchema } from '../src/db/schema.js';
import { seedDatabase } from '../src/db/seed.js';
import { calculateFee } from '../src/services/fees.js';

const app = createApp();
const EMAIL = { attendant: 'jcee@parkflow.rw', manager: 'manager@parkflow.rw', owner: 'owner@parkflow.rw', cashier: 'cashier@parkflow.rw' };
const PASSWORD = 'DemoPass24!';
const tokens = {};

beforeEach(() => { closeDb(); applySchema(); seedDatabase(); });

async function tokenFor(role) {
  if (!tokens[role]) tokens[role] = (await request(app).post('/api/auth/login').send({ identifier: EMAIL[role], password: PASSWORD })).body.data.token;
  return { Authorization: `Bearer ${tokens[role]}` };
}
const api = async (role, method, url, body) => {
  const r = request(app)[method](url).set(await tokenFor(role));
  return body ? r.send(body) : r;
};
const slotId = async (code) => (await api('attendant', 'get', '/api/facilities/1/slots')).body.data.find((s) => s.code === code).id;
const sessionFor = async (plate) => (await api('attendant', 'get', `/api/sessions?search=${encodeURIComponent(plate)}`)).body.data[0];

describe('authentication', () => {
  it('logs in with email and returns a token and role', async () => {
    const res = await request(app).post('/api/auth/login').send({ identifier: EMAIL.attendant, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.token).toBeTruthy();
    expect(res.body.data.user.role).toBe('ATTENDANT');
    expect(res.body.data.user.passwordHash).toBeUndefined();
  });
  it('rejects wrong passwords and invalid input', async () => {
    const bad = await request(app).post('/api/auth/login').send({ identifier: EMAIL.attendant, password: 'WrongPass1' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');
    const invalid = await request(app).post('/api/auth/login').send({ identifier: EMAIL.attendant });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });
  it('protects private endpoints', async () => {
    expect((await request(app).get('/api/sessions')).status).toBe(401);
    expect((await request(app).get('/api/sessions').set('Authorization', 'Bearer not.a.token')).status).toBe(401);
  });
});

describe('authorization', () => {
  it('blocks roles that may not register vehicles', async () => {
    const res = await api('cashier', 'post', '/api/sessions', { plate: 'RAJ 204 F', vehicleType: 'car', slotId: await slotId('A02') });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
  it('restricts users to their own parking facilities', async () => {
    const res = await api('attendant', 'get', '/api/facilities/2/slots');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FACILITY_FORBIDDEN');
    expect((await api('owner', 'get', '/api/facilities/2/slots')).status).toBe(200);
  });
  it('only lets managers and owners read audit logs', async () => {
    expect((await api('attendant', 'get', '/api/audit-logs')).status).toBe(403);
    const res = await api('manager', 'get', '/api/audit-logs');
    expect(res.status).toBe(200);
    expect(res.body.data.some((l) => l.action === 'LOGIN')).toBe(true);
  });
});

describe('vehicle entry', () => {
  it('creates a session, ticket and marks the slot OCCUPIED together', async () => {
    const id = await slotId('A02');
    const res = await api('attendant', 'post', '/api/sessions', { plate: 'raj204f', vehicleType: 'Car', phone: '+250 788 645 210', slotId: id });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ ticketNo: 'PF-1049', status: 'ACTIVE', plate: 'RAJ 204 F', slotCode: 'A02' });
    const slots = (await api('attendant', 'get', '/api/facilities/1/slots')).body.data;
    expect(slots.find((s) => s.code === 'A02').status).toBe('OCCUPIED');
  });
  it('prevents duplicate active vehicles and occupied slots', async () => {
    const dup = await api('attendant', 'post', '/api/sessions', { plate: 'RAB 123 C', vehicleType: 'CAR', slotId: await slotId('A02') });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_SESSION');
    const taken = await api('attendant', 'post', '/api/sessions', { plate: 'RAJ 204 F', vehicleType: 'CAR', slotId: await slotId('A01') });
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe('SLOT_UNAVAILABLE');
  });
  it('validates the plate format', async () => {
    const res = await api('attendant', 'post', '/api/sessions', { plate: 'ABC', vehicleType: 'CAR', slotId: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('plate');
  });
});

describe('checkout and payments', () => {
  it('requires checkout first, correct amount and permission', async () => {
    const early = await sessionFor('RAF 682 D');
    const noCheckout = await api('cashier', 'post', `/api/sessions/${early.id}/payments`, { method: 'CASH', amount: 500 });
    expect(noCheckout.body.error.code).toBe('CHECKOUT_REQUIRED');
    const s = await sessionFor('RAB 123 C');
    const co = await api('attendant', 'post', `/api/sessions/${s.id}/checkout`);
    expect(co.body.data.billing.amount).toBe(500);
    const cash = await api('attendant', 'post', `/api/sessions/${s.id}/payments`, { method: 'CASH', amount: 500 });
    expect(cash.status).toBe(403);
    expect(cash.body.error.code).toBe('CASH_NOT_PERMITTED');
    const wrong = await api('cashier', 'post', `/api/sessions/${s.id}/payments`, { method: 'CASH', amount: 100 });
    expect(wrong.status).toBe(422);
    expect(wrong.body.error.code).toBe('AMOUNT_MISMATCH');
  });
  it('completes the session, releases the slot and issues a receipt after a successful cash payment', async () => {
    const s = await sessionFor('RAB 123 C');
    await api('cashier', 'post', `/api/sessions/${s.id}/checkout`);
    const pay = await api('cashier', 'post', `/api/sessions/${s.id}/payments`, { method: 'CASH', amount: 500 });
    expect(pay.status).toBe(201);
    expect(pay.body.data.status).toBe('SUCCESS');
    expect((await api('cashier', 'get', `/api/sessions/${s.id}`)).body.data.status).toBe('COMPLETED');
    const slots = (await api('attendant', 'get', '/api/facilities/1/slots')).body.data;
    expect(slots.find((x) => x.code === 'A01').status).toBe('AVAILABLE');
    const again = await api('cashier', 'post', `/api/sessions/${s.id}/payments`, { method: 'CASH', amount: 500 });
    expect(again.status).toBe(409);
    const receipt = await api('cashier', 'get', `/api/payments/${pay.body.data.id}/receipt`);
    expect(receipt.body.data).toMatchObject({ amount: 500, currency: 'RWF', plate: 'RAB 123 C', method: 'CASH' });
    expect(receipt.body.data.receiptNo).toMatch(/^RCT-/);
  });
  it('keeps the session active when simulated Mobile Money fails, then allows a retry', async () => {
    const s = await sessionFor('RAB 123 C');
    await api('attendant', 'post', `/api/sessions/${s.id}/checkout`);
    const failed = await api('attendant', 'post', `/api/sessions/${s.id}/payments`, { method: 'MOBILE_MONEY', amount: 500, payerPhone: '0788000000' });
    expect(failed.body.data.status).toBe('FAILED');
    expect((await api('attendant', 'get', `/api/sessions/${s.id}`)).body.data.status).toBe('ACTIVE');
    const retry = await api('attendant', 'post', `/api/sessions/${s.id}/payments`, { method: 'MOBILE_MONEY', amount: 500, payerPhone: '0788123456' });
    expect(retry.body.data.status).toBe('SUCCESS');
    expect((await api('attendant', 'get', `/api/sessions/${s.id}`)).body.data.status).toBe('COMPLETED');
  });
  it('handles pending Mobile Money: no duplicates, only authorized users confirm', async () => {
    const s = await sessionFor('RAB 123 C');
    await api('attendant', 'post', `/api/sessions/${s.id}/checkout`);
    const pending = await api('attendant', 'post', `/api/sessions/${s.id}/payments`, { method: 'MOBILE_MONEY', amount: 500, payerPhone: '0788001111' });
    expect(pending.body.data.status).toBe('PENDING');
    const dup = await api('attendant', 'post', `/api/sessions/${s.id}/payments`, { method: 'MOBILE_MONEY', amount: 500, payerPhone: '0788123456' });
    expect(dup.body.error.code).toBe('DUPLICATE_PAYMENT');
    expect((await api('attendant', 'post', `/api/payments/${pending.body.data.id}/confirm`)).status).toBe(403);
    const ok = await api('cashier', 'post', `/api/payments/${pending.body.data.id}/confirm`);
    expect(ok.body.data.status).toBe('SUCCESS');
    expect((await api('attendant', 'get', `/api/sessions/${s.id}`)).body.data.status).toBe('COMPLETED');
  });
});

describe('dashboard and pricing', () => {
  it('reports slot totals and active sessions', async () => {
    const res = await api('attendant', 'get', '/api/dashboard');
    expect(res.body.data.slots).toMatchObject({ total: 16, available: 7, occupied: 8, reserved: 1, occupancyPercent: 50 });
    expect(res.body.data.activeSessions).toBe(8);
  });
  it('calculates grace period, hourly rounding and daily cap', () => {
    const rule = { hourly_rate: 500, grace_minutes: 10, daily_cap: 5000 };
    const at = (m) => calculateFee({ entryTime: '2026-06-16T08:00:00Z', exitTime: new Date(Date.parse('2026-06-16T08:00:00Z') + m * 60000).toISOString(), rule }).amount;
    expect(at(8)).toBe(0);
    expect(at(11)).toBe(500);
    expect(at(61)).toBe(1000);
    expect(at(600)).toBe(5000);
  });
  it('exposes a health check', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data.database).toBe('up');
  });
});
