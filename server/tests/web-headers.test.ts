import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { webHeaders } from '../src/middleware/web-headers';

test('only the FitTrack Render API adds the exact Pages origin', async () => {
  process.env.MONGO_URI = 'mongodb://127.0.0.1/not-used';
  const { clientOrigins } = await import('../src/config/env');
  const configured = 'https://fittrack-angular-7ca07.web.app';
  const pages = 'https://cristianciulica.github.io';
  assert.deepEqual(clientOrigins(configured, 'fittrack-angular.onrender.com'), [
    configured, 'https://localhost', 'capacitor://localhost', pages,
  ]);
  assert.ok(!clientOrigins(configured, 'staging.onrender.com').includes(pages));
  assert.ok(!clientOrigins(configured).includes(pages));
});

test('self-hosting permits the shipped boot script and login popups', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ft-headers-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'index.html'), '<script>boot()</script>');
  const app = express();
  app.use(webHeaders(dir), express.static(dir));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
  });
  await once(server, 'listening');
  const response = await fetch('http://127.0.0.1:' + (server.address() as any).port);
  const csp = response.headers.get('content-security-policy') ?? '';
  const hash = createHash('sha256').update('boot()').digest('base64');
  assert.ok(csp.includes("'sha256-" + hash + "'"));
  assert.doesNotMatch(csp, /script-src [^;]*unsafe-inline/);
  assert.equal(response.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
});
