// Generates docs/ParkFlow.postman_collection.json. Run: node scripts/gen-postman.js
import fs from 'node:fs';

const json = (o) => JSON.stringify(o, null, 2);
const E = [
  ['Health', 'GET', 'health', null, false],
  ['Login (attendant)', 'POST', 'auth/login', { identifier: 'jcee@parkflow.rw', password: 'DemoPass24!' }, false, true],
  ['Current user', 'GET', 'auth/me'],
  ['Register user (owner/manager)', 'POST', 'auth/register', { name: 'New Attendant', email: 'new.attendant@parkflow.rw', phone: '+250788000099', password: 'StrongPass1', role: 'ATTENDANT', facilityIds: [1] }],
  ['List facilities', 'GET', 'facilities'],
  ['List slots', 'GET', 'facilities/1/slots?status=AVAILABLE'],
  ['Facility pricing', 'GET', 'facilities/1/pricing'],
  ['Register vehicle entry', 'POST', 'sessions', { plate: 'RAJ 204 F', vehicleType: 'CAR', phone: '+250 788 645 210', slotId: 2 }],
  ['List active sessions', 'GET', 'sessions?status=ACTIVE&search=RAB'],
  ['Get session', 'GET', 'sessions/3'],
  ['Checkout (calculate fee)', 'POST', 'sessions/3/checkout'],
  ['Pay - cash (cashier)', 'POST', 'sessions/3/payments', { method: 'CASH', amount: 500 }],
  ['Pay - Mobile Money (simulated)', 'POST', 'sessions/3/payments', { method: 'MOBILE_MONEY', amount: 500, payerPhone: '0788123456' }],
  ['List payments', 'GET', 'payments?status=SUCCESS'],
  ['Confirm pending payment', 'POST', 'payments/1/confirm'],
  ['Void pending payment', 'POST', 'payments/1/void', { reason: 'Customer cancelled' }],
  ['Payment receipt', 'GET', 'payments/1/receipt'],
  ['Dashboard', 'GET', 'dashboard'],
  ['Report (date + facility)', 'GET', 'reports?from=2026-06-01&to=2026-12-31&facilityId=1'],
  ['Audit logs (manager/owner)', 'GET', 'audit-logs?limit=50'],
];
const item = ([name, method, path, body, auth = true, saveToken]) => ({
  name,
  event: saveToken ? [{ listen: 'test', script: { type: 'text/javascript', exec: ["const r = pm.response.json();", "if (r.data && r.data.token) pm.collectionVariables.set('token', r.data.token);"] } }] : undefined,
  request: {
    method,
    header: [...(body ? [{ key: 'Content-Type', value: 'application/json' }] : []), ...(auth ? [{ key: 'Authorization', value: 'Bearer {{token}}' }] : [])],
    body: body ? { mode: 'raw', raw: json(body) } : undefined,
    url: { raw: `{{baseUrl}}/${path}`, host: ['{{baseUrl}}'], path: path.split('?')[0].split('/'), query: path.includes('?') ? path.split('?')[1].split('&').map((p) => ({ key: p.split('=')[0], value: p.split('=')[1] })) : undefined },
  },
});
const collection = {
  info: { name: 'ParkFlow API', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json', description: 'Run "Login" first; it stores the JWT in {{token}}. Set baseUrl to your API, e.g. http://localhost:5000/api' },
  variable: [{ key: 'baseUrl', value: 'http://localhost:5000/api' }, { key: 'token', value: '' }],
  item: E.map(item),
};
fs.writeFileSync(new URL('../docs/ParkFlow.postman_collection.json', import.meta.url), json(collection));
console.log(`Wrote ${E.length} requests`);
