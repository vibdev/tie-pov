// behavioural checks of the core interactions: node scripts/check.mjs
// Needs a server: PORT=5199 (the default), or BASE=http://host:port.
// The groups below do not depend on each other, so each has its own page and they run side by side, on
// the Mac's GPU: about 15 s. SOFTWARE_GL=1 forces the software renderer (the default away from macOS): about 4 min.
import { chromium } from 'playwright';
const BASE = process.env.BASE ?? `http://localhost:${process.env.PORT ?? 5199}`;
const software = process.env.SOFTWARE_GL === '1' || process.platform !== 'darwin';
const browser = await chromium.launch({ args: software ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal', '--enable-gpu'] });
const errors = [];
const TOTAL = 18;
let passed = 0, ok = true;
const expect = (name, cond, info) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`, cond ? '' : JSON.stringify(info)); if (cond) passed++; else ok = false; };

/** one page of the app and the helpers every group uses */
async function openIn(contexts, hash = '#knot=four-in-hand', viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport });
  contexts.push(context);
  const page = await context.newPage();
  page.setDefaultTimeout(120000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/${hash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('body.ready', { state: 'attached' });
  return {
    page,
    st: () => page.evaluate(() => ({ step: tie.step, anim: tie.anim && { to: tie.anim.to, t: +tie.anim.t.toFixed(3), wait: +tie.anim.wait.toFixed(2) }, paused: tie.paused, num: document.getElementById('step-num').textContent, play: document.getElementById('btn-play').getAttribute('aria-label') })),
    idle: () => page.waitForFunction(() => !tie.anim),
    moving: () => page.waitForFunction(() => tie.anim && tie.anim.wait <= 0 && tie.anim.t > 0.1),
    openSettings: () => page.evaluate(() => { document.getElementById('settings').open = true; }),
    /** let `s` seconds pass on the app's own clock, which runs slower than the wall when frames are slow (see frame() in main.ts) */
    appTime: (s) => page.evaluate((s) => new Promise((done) => {
      let left = s, last = performance.now();
      const f = (now) => { left -= Math.min(0.05, Math.max(0, now - last) / 1000); last = now; if (left <= 0) done(); else requestAnimationFrame(f); };
      requestAnimationFrame(f);
    }), s),
  };
}

const groups = [
  // 1. pause freezes the move; the guide matches the shown step; rapid next keeps geometry and step in line
  async (open) => {
    const { page, st, idle, moving, appTime } = await open();
    await page.click('#btn-next');
    await moving();
    await page.click('#btn-play'); // pause
    const a = await st();
    await appTime(0.8);
    const b = await st();
    expect('pause freezes progress', a.anim && b.anim && a.anim.t === b.anim.t && b.paused === true, { a, b });
    await page.click('#btn-play'); // resume
    await appTime(0.5);
    const c = await st();
    expect('resume continues from same point', c.anim ? c.anim.t > b.anim.t : c.step === 1, { b, c });
    await idle(); await appTime(2.5);
    const d = await st();
    expect('single-step resume does not autoplay on', d.step === 1 && !d.anim, d);
    const g = await page.evaluate(() => tie.guideVisible?.());
    expect('guide shows current move path', g === true, g);

    await page.click('#btn-next'); await page.waitForTimeout(150); await page.click('#btn-next');
    const e = await st();
    expect('rapid next targets step 3', e.anim && e.anim.to === 3 && e.step === 2, e);
  },
  // 2. keyboard: arrows on slider don't step; space on a focused button activates it natively
  async (open) => {
    const { page, st, openSettings } = await open('#knot=four-in-hand&step=3');
    await openSettings();
    await page.focus('#opt-speed');
    const before = (await st()).step;
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(100);
    expect('arrow on slider does not navigate', before === 3 && (await st()).step === before && !(await st()).anim, await st());
    await page.focus('#btn-prev');
    await page.keyboard.press(' ');
    await page.waitForTimeout(100);
    const f = await st();
    expect('space on focused button activates that button', f.anim && f.anim.to === before - 1, f);
  },
  // 3. left-handed: counter matches chips; a11y basics
  async (open) => {
    const { page, openSettings } = await open('#knot=four-in-hand&step=2');
    await openSettings();
    await page.click('label:has(#opt-lefty)');
    await page.waitForTimeout(300);
    await page.click('#btn-next');
    await page.waitForTimeout(100);
    const h = await page.evaluate(() => ({ num: document.getElementById('step-num').textContent, cur: document.querySelector('#knot-seq .cur')?.textContent, text: document.getElementById('step-text').textContent }));
    expect('lefty chip matches instruction', !!h.cur && /your right/.test(h.text) === (h.cur[0] === 'R'), h);
    const ax = await page.evaluate(() => ({
      toggleFocusable: [...document.querySelectorAll('.toggle input')].every((i) => getComputedStyle(i).display !== 'none'),
      timelineNamed: [...document.querySelectorAll('#timeline button')].every((b) => b.getAttribute('aria-label')),
      live: document.getElementById('live').textContent.length > 0,
    }));
    expect('a11y basics', ax.toggleFocusable && ax.timelineNamed && ax.live, ax);
  },
  // 4. pause freezes the whole pose (free ends too)
  async (open) => {
    const { page, moving, appTime } = await open();
    await page.evaluate(() => tie.goTo(4));
    await moving();
    await page.click('#btn-play');
    const pose = () => page.evaluate(() => tie.sim.pos.map((p) => [p.x, p.y, p.z]));
    const p1 = await pose();
    await appTime(0.8);
    const p2 = await pose();
    const maxMove = Math.max(...p1.map((a, i) => Math.hypot(a[0] - p2[i][0], a[1] - p2[i][1], a[2] - p2[i][2])));
    expect('pause freezes free fabric too', maxMove < 1e-6, { maxMove });
  },
  // 5. keyboard focus survives timeline and knot selection; the second view swaps; settings closes on an outside click
  async (open) => {
    const { page, idle, openSettings } = await open();
    await page.focus('#timeline button:nth-child(3)');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    const tf = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    expect('timeline keeps focus', /^Step 3/.test(tf ?? ''), tf);
    await idle();
    await page.keyboard.press('Escape');
    await page.focus('#knot-btn');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const kf = await page.evaluate(() => ({ id: document.activeElement?.id, name: document.getElementById('knot-btn-name').textContent }));
    expect('knot choice returns focus to opener', kf.id === 'knot-btn' && kf.name !== 'Four-in-Hand', kf);

    await openSettings();
    const wasOpen = await page.evaluate(() => document.getElementById('settings').open);
    await page.click('#timeline button:nth-child(2)'); // also an outside click
    await page.waitForTimeout(200);
    const sw0 = await page.evaluate(() => ({ open: document.getElementById('settings').open, label: document.querySelector('#pip span').textContent, cls: document.body.className }));
    await page.click('#pip');
    await page.waitForTimeout(200);
    const sw1 = await page.evaluate(() => ({ label: document.querySelector('#pip span').textContent, cls: document.body.className }));
    expect('settings closes on outside click', wasOpen && sw0.open === false, { wasOpen, sw0 });
    expect('second view swaps with the main view', sw0.label === 'In the mirror' && /view-pov/.test(sw0.cls) && sw1.label === 'Your own eyes' && /view-mirror/.test(sw1.cls), { sw0, sw1 });
  },
  // 6. on the last step the main button starts over
  async (open) => {
    const { page, st } = await open();
    await page.evaluate(() => tie.goTo(6, false));
    const lastLabel = await page.textContent('#btn-next');
    await page.click('#btn-next');
    await page.waitForTimeout(200);
    expect('last step: next becomes start over', /Start over/.test(lastLabel) && (await st()).step === 0, { lastLabel, s: await st() });
  },
  // 7. repeat mode shows the same move again without being asked
  async (open) => {
    const { page, st, idle, moving, openSettings } = await open();
    await openSettings();
    await page.click('label:has(#opt-loop)');
    await page.click('#btn-next');
    await moving(); await idle();
    await page.waitForFunction(() => tie.anim && tie.anim.to === 1);
    expect('repeat mode replays the move', (await st()).anim?.to === 1, await st());
  },
];

// 8. mobile framing: every bow-tie step and every knot's last step keeps the working area on screen
const framing = [];
for (const [knot, steps] of [['bow-tie', [2, 4, 6, 7, 8]], ['windsor', [9]]])
  for (const n of steps) groups.push(async (open) => {
    // time only moves when told to: 2.5 s, for the camera to ease to its framing, in the longest steps the app takes
    const { page } = await open(`#knot=${knot}&step=${n}&manual=1`, { width: 390, height: 844 });
    await page.evaluate(() => tie.tick(0.05, 50));
    framing.push({ where: `${knot}#${n}`, share: await page.evaluate(() => tie.onScreen()) });
  });

/** software rendering is slow enough that side by side pages would only starve each other */
const lanes = software ? 2 : 5;
const queue = [...groups];
await Promise.all(Array.from({ length: lanes }, async () => {
  for (let g; (g = queue.shift()); ) {
    const contexts = [];
    await g((...args) => openIn(contexts, ...args)).catch((e) => { ok = false; console.log('FAIL a group stopped early:', e.message); });
    for (const c of contexts) await c.close(); // a page left open goes on drawing, and slows down all the others
  }
}));
expect('mobile POV frames the working area', framing.length === 6 && framing.every((f) => f.share >= 0.98), framing);
expect('no page errors', errors.length === 0, errors);
await browser.close();
if (passed !== TOTAL) ok = false;
console.log(`${passed} of ${TOTAL} checks passed`);
process.exit(ok ? 0 : 1);
