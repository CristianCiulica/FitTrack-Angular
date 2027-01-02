// Run against scripts/visual/serve.sh. No production accounts or network data.
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { chromium, webkit, devices } from 'playwright';

const origin = 'http://127.0.0.1:4220';
const roots = ['dashboard', 'workouts', 'start-workout', 'running', 'nutrition'];
const secondary = ['nutrition-goals', 'progress', 'account', 'measurements', 'weight', 'settings','contact'];
const pages = ['auth/login', 'auth/register', 'onboarding', ...roots, ...secondary, 'privacy-policy.html', 'delete-account.html'];
await mkdir('__screenshots__', { recursive: true });
const failures = [];
for (const [engine, device, width, height, theme] of [
  [chromium, 'Pixel 7', 412, 915, 'light'],
  [webkit, 'iPhone 13', 390, 844, 'dark'],
  [chromium, 'Pixel 7', 360, 800, 'black'],
  [webkit, 'iPhone 13', 375, 812, 'blue'],
  [webkit, 'iPhone SE', 320, 568, 'light'],
  [chromium, 'Pixel 7', 844, 390, 'dark'],
  [chromium, 'Desktop Chrome', 1440, 900, 'light'],
]) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext({ ...devices[device], viewport:{ width, height }, colorScheme:['dark','black'].includes(theme) ? 'dark' : 'light', deviceScaleFactor:1 });
    const canvasColor = {light:'rgb(255, 255, 255)', dark:'rgb(0, 0, 0)', black:'rgb(0, 0, 0)', blue:'rgb(255, 255, 255)'}[theme];
    context.setDefaultTimeout(12000);
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.origin === origin || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort();
    });
    if (width === 844) {
      const page = await context.newPage();
      // Emulate Safari without a supported orientation lock.
      await page.addInitScript(() => {
        Object.defineProperty(window, 'orientation', { value:90, configurable:true });
        if (screen.orientation) Object.defineProperty(screen.orientation, 'lock', { value:undefined });
      });
      await page.goto(origin + '/auth/login');
      await page.locator('.portrait-hint[open]').waitFor();
      if (process.env.FITTRACK_SCREENSHOTS === '1') await page.screenshot({path:'__screenshots__/portrait-guard.png'});
      await page.setViewportSize({width:390,height:844});
      await page.evaluate(() => {
        Object.defineProperty(window, 'orientation', {value:0});
        dispatchEvent(new Event('orientationchange'));
      });
      await page.locator('.portrait-hint').waitFor({state:'hidden'});
      await page.locator('.login-email-btn').click();
      await page.locator('#login-email').waitFor();
      continue;
    }
    const errors = [];
    for (const path of pages) {
      const page = await context.newPage();
      page.on('pageerror', err => errors.push(err.message));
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
        if (width <= 900 && !path.endsWith('.html')) {
          assert.equal(await page.locator('html').evaluate(el => getComputedStyle(el).backgroundColor),canvasColor, path + ' canvas');
        }
        const checkCards = async () => {
          if (width > 900) return;
          const clipped = await page.evaluate(() => {
            const cards = document.querySelectorAll('.activity-glance,.dial-reading,.activity-facts,.steps-row,.workout-live .live-stat,.library-actions button,app-plate-review .weight,.daily-heading,.calorie-copy,.meal-toggle,.summary-metrics > div,.program-exercises article,.body-legend button,.recent-name,.meal-description,.assistant-options > button,.choice-stack > button,.ft-tour footer,.weight-card,.profile-form-card,.weather-card,.comparison > div,.badge-choice,.meal-nutrients>div,.setting-copy,.session-summary h1,.library-row-open,.entry-name,.featured-badges,.calendar-day,.calendar-day small,.calendar-day b,.naming-actions,.feedback-toggle');
            return [...cards].filter(el => el.clientWidth && getComputedStyle(el).visibility === 'visible' &&
              el.scrollWidth > el.clientWidth + 2).map(el => [el.className,el.textContent.trim().slice(0,40)]);
          });
          assert.deepEqual(clipped, [], 'overflowing cards: ' + JSON.stringify(clipped));
        };
        await checkCards();
        const dock = page.locator('.m-dock');
        if (width <= 900 && roots.includes(path)) {
          const header = page.locator('.dashboard-mobile-header,.history-content > .page-heading,.library-heading,.run-dashboard .run-title,.nutrition-header').first();
          const menu = header.locator('app-menu .hamburger');
          const expected = canvasColor;
          const geometry = await header.evaluate(el => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return [Math.round(rect.left), Math.round(rect.width), style.backgroundColor, style.backgroundImage];
          });
          assert.deepEqual(geometry,[16,width-32,expected,'none'],path + ' header');
          const button = await menu.boundingBox();
          assert.ok(button && Math.abs(button.x + button.width/2 - 30) < 1 &&
            Math.abs(button.y + button.height/2 - 40) < 1, path + ' menu: ' + JSON.stringify(button));
          await page.evaluate(() => window.scrollTo({top:150,behavior:'instant'}));
          assert.ok(Math.abs((await menu.boundingBox()).y - button.y) < 1, path + ' menu moved on scroll');
          await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
          assert.equal(await dock.locator('a').count(), 5);
          assert.equal(await dock.locator('[aria-current=page]').count(), 1);
          assert.ok(await dock.locator('a').evaluateAll(nodes => nodes.every(node =>
            getComputedStyle(node).animationName === 'none' && getComputedStyle(node).transitionDuration === '0s')));
          const box = await dock.boundingBox();
          assert.ok(box && box.y + box.height <= height + 1 && box.x >= 0);
        } else {
          assert.equal(await dock.count(), 0);
        }
        if (width <= 900 && secondary.includes(path)) {
          const back = page.locator('app-menu .m-back');
          assert.ok(await back.isVisible());
          const top = (await back.boundingBox()).y;
          await page.evaluate(() => window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
          assert.ok(Math.abs((await back.boundingBox()).y - top) < 1, path + ' secondary header moved');
          await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
        }
        if (process.env.FITTRACK_SCREENSHOTS === '1') await page.screenshot({path:'__screenshots__/' + id + '.png'});
        const capture = async (label, selector) => {
          await page.locator(selector).first().waitFor({ state: 'visible' });
          await page.waitForTimeout(450);
          await page.evaluate(async () => {
            const animations = document.getAnimations().filter(a =>
              a.playState === 'running' && Number(a.effect?.getComputedTiming().endTime) <= 1500);
            await Promise.allSettled(animations.map(a => a.finished));
          });
          await checkCards();
          if (process.env.FITTRACK_SCREENSHOTS === '1') await page.screenshot({path:'__screenshots__/' + id + '-' + label + '.png', animations:'disabled'});
        };
        if (width <= 900) {
          if (path==='onboarding' && width===390) {
            await page.locator('#onboarding-name').fill('Alex');
            await page.locator('.next-btn').click();
            await page.locator('.theme-options').waitFor();
            await page.locator('.next-btn').click();
            await page.locator('#onboarding-age').fill('27');
            await capture('age','#onboarding-age');
            await page.locator('.next-btn').click();
            await page.locator('#onboarding-height').fill('180');
            await page.locator('#onboarding-weight').fill('78');
            await capture('body','#onboarding-weight');
          }
          if (path === 'auth/login') {
            await page.locator('.login-email-btn').click();
            await page.locator('#login-email').fill('alex@example.invalid');
            await capture('email', '#login-email');
            const readable = await page.locator('#login-email').evaluate(el => {
              const style = getComputedStyle(el);
              return style.webkitTextFillColor === style.color && style.color !== style.backgroundColor;
            });
            assert.ok(readable, 'email field text should use the current theme');
            await page.goBack();
            await page.locator('.login-email-btn').waitFor();
            await page.locator('.login-email-btn').click();
            await page.locator('.m-back').click();
            await page.locator('.login-email-btn').waitFor();
          }
          if (path === 'dashboard' || path === 'nutrition') {
            const row = page.locator('.dashboard-week .calendar-days');
            const before = await row.boundingBox();
            await page.getByLabel('Previous week', {exact:true}).click();
            await capture('previous-week', '.calendar-day[aria-pressed=true]');
            assert.deepEqual(await row.boundingBox(), before, 'calendar moved after changing week');
            await page.getByLabel('Next week', {exact:true}).click();
            assert.deepEqual(await row.boundingBox(), before, 'calendar moved on return');
          }
          if (path === 'dashboard') {
            assert.equal(await page.locator('.dial-arc path').count(),2);
            assert.ok(await page.locator('.activity-rings').isHidden());
            assert.ok(await page.locator('.activity-glance').isVisible());
            assert.equal(await page.locator('html').evaluate(el => getComputedStyle(el).backgroundColor),
              canvasColor);
            assert.equal(await page.locator('.dashboard-account').evaluate(el => getComputedStyle(el).animationName), 'none');
            await page.locator('.calendar-day').last().click();
            await page.locator('.nutrition-card').first().waitFor({state:'visible'});
            await page.locator('.calendar-day').first().click();
            await page.locator('.nutrition-card').first().waitFor({state:'visible'});
            await page.locator('.assistant-pair app-training-planner .lg-button').click();
            await capture('training', '#training-planner-screen[open]');
            const goal = page.locator('.choice-stack .choice').first();
            assert.equal(await goal.evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');
            const training = page.locator('#training-planner-screen');
            const trainNext = training.getByRole('button',{name:'Continue'});
            await goal.click();
            await trainNext.click();
            await training.getByText('Training consistently',{exact:true}).click();
            await trainNext.click();
            await training.getByText('Select gym setup',{exact:true}).click();
            await capture('equipment', '.equipment-grid');
            await trainNext.click();
            for (const name of ['Monday','Wednesday','Friday']) {
              await training.getByRole('button',{name,exact:true}).click();
            }
            await training.getByRole('button',{name:/60\s*min/}).click();
            await capture('schedule','.weekday-picker');
            assert.ok(await training.locator('.duration-picker button[aria-pressed=true]').evaluate(button =>
              getComputedStyle(button.querySelector('span')).color === getComputedStyle(button.querySelector('strong')).color),
              'selected duration and unit must have the same contrast');
            await trainNext.click();
            await training.getByText('Balanced development',{exact:true}).click();
            await trainNext.click();
            await training.getByText('Ready to train',{exact:true}).click();
            await training.getByRole('button',{name:'Build my plan'}).click();
            await capture('plan-result','.result-layout .session-title');
            await training.getByText('Save my plan',{exact:true}).click();
            await capture('name','.plan-naming[open] input');
            await page.locator('.plan-naming input').fill('Three days');
            await page.locator('.plan-naming').getByText('Cancel').click();
            await page.locator('.plan-naming').waitFor({state:'hidden'});
            await training.getByText('Save & train',{exact:true}).click();
            await page.locator('.plan-naming input').fill('Strength');
            await page.locator('.plan-naming').getByText('Cancel').click();
            await page.locator('.plan-naming').waitFor({state:'hidden'});
            await page.locator('.planner-close').click();
            await page.locator('#training-planner-screen').waitFor({state:'hidden'});
            await page.locator('.assistant-pair > ft-action .lg-button').click();
            await capture('meals', '#nutrition-assistant-screen[open]');
            const nutrition = page.locator('#nutrition-assistant-screen');
            for (const name of ['Maintain','Lunch','No restrictions','Up to 30 min','Balanced budget']) {
              await nutrition.getByRole('button',{name,exact:true}).click();
              await nutrition.getByRole('button',{name:/Continue|Find my meal/}).click();
            }
            await capture('meal-result','.meal-heading');
            await page.locator('.assistant-collapse').click();
            await page.locator('#nutrition-assistant-screen').waitFor({state:'hidden'});
            await page.locator('ft-water').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
            await capture('water','ft-water');
            if(width===390){
              await page.locator('.calendar-day').nth(2).click();
              await page.locator('.nutrition-card').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
              await capture('extra','.nutrition-card .balance');
            }
            await page.locator('app-activity-goals .goals-link').click();
            await capture('goals', '.goals-form');
            const goals = page.locator('.activity-goals-modal .ant-modal-content');
            const bounds = await goals.boundingBox();
            assert.ok(bounds && Math.abs(bounds.y + bounds.height - height) < 2, 'Goals sheet should meet the bottom edge');
            await goals.locator('.ant-modal-close').click();
            await goals.waitFor({state:'hidden'});
          }
          if (path==='running' && width===390) {
            await page.evaluate(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
              getCurrentPosition:(_success,fail)=>fail({code:1,PERMISSION_DENIED:1}),clearWatch:()=>{}
            }}));
            await page.locator('.run-start').click();
            await capture('location','.geo-shade');
          }
          if (path === 'workouts') {
            await page.locator('.month-rhythm').first().waitFor({state:'visible'});
            await page.locator('app-menu .hamburger').click();
            await capture('menu','#mobile-navigation');
            assert.ok(await page.locator('#mobile-navigation .menu-hero').evaluate(el =>
              Math.abs(el.getBoundingClientRect().top - el.parentElement.getBoundingClientRect().top) < 1 &&
              getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)'));
          }
          if (path === 'start-workout') {
            await page.locator('.library-tabs button').last().click();
            await capture('plans','.library-tabs button[aria-pressed=true]');
            await page.locator('.library-tabs button').first().click();
            await page.locator('.preset-row').first().click();
            await capture('routine', '.program-dialog[open] .program-exercises');
            const number = page.locator('.program-dialog[open] .exercise-order').first();
            assert.equal((await number.innerText()).trim(),'1');
            assert.equal(await number.evaluate(el => getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
            await page.locator('.program-dialog[open] .library-primary').click();
            await capture('timer','[aria-labelledby=rest-picker-title][open]');
            await page.locator('[aria-labelledby=rest-picker-title][open] .start').click();
            await capture('sets','.workout-live .live-exercise-head');
            await page.locator('#live-reps').fill('10');
            await page.locator('#live-weight').fill('20');
            await page.locator('.workout-live .live-primary').click();
            await capture('rest','.rest-arc');
            assert.ok(await page.locator('.confirmed-set').isVisible());
            assert.ok(await page.locator('.rest-arc').evaluate(el =>
              el.getBoundingClientRect().width <= el.parentElement.clientWidth + 1));
            await page.emulateMedia({reducedMotion:'reduce'});
            assert.equal(await page.locator('.rest-arc circle:last-child').evaluate(el =>
              getComputedStyle(el).transitionDuration), '0s');
            await page.emulateMedia({reducedMotion:'no-preference'});
            assert.ok(await dock.isHidden());
            if(width===390){
              await page.locator('.live-stop').click();
              await page.getByText('Finish & save',{exact:true}).click();
              await capture('summary','.session-summary');
              await page.getByText('Save as image',{exact:true}).click();
              await capture('saved-summary','.summary-share-image');
              assert.equal(await page.locator('.summary-share-image').evaluate(img=>img.naturalWidth),1080);
            }
          }
          if (path === 'nutrition') {
            await page.locator('.nutrition-header .library').click();
            await capture('library','.library-actions');
            const actions = page.locator('.library-actions button');
            assert.equal(await actions.count(),2);
            assert.ok(await actions.evaluateAll(buttons => buttons.every(b =>
              getComputedStyle(b).backgroundColor === 'rgba(0, 0, 0, 0)' && b.clientHeight >= 48)));
            await actions.first().click();
            await capture('recipe','.nutrition-editor input[type=url]');
            await page.locator('.nutrition-editor[open] [aria-label=Close]').first().click();
            await page.locator('.nutrition-header .library').click();
            await page.locator('.library-actions button').last().click();
            await capture('find-food','.nutrition-editor[open] .find-panel');
            await page.locator('.nutrition-editor[open] [aria-label=Close]').first().click();
            const report = page.locator('[aria-controls=nutrition-report]');
            assert.ok((await report.boundingBox()).height >= 48);
            assert.match(await page.locator('.calorie-copy').innerText(),/kcal/);
            const meal = page.locator('.meal-toggle').first();
            const energy = await meal.locator('.meal-energy').boundingBox();
            const see = await meal.locator('.see-meal').boundingBox();
            const scan = await page.locator('.meal-heading .icon-button').first().boundingBox();
            assert.ok(energy.y >= scan.y + scan.height && energy.x >= see.x + see.width - 1);
            assert.ok(Math.abs((energy.y + energy.height/2) - (see.y + see.height/2)) < 2);
            await meal.click();
            await page.locator('.meal-tools').first().waitFor({state:'visible'});
            await meal.click();
            await page.locator('.meal-tools').first().waitFor({state:'hidden'});
            await page.locator('[aria-controls=nutrition-report]').click();
            await page.locator('#nutrition-report .m-week-chart').waitFor({ state: 'visible' });
            assert.equal(await page.locator('.m-week-chart i').count(),7);
            await page.locator('#nutrition-report').evaluate(el => el.scrollIntoView({block:'start', behavior:'instant'}));
            await capture('report','.m-week-chart');
            // Hold camera permission pending so the very first scanner layout is observable.
            await page.evaluate(() => Object.defineProperty(navigator,'mediaDevices',{ configurable:true,
              value:{getUserMedia:() => new Promise(() => {})} }));
            await page.locator('.main-actions .scan-button').first().click();
            const frame = page.locator('.scanner-open .scanner-frame');
            await frame.waitFor({state:'visible'});
            for (const delay of [0,350]) {
              if (delay) await page.waitForTimeout(delay);
              const rect = await frame.boundingBox();
              assert.ok(rect && Math.abs(rect.x + rect.width/2 - width/2) < 2 && Math.abs(rect.y + rect.height/2 - height/2) < 2,
                'scanner not centered: ' + JSON.stringify(rect));
            }
            await page.locator('.scan-close').click();
            await page.locator('.food-browser [aria-label=Close]').click();
            await page.locator('.nutrition-editor').waitFor({state:'hidden'});
            await page.locator('.main-actions button.primary').click();
            await capture('food','.nutrition-editor[open]');
            const results = page.locator('.food-browser .dialog-body');
            const search = page.locator('.catalog-search');
            await page.getByLabel('Browse foods').selectOption({label:'Common foods'});
            const top = (await search.boundingBox()).y;
            await results.evaluate(el => el.scrollTop = 320);
            await capture('scrolled', '.food-row');
            assert.ok(await results.evaluate(el => el.scrollTop > 0));
            assert.ok(Math.abs((await search.boundingBox()).y - top) < 1, 'search moved');
            await results.evaluate(el => el.scrollTop = 0);
            await page.getByLabel('Create food', {exact:true}).click();
            await capture('create', '.portion-units');
            assert.ok(await page.locator('.portion-units,.portion-meals').evaluateAll(groups =>
              groups.every(el => el.scrollWidth <= el.clientWidth + 1)));
            await page.locator('.portion-editor [aria-label=Close]').click();
            await page.locator('.main-actions .add-meal').click();
            await capture('photo', 'app-plate-review .quota .available');
            if (width < 360) assert.ok(await page.locator('app-plate-review .weight').evaluate(el =>
              el.querySelector('label').getBoundingClientRect().bottom <= el.querySelector('input').getBoundingClientRect().top));
            for (const [w,h] of [[480,640],[640,360],[480,480],[360,780]]) {
              const data=await page.evaluate(([w,h])=>{
                const canvas=document.createElement('canvas');
                canvas.width=w; canvas.height=h;
                return canvas.toDataURL().split(',')[1];
              },[w,h]);
              await page.locator('app-plate-review input[type=file]').setInputFiles({
                name:'meal.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')
              });
              await page.waitForFunction(([w,h])=>{
                const img=document.querySelector('app-plate-review .photo img');
                return img?.naturalWidth && Math.abs(img.naturalWidth/img.naturalHeight-w/h)<.005;
              },[w,h]);
              const img=await page.locator('app-plate-review .photo img').boundingBox();
              const box=await page.locator('app-plate-review .photo').boundingBox();
              assert.ok(Math.abs(img.height-img.width*h/w)<2, 'photo aspect ratio');
              assert.ok(Math.abs(img.width-box.width)<2 && Math.abs(img.height-box.height)<2,'photo bars');
            }
            if(width===390){
              await page.locator('app-plate-review .primary').click();
              await capture('review','app-plate-review .total');
              await page.locator('app-plate-review .item').first().evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
              await capture('detected','app-plate-review .item');
            }
            assert.equal(await page.locator('app-plate-review .weight').evaluate(el => getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
          }
          if (path === 'progress') {
            await page.locator('.month-overview').evaluate(el => el.scrollIntoView({block:'end', behavior:'instant'}));
            await capture('overview','.month-overview');
            await page.locator('.session-milestones').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
            await capture('milestones','.session-milestones');
            await page.locator('.progress-intro button[aria-label="Achievements"]').click();
            await capture('achievements', 'dialog[open] .medal-row');
          }
          if (path === 'measurements') {
            await page.locator('.toolbar .primary').click();
            await capture('fields','.measurement-editor .map-switch');
            await page.locator('.measurement-editor .map-switch').click();
            const legend = page.locator('.measurement-editor[open] .body-legend');
            await legend.waitFor({state:'visible'});
            assert.equal(await legend.locator('button').count(),13);
            assert.ok(await legend.evaluate(el => el.scrollHeight <= el.clientHeight + 1 &&
              [...el.children].every(row => row.getBoundingClientRect().height >= 48)));
            assert.ok(await legend.evaluate(el => el.previousElementSibling.getBoundingClientRect().right <= el.getBoundingClientRect().left + 1));
            await capture('map','.measurement-editor[open] .body-legend');
            await legend.getByText('Hips',{exact:false}).click();
            await capture('hips','#measure-hips');
            await page.locator('.measurement-editor [aria-label="All areas"]').click();
            await legend.locator('button').last().click();
            await page.locator('.measurement-editor [aria-label="All areas"]').click();
            await page.locator('.measurement-editor[open] .pin[aria-label=Waist]').click();
            await capture('waist','#measure-waist');
            const region = page.locator('.atlas.zoomed .region-highlight use');
            await page.waitForFunction(() => document.querySelector('.atlas.zoomed .region-highlight use')?.getBBox().width > 0);
            assert.match(await region.getAttribute('href'), /#waist$/);
            assert.equal(await page.locator('.measurement-editor').evaluate(el => getComputedStyle(el).borderRadius), '0px');
            assert.equal(await page.locator('.atlas.zoomed').evaluate(el => getComputedStyle(el).backgroundColor),
              canvasColor);
            assert.equal(await page.locator('.atlas.zoomed').evaluate(el => getComputedStyle(el).borderRadius), '0px');
          }
          if (path === 'account') {
            await page.locator('.badge-heading').click();
            await page.locator('.profile-badges').evaluate(el => el.scrollIntoView({block:'start', behavior:'instant'}));
            await capture('badges', '.profile-badges[open]');
          }
          if (path === 'settings') {
            const feedback = page.locator('.feedback-toggle');
            if (await feedback.isVisible()) {
              await feedback.click();
              await page.locator('.feedback-toggle[aria-checked=false]').waitFor();
              await feedback.click();
              await page.locator('.feedback-toggle[aria-checked=true]').waitFor();
            }
            const palettes = [
              ['Dark', 'rgb(0, 0, 0)', 'dark'],
              ['Light', 'rgb(255, 255, 255)', 'light'],
            ];
            const options = page.locator('[aria-label="Appearance"] .appearance-option');
            assert.deepEqual((await options.locator('.appearance-label').allTextContents()).map(label => label.trim()),
              palettes.map(([label]) => label));
            // Load the unseeded fixture before switching palettes, including on WebKit reloads.
            await page.goto(origin + '/settings', {waitUntil:'domcontentloaded'});
            await page.locator('#app-startup').waitFor({state:'hidden'});
            for (const [label, canvas, scheme] of palettes) {
              const option = options.filter({hasText:label});
              assert.equal(await option.locator('.appearance-preview').evaluate(el => getComputedStyle(el).backgroundColor),canvas);
              await option.click();
              await page.waitForFunction(color => getComputedStyle(document.documentElement).backgroundColor === color &&
                !document.documentElement.classList.contains('theme-wipe'),canvas);
              const chosen = option.and(page.locator('[aria-pressed="true"]'));
              await chosen.waitFor({state:'visible'});
              assert.equal(await option.getAttribute('aria-pressed'),'true',label + ' selected');
              await page.reload({waitUntil:'domcontentloaded'});
              await page.locator('#app-startup').waitFor({state:'hidden'});
              await chosen.waitFor({state:'visible'});
              assert.equal(await option.getAttribute('aria-pressed'),'true',label + ' persisted');
              assert.equal(await page.locator('html').getAttribute('data-theme'),scheme);
              assert.equal(await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor),canvas);
              await checkCards();
              if (process.env.FITTRACK_SCREENSHOTS === '1') await capture(label, '.appearance-option.selected');
            }
          }
        }
        if (width===390 && path==='dashboard') {
          await page.goto(origin+'/dashboard?tour=1&theme=dark');
          await capture('tour-home','ft-welcome-tour .next');
          assert.ok((await page.locator('ft-welcome-tour .spot').boundingBox()).x >= 5);
          await page.locator('ft-welcome-tour .next').click();
          for(const [index,route] of ['workouts','start-workout','running','nutrition','dashboard'].entries()){
            await page.waitForTimeout(600);
            await capture('tour-'+index, 'ft-welcome-tour .spot');
            await page.locator('.m-dock a[href="/'+route+'"]').click();
            await page.waitForURL('**/'+route);
            if (index===0) {
              await page.reload();
              await page.getByText('Choose a workout',{exact:true}).waitFor();
            }
          }
          await page.locator('ft-welcome-tour .skip').waitFor({state:'hidden'});
        }
        assert.deepEqual(errors, []);
        console.log('PASS',id);
      } catch (error) {
        console.error(id,error);
        failures.push(id);
        if (process.env.FITTRACK_SCREENSHOTS === '1') await page.screenshot({path:'__screenshots__/' + id + '-error.png'}).catch(() => {});
      } finally { await page.close(); }
    }
    if ([320,412,1440].includes(width)) {
      const page = await context.newPage();
      const language = page.locator('#fittrack-language');
      await page.goto(origin+'/settings');
      await language.selectOption('ro');
      await page.locator('html[lang=ro] #fittrack-language').waitFor();
      assert.equal(await language.inputValue(),'ro');
      for (const [path,copy] of Object.entries({
        dashboard:'Acasă', workouts:'Istoric', 'start-workout':'Antrenament',
        nutrition:'Nutriție', running:'Alergare', settings:'Limbă',
      })) {
        await page.goto(origin+'/'+path);
        await page.waitForFunction(text=>document.body.textContent.includes(text),copy);
        const layout=await page.evaluate(async()=>{
          await document.fonts.ready;
          return { lang:document.documentElement.lang, overflow:document.documentElement.scrollWidth-innerWidth,
            visible:document.querySelector('.route-shell')?.innerText.slice(0,600) };
        });
        console.log('RO',width,path,layout.visible);
        assert.equal(layout.lang,'ro');
        assert.ok(layout.overflow<=1,'Romanian layout overflow: '+path+' '+width);
      }
      await language.selectOption('en');
      await page.locator('html[lang=en] #fittrack-language').waitFor();
      assert.equal(await language.inputValue(),'en');
      assert.equal(await page.locator('.settings-wrap h1').innerText(),'Settings');
      console.log('Romanian language and persistent navigation passed',width);
      await page.close();
    }
  } finally { await browser.close(); }
}
assert.deepEqual(failures, []);
