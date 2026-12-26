// The quick half: the same page checks in a headless browser, at the page sizes Safari gives on the phones.
// Finds most layout bugs in seconds, without a simulator. Needs a Playwright Chromium, handed in by the flow.
import { join } from 'node:path';

/** [width, height, safe area: top right bottom left], as Safari on iOS 27.2 reported them; the simulator pass prints them */
export const PAGES = {
  '17e portrait': [390, 699, [0, 0, 0, 0]],
  '17e landscape': [844, 326, [0, 47, 20, 47]],
  '17e landscape, two tabs': [844, 280, [0, 47, 20, 47]],
  'Pro Max portrait': [440, 796, [0, 0, 0, 0]],
  'Pro Max landscape': [956, 376, [0, 62, 20, 62]],
  'Pro Max landscape, two tabs': [956, 330, [0, 62, 20, 62]],
  'Duo closed portrait': [382, 580, [0, 0, 0, 0]],
  'Duo closed landscape': [594, 368, [0, 0, 0, 0]],
  'Duo open portrait': [669, 867, [0, 0, 34, 0]],
  'Duo open landscape': [951, 585, [0, 0, 34, 0]],
  'Duo open landscape, two tabs': [951, 537, [0, 0, 34, 0]],
  'Duo open landscape, bars away': [951, 620, [33, 0, 0, 0]],
};

/** `looks`: the flow's list of { name, shot, go(page) }, each checked in every size of `pages` */
export async function headless({ browser, server, path = '/', looks, pages = PAGES, out, result, lanes = 4 }) {
  const shots = [], queue = Object.entries(pages);
  const lane = async () => {
    for (let job; (job = queue.shift()); ) {
      const [where, [width, height, [top, right, bottom, left]]] = job, slug = where.replace(/\W+/g, '-').toLowerCase();
      // loaded the other way up, then turned; one pixel per point, because layout does not depend on it
      const context = await browser.newContext({ viewport: { width: height, height: width }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
      const page = await context.newPage();
      page.on('pageerror', (e) => result(where, 'no page errors', [e.message]));
      const cdp = await context.newCDPSession(page);
      await page.goto(`${server.base}${path}?run=headless-${slug}&hurry=2`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__page.ready(), null, { timeout: 60000 });
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, right, bottom, left } });
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(600); // what a page does a little after a turn
      for (const look of looks) {
        await look.go(page);
        await page.evaluate(() => new Promise((ok) => { const go = (n) => { if (n > 0 || window.__page.busy()) requestAnimationFrame(() => go(n - 1)); else ok(); }; go(3); }));
        result(where, look.name, await page.evaluate(() => window.__probe.problems()));
        if (look.shot) { const file = join(out, `headless-${slug}-${look.shot}.png`); await page.screenshot({ path: file }); shots.push({ file, label: `${where}: ${look.name}` }); }
      }
      await context.close();
    }
  };
  await Promise.all(Array.from({ length: lanes }, lane));
  return shots;
}
