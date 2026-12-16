import { AppError } from '../utils/AppError.js';

export const validate = (schemas) => (req, _res, next) => {
  req.valid = {};
  for (const [src, schema] of Object.entries(schemas)) {
    const r = schema.safeParse(req[src] ?? {});
    if (!r.success) {
      const details = r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
      return next(new AppError(400, 'VALIDATION_ERROR', 'Request validation failed.', details));
    }
    req.valid[src] = r.data;
  }
  next();
};
