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
      debug: window.__CITY_DRIVE_DEBUG__?.() ?? null,
    };
  });
  await page.waitForTimeout(2000);
  const frameSample = await page.evaluate(() => ({
    frameCount: window.__CITY_DRIVE_DEBUG__?.().renderFrameCount ?? null,
    lastDelta: window.__CITY_DRIVE_DEBUG__?.().lastSimulationDelta ?? null,
  }));
  const measuredFps = initial.debug?.renderFrameCount != null && frameSample.frameCount != null
    ? (frameSample.frameCount - initial.debug.renderFrameCount) / 2
    : null;

  if (!initial.canvas || initial.width < 800 || initial.height < 500) {
    throw new Error(`Canvas did not initialise at the expected size: ${JSON.stringify(initial)}`);
  }
  if (!initial.webgl) throw new Error('WebGL context was not created');
  const trafficStats = initial.debug?.batching;
  if (trafficStats?.trafficVehicles !== 12 || trafficStats?.trafficVisualBatches !== 9) {
    throw new Error(`AI traffic instancing setup failed: ${JSON.stringify(trafficStats)}`);
  }
  if (trafficStats?.pedestrians !== 18 || trafficStats?.pedestrianBatches !== 6) {
    throw new Error(`Pedestrian instancing setup failed: ${JSON.stringify(trafficStats)}`);
  }

  await page.keyboard.down('w');
  await page.waitForTimeout(2500);
  const driveWhileHeld = await page.evaluate(() => ({
    speed: Number(document.querySelector('#speed')?.textContent ?? 0),
    gear: document.querySelector('#gear')?.textContent?.trim(),
    physics: window.__CITY_DRIVE_DEBUG__?.() ?? null,
  }));
  await page.keyboard.up('w');
  await page.waitForTimeout(400);

  const driven = await page.evaluate(() => ({
    speed: Number(document.querySelector('#speed')?.textContent ?? 0),
    gear: document.querySelector('#gear')?.textContent?.trim(),
    physics: window.__CITY_DRIVE_DEBUG__?.() ?? null,
  }));
  if (driveWhileHeld.speed <= 0 || driveWhileHeld.gear !== 'D') {
    throw new Error(`Vehicle did not accelerate forward while W was held: ${JSON.stringify(driveWhileHeld)}. After release: ${JSON.stringify(driven)}`);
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

  // Verify the High Graphics button enables and then disables the advanced passes.
  const { highGraphicsOn, highGraphicsOff } = await page.evaluate(() => {
    const button = document.querySelector('#quality');
    button.click();
    const on = window.__CITY_DRIVE_DEBUG__?.().graphics ?? null;
    button.click();
    const off = window.__CITY_DRIVE_DEBUG__?.().graphics ?? null;
    return { highGraphicsOn:on, highGraphicsOff:off };
  });
  if (!highGraphicsOn?.highQuality || !highGraphicsOn.shadows ||
      !highGraphicsOn.proceduralNoise || !highGraphicsOn.ssao || !highGraphicsOn.motionBlur ||
      !highGraphicsOn.bloom || !highGraphicsOn.reflection || !highGraphicsOn.volumetricFog ||
      highGraphicsOff?.highQuality || highGraphicsOff.shadows || highGraphicsOff.proceduralNoise ||
      highGraphicsOff.ssao || highGraphicsOff.motionBlur || highGraphicsOff.bloom ||
      highGraphicsOff.reflection || highGraphicsOff.volumetricFog) {
    throw new Error(`High Graphics effect toggle failed: ${JSON.stringify({highGraphicsOn,highGraphicsOff})}`);
  }

  await page.keyboard.press('r');
  // The renderer may be slow on software WebGL. Wait for the next game frame
  // to publish the reset state instead of assuming 500ms is always enough.
  await page.waitForFunction(() => {
    const speed = Number(document.querySelector('#speed')?.textContent ?? 999);
    const gear = document.querySelector('#gear')?.textContent?.trim();
    return gear === 'P' && speed <= 3;
  }, { timeout: 15000, polling: 100 });
  const reset = await page.evaluate(() => ({
    speed: Number(document.querySelector('#speed')?.textContent ?? 0),
    gear: document.querySelector('#gear')?.textContent?.trim(),
    physics: window.__CITY_DRIVE_DEBUG__?.() ?? null,
  }));
  if (reset.gear !== 'P' || reset.speed > 3) {
    throw new Error(`Vehicle reset did not return to rest: ${JSON.stringify(reset)}`);
  }

  const collisionResults = await page.evaluate(() =>
    window.__CITY_DRIVE_COLLISION_PROBE__?.() ?? null
  );
  if (!collisionResults?.building?.colliderFound ||
      !collisionResults.building.collisionEvent ||
      !collisionResults.building.stoppedBeforeWall) {
    throw new Error(`Building collision probe failed: ${JSON.stringify(collisionResults)}`);
  }
  if (!collisionResults?.traffic?.collisionEvent ||
      !collisionResults.traffic.trafficImpulse ||
      !collisionResults.traffic.impactRecoveryActive ||
      !collisionResults.traffic.impulsePreservedAfterAI) {
    throw new Error(`AI traffic collision recovery failed: ${JSON.stringify(collisionResults)}`);
  }

  const screenshotSaved = false;
  const screenshotError = 'Skipped in the smoke test: software WebGL capture is unstable on the CI runner.';

  console.log(JSON.stringify({
    initial,
    trafficStats,
    pedestrianStats: {
      pedestrians: trafficStats.pedestrians,
      batches: trafficStats.pedestrianBatches,
    },
    frameSample,
    measuredFps,
    driven,
    cameraLabel,
    lightsLabel,
    highGraphicsOn,
    highGraphicsOff,
    reset,
    collisionResults,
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
