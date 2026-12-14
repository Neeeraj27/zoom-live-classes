// Starts backend (http://localhost:5000) and frontend (http://localhost:3000) together.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const children = [];

function start(name, cwd) {
  const child = spawn('npm run dev', { cwd: path.join(root, cwd), shell: true });
  const prefix = (chunk) =>
    chunk.toString().split(/\r?\n/).filter(Boolean).map((l) => `[${name}] ${l}`).join('\n') + '\n';
  child.stdout.on('data', (d) => process.stdout.write(prefix(d)));
  child.stderr.on('data', (d) => process.stderr.write(prefix(d)));
  child.on('exit', (code) => {
    console.log(`[${name}] exited with code ${code}`);
    if (code) shutdown(code);
  });
  children.push(child);
}

function shutdown(code = 0) {
  for (const c of children) if (!c.killed) c.kill();
  process.exit(code);
}
process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());

start('backend', 'backend');
start('frontend', 'frontend');
console.log('Starting... open http://localhost:3000 when both are ready. Press Ctrl+C to stop.');
