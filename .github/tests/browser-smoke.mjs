import { chromium } from 'playwright';
import fs from 'node:fs';

const browser = await chromium.launch({
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--use-angle=swiftshader',
  ],
});

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const pageErrors = [];
const consoleErrors = [];
const failedScripts = [];

page.on('pageerror', error => pageErrors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('requestfailed', request => {
  if (request.resourceType() === 'script') {
    failedScripts.push({ url: request.url(), error: request.failure()?.errorText });
  }
});

try {
  const response = await page.goto('http://127.0.0.1:4173/', {
    waitUntil: 'commit',
    timeout: 90000,
  });
  if (!response?.ok()) throw new Error(`Page returned HTTP ${response?.status()}`);

  // Give module imports and WebGL a bounded startup window. On failure, print
  // captured browser diagnostics before exiting so the actual cause is visible.
  await page.waitForTimeout(15000);
  const hasCanvas = await page.locator('#world canvas').count();
  const hasSpeed = await page.locator('#speed').count();
  if (!hasCanvas || !hasSpeed) {
    fs.mkdirSync('artifacts', { recursive: true });
    await page.screenshot({ path: 'artifacts/city-drive-startup-failure.png', fullPage: true });
    console.log(JSON.stringify({
      startupFailed: true,
      hasCanvas,
      hasSpeed,
      pageErrors,
      consoleErrors,
      failedScripts,
      worldHtml: await page.locator('#world').innerHTML().catch(() => null),
    }, null, 2));
    throw new Error('Game did not create its canvas and speed UI within 15 seconds');
  }
  await page.waitForTimeout(3000);

  const initial = await page.evaluate(() => {
    const canvas = document.querySelector('#world canvas');
    const rect = canvas?.getBoundingClientRect();
    return {
      canvas: Boolean(canvas),
      width: Math.round(rect?.width ?? 0),
      height: Math.round(rect?.height ?? 0),
      speed: document.querySelector('#speed')?.textContent?.trim(),
      gear: document.querySelector('#gear')?.textContent?.trim(),
      webgl: Boolean(canvas?.getContext('webgl2') || canvas?.getContext('webgl')),
    };
  });

  if (!initial.canvas || initial.width < 800 || initial.height < 500) {
    throw new Error(`Canvas did not initialise at the expected size: ${JSON.stringify(initial)}`);
  }
  if (!initial.webgl) throw new Error('WebGL context was not created');

  await page.keyboard.down('w');
  await page.waitForTimeout(1800);
  await page.keyboard.up('w');
  await page.waitForTimeout(300);

  const driven = await page.evaluate(() => ({
    speed: Number(document.querySelector('#speed')?.textContent ?? 0),
    gear: document.querySelector('#gear')?.textContent?.trim(),
  }));
  if (driven.speed <= 0 || driven.gear !== 'D') {
    throw new Error(`Vehicle did not accelerate forward: ${JSON.stringify(driven)}`);
  }

  await page.keyboard.press('c');
  const cameraLabel = await page.locator('#cameraMode').textContent();
  if (!cameraLabel?.includes('THIRD PERSON')) {
    throw new Error(`Camera toggle failed: ${cameraLabel}`);
  }

  await page.keyboard.press('l');
  const lightsLabel = await page.locator('#lights').textContent();
  if (!lightsLabel?.includes('LIGHTS ON')) {
    throw new Error(`Headlight toggle failed: ${lightsLabel}`);
  }

  await page.keyboard.press('r');
  await page.waitForTimeout(500);
  const reset = await page.evaluate(() => ({
    speed: Number(document.querySelector('#speed')?.textContent ?? 0),
    gear: document.querySelector('#gear')?.textContent?.trim(),
  }));
  if (reset.gear !== 'P' || reset.speed > 3) {
    throw new Error(`Vehicle reset did not return to rest: ${JSON.stringify(reset)}`);
  }

  // Canvas screenshots can time out on software WebGL runners. Keep capture
  // optional so it cannot turn successful startup and control checks into a
  // false failure; the error is still retained in the test report.
  fs.mkdirSync('artifacts', { recursive: true });
  let screenshotSaved = false;
  let screenshotError = null;
  try {
    await page.locator('#world canvas').screenshot({
      path: 'artifacts/city-drive-smoke.png',
      timeout: 8000,
      animations: 'disabled',
    });
    screenshotSaved = true;
  } catch (error) {
    screenshotError = error.message;
  }

  console.log(JSON.stringify({
    initial,
    driven,
    cameraLabel,
    lightsLabel,
    reset,
    screenshotSaved,
    screenshotError,
    pageErrors,
    consoleErrors,
    failedScripts,
  }, null, 2));

  if (pageErrors.length || failedScripts.length || consoleErrors.length) {
    throw new Error('Browser reported JavaScript errors, console errors or failed script imports');
  }
} finally {
  await browser.close();
}
