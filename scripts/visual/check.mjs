// Run with the isolated visual fixture only. Never send test requests off-device.
import { mkdir } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import puppeteer from 'puppeteer';

const origin = 'http://127.0.0.1:4220';
const routes = [
  'auth/login',
  'auth/register',
  'dashboard',
  'workouts',
  'start-workout',
  'nutrition',
  'progress',
  'account',
  'settings',
  'weight',
  'nutrition-goals',
  'running',
];
const scenarios = [
  [320, 568, 'light', 'glass'],
  [320, 568, 'dark', 'blur'],
  [393, 844, 'dark', 'glass', 'android'],
  [844, 390, 'light', 'glass', 'android'],
  [768, 1024, 'dark', 'glass'],
  [1440, 900, 'light', 'blur'],
];
const browser = await puppeteer.launch({ headless: true });
try {
  for (const [width, height, theme, effect, platform] of scenarios) {
    const page = await browser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    if (platform === 'android')
      await page.setUserAgent(
        'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/133.0 Mobile Safari/537.36',
      );
    await page.setRequestInterception(true);
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.origin === origin || ['data:', 'blob:'].includes(url.protocol)) void request.continue();
      else void request.abort();
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    for (const path of routes) {
      const label = [width, theme, effect, path.replaceAll('/', '-')].join('-');
      try {
        await page.goto(origin + '/' + path + '?theme=' + theme + '&effect=' + effect);
        await page.waitForFunction(
          () => document.querySelector('app-root .route-shell')?.innerText.trim().length > 30,
          { timeout: 15000 },
        );
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        const layout = await page.evaluate(() => {
          const root = document.documentElement;
          return {
            path: location.pathname,
            theme: root.dataset.theme,
            effect: root.dataset.effects,
            renderer: root.dataset.renderer,
            overflow: root.scrollWidth - root.clientWidth,
            lenses: document.querySelectorAll('app-liquid-glass filter').length,
          };
        });
        assert.equal(layout.path, '/' + path);
        assert.equal(layout.theme, theme);
        assert.equal(layout.effect, effect);
        assert.ok(layout.overflow <= 1, 'Horizontal overflow of ' + layout.overflow + 'px');
        if (!path.startsWith('auth/') && path !== 'running' && (path !== 'dashboard' || width <= 900)) {
          const result = await page.evaluate(async () => {
            const heading = document.querySelector('.page-heading, .dashboard-mobile-header');
            const title = heading.querySelector('h1, .dashboard-brand');
            const menu = heading.querySelector('app-menu');
            const bar = document.querySelector('ft-navigation > aside');
            const tracked = [title, menu].filter(el => el.getClientRects().length);
            const y = el => el.getBoundingClientRect().top;
            const initial = tracked.map(y);
            const navY = y(bar);
            const start = scrollY;
            window.scrollBy({ top: 220, behavior: 'instant' });
            await new Promise(resolve => requestAnimationFrame(resolve));
            const distance = scrollY - start;
            const errors = tracked.map((el, i) => Math.abs(initial[i] - y(el) - distance));
            const navShift = Math.abs(y(bar) - navY);
            window.scrollTo({ top: start, behavior: 'instant' });
            return { errors, navShift, clipped: title.scrollWidth > title.clientWidth + 1 };
          });
          assert.equal(result.errors.length, width <= 900 ? 2 : 1);
          assert.ok(result.errors.every(delta => delta < 2), 'Page title or menu stayed pinned');
          assert.ok(result.navShift < 2, 'Main navigation moved with the page');
          assert.ok(!result.clipped, 'Clipped page title');
        }
        if (platform === 'android') {
          assert.equal(layout.renderer, 'lightweight');
          assert.equal(layout.lenses, 0);
          if (path === 'dashboard') await page.waitForSelector('ft-tab-bar .ft-blur-tabs');
          assert.equal(await page.evaluate(() => document.querySelectorAll('.lg-tab-bar-glass, .lg-glass').length), 0);
        }
        if (path === 'progress') {
          const tap = async selector => {
            await page.waitForSelector(selector, { visible: true, timeout: 8000 });
            await page.$eval(selector, button => button.scrollIntoView({block: 'center', behavior: 'instant'}));
            await page.waitForFunction(target => {
              const button = document.querySelector(target);
              if (!button) return false;
              const bounds = button.getBoundingClientRect();
              return button.contains(document.elementFromPoint(
                bounds.left + bounds.width / 2, bounds.top + bounds.height / 2));
            }, { timeout: 5000 }, selector);
            await page.locator(selector).setTimeout(8000).click();
          };
          await tap('.progress-tabs button:last-child');
          await page.waitForSelector('.training-days', { timeout: 5000 });
          assert.equal(await page.$$eval('.training-days i', days => days.length), 7);
          await tap('.muscle-groups button');
          await tap('.check-in button:last-child');
          await page.waitForSelector('.check-in button:last-child[aria-pressed="true"]', { timeout: 5000 });
          await tap('.record-card summary');
          await page.waitForSelector('.trend polyline', { timeout: 5000 });
          assert.equal(await page.$('.trend p'), null);
          await tap('.check-in button:first-child');
          await page.waitForSelector('.trend p', { timeout: 5000 });
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
        }
        assert.deepEqual(errors, []);
      } catch (error) {
        await mkdir('__screenshots__', { recursive: true });
        await page.screenshot({ path: '__screenshots__/' + label + '.png' });
        throw new Error(label, { cause: error });
      }
    }
    await page.close();
    console.log('Passed', width, height, theme, effect, platform || 'web');
  }
} finally {
  await browser.close();
}
