# ParkFlow API Reference

Base URL (local): `http://localhost:5000/api`. All bodies are JSON except vehicle entry, which also accepts `multipart/form-data` with an optional `photo` file (JPG, PNG, WebP, max 5 MB).
Private endpoints need the header `Authorization: Bearer <token>`.

## Response format

Success: `{ "success": true, "data": ... }`
Error: `{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [{ "field": "plate", "message": "..." }] } }`

| Status | Meaning |
|---|---|
| 400 | Validation failed or malformed JSON |
| 401 | Missing, invalid or expired token; wrong credentials |
| 403 | Role or facility not permitted |
| 404 | Resource not found |
| 409 | Business-rule conflict (duplicate session, occupied slot, duplicate payment) |
| 422 | Amount mismatch or missing pricing rule |
| 429 | Rate limit exceeded |
| 500 | Unexpected server error (details hidden) |

## Endpoints

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | /health | public | Health check (database status, uptime) |
| POST | /auth/login | public | `{identifier, password}` returns `{token, user}` |
| POST | /auth/register | Owner, Manager | Create a user. Managers can only create Attendant or Cashier accounts for their own facilities |
| GET | /auth/me | any | Current user and facilities |
| GET | /facilities | any | Facilities you can access, with slot counts |
| GET | /facilities/:id/slots?status=&type= | any | Slots and availability, with the plate of the parked vehicle |
| GET | /facilities/:id/pricing | any | Pricing rules |
| POST | /sessions | Attendant, Manager, Owner | Register entry: `{plate, vehicleType, phone?, slotId}` plus optional `photo`. Creates ticket and session and marks slot OCCUPIED in one transaction |
| GET | /sessions?status=&search=&facilityId=&limit= | any | List or search sessions by plate or ticket |
| GET | /sessions/:id | any | Session with its payments |
| POST | /sessions/:id/checkout | Attendant, Cashier, Manager, Owner | Calculates duration and fee from the pricing rules and stores the quote |
| POST | /sessions/:id/payments | any role (cash: Cashier, Manager, Owner) | `{method: CASH or MOBILE_MONEY, amount, payerPhone?}` |
| GET | /payments?status=&facilityId=&from=&to= | Cashier, Manager, Owner | List payments |
| POST | /payments/:id/confirm | Cashier, Manager, Owner | Confirm a PENDING payment |
| POST | /payments/:id/void | Manager, Owner | `{reason}` voids a PENDING payment |
| GET | /payments/:id/receipt | any | Receipt for a SUCCESS payment |
| GET | /dashboard?facilityId= | any | Slots, active sessions, vehicles registered today, revenue today |
| GET | /reports?from=&to=&facilityId= | Cashier, Manager, Owner | Summary and rows (dates `YYYY-MM-DD`) |
| GET | /audit-logs?action=&userId=&from=&to=&limit= | Manager, Owner | Audit records |

## Key rules

* **Plates** are normalised to the Rwandan format `RAJ 204 F`. Vehicle types: `CAR`, `MOTORBIKE`, `TRUCK` (case-insensitive).
* **Duplicates**: one ACTIVE session per vehicle and per slot, enforced by partial unique indexes as well as service checks.
* **Fees**: grace minutes are free; otherwise hours are rounded up and billed at the hourly rate, capped per 24 hours.
* **Payment flow**: checkout (fee quote) then payment with the exact amount. Session completion and slot release happen only after a SUCCESS payment, in the same transaction.
* **Simulated Mobile Money** (no real credentials): a phone ending `0000` returns FAILED, ending `1111` returns PENDING (confirm or void it), anything else returns SUCCESS.

## Examples

```http
POST /api/auth/login
{ "identifier": "jcee@parkflow.rw", "password": "DemoPass24!" }
-> 200 { "success": true, "data": { "token": "eyJ...", "user": { "id": 3, "name": "Jcee", "role": "ATTENDANT", "facilities": [{ "id": 1, "name": "Kigali Heights", "level": "Level B1" }] } } }
```

```http
POST /api/sessions
{ "plate": "RAJ 204 F", "vehicleType": "CAR", "phone": "+250 788 645 210", "slotId": 2 }
-> 201 { "success": true, "data": { "ticketNo": "PF-1049", "status": "ACTIVE", "plate": "RAJ 204 F", "slotCode": "A02", "entryTime": "2026-12-16T09:41:00.000Z" } }
```

```http
POST /api/sessions/3/checkout
-> 200 { "success": true, "data": { "billing": { "minutes": 47, "hours": 1, "amount": 500, "currency": "RWF" }, "session": { ... } } }
```
