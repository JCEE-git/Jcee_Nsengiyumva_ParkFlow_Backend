import { ok } from '../utils/AppError.js';
import * as auth from '../services/auth.service.js';
import * as fac from '../services/facility.service.js';
import * as ses from '../services/session.service.js';
import * as pay from '../services/payment.service.js';
import * as rep from '../services/report.service.js';
import * as aud from '../services/audit.service.js';
import { publicPhotoPath } from '../middleware/upload.js';

export const authController = {
  login: async (req, res) => ok(res, await auth.login(req.valid.body, req.ip)),
  register: async (req, res) => ok(res, await auth.registerUser(req.user, req.valid.body, req.ip), 201),
  me: (req, res) => ok(res, auth.describeUser(req.user)),
};
export const facilityController = {
  list: (req, res) => ok(res, fac.listFacilities(req.user)),
  slots: (req, res) => ok(res, fac.listSlots(req.user, req.valid.params.id, req.valid.query)),
  pricing: (req, res) => ok(res, fac.listPricing(req.user, req.valid.params.id)),
};
export const sessionController = {
  list: (req, res) => ok(res, ses.listSessions(req.user, req.valid.query)),
  get: (req, res) => ok(res, ses.getSession(req.user, req.valid.params.id)),
  create: (req, res) => ok(res, ses.registerEntry(req.user, req.valid.body, publicPhotoPath(req.file), req.ip), 201),
  checkout: (req, res) => ok(res, ses.checkout(req.user, req.valid.params.id, req.ip)),
};
export const paymentController = {
  create: (req, res) => ok(res, pay.createPayment(req.user, req.valid.params.id, req.valid.body, req.ip), 201),
  list: (req, res) => ok(res, pay.listPayments(req.user, req.valid.query)),
  confirm: (req, res) => ok(res, pay.confirmPayment(req.user, req.valid.params.id, req.ip)),
  void: (req, res) => ok(res, pay.voidPayment(req.user, req.valid.params.id, req.valid.body.reason, req.ip)),
  receipt: (req, res) => ok(res, pay.getReceipt(req.user, req.valid.params.id)),
};
export const reportController = {
  dashboard: (req, res) => ok(res, rep.dashboard(req.user, req.valid.query)),
  report: (req, res) => ok(res, rep.report(req.user, req.valid.query)),
  audit: (req, res) => ok(res, aud.listAudit(req.user, req.valid.query)),
};
