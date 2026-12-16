import bcrypt from 'bcryptjs';
import { getDb } from './connection.js';
import { calculateFee } from '../services/fees.js';

const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
const KINDS = { A12: 'TRUCK', A16: 'TRUCK', A14: 'MOTORBIKE', A15: 'MOTORBIKE' };
const ACTIVE = [
  ['PF-1048', 'RAG 417 B', 'MOTORBIKE', 'A14', 15], ['PF-1047', 'RAF 682 D', 'CAR', 'A03', 35],
  ['PF-1046', 'RAB 123 C', 'CAR', 'A01', 47], ['PF-1045', 'RAD 259 F', 'CAR', 'A04', 54],
  ['PF-1044', 'RAE 904 B', 'CAR', 'A07', 71], ['PF-1043', 'RAC 312 E', 'CAR', 'A09', 86],
  ['PF-1042', 'RAH 508 C', 'CAR', 'A11', 111], ['PF-1041', 'RAA 416 D', 'CAR', 'A13', 141],
];
// ticket, plate, type, slot, minutes ago (entry), stayed minutes, payment method
const HISTORY = [
  ['PF-1040', 'RBB 210 A', 'CAR', 'A05', 300, 90, 'CASH'], ['PF-1039', 'RAK 330 B', 'MOTORBIKE', 'A15', 280, 65, 'MOBILE_MONEY'],
  ['PF-1038', 'RAE 740 A', 'CAR', 'A06', 240, 150, 'MOBILE_MONEY'], ['PF-1037', 'RCA 118 D', 'TRUCK', 'A12', 1500, 140, 'CASH'],
  ['PF-1036', 'RAJ 555 C', 'CAR', 'A10', 1600, 75, 'CASH'], ['PF-1035', 'RAF 902 E', 'CAR', 'A02', 1700, 120, 'MOBILE_MONEY'],
  ['PF-1034', 'RAH 047 B', 'MOTORBIKE', 'A15', 2900, 100, 'CASH'], ['PF-1033', 'RAD 861 F', 'CAR', 'A05', 3000, 210, 'MOBILE_MONEY'],
];
const RATES = { CAR: [500, 5000], MOTORBIKE: [200, 2000], TRUCK: [1000, 10000] };

export function seedDatabase(db = getDb()) {
  if (db.prepare('SELECT COUNT(*) n FROM roles').get().n) return false;
  const hash = bcrypt.hashSync(process.env.SEED_PASSWORD || 'DemoPass24!', 10);
  db.transaction(() => {
    const role = {};
    for (const n of ['OWNER', 'MANAGER', 'ATTENDANT', 'CASHIER']) role[n] = db.prepare('INSERT INTO roles(name) VALUES (?)').run(n).lastInsertRowid;
    const addUser = (name, email, phone, r) => db.prepare('INSERT INTO users(name,email,phone,password_hash,role_id) VALUES (?,?,?,?,?)').run(name, email, phone, hash, role[r]).lastInsertRowid;
    addUser('Owner', 'owner@parkflow.rw', '+250788000003', 'OWNER');
    const manager = addUser('Nsengiyumva', 'manager@parkflow.rw', '+250788000002', 'MANAGER');
    const attendant = addUser('Jcee', 'jcee@parkflow.rw', '+250788000001', 'ATTENDANT');
    const cashier = addUser('Cashier', 'cashier@parkflow.rw', '+250788000004', 'CASHIER');
    const addFac = (n, l, a) => db.prepare('INSERT INTO facilities(name,level,address) VALUES (?,?,?)').run(n, l, a).lastInsertRowid;
    const f1 = addFac('Kigali Heights', 'Level B1', 'KG 7 Ave, Kigali');
    const f2 = addFac('Kimihurura Mall', 'Level 2', 'KG 9 Ave, Kigali');
    for (const u of [manager, attendant, cashier]) db.prepare('INSERT INTO user_facilities VALUES (?,?)').run(u, f1);
    const occupied = new Set(ACTIVE.map((a) => a[3]));
    const slotId = {};
    for (let i = 1; i <= 16; i++) {
      const code = `A${String(i).padStart(2, '0')}`;
      const status = occupied.has(code) ? 'OCCUPIED' : code === 'A08' ? 'RESERVED' : 'AVAILABLE';
      slotId[code] = db.prepare('INSERT INTO slots(facility_id,code,vehicle_type,status) VALUES (?,?,?,?)').run(f1, code, KINDS[code] || 'CAR', status).lastInsertRowid;
    }
    for (let i = 1; i <= 8; i++) db.prepare('INSERT INTO slots(facility_id,code) VALUES (?,?)').run(f2, `B0${i}`);
    for (const f of [f1, f2]) for (const [t, [h, cap]] of Object.entries(RATES)) db.prepare('INSERT INTO pricing_rules(facility_id,vehicle_type,hourly_rate,grace_minutes,daily_cap) VALUES (?,?,?,?,?)').run(f, t, h, 10, cap);
    const addVehicle = (plate, type) => db.prepare('INSERT INTO vehicles(plate,vehicle_type) VALUES (?,?)').run(plate, type).lastInsertRowid;
    const addSession = (t, v, code, entry, extra = {}) => db.prepare('INSERT INTO parking_sessions(ticket_no,vehicle_id,slot_id,facility_id,attendant_id,entry_time,checkout_time,exit_time,status,fee_amount) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(t, v, slotId[code], f1, attendant, entry, extra.exit ?? null, extra.exit ?? null, extra.status ?? 'ACTIVE', extra.fee ?? null).lastInsertRowid;
    for (const [t, plate, type, code, m] of ACTIVE) addSession(t, addVehicle(plate, type), code, ago(m));
    HISTORY.forEach(([t, plate, type, code, m, stay, method], i) => {
      const entry = ago(m), exit = new Date(new Date(entry).getTime() + stay * 60000).toISOString();
      const fee = calculateFee({ entryTime: entry, exitTime: exit, rule: { hourly_rate: RATES[type][0], grace_minutes: 10, daily_cap: RATES[type][1] } }).amount;
      const sid = addSession(t, addVehicle(plate, type), code, entry, { exit, status: 'COMPLETED', fee });
      db.prepare('INSERT INTO payments(session_id,amount,method,reference,status,payer_phone,processed_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(sid, fee, method, `${method === 'CASH' ? 'CSH' : 'MM'}-${t}-SEED${i}`, 'SUCCESS', method === 'MOBILE_MONEY' ? '+250788123456' : null, cashier, exit, exit);
    });
    db.prepare("INSERT INTO audit_logs(user_id,action,entity,details) VALUES (?,?,?,?)").run(manager, 'SEED_DATA_LOADED', 'system', JSON.stringify({ note: 'Demo data created' }));
  })();
  return true;
}
