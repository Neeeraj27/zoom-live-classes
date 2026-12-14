// One-time setup: creates backend/.env from the example and installs both apps.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = path.join(root, 'backend', '.env');

if (!fs.existsSync(env)) {
  fs.copyFileSync(path.join(root, 'backend', '.env.example'), env);
  console.log('Created backend/.env');
} else {
  console.log('backend/.env already exists (kept)');
}

for (const app of ['backend', 'frontend']) {
  console.log(`\n=== Installing ${app} ===`);
  execSync('npm install --no-fund --no-audit', { cwd: path.join(root, app), stdio: 'inherit' });
}

console.log('\nSetup complete.');
console.log('Next: paste ZOOM_MEETING_SDK_KEY and ZOOM_MEETING_SDK_SECRET into backend/.env, then run the "dev" script.');
