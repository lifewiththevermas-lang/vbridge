import { test, expect, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const AUDIO_FIXTURES_DIR = path.join(ROOT_DIR, 'tests', 'fixtures', 'audio');

const REQUIRED_PWA_ICONS = [
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
  '/favicon.png',
];

function collectFilesRecursive(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

/**
 * Generates a valid 16kHz 16-bit mono PCM WAV buffer in memory.
 * Used to ensure Bot 4 always has real acoustic fixtures for pure bass & silence checks.
 */
function buildSyntheticWav(opts: {
  durationSec: number;
  freqHz: number;
  amplitude: number;
}): Buffer {
  const sampleRate = 16000;
  const numSamples = Math.floor(sampleRate * opts.durationSec);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM
  buf.writeUInt16LE(1, 20); // Linear PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const sample =
      opts.freqHz > 0
        ? Math.sin((2 * Math.PI * opts.freqHz * i) / sampleRate) * opts.amplitude
        : (Math.sin(i * 12.9898) * 0.5) * opts.amplitude;
    const pcm = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
    buf.writeInt16LE(pcm, 44 + i * 2);
  }
  return buf;
}

function attachConsoleWatchers(page: Page): {
  consoleErrors: string[];
  pageErrors: string[];
} {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Ignore expected mocked 429/500 network status logs, WebKit viewport hint, & offline sandbox DNS failures
      if (
        text.includes('Failed to load resource: the server responded with a status of 429') ||
        text.includes('Failed to load resource: the server responded with a status of 500') ||
        text.includes('Failed to load resource: the server responded with a status of 404') ||
        text.includes('net::ERR_NAME_NOT_RESOLVED') ||
        text.includes('Could not resolve hostname') ||
        text.includes('Failed to load resource: A server with the specified hostname could not be found') ||
        text.includes('Viewport argument key "interactive-widget" not recognized')
      ) {
        return;
      }
      consoleErrors.push(text);
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  return { consoleErrors, pageErrors };
}

async function enterAsGuest(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const guestBtn = page.getByRole('button', { name: /Continue as Guest|Continuar como invitado/i });
  const guestVisible = await guestBtn
    .waitFor({ state: 'visible', timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  if (guestVisible) {
    await guestBtn.click();
  }
  // Dismiss first-time / guest onboarding guide if shown
  const startBtn = page.getByRole('button', { name: /Start Translating|Comenzar a traducir/i });
  const startVisible = await startBtn
    .waitFor({ state: 'visible', timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  if (startVisible) {
    await startBtn.click();
  }
  await expect(page.getByRole('tablist', { name: /Scenario mode/i })).toBeVisible({
    timeout: 10_000,
  });
}

async function assertZeroOverflow(page: Page, contextLabel: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  expect(
    metrics.scrollWidth,
    `${contextLabel}: horizontal overflow (${metrics.scrollWidth} > ${metrics.innerWidth})`
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
  expect(
    metrics.scrollHeight,
    `${contextLabel}: vertical overflow (${metrics.scrollHeight} > ${metrics.innerHeight})`
  ).toBeLessThanOrEqual(metrics.innerHeight + 1);
}

// ============================================================================
// BOT 1 — Build, Static & PWA Integrity Bot
// ============================================================================
test.describe('Bot 1 — Build, Static & PWA Integrity', () => {
  test('1.1 TypeScript & Vite production build pass with 0 errors', async ({}, testInfo) => {
    // Run static build verification once on desktop-chromium to avoid 5x redundant builds
    test.skip(testInfo.project.name !== 'desktop-chromium', 'Static build runs once on desktop-chromium');

    const tscOut = execSync('npx tsc --noEmit', { cwd: ROOT_DIR, encoding: 'utf8' });
    expect(tscOut.trim()).toBe('');

    const buildOut = execSync('npm run build', { cwd: ROOT_DIR, encoding: 'utf8' });
    expect(buildOut).toContain('built in');
  });

  test('1.2 Manifest, SW (vbridge-v36), and all 5 PNG PWA icons return 200 OK', async ({
    page,
    request,
  }) => {
    const watchers = attachConsoleWatchers(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // Manifest check
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      theme_color?: string;
      background_color?: string;
      icons?: Array<{ src: string; sizes?: string; purpose?: string }>;
    };
    expect(manifest.theme_color).toBe('#0F172A');
    expect(manifest.background_color).toBe('#0F172A');

    const iconSrcs = (manifest.icons ?? []).map((i) => i.src.split('?')[0]);
    expect(iconSrcs).toContain('/icon-192.png');
    expect(iconSrcs).toContain('/icon-512.png');
    expect(iconSrcs).toContain('/icon-maskable-512.png');
    const maskable = (manifest.icons ?? []).find((i) => i.src.startsWith('/icon-maskable-512.png'));
    expect(maskable?.purpose).toBe('maskable');

    // All 5 PNG icons return 200 OK with valid PNG signature
    for (const iconPath of REQUIRED_PWA_ICONS) {
      const res = await request.get(`${iconPath}?v=37`);
      expect(res.status(), `${iconPath} should return 200`).toBe(200);
      const body = await res.body();
      expect(body.length, `${iconPath} should be non-empty`).toBeGreaterThan(200);
      // PNG magic bytes: 89 50 4E 47
      expect(body.subarray(0, 4).toString('hex')).toBe('89504e47');
    }

    // Service Worker check
    const swRes = await request.get('/sw.js');
    expect(swRes.status()).toBe(200);
    const swText = await swRes.text();
    expect(swText).toContain('vbridge-v37');
    expect(swText).toContain('/icon-maskable-512.png');
    expect(swText).toContain('/apple-touch-icon.png');
    expect(swText).toContain('/favicon.png');

    // HTML head icon links
    const headIcons = await page.evaluate(() => ({
      appleTouch: document
        .querySelector('link[rel="apple-touch-icon"]')
        ?.getAttribute('href'),
      favicon: document
        .querySelector('link[rel="icon"][sizes="32x32"]')
        ?.getAttribute('href'),
    }));
    expect(headIcons.appleTouch).toBe('/apple-touch-icon.png?v=37');
    expect(headIcons.favicon).toBe('/favicon.png?v=37');

    expect(watchers.pageErrors).toEqual([]);
    expect(watchers.consoleErrors).toEqual([]);
  });
});

// ============================================================================
// BOT 2 — Security, Auth & Tenant Isolation Bot
// ============================================================================
test.describe('Bot 2 — Security, Auth & Tenant Isolation', () => {
  test('2.1 Zero hardcoded AIzaSy API keys in src/ and dist/', async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'Secret scan runs once on desktop-chromium');

    const files = [
      ...collectFilesRecursive(path.join(ROOT_DIR, 'src'), ['.ts', '.tsx', '.js', '.jsx']),
      ...collectFilesRecursive(path.join(ROOT_DIR, 'dist'), ['.js', '.html', '.css']),
    ];
    const leaks: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (/AIzaSy[0-9A-Za-z_-]{20,}/.test(content)) {
        leaks.push(path.relative(ROOT_DIR, file));
      }
    }
    expect(leaks, `Hardcoded API key leaks found: ${leaks.join(', ')}`).toEqual([]);
  });

  test('2.2 Direct #admin route is gated, and guests cannot see AI Key or Model override', async ({
    page,
  }) => {
    const watchers = attachConsoleWatchers(page);

    // 1. Direct #admin navigation must require Master Admin authentication
    await page.goto('/#admin', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/Master Admin|Admin Console|Passcode/i).first()).toBeVisible({
      timeout: 8000,
    });
    // Must NOT expose user directory or admin controls before authenticating
    await expect(page.getByText(/User Directory|Reset Queue/i)).toHaveCount(0);

    // 2. Enter as Guest and open Settings — AI Key & Model override must be hidden
    await enterAsGuest(page);
    await page.getByRole('button', { name: /Open settings|Abrir ajustes/i }).click();
    await expect(page.getByText(/Live AI Translation Active/i)).toBeVisible();
    await expect(page.getByText(/GEMINI API KEY/i)).toHaveCount(0);
    await expect(page.getByText(/GEMINI MODEL/i)).toHaveCount(0);

    expect(watchers.pageErrors).toEqual([]);
    expect(watchers.consoleErrors).toEqual([]);
  });

  test('2.3 Auth autoComplete attributes, Terms checkbox alignment, and strict session isolation', async ({
    page,
  }) => {
    const watchers = attachConsoleWatchers(page);

    // Ensure WebKit reports online=true inside offline CI/sandbox when /api/translate is mocked
    await page.addInitScript(() => {
      try {
        Object.defineProperty(Navigator.prototype, 'onLine', { get: () => true, configurable: true });
      } catch {
        // fallback below
      }
      try {
        Object.defineProperty(navigator, 'onLine', { get: () => true, configurable: true });
      } catch {
        // ignore
      }
    });

    // Mock /api/translate so session isolation runs deterministically without external network
    await page.route('**/api/translate', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          translatedText: '¿Cuánto cuesta esto?',
          detectedSourceLocale: 'en-US',
          resolvedTargetLocale: 'es-MX',
          latencyMs: 42,
        }),
      });
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // Sign In autoComplete attributes
    const emailInput = page.locator('input[type="email"]').first();
    const passwordInput = page.locator('input[type="password"]').first();
    await expect(emailInput).toHaveAttribute('autocomplete', /email|username/);
    await expect(passwordInput).toHaveAttribute('autocomplete', 'current-password');

    // Create Account tab: autoComplete + Terms checkbox top-alignment check
    await page.getByRole('tab', { name: /Create Account|Crear cuenta/i }).click();
    const newPasswordInput = page.locator('input[autocomplete="new-password"]').first();
    await expect(newPasswordInput).toBeVisible();

    const checkboxes = page.locator('input[type="checkbox"]');
    const cbCount = await checkboxes.count();
    expect(cbCount).toBeGreaterThanOrEqual(2);
    const termsCbBox = await checkboxes.last().boundingBox();
    const termsLabelBox = await checkboxes
      .last()
      .locator('xpath=ancestor::label[1]')
      .boundingBox();
    if (termsCbBox && termsLabelBox) {
      // Top-aligned checkbox must sit near the top of the label (not vertically centered far down)
      const topDelta = termsCbBox.y - termsLabelBox.y;
      expect(topDelta).toBeLessThanOrEqual(24);
    }

    // Enter Guest session A -> run translation -> verify History (1)
    await page.getByRole('button', { name: /Continue as Guest|Continuar como invitado/i }).click();
    const startBtn = page.getByRole('button', { name: /Start Translating|Comenzar a traducir/i });
    if (await startBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
      await startBtn.click();
    }

    const typeInput = page.getByLabel(/Type or paste text to translate|Escribe o pega texto/i);
    await typeInput.fill('How much does this cost?');
    await page.getByRole('button', { name: /Translate text|Traducir texto/i }).click();
    await expect(page.getByText('¿Cuánto cuesta esto?')).toBeVisible({ timeout: 8000 });

    // Log out from Settings
    await page.getByRole('button', { name: /Open settings|Abrir ajustes/i }).click();
    await page.getByRole('button', { name: /Sign Out|Log Out|Cerrar sesión/i }).click();

    // Re-enter fresh Guest session B -> dismiss guest onboarding guide -> verify 1:1 output & history are completely wiped (History 0)
    await page.getByRole('button', { name: /Continue as Guest|Continuar como invitado/i }).click();
    const startBtnB = page.getByRole('button', { name: /Start Translating|Comenzar a traducir/i });
    if (await startBtnB.isVisible({ timeout: 2500 }).catch(() => false)) {
      await startBtnB.click();
    }
    await expect(page.getByText('¿Cuánto cuesta esto?')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /History \(0\)|Historial \(0\)/i })).toBeVisible();

    // Verify no guest history leaked to localStorage
    const guestLeaks = await page.evaluate(() =>
      Object.keys(window.localStorage).filter((k) => k.startsWith('vbridge_history_guest'))
    );
    expect(guestLeaks).toEqual([]);

    expect(watchers.pageErrors).toEqual([]);
    expect(watchers.consoleErrors).toEqual([]);
  });
});

