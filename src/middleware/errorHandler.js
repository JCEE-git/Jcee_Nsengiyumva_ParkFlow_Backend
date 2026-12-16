import fs from 'node:fs';
import multer from 'multer';
import { AppError } from '../utils/AppError.js';
import config from '../config/env.js';

export const notFound = (req, _res, next) => next(new AppError(404, 'NOT_FOUND', `Route ${req.method} ${req.path} does not exist.`));

export function errorHandler(err, req, res, _next) {
  if (req.file) fs.unlink(req.file.path, () => {});
  let status = 500, code = 'INTERNAL_ERROR', message = 'Something went wrong on the server.', details;
  if (err instanceof AppError) ({ status, code, message, details } = err);
  else if (err.type === 'entity.parse.failed') [status, code, message] = [400, 'INVALID_JSON', 'Request body is not valid JSON.'];
  else if (err.type === 'entity.too.large') [status, code, message] = [413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.'];
  else if (err instanceof multer.MulterError) [status, code, message] = [err.code === 'LIMIT_FILE_SIZE' ? 413 : 400, 'UPLOAD_ERROR', err.code === 'LIMIT_FILE_SIZE' ? 'Photo must be 5 MB or smaller.' : 'Photo upload failed.'];
  else if (typeof err.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT')) [status, code, message] = [409, 'CONFLICT', 'The request conflicts with existing data.'];
  if (status === 500 && config.env !== 'test') console.error(err);
  res.status(status).json({ success: false, error: { code, message, ...(details ? { details } : {}) } });
}
