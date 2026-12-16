import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import config from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
fs.mkdirSync(config.uploadDir, { recursive: true });

export const uploadPhoto = multer({
  storage: multer.diskStorage({
    destination: (_r, _f, cb) => cb(null, config.uploadDir),
    filename: (_r, file, cb) => cb(null, `${crypto.randomUUID()}${EXT[file.mimetype] || '.bin'}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_r, file, cb) => (EXT[file.mimetype] ? cb(null, true) : cb(new AppError(400, 'INVALID_FILE', 'Only JPG, PNG or WebP images are allowed.'))),
}).single('photo');

export const publicPhotoPath = (file) => (file ? `/uploads/${path.basename(file.path)}` : null);
