// Real Safari (not only the WebKit engine) through safaridriver / WebDriver. Read-only: logs in as the owner,
// checks the app in web and phone-width windows, light and dark, then logs out. Sending/deleting drops is
// covered by checklist.mjs with BROWSER=webkit (Safari's engine), because real Safari cannot intercept requests.
// Needs a one-time `sudo safaridriver --enable` (done by the owner, 9 Dec 2026).
//   npm run build && npm start &      # or BASE_URL=https://quick-drop-gahasa.netlify.app
//   node e2e/safari.mjs               # SHOT_DIR=/path for screenshots
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const BASE_URL = process.env.BASE_URL || 'http://localhost:3333';
const SHOT_DIR = process.env.SHOT_DIR || '';
const DRIVER_PORT = 4457;
const results = [];
const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${info}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
console.log('browser: Safari (real, safaridriver)');

const driver = spawn('safaridriver', ['--port', String(DRIVER_PORT)], { stdio: 'ignore' });
await sleep(1500);
const W = `http://localhost:${DRIVER_PORT}`;
async function wd(method, path, body) {
  const res = await fetch(W + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (json.value && json.value.error) throw new Error(`${json.value.error}: ${json.value.message}`);
  return json.value;
}
let sid = null;
const S = (p) => `/session/${sid}${p}`;
const exec = (fn, ...args) => wd('POST', S('/execute/sync'), { script: `return (${fn.toString()}).apply(null, arguments)`, args });
const go = (url) => wd('POST', S('/url'), { url });
async function waitFor(fn, ms = 20000, ...args) { const t = Date.now(); while (Date.now() - t < ms) { if (await exec(fn, ...args).catch(() => false)) return true; await sleep(300); } return false; }
const el = async (css) => Object.values(await wd('POST', S('/element'), { using: 'css selector', value: css }))[0];
// safaridriver sometimes drops a keystroke (seen 24 Dec 2026: one letter of the email went missing, so the
// login was refused). Type for real, then check the field; if it differs, type once more, and as a last
// resort set the value through the native setter + input event so React sees it.
const typeInto = async (css, text, { setterFallback = true } = {}) => {
  const id = await el(css);
  for (let attempt = 0; attempt < 2; attempt++) {
    await wd('POST', S(`/element/${id}/clear`), {}).catch(() => {});
    await wd('POST', S(`/element/${id}/value`), { text });
    if (await exec((c) => document.querySelector(c).value, css) === text) return;
  }
  if (!setterFallback) return;
  await exec((c, t) => {
    const e = document.querySelector(c);
    const proto = e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(e, t);
    e.dispatchEvent(new Event('input', { bubbles: true }));
  }, css, text);
};
const clickEl = async (css) => wd('POST', S(`/element/${await el(css)}/click`), {});
const shot = async (name) => { if (SHOT_DIR) writeFileSync(join(SHOT_DIR, `safari-${name}.png`), Buffer.from(await wd('GET', S('/screenshot')), 'base64')); };

const HOOK = () => {
  if (window.__qa) return;
  window.__qa = { errors: [], csp: [] };
  window.addEventListener('error', (e) => window.__qa.errors.push(String(e.message || e.error)));
  window.addEventListener('unhandledrejection', (e) => window.__qa.errors.push('rejection: ' + String(e.reason && (e.reason.message || e.reason))));
  document.addEventListener('securitypolicyviolation', (e) => window.__qa.csp.push(`${e.effectiveDirective} ← ${e.blockedURI || 'inline'}`));
};

try {
  const session = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } });
  sid = session.sessionId;
  await wd('POST', S('/window/rect'), { width: 1366, height: 900, x: 0, y: 0 });
  await go(BASE_URL);
  const loginScreen = await waitFor(() => Boolean(document.querySelector('[data-testid="login-screen"]')) || Boolean(document.querySelector('[data-testid="realtime-status"]')));
  check('the app starts (login screen or app)', loginScreen);
  await exec(HOOK);
  if (await exec(() => Boolean(document.querySelector('[data-testid="login-screen"]')))) {
    await shot('login-web');
    await typeInto('#loginEmail', env.QD_OWNER_EMAIL);
    await typeInto('#loginPassword', env.QD_OWNER_PASSWORD);
    await clickEl('button[type="submit"]');
  }
  const loggedIn = await waitFor(() => (document.querySelector('[data-testid="realtime-status"]')?.textContent || '').includes('Realtime Terhubung'), 30000);
  check('owner logs in and realtime connects', loggedIn);

  for (const [label, width] of [['web', 1366], ['phone', 440]]) {
    await wd('POST', S('/window/rect'), { width, height: 900, x: 0, y: 0 });
    for (const theme of ['light', 'dark']) {
      const tag = `${label}-${theme}`;
      await exec((t) => localStorage.setItem('qd_theme_choice', t), theme);
      await go(BASE_URL);
      const ready = await waitFor(() => (document.querySelector('[data-testid="realtime-status"]')?.textContent || '').includes('Realtime Terhubung'), 30000);
      await exec(HOOK);
      const st = await exec(() => {
        const bg = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
        return {
          vw: window.innerWidth,
          lum: (0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2]) / 255,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          cards: document.querySelectorAll('[data-testid="drop-card"]').length,
          composer: Boolean(document.querySelector('#dropText')) && Boolean(document.querySelector('#sendDropBtn'))
        };
      });
      check(`${tag}: app ready with realtime, drop list and composer`, ready && st.composer, JSON.stringify({ vw: st.vw, cards: st.cards }));
      check(`${tag}: ${theme} theme applied`, theme === 'dark' ? st.lum < 0.3 : st.lum > 0.7, `(${st.lum.toFixed(2)})`);
      check(`${tag}: no horizontal overflow`, st.overflow <= 1, `(${st.overflow}px)`);
      // Typing works (nothing is sent)
      await typeInto('#dropText', 'uji safari tidak dikirim', { setterFallback: false }); // real keystrokes only
      const typed = await exec(() => document.querySelector('#dropText').value);
      await exec(() => { const t = document.querySelector('#dropText'); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(t, ''); t.dispatchEvent(new Event('input', { bubbles: true })); });
      check(`${tag}: typing in the composer works`, typed === 'uji safari tidak dikirim');
      await shot(tag);
      const qa = await exec(() => window.__qa);
      check(`${tag}: no JS errors or CSP violations`, qa.errors.length === 0 && qa.csp.length === 0, JSON.stringify(qa));
    }
  }
  console.log(`Safari ${session.capabilities?.browserVersion}`);
} finally {
  if (sid) {
    await exec(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('sb-')) localStorage.removeItem(k); }).catch(() => {}); // sign out locally
    await wd('DELETE', `/session/${sid}`).catch(() => {});
  }
  driver.kill();
}
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
