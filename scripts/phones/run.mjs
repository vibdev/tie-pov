// Checks a site on iPhones, quickly:  node run.mjs <flow.mjs> [options] [<agent-device command> ...]
//   no commands             the headless layout check only
//   commands                then the same site in Safari on the simulators they are bound to, all at once
//   --dist <folder or URL>  check this build, or a server that is already running, instead of making one
//   --skip-headless         simulators only
//   --clear-tabs            first close EVERY Safari tab on those simulators, whoever opened it
//   --real-time             never skip through the site's animations
//   --only <text>           only poses whose name contains this, for looking into one failure ("closed landscape")
// Knows nothing about any one site: that is all in the flow file. See README.md.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { headless } from './headless.mjs';
import { serve } from './server.mjs';
import { clearTabs, phoneOf, walk } from './simulators.mjs';

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 && !!args.splice(i, 1); };
const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : null; };
const given = option('--dist'), only = option('--only'), realTime = flag('--real-time'), skipHeadless = flag('--skip-headless'), clear = flag('--clear-tabs');
const [flowFile, ...commands] = args;
if (!flowFile) { console.error('usage: node run.mjs <flow.mjs> [--dist <folder or URL>] [--skip-headless] [--clear-tabs] [--real-time] [--only <pose>] [<agent-device command> ...]'); process.exit(2); }
const { default: flow } = await import(pathToFileURL(resolve(flowFile)));
const wanted = ([fold, turn]) => !only || `${fold ?? ''} ${turn}`.includes(only);
const phones = commands.map(phoneOf).map((p) => ({ ...p, poses: (flow.poses?.[p.name] ?? p.poses).filter(wanted) })).filter((p) => p.poses.length);

if (clear) await Promise.all(phones.map(async (p) => console.log(`${p.name}: ${await clearTabs(p)} tabs closed`)));

const began = Date.now(), clock = () => `${((Date.now() - began) / 1000).toFixed(0)}s`;
const out = mkdtempSync(join(tmpdir(), 'phones-'));
const dist = given ? (/^https?:/.test(given) ? given : resolve(given)) : await flow.build(join(out, 'site'));
const server = await serve(dist, flow.pageScript, { log: join(out, 'events.ndjson') });
const browser = await flow.browser?.();
// stopped half way: take our tabs with us, or the next run meets a Safari with a taller tab bar
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { server.tellAll('close'); setTimeout(() => process.exit(130), 1000); });

let checks = 0, failures = 0;
const failed = new Map();
/** one line of the report; the same problem at several moments becomes one line */
const reporter = (who) => (where, name, problems) => {
  checks++;
  if (problems.length) failures++;
  for (const p of problems) { const key = `${who} ${where}: ${p}`; failed.set(key, [...(failed.get(key) ?? []), name]); }
};
const note = (text) => console.log(`note ${text}`);

/** these pictures on one labelled sheet: a PNG when there is a browser to draw it, otherwise a web page */
async function sheet(name, shots, height) {
  if (!shots.length) return;
  const cells = shots.map((s) => `<figure><img src="data:image/png;base64,${readFileSync(s.file).toString('base64')}"><figcaption>${s.label}</figcaption></figure>`).join('');
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:8px;background:#222;color:#eee;font:13px system-ui;display:flex;flex-wrap:wrap;gap:8px}figure{margin:0}img{display:block;height:${height}px}figcaption{padding:3px 0;max-width:420px}</style>${cells}`;
  let path = join(out, `sheet-${name}.html`);
  if (!browser) writeFileSync(path, html);
  else {
    path = join(out, `sheet-${name}.png`);
    const page = await browser.newPage({ viewport: { width: 1800, height: 900 } });
    await page.setContent(html);
    await page.screenshot({ path, fullPage: true });
    await page.close();
  }
  console.log(`pictures ${path}`);
}

try {
  if (!skipHeadless && browser && flow.looks) {
    const shots = await headless({ browser, server, path: flow.path, looks: flow.looks, pages: flow.pages, out, result: reporter('headless') });
    console.log(`headless layout check done at ${clock()}: ${checks - failures} of ${checks} passed`);
    await sheet('headless', shots, 260);
  }
  await Promise.all(phones.map(async (phone) => {
    const { shots, spent } = await walk(phone, { server, path: flow.path, sections: flow.sections, out, result: reporter(phone.name), note, hurry: !realTime });
    console.log(`${phone.name} done at ${clock()} (${Object.entries(spent).map(([k, v]) => `${k} ${(v / 1000).toFixed(0)}s`).join(', ')})`);
    for (const where of new Set(shots.map((s) => s.where))) await sheet(`${phone.id}-${where}`, shots.filter((s) => s.where === where), 400);
  }));
} finally {
  await browser?.close();
  server.close();
}
for (const [what, names] of failed) console.log(`FAIL ${what} [${[...new Set(names)].join(', ')}]`);
console.log(`${failures ? 'FAIL' : 'PASS'} ${checks - failures} of ${checks} checks passed in ${clock()}${phones.length ? '' : ' (headless only: no simulator commands given)'}`);
process.exit(failures ? 1 : 0);
