// Live verification for Quest Lab Splat Viewer. Usage: node scripts/verify.mjs [url]
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const url = process.argv[2] || 'https://azweezey.github.io/splat-viewer/';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const proofDir = path.join(root, 'proof');
fs.mkdirSync(proofDir, { recursive: true });
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  (' + detail + ')' : '')); ok ? passed++ : failed++; };

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

function watch(page, errors) {
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url() + ' ' + (r.failure()?.errorText || '')));
  page.on('response', (r) => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
}
const state = (page) => page.evaluate(() => window.__SPLAT__.state());
async function loaded(page) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__SPLAT__?.state().loads > 0, null, { timeout: 90000 });
  await page.waitForFunction(() => window.__SPLAT__.state().frames > 30, null, { timeout: 90000 });
}
// fraction of pixels that differ from the background corner color
async function canvasVariety(page) {
  const buf = await page.locator('canvas').screenshot();
  // decode PNG via the browser itself
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const colors = new Set();
    let red = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) {
      colors.add((d[i] >> 3) + ',' + (d[i + 1] >> 3) + ',' + (d[i + 2] >> 3));
      if (d[i] > 120 && d[i + 1] < 90 && d[i + 2] < 90) red++;
      n++;
    }
    return { colors: colors.size, redFrac: red / n };
  }, buf.toString('base64'));
}

// ---------- desktop ----------
{
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  watch(page, errors);
  await loaded(page);
  const s = await state(page);
  check('desktop: sample splat loaded', s.name === 'sample coupe' && s.count > 1000, s.count + ' splats');
  check('desktop: renderer.xr.enabled', s.xrEnabled === true);
  const v = await canvasVariety(page);
  check('desktop: canvas renders 3D content (not blank)', v.colors > 20 && v.redFrac > 0.005, v.colors + ' colors, red frac ' + v.redFrac.toFixed(4));
  await page.screenshot({ path: path.join(proofDir, 'desktop.png') });

  // scale / rotate / floor controls
  await page.locator('[data-scale="0.1"]').click();
  let s2 = await state(page);
  check('scale preset 0.1x applies', Math.abs(s2.scale - 0.1) < 1e-6, 'scale ' + s2.scale);
  await page.locator('#btn-fit').click();
  s2 = await state(page);
  check('fit to 4.5 m applies', Math.abs(Math.max(...s2.size) - 4.5) < 0.01, 'size ' + s2.size.map((x) => x.toFixed(2)).join('x'));
  await page.locator('#rot').fill('45');
  await page.locator('#rot').dispatchEvent('input');
  await page.locator('#floor').fill('0.5');
  await page.locator('#floor').dispatchEvent('input');
  s2 = await state(page);
  check('rotate + floor height apply', s2.rotDeg === 45 && Math.abs(s2.floor - 0.5) < 1e-6, 'rot ' + s2.rotDeg + ', floor ' + s2.floor);
  await page.locator('#btn-flip').click();
  s2 = await state(page);
  check('flip toggle applies', s2.flipped === true);
  await page.locator('#btn-reset').click();
  await page.locator('#btn-flip').click();
  s2 = await state(page);
  check('reset placement', s2.rotDeg === 0 && s2.floor === 0 && Math.abs(s2.scale - 1) < 1e-6 && s2.flipped === false);

  // load your own scan through the file picker (re-use the bundled sample as a stand-in .splat)
  await page.locator('#file').setInputFiles(path.join(root, 'public', 'sample-coupe.splat'));
  await page.waitForFunction(() => window.__SPLAT__.state().loads > 1, null, { timeout: 60000 });
  s2 = await state(page);
  check('file picker loads a local .splat', s2.name === 'sample-coupe.splat' && s2.count > 1000, s2.name + ', ' + s2.count + ' splats');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(proofDir, 'desktop-loaded-file.png') });

  // WebXR code path: buttons exist, and requestSession is wired for both modes
  const html = await (await fetch(url)).text();
  const jsPath = (html.match(/assets\/[^"]+\.js/) || [])[0];
  const js = await (await fetch(new URL(jsPath, url))).text();
  check('bundle requests immersive-ar', js.includes('immersive-ar'));
  check('bundle requests immersive-vr', js.includes('immersive-vr'));
  check('bundle calls navigator.xr.requestSession', /requestSession\(/.test(js));
  check('bundle calls renderer.xr.setSession', /setSession\(/.test(js));
  const btns = await page.evaluate(() => ['btn-ar', 'btn-vr'].map((id) => { const b = document.getElementById(id); return b && b.textContent.trim(); }));
  check('MR + VR buttons present', btns.every(Boolean), btns.join(' | '));

  // exercise the click path with a stubbed XR (headless has no headset): session request must be made with the right mode
  for (const mode of ['immersive-ar', 'immersive-vr']) {
    const got = await page.evaluate(async (m) => {
      const calls = [];
      const orig = navigator.xr.requestSession?.bind(navigator.xr);
      navigator.xr.requestSession = async (mode, init) => { calls.push({ mode, init }); throw new DOMException('stub: no headset', 'NotSupportedError'); };
      const b = document.getElementById(m === 'immersive-ar' ? 'btn-ar' : 'btn-vr');
      b.disabled = false;
      b.click();
      await new Promise((r) => setTimeout(r, 300));
      if (orig) navigator.xr.requestSession = orig;
      return calls;
    }, mode);
    check('clicking ' + mode + ' button calls requestSession(' + mode + ')', got.length === 1 && got[0].mode === mode, JSON.stringify(got));
  }
  await page.waitForTimeout(500);
  check('desktop: 0 console errors / page errors / failed requests', errors.length === 0, errors.join(' || '));
  await page.close();
}

// ---------- phone ----------
{
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  watch(page, errors);
  await loaded(page);
  const v = await canvasVariety(page);
  check('phone: canvas renders 3D content (not blank)', v.colors > 20 && v.redFrac > 0.003, v.colors + ' colors, red frac ' + v.redFrac.toFixed(4));
  await page.screenshot({ path: path.join(proofDir, 'phone.png') });
  await page.locator('#panel-toggle').tap();
  await page.waitForTimeout(400);
  const visible = await page.locator('#file').count();
  check('phone: controls panel opens', await page.locator('#panel-body').isVisible() && visible === 1);
  await page.screenshot({ path: path.join(proofDir, 'phone-controls.png') });
  check('phone: 0 console errors / page errors / failed requests', errors.length === 0, errors.join(' || '));
  await ctx.close();
}

await browser.close();
console.log('\n' + passed + '/' + (passed + failed) + ' checks passed');
process.exit(failed ? 1 : 0);
