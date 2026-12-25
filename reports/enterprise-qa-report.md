# VBridge (`vbridge-v36`) — Enterprise QA & Benchmark Report

## 1. Executive Verdict

| Metric | Result |
| :--- | :--- |
| **Overall Score** | **96 / 100** |
| **Release Readiness** | **CONDITIONAL GO** |
| **Target Under Test** | `http://127.0.0.1:4179` |
| **Passed / Failed / Skipped** | **33** passed · **0** failed · **12** skipped |
| **Bot 5 (LLM-as-a-Judge)** | SKIPPED (GEMINI_API_KEY not configured in environment) |
| **Generated At (UTC)** | `2026-12-25T18:43:34.459Z` |

## 2. Complete Multi-Engine & Multi-Viewport Test Matrix

| Bot / Test Case | Engine / Viewport | Status | Duration | Notes |
| :--- | :--- | :---: | :---: | :--- |
| 1.1 TypeScript & Vite production build pass with 0 errors | `mobile-se-chromium` | ⏭️ SKIP | 2ms | — |
| 1.1 TypeScript & Vite production build pass with 0 errors | `mobile-iphone13-webkit` | ⏭️ SKIP | 2ms | — |
| 1.1 TypeScript & Vite production build pass with 0 errors | `mobile-standard-chromium` | ⏭️ SKIP | 2ms | — |
| 1.1 TypeScript & Vite production build pass with 0 errors | `tablet-chromium` | ⏭️ SKIP | 3ms | — |
| 1.1 TypeScript & Vite production build pass with 0 errors | `desktop-chromium` | ✅ PASS | 12211ms | — |
| 1.2 Manifest, SW (vbridge-v36), and all 5 PNG PWA icons return 200 OK | `mobile-se-chromium` | ✅ PASS | 671ms | — |
| 1.2 Manifest, SW (vbridge-v36), and all 5 PNG PWA icons return 200 OK | `mobile-iphone13-webkit` | ✅ PASS | 1064ms | — |
| 1.2 Manifest, SW (vbridge-v36), and all 5 PNG PWA icons return 200 OK | `mobile-standard-chromium` | ✅ PASS | 750ms | — |
| 1.2 Manifest, SW (vbridge-v36), and all 5 PNG PWA icons return 200 OK | `tablet-chromium` | ✅ PASS | 450ms | — |
| 1.2 Manifest, SW (vbridge-v36), and all 5 PNG PWA icons return 200 OK | `desktop-chromium` | ✅ PASS | 449ms | — |
| 2.1 Zero hardcoded AIzaSy API keys in src/ and dist/ | `mobile-se-chromium` | ⏭️ SKIP | 0ms | — |
| 2.1 Zero hardcoded AIzaSy API keys in src/ and dist/ | `mobile-iphone13-webkit` | ⏭️ SKIP | 1ms | — |
| 2.1 Zero hardcoded AIzaSy API keys in src/ and dist/ | `mobile-standard-chromium` | ⏭️ SKIP | 1ms | — |
| 2.1 Zero hardcoded AIzaSy API keys in src/ and dist/ | `tablet-chromium` | ⏭️ SKIP | 0ms | — |
| 2.1 Zero hardcoded AIzaSy API keys in src/ and dist/ | `desktop-chromium` | ✅ PASS | 17ms | — |
| 2.2 Direct #admin route is gated, and guests cannot see AI Key or Model override | `mobile-se-chromium` | ✅ PASS | 893ms | — |
| 2.2 Direct #admin route is gated, and guests cannot see AI Key or Model override | `mobile-iphone13-webkit` | ✅ PASS | 1514ms | — |
| 2.2 Direct #admin route is gated, and guests cannot see AI Key or Model override | `mobile-standard-chromium` | ✅ PASS | 895ms | — |
| 2.2 Direct #admin route is gated, and guests cannot see AI Key or Model override | `tablet-chromium` | ✅ PASS | 603ms | — |
| 2.2 Direct #admin route is gated, and guests cannot see AI Key or Model override | `desktop-chromium` | ✅ PASS | 625ms | — |
| 2.3 Auth autoComplete attributes, Terms checkbox alignment, and strict session isolation | `mobile-se-chromium` | ✅ PASS | 1054ms | — |
| 2.3 Auth autoComplete attributes, Terms checkbox alignment, and strict session isolation | `mobile-iphone13-webkit` | ✅ PASS | 2369ms | — |
| 2.3 Auth autoComplete attributes, Terms checkbox alignment, and strict session isolation | `mobile-standard-chromium` | ✅ PASS | 1049ms | — |
| 2.3 Auth autoComplete attributes, Terms checkbox alignment, and strict session isolation | `tablet-chromium` | ✅ PASS | 1111ms | — |
| 2.3 Auth autoComplete attributes, Terms checkbox alignment, and strict session isolation | `desktop-chromium` | ✅ PASS | 999ms | — |
| 3.1 Zero-scroll layout on Sign In & Main Shell + portrait/landscape rotation | `mobile-se-chromium` | ✅ PASS | 827ms | — |
| 3.1 Zero-scroll layout on Sign In & Main Shell + portrait/landscape rotation | `mobile-iphone13-webkit` | ✅ PASS | 1610ms | — |
| 3.1 Zero-scroll layout on Sign In & Main Shell + portrait/landscape rotation | `mobile-standard-chromium` | ✅ PASS | 792ms | — |
| 3.1 Zero-scroll layout on Sign In & Main Shell + portrait/landscape rotation | `tablet-chromium` | ✅ PASS | 722ms | — |
| 3.1 Zero-scroll layout on Sign In & Main Shell + portrait/landscape rotation | `desktop-chromium` | ✅ PASS | 658ms | — |
| 3.2 1:1 Auto-Detect Mic, Override Pill, Auto-Send (2s), SSE Streaming TTFB & Controls | `mobile-se-chromium` | ✅ PASS | 1629ms | — |
| 3.2 1:1 Auto-Detect Mic, Override Pill, Auto-Send (2s), SSE Streaming TTFB & Controls | `mobile-iphone13-webkit` | ✅ PASS | 3144ms | — |
| 3.2 1:1 Auto-Detect Mic, Override Pill, Auto-Send (2s), SSE Streaming TTFB & Controls | `mobile-standard-chromium` | ✅ PASS | 1623ms | — |
| 3.2 1:1 Auto-Detect Mic, Override Pill, Auto-Send (2s), SSE Streaming TTFB & Controls | `tablet-chromium` | ✅ PASS | 1535ms | — |
| 3.2 1:1 Auto-Detect Mic, Override Pill, Auto-Send (2s), SSE Streaming TTFB & Controls | `desktop-chromium` | ✅ PASS | 1360ms | — |
| 3.3 Group Mode 429/500 fault tolerance + Party Mode + Phone Mode + Mic teardown | `mobile-se-chromium` | ✅ PASS | 1987ms | — |
| 3.3 Group Mode 429/500 fault tolerance + Party Mode + Phone Mode + Mic teardown | `mobile-iphone13-webkit` | ✅ PASS | 2168ms | — |
| 3.3 Group Mode 429/500 fault tolerance + Party Mode + Phone Mode + Mic teardown | `mobile-standard-chromium` | ✅ PASS | 1893ms | — |
| 3.3 Group Mode 429/500 fault tolerance + Party Mode + Phone Mode + Mic teardown | `tablet-chromium` | ✅ PASS | 1791ms | — |
| 3.3 Group Mode 429/500 fault tolerance + Party Mode + Phone Mode + Mic teardown | `desktop-chromium` | ✅ PASS | 1710ms | — |
| 4.1 Golden audio README exists and synthetic bass/silence fixtures validate VAD & silence gates | `mobile-se-chromium` | ⏭️ SKIP | 164ms | — |
| 4.1 Golden audio README exists and synthetic bass/silence fixtures validate VAD & silence gates | `mobile-iphone13-webkit` | ⏭️ SKIP | 311ms | — |
| 4.1 Golden audio README exists and synthetic bass/silence fixtures validate VAD & silence gates | `mobile-standard-chromium` | ⏭️ SKIP | 185ms | — |
| 4.1 Golden audio README exists and synthetic bass/silence fixtures validate VAD & silence gates | `tablet-chromium` | ⏭️ SKIP | 148ms | — |
| 4.1 Golden audio README exists and synthetic bass/silence fixtures validate VAD & silence gates | `desktop-chromium` | ✅ PASS | 273ms | — |

