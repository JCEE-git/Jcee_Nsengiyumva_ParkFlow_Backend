import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import config from '../config/env.js';
import { asyncHandler as h, ok } from '../utils/AppError.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { uploadPhoto } from '../middleware/upload.js';
import { getDb } from '../db/connection.js';
import * as c from '../controllers/index.js';
import * as s from '../validation/schemas.js';

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, skip: () => config.env === 'test',
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many login attempts. Try again in 15 minutes.' } } });

const ALL = ['OWNER', 'MANAGER', 'ATTENDANT', 'CASHIER'];
const router = Router();

router.get('/health', (_req, res) => {
  try { getDb().prepare('SELECT 1').get(); ok(res, { status: 'ok', database: 'up', uptimeSeconds: Math.round(process.uptime()), timestamp: new Date().toISOString() }); }
  catch { res.status(503).json({ success: false, error: { code: 'DB_DOWN', message: 'Database is unavailable.' } }); }
});

router.post('/auth/login', loginLimiter, validate({ body: s.loginSchema }), h(c.authController.login));
router.post('/auth/register', authenticate, authorize('OWNER', 'MANAGER'), validate({ body: s.registerSchema }), h(c.authController.register));
router.get('/auth/me', authenticate, c.authController.me);

router.use(authenticate);
router.get('/facilities', c.facilityController.list);
router.get('/facilities/:id/slots', validate({ params: s.idParam, query: s.slotQuery }), c.facilityController.slots);
router.get('/facilities/:id/pricing', validate({ params: s.idParam }), c.facilityController.pricing);

router.get('/sessions', validate({ query: s.sessionQuery }), c.sessionController.list);
router.post('/sessions', authorize('ATTENDANT', 'MANAGER', 'OWNER'), uploadPhoto, validate({ body: s.entrySchema }), c.sessionController.create);
router.get('/sessions/:id', validate({ params: s.idParam }), c.sessionController.get);
router.post('/sessions/:id/checkout', authorize('ATTENDANT', 'CASHIER', 'MANAGER', 'OWNER'), validate({ params: s.idParam }), c.sessionController.checkout);
router.post('/sessions/:id/payments', authorize(...ALL), validate({ params: s.idParam, body: s.paymentSchema }), c.paymentController.create);

router.get('/payments', authorize('CASHIER', 'MANAGER', 'OWNER'), validate({ query: s.paymentQuery }), c.paymentController.list);
router.post('/payments/:id/confirm', authorize('CASHIER', 'MANAGER', 'OWNER'), validate({ params: s.idParam }), c.paymentController.confirm);
router.post('/payments/:id/void', authorize('MANAGER', 'OWNER'), validate({ params: s.idParam, body: s.voidSchema }), c.paymentController.void);
router.get('/payments/:id/receipt', validate({ params: s.idParam }), c.paymentController.receipt);

router.get('/dashboard', validate({ query: s.rangeQuery }), c.reportController.dashboard);
router.get('/reports', authorize('CASHIER', 'MANAGER', 'OWNER'), validate({ query: s.rangeQuery }), c.reportController.report);
router.get('/audit-logs', authorize('MANAGER', 'OWNER'), validate({ query: s.auditQuery }), c.reportController.audit);

export default router;
