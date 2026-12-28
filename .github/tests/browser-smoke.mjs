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
    waitUntil: 'domcontentloaded',
    timeout: 90000,
  });
  if (!response?.ok()) throw new Error(`Page returned HTTP ${response?.status()}`);

  await page.waitForSelector('#world canvas', { timeout: 90000 });
  await page.waitForSelector('#speed', { timeout: 90000 });
  await page.waitForTimeout(8000);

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
  await page.waitForTimeout(250);
  const reset = await page.evaluate(() => ({
    speed: Number(document.querySelector('#speed')?.textContent ?? 0),
    gear: document.querySelector('#gear')?.textContent?.trim(),
  }));

  fs.mkdirSync('artifacts', { recursive: true });
  await page.screenshot({ path: 'artifacts/city-drive-smoke.png' });

  console.log(JSON.stringify({
    initial,
    driven,
    cameraLabel,
    lightsLabel,
    reset,
    pageErrors,
    consoleErrors,
    failedScripts,
  }, null, 2));

  if (pageErrors.length || failedScripts.length) {
    throw new Error('Browser reported page errors or failed script imports');
  }
} finally {
  await browser.close();
}