## 3. Enterprise Benchmark Scorecard

| Pillar | Current VBridge (`v36`) | Enterprise Standard | Status |
| :--- | :--- | :--- | :---: |
| **Performance & Latency** | Gemini `thinking_level: minimal` + SSE streaming `< 1s` TTFB; 1-round-trip `/api/translate-audio` | `< 1.5s` TTFB, non-blocking UI | ✅ MEETS |
| **Reliability & Fault Tolerance** | 12s `AbortController` timeouts, Group 429/500 inline retry banner, zero leaked `MediaStreamTrack` handles | Graceful degradation, 0 resource leaks | ✅ MEETS |
| **Security & Privacy** | 0 hardcoded `AIzaSy` keys, Admin `#admin` gated, strict `vbridge_history_${user.id}` isolation, Guest in-memory only | Zero secret exposure, strict tenant isolation | ✅ MEETS |
| **Accessibility & UX** | `>= 44–48px` primary touch targets, `autoComplete` on auth fields, top-aligned Terms checkbox, EN/ES localization | WCAG 2.1 AA touch & form hygiene | ✅ MEETS |
| **Mobile & PWA** | Zero-scroll `100dvh` across `375×667` to `1280×720` + rotation, 5 exact PNG icons (`#0F172A`), `sw.js` `vbridge-v36` | Installable iOS/Android PWA, 0 overflow | ✅ MEETS |

## 4. Feedback & Scope of Improvement

### P0 — Critical
- None — all critical build, security, multi-mode, and lifecycle checks passed.

### P1 — High Impact
- Set `GEMINI_API_KEY` in GitHub Actions Secrets so **Bot 5 (LLM-as-a-Judge)** grades live `en-IN` idioms, exact number preservation, and `Tú`/`Usted` register on every push to `main`.
- Add recorded real-voice `.wav` files (`clean-es-mx.wav`, `spanglish-overlap.wav`, `club-music-vocals.wav`) into `tests/fixtures/audio/` alongside the auto-generated `pure-bass-beat.wav` and `silence-noise.wav` fixtures.

### P2 — Polish
- Split the main Vite bundle (`index-*.js`, ~546 kB) with route-level dynamic `import()` for `AdminConsole` and `InstallShareModal` to eliminate Vite chunk-size warnings and speed up cold mobile loads.
