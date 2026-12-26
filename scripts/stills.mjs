// takes the pictures for the knot pages: node scripts/stills.mjs [knot ...]   (needs `npx vite --port 5199`, or PORT)
// Run it again when the look of the scene or the moves of a knot change.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const PORT = process.env.PORT ?? 5199;
const only = process.argv.slice(2);
const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const jobs = (await vite.ssrLoadModule('/src/pages/render.ts')).stills().filter((j) => !only.length || only.includes(j.dir));
await vite.close();
const browser = await chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const encoder = await browser.newPage(); // turns each picture into WebP

async function shoot({ dir, id, lefty, steps, only }) {
  await mkdir(`public/knots/${dir}`, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 480, height: 480 }, deviceScaleFactor: 4 / 3 });
  const open = async (view) => {
    await page.goto('about:blank');
    await page.goto(`http://localhost:${PORT}/#knot=${id}&view=${view}&ui=0&manual=1${lefty ? '&lefty=1' : ''}`);
    await page.waitForSelector('body.ready', { state: 'attached' });
    await page.waitForTimeout(500);
  };
  const take = async (step, name, clip) => {
    await page.evaluate(([s]) => { tie.goTo(s, false); tie.tick(1 / 60, 90); }, [step]);
    const png = (await page.screenshot({ clip })).toString('base64');
    const webp = await encoder.evaluate(async (src) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      return c.toDataURL('image/webp', 0.8).split(',')[1];
    }, `data:image/png;base64,${png}`);
    await writeFile(`public/knots/${dir}/${name}.webp`, Buffer.from(webp, 'base64'));
  };
  if (!only) {
    await open('pov');
    for (let i = 0; i < steps - 1; i++) await take(i, String(i + 1));
  }
  await open('mirror');
  if (!only) await take(steps - 1, String(steps));
  // the finished knot close up, since its shape is what tells knots apart (a bow already fills the mirror)
  if (id !== 'bow-tie') await page.setViewportSize({ width: 1440, height: 1440 });
  await take(steps - 1, only || 'done', id === 'bow-tie' ? undefined : { x: 480, y: 50, width: 480, height: 480 });
  await page.close();
  console.log(only ? `${dir}: finished ${only}` : `${dir}: ${steps} moves`);
}
try {
  // three at a time: quick, without swamping the graphics chip
  await Promise.all([0, 1, 2].map(async () => { for (let j; (j = jobs.shift()); ) await shoot(j); }));
} finally { await browser.close(); }
