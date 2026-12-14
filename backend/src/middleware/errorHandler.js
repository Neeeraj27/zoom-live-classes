import config from '../config/index.js';
import { AppError } from '../utils/AppError.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, 'ROUTE_NOT_FOUND', `Route ${req.method} ${req.path} not found.`));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  // Malformed JSON body from express.json()
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Invalid JSON body.' } });
  }
  if (err?.message?.startsWith('CORS')) {
    return res.status(403).json({ error: { code: 'CORS_BLOCKED', message: 'Origin not allowed.' } });
  }

  if (err instanceof AppError) {
    if (err.status >= 500) console.error(`[${req.method} ${req.path}]`, err.code, err.message);
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, ...(err.details && { details: err.details }) },
    });
  }

  console.error(`[${req.method} ${req.path}] Unhandled error:`, err);
  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong. Please try again.',
      ...(!config.isProduction && { debug: String(err?.message ?? err) }),
    },
  });
}
