// Run against scripts/visual/serve.sh, never a live signed-in account.
import puppeteer from 'puppeteer';
import { strict as assert } from 'node:assert';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const out = 'output/google-play';
const origin = 'http://127.0.0.1:4220';
await mkdir(out, { recursive:true });
const browser = await puppeteer.launch({headless:true});
try {
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', r => {
    const url = new URL(r.url());
    if (url.origin === origin || ['data:', 'blob:'].includes(url.protocol)) void r.continue();
    else void r.abort();
  });
  await page.setViewport({width:360,height:640,deviceScaleFactor:3,isMobile:true,hasTouch:true});
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  for (const [i,route] of ['dashboard','start-workout','nutrition','workouts','progress'].entries()) {
    await page.goto(origin+'/'+route+'?theme='+(i%2 ? 'dark' : 'light'),{waitUntil:'networkidle0'});
    await page.waitForSelector('#app-startup',{hidden:true});
    await page.waitForSelector(i===4 ? '.month-overview' : '.m-dock a[aria-current=page]',{visible:true});
    await page.evaluate(()=>document.fonts.ready);
    assert.equal(new URL(page.url()).pathname,'/'+route);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
    await page.screenshot({path:out+'/'+(i+1)+'-'+route+'.png'});
  }
  await page.setViewport({width:1024,height:500,deviceScaleFactor:1});
  const icon = await readFile('public/icons/icon-512x512.png');
  assert.equal(icon.readUInt32BE(16),512);
  assert.equal(icon.readUInt32BE(20),512);
  const rgba = await page.evaluate(async src=>{
    const img = new Image();
    img.src=src;
    await img.decode();
    const c=document.createElement('canvas');
    c.width=c.height=512;
    c.getContext('2d').drawImage(img,0,0);
    return c.toDataURL().split(',')[1];
  }, 'data:image/png;base64,'+icon.toString('base64'));
  await writeFile(out+'/icon.png',Buffer.from(rgba,'base64'));
  // Fixed-size layout for Play. Draw the three progress rings as scalable arcs.
  await page.setContent(`<!doctype html><html lang="en"><style>
    body{margin:0;background:#081c3e;color:white;font-family:Arial,sans-serif;display:flex;
      align-items:center;justify-content:center;gap:64px;height:500px}
    strong{color:#69eccb;font-size:30px}
    h1{font-size:64px;letter-spacing:-2.7px;line-height:1.04;margin:16px 0}
    p{font-size:23px;margin:0;color:#d4e4ff}
    circle{fill:none;stroke-width:28;stroke-linecap:round;transform:rotate(-90deg);transform-origin:center}
    </style><main><strong>FitTrack</strong><h1>Your training.<br>Your progress.</h1>
    <p>Workouts · Running · Nutrition</p></main>
    <svg width="320" height="320" viewBox="0 0 320 320">
      <g stroke="#203c62"><circle cx="160" cy="160" r="141"/><circle cx="160" cy="160" r="105"/><circle cx="160" cy="160" r="69"/></g>
      <circle cx="160" cy="160" r="141" stroke="#528fff" stroke-dasharray="750 900"/>
      <circle cx="160" cy="160" r="105" stroke="#35dfb0" stroke-dasharray="473 665"/>
      <circle cx="160" cy="160" r="69" stroke="#ffc275" stroke-dasharray="228 450"/>
    </svg></html>`);
  await page.screenshot({path:out+'/feature-graphic.jpg',quality:96});
} finally { await browser.close(); }
