import config, { assertConfig, isS2sConfigured } from './config/index.js';
import { createApp } from './app.js';

const problems = assertConfig();
if (problems.length) {
  console.error('Configuration error:\n  - ' + problems.join('\n  - '));
  console.error('Copy .env.example to .env and fill in the values.');
  process.exit(1);
}

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`Zoom API listening on http://localhost:${config.port} (${config.nodeEnv})`);
  console.log(`  CORS origins: ${config.corsOrigins.join(', ')}`);
  console.log(`  Zoom REST API (host start / live details): ${isS2sConfigured() ? 'enabled' : 'disabled'}`);
  if (config.auth.devLoginEnabled) console.log('  Dev login: ENABLED (disable for production)');
});

const shutdown = (signal) => {
  console.log(`${signal} received, shutting down...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