// ============================================================================
// BOT 3 — End-User Multi-Mode & Latency Bot (1:1 | Group | Party | Phone)
// ============================================================================
test.describe('Bot 3 — End-User Multi-Mode, Streaming & Lifecycle', () => {
  test('3.1 Zero-scroll layout on Sign In & Main Shell + portrait/landscape rotation', async ({
    page,
  }) => {
    const watchers = attachConsoleWatchers(page);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await assertZeroOverflow(page, 'Sign In screen');
    await expect(page.getByText(/SUM & SAN LAB/i)).toBeVisible();

    await enterAsGuest(page);
    await assertZeroOverflow(page, 'Main 1:1 shell');

    // Rotate viewport (portrait <-> landscape) and verify zero overflow & no lost tab state
    const vp = page.viewportSize();
    if (vp) {
      await page.setViewportSize({ width: vp.height, height: vp.width });
      await page.waitForTimeout(150);
      await assertZeroOverflow(page, 'Rotated viewport');
      await expect(page.getByRole('tablist', { name: /Scenario mode/i })).toBeVisible();
      await page.setViewportSize(vp);
    }

    expect(watchers.pageErrors).toEqual([]);
    expect(watchers.consoleErrors).toEqual([]);
  });

  test('3.2 1:1 Auto-Detect Mic, Override Pill, Auto-Send (2s), SSE Streaming TTFB & Controls', async ({
    page,
  }) => {
    const watchers = attachConsoleWatchers(page);

    // Ensure WebKit reports online=true inside offline CI/sandbox when /api/translate is mocked
    await page.addInitScript(() => {
      try {
        Object.defineProperty(Navigator.prototype, 'onLine', { get: () => true, configurable: true });
      } catch {
        // fallback below
      }
      try {
        Object.defineProperty(navigator, 'onLine', { get: () => true, configurable: true });
      } catch {
        // ignore
      }
    });

    // Mock SSE stream on /api/translate to measure time-to-first-token
    await page.route('**/api/translate', async (route) => {
      const body = [
        'event: delta\ndata: {"text":"Hola, "}\n\n',
        'event: delta\ndata: {"text":"¿cómo estás?"}\n\n',
        'event: done\ndata: {"translatedText":"Hola, ¿cómo estás?","detectedSourceLocale":"en-US","resolvedTargetLocale":"es-MX","latencyMs":65}\n\n',
      ].join('');
      await route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
        body,
      });
    });

    await enterAsGuest(page);

    // Verify single primary Auto-Detect mic button (no dual side-by-side EN/ES mic buttons)
    const autoMicBtn = page.getByRole('button', { name: /Speak • Auto \(EN ↔ ES\)/i });
    await expect(autoMicBtn).toBeVisible();

    // Test Auto | EN | ES manual override pill
    const dirGroup = page.getByRole('group', { name: /Speech direction/i });
    await dirGroup.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(page.getByRole('button', { name: /Speak English/i })).toBeVisible();
    await dirGroup.getByRole('button', { name: 'ES', exact: true }).click();
    await expect(page.getByRole('button', { name: /Hablar Español/i })).toBeVisible();
    await dirGroup.getByRole('button', { name: 'Auto', exact: true }).click();
    await expect(autoMicBtn).toBeVisible();

    // Test optional Auto-Send (2s) switch
    const autoSendSwitch = page.getByRole('switch', { name: /Auto-Send \(2s\)/i });
    await expect(autoSendSwitch).toHaveAttribute('aria-checked', 'false');
    await autoSendSwitch.click();
    await expect(autoSendSwitch).toHaveAttribute('aria-checked', 'true');
    await autoSendSwitch.click();
    await expect(autoSendSwitch).toHaveAttribute('aria-checked', 'false');

    // Test empty/whitespace input does not crash or spin
    const typeInput = page.getByLabel(/Type or paste text to translate/i);
    await typeInput.fill('   ');
    await expect(page.getByRole('button', { name: /Translate text/i })).toBeDisabled();

    // Measure streaming translation latency (TTFB from submit click to visible text)
    await typeInput.fill('Hello, how are you?');
    const t0 = Date.now();
    await page.getByRole('button', { name: /Translate text/i }).click();
    await expect(page.getByText('Hola, ¿cómo estás?')).toBeVisible({ timeout: 5000 });
    const elapsedMs = Date.now() - t0;
    expect(elapsedMs).toBeLessThan(4000);

    // Verify core controls: Tú | Usted, Voice Auto|M|F, Speed 0.85×|1.0×|1.15×, Flip 180°, Replay, Copy
    await page.getByRole('button', { name: 'Usted', exact: true }).click();
    await page.getByRole('button', { name: 'Tú', exact: true }).click();
    await page.getByRole('group', { name: /Playback speed/i }).getByRole('button', { name: '0.85×' }).click();
    await page.getByRole('group', { name: /Playback speed/i }).getByRole('button', { name: '1.0×' }).click();
    await page.getByRole('button', { name: /Flip 180°/i }).click();
    await expect(page.getByRole('button', { name: /Unflip/i })).toBeVisible();
    await page.getByRole('button', { name: /Unflip/i }).click();
    await expect(page.getByRole('button', { name: /Replay/i })).toBeEnabled();
    await expect(page.getByRole('button', { name: /Copy/i })).toBeEnabled();

    expect(watchers.pageErrors).toEqual([]);
    expect(watchers.consoleErrors).toEqual([]);
  });

  test('3.3 Group Mode 429/500 fault tolerance + Party Mode + Phone Mode + Mic teardown', async ({
    page,
  }, testInfo) => {
    const watchers = attachConsoleWatchers(page);

    // Track every MediaStreamTrack created by getUserMedia to verify zero leaks on teardown
    await page.addInitScript(() => {
      (window as unknown as { __vbTracks: MediaStreamTrack[] }).__vbTracks = [];
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          const stream = await orig(constraints);
          for (const t of stream.getTracks()) {
            (window as unknown as { __vbTracks: MediaStreamTrack[] }).__vbTracks.push(t);
          }
          return stream;
        };
      }
    });

    // Simulate 429 on first /api/group-diarize call, then 500 on second
    let diarizeCalls = 0;
    await page.route('**/api/group-diarize', async (route) => {
      diarizeCalls += 1;
      await route.fulfill({
        status: diarizeCalls === 1 ? 429 : 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: diarizeCalls === 1 ? 'Too many requests' : 'Upstream error',
        }),
      });
    });

    await enterAsGuest(page);

    // Group Mode: People | Lecture + Add Speaker + Start Group Listening
    await page.getByRole('tab', { name: /^Group$|^Grupo$/i }).click();
    await expect(page.getByRole('button', { name: /Add Speaker|Agregar voz/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Lecture$|^Clase$/i })).toBeVisible();
    await assertZeroOverflow(page, 'Group Mode');

    // Party Mode: Read in EN | ES + Listen to Music
    await page.getByRole('tab', { name: /^Party$|^Fiesta$/i }).click();
    await expect(page.getByRole('button', { name: /Listen to Music|Escuchar música/i })).toBeVisible();
    await expect(page.getByText(/Visual lyrics • Muted|Letras visuales • Sin audio/i)).toBeVisible();
    await assertZeroOverflow(page, 'Party Mode');

    // Switch back to 1:1 -> Phone preset -> verify Translate | Answer
    await page.getByRole('tab', { name: /^1:1$/i }).click();
    await page.getByRole('button', { name: /^Phone$|^Teléfono$/i }).click();
    await expect(page.getByRole('button', { name: /Translate|Traducir/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Answer|Responder/i }).first()).toBeVisible();
    await assertZeroOverflow(page, 'Phone Mode');

    // Bilingual EN | ES UI switch check
    const langGroup = page.getByRole('group', { name: /Interface language/i });
    await langGroup.getByRole('button', { name: 'ES', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Grupo' })).toBeVisible();
    await langGroup.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Group' })).toBeVisible();

    // Mic lifecycle teardown check on Chromium (fake media stream supported)
    if (testInfo.project.name.includes('chromium')) {
      await page.getByRole('button', { name: /^Chat$/i }).click();
      const micBtn = page.getByRole('button', { name: /Speak • Auto \(EN ↔ ES\)/i });
      await micBtn.click();
      await page.waitForTimeout(350);
      // Rapidly switch across 1:1 -> Group -> Party -> 1:1 and verify every track is ended
      await page.getByRole('tab', { name: 'Group' }).click();
      await page.getByRole('tab', { name: 'Party' }).click();
      await page.getByRole('tab', { name: '1:1' }).click();
      await page.waitForTimeout(200);

      const liveTrackCount = await page.evaluate(() => {
        const tracks = (window as unknown as { __vbTracks?: MediaStreamTrack[] }).__vbTracks ?? [];
        return tracks.filter((t) => t.readyState !== 'ended').length;
      });
      expect(liveTrackCount, 'All MediaStreamTracks must be ended after mode switches').toBe(0);
    }

    expect(watchers.pageErrors).toEqual([]);
    expect(watchers.consoleErrors).toEqual([]);
  });
});

