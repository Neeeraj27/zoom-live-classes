import fs from 'node:fs';

/**
 * Tiny JSON-file reader with mtime-based caching, so the registry can be edited
 * without restarting the server. Replace with your database in production.
 */
const cache = new Map(); // file -> { mtimeMs, data }

export function readJsonFile(file) {
  const { mtimeMs } = fs.statSync(file);
  const hit = cache.get(file);
  if (hit && hit.mtimeMs === mtimeMs) return hit.data;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  cache.set(file, { mtimeMs, data });
  return data;
}

/** Atomically writes JSON (temp file + rename) and refreshes the cache. */
export function writeJsonFile(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file);
  cache.delete(file);
}
