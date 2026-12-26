// Serves a built site to the test browsers. For a page opened with ?run=<id> it adds probe.js and the site's
// own page script, which report back what the page really looks like. The site's files are never changed.
import { appendFile } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.txt': 'text/plain' };

/** the same request, asked of a running server; our scripts could not run under its content policy, so that is left out */
async function pass(to, req) {
  const { host, connection, 'accept-encoding': _, ...headers } = req.headers;
  const body = /GET|HEAD/.test(req.method) ? undefined : Buffer.concat(await Array.fromAsync(req));
  const r = await fetch(new URL(req.url, to), { method: req.method, headers, body, redirect: 'manual' });
  const back = Object.fromEntries([...r.headers].filter(([k]) => !/^(content-(encoding|length|security-policy.*)|transfer-encoding|connection|keep-alive)$/.test(k)));
  if (r.headers.getSetCookie().length) back['set-cookie'] = r.headers.getSetCookie();
  if (back.location?.startsWith(new URL(to).origin)) back.location = back.location.slice(new URL(to).origin.length) || '/';
  return { status: r.status, headers: { ...back, 'cache-control': 'no-store' }, data: Buffer.from(await r.arrayBuffer()) };
}

/** `dist`: the built site, or the http address of a server that is already running it. `pageScript`: file URL of the flow's page script. `log`: a file for every report from the pages. */
export async function serve(dist, pageScript, { log, port = 0 } = {}) {
  const events = [];
  const waiting = new Set();
  const lines = new Map(); // run -> an open line to its page
  const scripts = { '/__probe.js': new URL('./probe.js', import.meta.url), '/__page.js': pageScript };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (req.method === 'POST' && url.pathname === '/__report') {
        let body = '';
        for await (const part of req) body += part;
        res.writeHead(204).end();
        const e = JSON.parse(body);
        Object.assign(e, { at: Date.now() - (e.ago ?? 0), n: events.length }); // `ago`: it had already been so for that long
        events.push(e);
        if (log) appendFile(log, `${JSON.stringify(e)}\n`, () => {});
        for (const look of [...waiting]) look(e);
        return;
      }
      if (url.pathname === '/__line') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }).write(':\n\n'); lines.set(url.searchParams.get('run'), res); return; }
      if (scripts[url.pathname]) { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }).end(await readFile(scripts[url.pathname])); return; }
      const testing = (html) => (url.searchParams.has('run') ? html.toString().replace(/<\/body>|$/, (end) => `<script src="/__page.js"></script><script src="/__probe.js"></script>${end}`) : html);
      if (/^https?:/.test(dist)) {
        const r = await pass(dist, req);
        res.writeHead(r.status, r.headers).end(/text\/html/.test(r.headers['content-type']) ? testing(r.data) : r.data);
        return;
      }
      const path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
      let file = join(dist, path.endsWith('/') ? `${path}index.html` : path);
      // an address without a file, as in an app that does its own routing, gets the front page
      const data = await readFile(file).catch((e) => { if (extname(file)) throw e; file = join(dist, 'index.html'); return readFile(file); });
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(extname(file) === '.html' ? testing(data) : data);
    } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    events,
    /** the first event from `run` at or after position `since` that passes `test`; null after `ms` */
    wait(run, test, { since = 0, ms = 8000 } = {}) {
      const fits = (e) => e.run === run && e.n >= since && test(e);
      const had = events.find(fits);
      if (had) return Promise.resolve(had);
      return new Promise((done) => {
        const end = (e) => { clearTimeout(timer); waiting.delete(look); done(e); };
        const look = (e) => { if (fits(e)) end(e); };
        const timer = setTimeout(() => end(null), ms);
        waiting.add(look);
      });
    },
    /** say something to the page of `run`; it knows 'close' (its own tab) and 'reload' */
    tell(run, word) { lines.get(run)?.write(`data: ${word}\n\n`); },
    tellAll(word) { for (const line of lines.values()) line.write(`data: ${word}\n\n`); },
    close: () => { server.closeAllConnections(); server.close(); },
  };
}
