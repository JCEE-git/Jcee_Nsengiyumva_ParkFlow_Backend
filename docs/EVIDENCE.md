# Test and run evidence

## npm run lint
```

> parkflow-backend@1.0.0 lint
> eslint .

```

## npm test
```

> parkflow-backend@1.0.0 test
> vitest run


 RUN  v5.1.2 /home/claude/Jcee_Nsengiyumva_ParkFlow_Backend

(node:566) ExperimentalWarning: SQLite is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
 ✓ tests/api.test.js (16 tests) 1780ms

 Test Files  1 passed (1)
      Tests  16 passed (16)
   Start at  07:22:18
   Duration  2.29s (tests 82%, import 16%, transform 2%)

```

## Frontend integration evidence

Frontend repository: https://github.com/JCEE-git/Jcee_Nsengiyumva_ParkFlow_Day1 (branch `main`).
The frontend was connected to this API (`VITE_API_URL=http://localhost:5000/api`) and tested in the browser:

* Login as `jcee@parkflow.rw` -> `POST /api/auth/login`, token sent on every request.
* Dashboard and slots loaded from `GET /api/facilities/1/slots` and `GET /api/sessions`.
* Vehicle entry for `RAA 100 A` in slot A02 -> `POST /api/sessions` created ticket `PF-1050` and marked the slot OCCUPIED (screenshot `Screenshots/integration-entry-ticket.png`).
* Record exit -> `POST /api/sessions/:id/checkout` then `POST /api/sessions/:id/payments` (simulated Mobile Money). Session `PF-1050` became COMPLETED and slot A02 became AVAILABLE (screenshot `Screenshots/integration-exit-payment.png`).
* `GET /api/audit-logs` shows `VEHICLE_ENTRY`, `CHECKOUT` and `PAYMENT_SUCCESS` for user Jcee.
* CORS preflight from `http://localhost:5173` returns 204.

Screenshots: `Screenshots/integration-dashboard.png`, `Screenshots/integration-entry-ticket.png`, `Screenshots/integration-sessions.png`, `Screenshots/integration-exit-payment.png`.
