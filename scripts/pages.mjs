// writes each knot's own page and the sitemap into dist/, after `vite build` (npm run build does both)
import { mkdir, writeFile, access } from 'node:fs/promises';
import { createServer } from 'vite';
const vite = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
try {
  const { pages, sitemap } = await vite.ssrLoadModule('/src/pages/render.ts');
  const all = pages();
  for (const { path, html } of all) {
    for (const [, src] of html.matchAll(/<img[^>]* src="([^"]+)"/g)) await access(`dist${src}`); // a missing picture fails the build
    await mkdir(`dist/${path}`, { recursive: true });
    await writeFile(`dist/${path}/index.html`, html);
  }
  await writeFile('dist/sitemap.xml', sitemap());
  console.log(`${all.length} pages and the sitemap written`);
} finally { await vite.close(); }
