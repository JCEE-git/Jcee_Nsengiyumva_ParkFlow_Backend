import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import path from 'node:path';
import config from './config/env.js';
import routes from './routes/index.js';
import { AppError } from './utils/AppError.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin: (origin, cb) => (!origin || config.corsOrigins.includes(origin) ? cb(null, true) : cb(new AppError(403, 'CORS_BLOCKED', 'Origin not allowed.'))),
    allowedHeaders: ['Content-Type', 'Authorization'],
  }));
  app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: 'draft-7', legacyHeaders: false, skip: () => config.env === 'test',
    message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' } } }));
  app.use(express.json({ limit: '100kb' }));
  app.use('/uploads', express.static(path.resolve(config.uploadDir), { index: false, dotfiles: 'deny' }));
  app.use('/api', routes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
