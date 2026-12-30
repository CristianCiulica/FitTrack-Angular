// Run against scripts/visual/serve.sh. No production accounts or network data.
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { chromium, webkit, devices } from 'playwright';

const origin = 'http://127.0.0.1:4220';
const roots = ['dashboard', 'workouts', 'start-workout', 'running', 'nutrition'];
const secondary = ['nutrition-goals', 'progress', 'account', 'measurements', 'weight', 'settings'];
const pages = ['auth/login', 'auth/register', 'onboarding', ...roots, ...secondary, 'privacy-policy.html', 'delete-account.html'];
await mkdir('__screenshots__', { recursive: true });
const failures = [];
for (const [engine, device, width, height, theme] of [
  [chromium, 'Pixel 7', 412, 915, 'light'],
  [webkit, 'iPhone 13', 390, 844, 'dark'],
  [webkit, 'iPhone SE', 320, 568, 'light'],
  [chromium, 'Pixel 7', 844, 390, 'dark'],
  [chromium, 'Desktop Chrome', 1440, 900, 'light'],
]) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ ...devices[device], viewport:{ width, height }, colorScheme:theme, deviceScaleFactor:1 });
    page.setDefaultTimeout(12000);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === origin || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort();
    });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    for (const path of pages) {
      const id = [engine.name(), width, path.replace('/', '-')].join('-');
      errors.length = 0;
      try {
        await page.goto(origin + '/' + path + '?theme=' + theme, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => (document.querySelector('.route-shell,body>main')?.innerText.trim().length ?? 0) > 10);
        await page.locator('#app-startup').waitFor({ state:'hidden' });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(500);
        assert.equal(new URL(page.url()).pathname, '/' + path);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1), 'horizontal overflow');
        const dock = page.locator('.m-dock');
        if (width <= 900 && roots.includes(path)) {
          assert.equal(await dock.locator('a').count(), 5);
          assert.equal(await dock.locator('[aria-current=page]').count(), 1);
          const box = await dock.boundingBox();
          assert.ok(box && box.y + box.height <= height + 1 && box.x >= 0);
        } else {
          assert.equal(await dock.count(), 0);
        }
        if (width <= 900 && secondary.includes(path)) assert.ok(await page.locator('app-menu .m-back').isVisible());
        await page.screenshot({path:'__screenshots__/' + id + '.png'});
        if (width <= 900) {
          if (path === 'auth/login') {
            await page.locator('.login-email-btn').click();
            await page.locator('#login-email').fill('alex@example.invalid');
            await page.locator('.m-back').click();
            await page.locator('.login-email-btn').waitFor();
          }
          if (path === 'dashboard') assert.equal(await page.locator('.m-gauge').count(),3);
          if (path === 'nutrition') {
            await page.locator('[aria-controls=nutrition-report]').click();
            assert.equal(await page.locator('.m-week-chart i').count(),7);
            await page.locator('.main-actions button.primary').click();
            await page.locator('.nutrition-editor[open]').waitFor();
          }
          if (path === 'measurements') {
            await page.locator('.toolbar .primary').click();
            await page.locator('.measurement-editor[open] .pin[aria-label=Waist]').click();
            await page.locator('#measure-waist').waitFor();
          }
          if (path === 'settings') {
            await page.locator('.m-segments button:last-child').click();
            assert.equal(await page.locator('html').getAttribute('data-navigation'), 'neutral');
          }
        }
        assert.deepEqual(errors, []);
        console.log('PASS',id);
      } catch (error) {
        console.error(id,error);
        failures.push(id);
        await page.screenshot({path:'__screenshots__/' + id + '-error.png'}).catch(() => {});
      }
    }
  } finally { await browser.close(); }
}
assert.deepEqual(failures, []);