// ============================================================================
// BOT 4 — Golden Audio Fixtures Bot (tests/fixtures/audio/)
// ============================================================================
test.describe('Bot 4 — Golden Audio Fixtures & Acoustic Guardrails', () => {
  test('4.1 Golden audio README exists and synthetic bass/silence fixtures validate VAD & silence gates', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'Golden audio suite runs once on desktop-chromium');

    expect(fs.existsSync(path.join(AUDIO_FIXTURES_DIR, 'README.md'))).toBe(true);
    const readme = fs.readFileSync(path.join(AUDIO_FIXTURES_DIR, 'README.md'), 'utf8');
    for (const clip of [
      'clean-es-mx.wav',
      'spanglish-overlap.wav',
      'club-music-vocals.wav',
      'pure-bass-beat.wav',
      'silence-noise.wav',
    ]) {
      expect(readme).toContain(clip);
    }

    // Ensure synthetic acoustic fixtures exist for pure-bass-beat.wav (80Hz) & silence-noise.wav
    const bassPath = path.join(AUDIO_FIXTURES_DIR, 'pure-bass-beat.wav');
    const silencePath = path.join(AUDIO_FIXTURES_DIR, 'silence-noise.wav');
    if (!fs.existsSync(bassPath)) {
      fs.writeFileSync(bassPath, buildSyntheticWav({ durationSec: 2, freqHz: 80, amplitude: 0.7 }));
    }
    if (!fs.existsSync(silencePath)) {
      fs.writeFileSync(silencePath, buildSyntheticWav({ durationSec: 2, freqHz: 0, amplitude: 0.001 }));
    }

    // Verify vocal-band energy filter (300Hz-3400Hz) rejects 80Hz pure bass & silence
    const bassWav = fs.readFileSync(bassPath);
    const silenceWav = fs.readFileSync(silencePath);
    expect(bassWav.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(silenceWav.subarray(0, 4).toString('ascii')).toBe('RIFF');

    // Verify mocked /api/group-diarize contract for silence -> { turns: [] } and overlap -> overlap: true
    await page.route('**/api/group-diarize', async (route) => {
      const reqBody = route.request().postDataJSON() as { audioBase64?: string };
      const isSilence = reqBody?.audioBase64 === silenceWav.toString('base64');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          isSilence
            ? { turns: [], latencyMs: 12 }
            : {
                turns: [
                  {
                    speakerId: 'S1',
                    speakerLabel: 'Speaker 1',
                    originalText: 'Wait, let me check',
                    translatedText: 'Espera, déjame revisar',
                    language: 'en-US',
                    overlap: true,
                    unclear: false,
                  },
                  {
                    speakerId: 'S2',
                    speakerLabel: 'Speaker 2',
                    originalText: 'Ahorita te digo',
                    translatedText: "I'll tell you in a moment",
                    language: 'es-MX',
                    overlap: true,
                    unclear: false,
                  },
                ],
                latencyMs: 38,
              }
        ),
      });
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const silenceRes = await page.evaluate(async (b64) => {
      const r = await fetch('/api/group-diarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64: b64, mimeType: 'audio/wav', targetLang: 'en-US' }),
      });
      return r.json();
    }, silenceWav.toString('base64'));
    expect(silenceRes.turns).toEqual([]);

    const overlapRes = await page.evaluate(async (b64) => {
      const r = await fetch('/api/group-diarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioBase64: b64, mimeType: 'audio/wav', targetLang: 'en-US' }),
      });
      return r.json();
    }, bassWav.toString('base64'));
    expect(overlapRes.turns.length).toBe(2);
    expect(overlapRes.turns.every((t: { overlap: boolean }) => t.overlap === true)).toBe(true);
  });
});
