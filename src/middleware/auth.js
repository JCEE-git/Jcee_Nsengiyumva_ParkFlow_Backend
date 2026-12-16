import jwt from 'jsonwebtoken';
import config from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { getUserContext } from '../services/user.service.js';

export function authenticate(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(new AppError(401, 'UNAUTHENTICATED', 'Sign in to access this resource.'));
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
    const user = getUserContext(payload.sub);
    if (!user || !user.isActive) return next(new AppError(401, 'UNAUTHENTICATED', 'This account is not active.'));
    req.user = user;
    next();
  } catch (e) {
    next(new AppError(401, e.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN', e.name === 'TokenExpiredError' ? 'Your session has expired. Sign in again.' : 'Invalid authentication token.'));
  }
}

export const authorize = (...roles) => (req, _res, next) =>
  roles.includes(req.user.role) ? next() : next(new AppError(403, 'FORBIDDEN', `Your role (${req.user.role}) cannot perform this action.`));
