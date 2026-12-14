import config, { isS2sConfigured } from '../config/index.js';

/** GET /api/health */
export function health(_req, res) {
  res.json({
    status: 'ok',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    environment: config.nodeEnv,
    zoom: {
      sdkConfigured: Boolean(config.zoom.sdkKey && config.zoom.sdkSecret),
      apiConfigured: isS2sConfigured(),
    },
  });
}
