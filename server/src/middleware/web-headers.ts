import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import helmet from 'helmet';

// Permit only the startup and theme scripts from the deployed HTML. Angular's
// service worker caches these bytes, so a per-request HTML nonce would go stale.
export function webHeaders(directory: string) {
  const hashes = new Set<string>();
  for (const file of readdirSync(directory).filter((name) => name.endsWith('.html'))) {
    const html = readFileSync(join(directory, file), 'utf8').replace(/\r\n?/g, '\n');
    for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/gi)) {
      hashes.add("'sha256-" + createHash('sha256').update(match[1]).digest('base64') + "'");
    }
  }
  const api = process.env.PUBLIC_API_BASE_URL;
  const remote = api?.startsWith('https://') ? [new URL(api).origin] : [];
  const auth = process.env.FIREBASE_AUTH_DOMAIN;
  const authFrames = auth && /^[\w.-]+$/.test(auth) ? ['https://' + auth] : [];
  return helmet({
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    contentSecurityPolicy: {
      directives: {
        scriptSrc: ["'self'", ...hashes, 'https://apis.google.com', 'https://www.gstatic.com'],
        frameSrc: ["'self'", 'https://*.firebaseapp.com', 'https://accounts.google.com', ...authFrames],
        imgSrc: [
          "'self'",
          'data:',
          'blob:',
          'https://tile.openstreetmap.org',
          'https://*.googleusercontent.com',
        ],
        connectSrc: [
          "'self'",
          ...remote,
          'https://*.googleapis.com',
          'https://*.firebaseapp.com',
          'https://*.open-meteo.com',
          'https://api.bigdatacloud.net',
          ...authFrames,
        ],
        workerSrc: ["'self'", 'blob:'],
        upgradeInsecureRequests: null,
      },
    },
  });
}
