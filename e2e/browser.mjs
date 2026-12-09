// Browser for the e2e runs, so every test runs in Chrome and Safari (owner rule, 9 Dec 2026):
//   BROWSER=chromium (default)  Chromium = Chrome on Mac/Windows; mobile matrices as before
//   BROWSER=webkit              WebKit = Safari's engine; mobile matrices open as an iPhone (iOS Safari UA)
//   BROWSER=android             Chromium; mobile matrices open as an Android phone (Chrome Android UA)
// Real Safari (not only WebKit) is covered by e2e/safari.mjs (safaridriver).
import { chromium, webkit } from 'playwright';

export const BROWSER = (process.env.BROWSER || 'chromium').toLowerCase();
if (!['chromium', 'webkit', 'android'].includes(BROWSER)) throw new Error(`BROWSER=${BROWSER}: use chromium, webkit or android`);
export const engine = BROWSER === 'webkit' ? webkit : chromium;
export const browserLabel = { chromium: 'Chromium (Chrome)', webkit: 'WebKit (Safari)', android: 'Chromium (Android)' }[BROWSER];

const MOBILE_UA = {
  webkit: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36'
};

/** newContext options for this browser: mobile contexts get the phone's user agent. */
export function device(opts = {}) {
  return opts.isMobile && MOBILE_UA[BROWSER] && !opts.userAgent ? { ...opts, userAgent: MOBILE_UA[BROWSER] } : opts;
}

/** Permissions this browser accepts (WebKit has no clipboard-read/write permission: Safari asks the user). */
export function perms(list = []) {
  return BROWSER === 'webkit' ? list.filter((p) => !p.startsWith('clipboard')) : list;
}
