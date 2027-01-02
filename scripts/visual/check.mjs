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
  'measurements',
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
        assert.equal(layout.effect, platform === 'android' ? 'blur' : effect);
        assert.ok(layout.overflow <= 1, 'Horizontal overflow of ' + layout.overflow + 'px');
        if (width <= 900 && !path.startsWith('auth/')) {
          // WebKit can pan even when the document reports no layout overflow.
          const dock = await page.evaluate(async () => {
            window.scrollTo({ left: 120, behavior: 'instant' });
            await new Promise(resolve => requestAnimationFrame(resolve));
            const rect = document.querySelector('ft-navigation > aside').getBoundingClientRect();
            const viewport = window.visualViewport;
            return {
              offset: viewport?.pageLeft ?? scrollX,
              left: rect.left,
              right: (viewport?.width ?? innerWidth) - rect.right,
              bottom: (viewport?.height ?? innerHeight) - rect.bottom,
            };
          });
          assert.equal(dock.offset, 0, 'Mobile page moved sideways');
          assert.ok(Math.min(dock.left, dock.right, dock.bottom) >= 0, 'Dock outside visible screen');
        }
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
          assert.equal(layout.renderer, 'solid');
          if (path === 'settings') {
            assert.deepEqual(await page.$$eval('.appearance-option .appearance-label', labels => labels.map(label => label.innerText.trim())), ['Light','Dark']);
          }
          assert.equal(layout.lenses, 0);
          if (path === 'dashboard') await page.waitForSelector('.m-dock a[aria-current="page"]');
          assert.equal(await page.evaluate(() => document.querySelectorAll('.lg-tab-bar-glass, .lg-glass').length), 0);
        }
        if (path === 'nutrition') {
          await page.waitForSelector('.main-actions button.primary:enabled');
          await page.$eval('.main-actions button.primary', el => el.click());
          await page.locator('.catalog-toggle').click();
          await page.waitForSelector('.find-search input:focus');
          await page.keyboard.type('banana');
          await page.keyboard.press('Escape');
          await page.waitForSelector('dialog[open] .catalog-toggle[aria-expanded="false"]:focus');
          assert.equal(await page.$('.find-search input'), null);
          await page.waitForSelector('.photo-shortcut');
          await page.$eval('.photo-shortcut', el => el.click());
          await page.waitForSelector('app-plate-review .quota .available');
          assert.equal(await page.$$eval('.photo-meals button', buttons => buttons.length), 4);
          await page.$eval('.photo-meals button:last-child', button => button.click());
          await page.waitForSelector('.photo-meals button:last-child[aria-pressed=true]');
          const photoLayout = await page.$eval('dialog.meal-photo', dialog => {
            const rect = selector => dialog.querySelector(selector).getBoundingClientRect();
            const photo = rect('.photo');
            return {left: photo.left, top: photo.top, height: photo.height, width: photo.width,
              overflow: dialog.scrollHeight - dialog.clientHeight, bottom: rect('.privacy').bottom};
          });
          console.log('Meal photo', width, JSON.stringify(photoLayout));
          if (width <= 600) {
            assert.ok(photoLayout.overflow <= 2 && photoLayout.bottom <= height + 1);
            assert.ok(Math.abs(photoLayout.width - width) <= 1);
          }
          await page.waitForSelector('app-plate-review input[type=file]');
          await page.$eval('app-plate-review input[type=file]', async el => {
            const canvas = document.createElement('canvas');
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg'));
            const transfer = new DataTransfer();
            transfer.items.add(new File([blob], 'plate.jpg', {type: 'image/jpeg'}));
            el.files = transfer.files;
            el.dispatchEvent(new Event('change', {bubbles:true}));
          });
          await page.waitForSelector('app-plate-review img');
          const proportional = await page.$eval('app-plate-review img', async image => {
            await image.decode();
            const rect = image.getBoundingClientRect();
            return rect.width > 0 && Math.abs(rect.width * image.naturalHeight / image.naturalWidth - rect.height) < 1;
          });
          assert.ok(proportional, 'Meal preview must preserve the photo aspect ratio');
          await page.type('app-plate-review #meal-weight', '150');
          await page.$eval('app-plate-review button.primary', el => el.click());
          await page.waitForSelector('app-plate-review .total');
          assert.ok(await page.$eval('app-plate-review .total', el => el.textContent.includes('195 kcal')));
          await page.$eval('app-plate-review #meal-weight', el => {
            el.value = '200';
            el.dispatchEvent(new Event('input', {bubbles:true}));
          });
          await page.waitForFunction(() => document.querySelector('app-plate-review .total')?.textContent.includes('260 kcal'));
          assert.ok(await page.$eval('dialog[open]', dialog => dialog.scrollWidth <= dialog.clientWidth + 1));
          await page.$eval('app-plate-review button.primary', el => el.click());
          await page.waitForSelector('app-plate-review', {hidden: true});
          await page.waitForFunction(() => {
            const summary = document.querySelector('.daily-summary').getBoundingClientRect();
            return summary.top >= 0 && summary.bottom < innerHeight;
          });
        }
        if (path === 'progress') {
          await page.locator('.progress-intro button[aria-label="Achievements"]').click();
          await page.waitForSelector('dialog[open] .medal-row');
          await page.$eval('.medal-row:last-child', row => row.click());
          await page.waitForSelector('.medal-row:last-child[aria-pressed=true]');
          assert.ok(await page.$eval('.achievements-scroll', el => el.scrollWidth <= el.clientWidth + 1));
          await page.keyboard.press('Escape');
          await page.waitForSelector('.achievements-dialog[open]', {hidden:true});
        }
        if (path === 'measurements') {
          await page.waitForSelector('.measure-page .plot');
          await page.locator('.toolbar .primary').click();
          await page.waitForSelector('dialog[open] #measure-waist');
          assert.ok(await page.$eval('dialog[open]', dialog => dialog.scrollWidth <= dialog.clientWidth + 1));
          await page.$eval('dialog .pin[aria-label="Waist"]', el => el.click());
          await page.waitForSelector('.detail #measure-waist');
          await page.type('#measure-waist', '79,5');
          assert.ok(await page.$eval('#measure-waist', el => {
            const css = getComputedStyle(el);
            return parseFloat(css.outlineOffset) + parseFloat(css.outlineWidth) <= 0;
          }));
          await page.locator('dialog[open] footer .primary').click();
          await page.waitForFunction(() => document.querySelector('.measure-page .value strong')?.textContent.includes('79.5'));
          await page.locator('.toolbar .segments button:last-child').click();
          await page.waitForFunction(() => document.querySelector('.measure-page .value strong')?.textContent.includes('31.3'));
        }
        if (path === 'start-workout') {
          const field = '.library-heading input[type="search"]';
          const toggle = '.library-heading .search-toggle';
          const offset = () => page.$eval('.library-tabs', tabs => {
            const heading = document.querySelector('.library-toolbar + .library-section-heading');
            return heading.getBoundingClientRect().top - tabs.getBoundingClientRect().bottom;
          });
          assert.equal(await page.$(field), null);
          const gap = await offset();
          assert.ok(gap >= 0 && gap <= 21, 'Unexpected space below the library tabs: ' + gap);
          await page.locator(toggle).click();
          await page.waitForSelector(field + ':focus', { timeout: 5000 });
          assert.equal(await offset(), gap);
          await page.keyboard.type('zznoresults');
          await page.waitForSelector('.preset-row', { hidden: true, timeout: 5000 });
          assert.equal(await page.$('.preset-row'), null);
          await page.keyboard.press('Escape');
          await page.waitForSelector(toggle + ':focus', { timeout: 5000 });
          await page.waitForSelector('.preset-row', { timeout: 5000 });
          assert.equal(await page.$(field), null);
          await page.locator('.library-tabs button:last-child').click();
          await page.locator(toggle).click();
          await page.waitForSelector(field + '[placeholder="Search plans"]:focus', { timeout: 5000 });
          await page.locator(toggle).click();
          await page.waitForSelector(field, { hidden: true, timeout: 5000 });
        }
        if (path === 'workouts') {
          const list = '.month-list';
          await page.waitForSelector(list + ' > article + article', { timeout: 5000 });
          const rows = await page.$eval(list, group => {
            const [first, second] = group.querySelectorAll(':scope > article');
            return {
              gap: second.getBoundingClientRect().top - first.getBoundingClientRect().bottom,
              count: group.previousElementSibling.querySelector('span').innerText,
              expanded: first.querySelector('.entry-heading').getAttribute('aria-expanded'),
              overflow: group.scrollWidth - group.clientWidth,
            };
          });
          assert.equal(rows.gap, 0);
          assert.match(rows.count, /^\d+ activities$/);
          assert.equal(rows.expanded, 'true');
          assert.ok(rows.overflow <= 1);
          await page.$eval(list + ' .entry-heading', button => button.click());
          await page.waitForSelector(list + ' article:first-child .entry-heading[aria-expanded="false"]');
          await page.$eval(list + ' article:nth-child(2) .entry-heading', button => button.click());
          await page.waitForSelector(list + ' article:nth-child(2) .more');
        }
        if (path === 'progress') {
          await page.waitForSelector('app-activity-calendar', { timeout: 5000 });
          await page.waitForSelector('.month-overview', { visible: true, timeout: 5000 });
          assert.equal(await page.$('.progress-tabs, app-exercise-records, .check-in'), null);
        }
        assert.deepEqual(errors, []);
      } catch (error) {
        await mkdir('__screenshots__', { recursive: true });
        if (process.env.FITTRACK_SCREENSHOTS === '1') await page.screenshot({ path: '__screenshots__/' + label + '.png' });
        throw new Error(label, { cause: error });
      }
    }
    if (width === 393 || width === 320 && theme === 'light' || width === 1440) {
      const language = '#fittrack-language';
      await page.goto(origin + '/settings');
      await page.waitForSelector(language);
      for (const locale of ['ro', 'en']) {
        await Promise.all([
          page.waitForNavigation({waitUntil:'domcontentloaded'}),
          page.select(language, locale),
        ]);
        await page.waitForSelector(language);
        assert.equal(await page.$eval(language,el=>el.value),locale);
        assert.equal(await page.$eval('html',el=>el.lang),locale);
        assert.equal(await page.$eval('.settings-wrap h1',el=>el.textContent.trim()),locale==='ro'?'Setări':'Settings');
        if (locale==='en') break;
        for (const [path,copy] of Object.entries({
          dashboard:'Activitate', workouts:'Istoric', 'start-workout':'Antrenament',
          nutrition:'Nutriție', running:'Alergare', settings:'Limbă',
        })) {
          await page.goto(origin+'/'+path);
          await page.waitForFunction(text=>document.body.innerText.includes(text),{timeout:12000},copy);
          const layout=await page.evaluate(async()=>{
            await document.fonts.ready;
            return { lang:document.documentElement.lang, overflow:document.documentElement.scrollWidth-innerWidth };
          });
          assert.equal(layout.lang,'ro');
          assert.ok(layout.overflow<=1,'Romanian layout overflow: '+path+' '+width);
        }
        assert.deepEqual(errors,[]);
        console.log('Romanian language and persistent navigation passed',width);
      }
    }
    await page.close();
    console.log('Passed', width, height, theme, effect, platform || 'web');
  }
} finally {
  await browser.close();
}
