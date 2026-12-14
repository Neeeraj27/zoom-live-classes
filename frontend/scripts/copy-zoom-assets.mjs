// Copies the Zoom Meeting SDK's runtime assets (lib/: WebAssembly, media workers, language
// files; ui/: Client View stylesheet and UI chunks) into public/zoom-sdk so they can be
// served from your own domain.
// Usage: npm run zoom:assets   then set NEXT_PUBLIC_ZOOM_ASSET_PATH=/zoom-sdk
// Re-run after every @zoom/meetingsdk upgrade — assets must match the SDK version.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'node_modules', '@zoom', 'meetingsdk', 'dist');
const dest = path.join(root, 'public', 'zoom-sdk');

if (!fs.existsSync(path.join(dist, 'lib'))) {
  console.error(`Zoom SDK assets not found in ${dist}. Run npm install first.`);
  process.exit(1);
}
fs.rmSync(dest, { recursive: true, force: true });
for (const dir of ['lib', 'ui']) {
  fs.cpSync(path.join(dist, dir), path.join(dest, dir), { recursive: true });
}
const { version } = JSON.parse(
  fs.readFileSync(path.join(root, 'node_modules', '@zoom', 'meetingsdk', 'package.json'), 'utf8'),
);
console.log(`Copied Zoom Meeting SDK ${version} assets to public/zoom-sdk (lib + ui)`);
