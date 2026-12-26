// Added to the page by server.mjs, only in tests. It reads the page and reports back; it presses nothing.
// What to look at comes from the site's page script, which sets window.__page (see README.md).
// ?run=<id> names the page. ?hurry=1 lets the site skip through its own animations, except the first one,
// which is always watched at its real speed; ?hurry=2 skips through all of them.
(() => {
  // everything a page script may leave out
  const TOUCHABLE = 'a[href],button,input,select,textarea,label,summary,video,audio,iframe,[role=button],[role=link],[role=tab],[onclick],[contenteditable]';
  const site = Object.assign(window.__page, { ready: () => document.readyState === 'complete', busy: () => 0, state: () => ({}), controls: {}, ...window.__page });
  /** nothing happens when this is tapped: the flow's own bare element, or else anything that is not a control */
  const isBare = (e) => !!e && (site.bare ? e === $(site.bare) : !e.closest(TOUCHABLE));
  const params = new URLSearchParams(location.search), run = params.get('run');
  let realLeft = site.hurry ? ({ 1: 1, 2: 0 }[params.get('hurry')] ?? Infinity) : Infinity;
  const $ = (s) => document.querySelector(s);
  const box = (s) => { const e = $(s); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const hit = (a, b) => !!a && !!b && a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
  const inside = (a, tol = 1) => a.l >= -tol && a.t >= -tol && a.r <= innerWidth + tol && a.b <= innerHeight + tol;
  const middle = (b) => [Math.round((b.l + b.r) / 2), Math.round((b.t + b.b) / 2)];
  const controls = Object.entries(site.controls);
  const openPanels = () => (site.panels ?? []).filter((p) => p.open());

  /** where the last line of text in it ends; decoration that spills over on purpose does not count */
  function textEnd(e) {
    const range = document.createRange(), walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let end = -Infinity;
    for (let n; (n = walk.nextNode()); ) if (n.data.trim()) { range.selectNodeContents(n); for (const r of range.getClientRects()) if (r.height) end = Math.max(end, r.bottom); }
    return end;
  }
  /** everything wrong with the page as it stands, in words */
  function problems() {
    const bad = [], panels = openPanels();
    for (const [name, s] of Object.entries(site.inside ?? {})) { const b = box(s); if (b && !inside(b)) bad.push(`${name} runs off the screen`); }
    // words that must be there, and must not be cut by the box they are in
    for (const { within, parts } of site.words ?? []) {
      const e = $(within), view = box(within);
      const cut = Object.entries(parts).filter(([, p]) => { const b = box(p.selector); return view && b && b.h && b.b > view.b + 2; });
      const missing = Object.entries(parts).filter(([, p]) => { const b = box(p.selector); return !p.optional && (!view || view.h < 8 || !b || b.h < 8); });
      for (const [name] of missing) bad.push(`${name} missing`);
      if (!missing.length) for (const [name] of cut) bad.push(`${name} cut`);
      if (!missing.length && !cut.length && view && getComputedStyle(e).overflowY !== 'visible' && textEnd(e) > view.b + 2) bad.push(`the text in ${within} is cut`);
    }
    for (const [a, sa, b, sb] of site.apart ?? []) if (hit(box(sa), box(sb))) bad.push(`${a} covers ${b}`);
    if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('the page scrolls sideways');
    for (const [name, s] of controls) {
      const b = box(s);
      if (!b) bad.push(`${name} is missing`);
      else if (!inside(b, 6)) bad.push(`${name} runs off the screen`);
      else if (!panels.length) { // can a finger reach it: the middle of it belongs to it
        const top = document.elementFromPoint(...middle(b));
        if (!top || !$(s).contains(top)) bad.push(`${name} is covered`);
      }
    }
    for (const { name, selector } of panels) {
      const b = box(selector), e = $(selector);
      if (!b || b.h < 80) bad.push(`${name} is missing`);
      else {
        if (!inside(b)) bad.push(`${name} runs off the screen`);
        if (e.scrollHeight > e.clientHeight + 1 && ![e, ...e.querySelectorAll('*')].some((x) => /auto|scroll/.test(getComputedStyle(x).overflowY))) bad.push(`${name} is cut`);
      }
    }
    // a canvas sized for another shape of page than the one it is shown at draws everything in the wrong place
    for (const { selector, maxDpr = Infinity, wrong } of site.canvases ?? []) {
      const c = $(selector), k = Math.min(devicePixelRatio, maxDpr), w = Math.round(c.width / k), h = Math.round(c.height / k);
      if (Math.abs(w - c.clientWidth) > 1 || Math.abs(h - c.clientHeight) > 1) bad.push(`${wrong} (canvas drawn for ${w}x${h}, shown at ${c.clientWidth}x${c.clientHeight})`);
    }
    return [...bad, ...(site.problems?.() ?? [])];
  }

  const places = () => Object.fromEntries([...controls, ...Object.entries(site.places ?? {})].map(([n, s]) => { const b = box(s); return [n, b && middle(b)]; }));
  /** the names of everything a touch landed on */
  const under = (e) => { const path = e.composedPath(); return [...controls, ...Object.entries(site.places ?? {})].filter(([, s]) => path.includes($(s))).map(([n]) => n).concat((site.bare ? path.includes($(site.bare)) : isBare(path[0])) ? 'bare' : []); };
  /**
   * Two spots of bare page, each [x, y, points free around it]: `clear`, to tap and drag on, is the one furthest from
   * everything that lies over it; `tall` has the most room above and below, for the two fingers of a pinch.
   * Worked out on a coarse grid, looked at once: asking the page about every point takes seconds on a big screen.
   */
  let spots = null, spotsFor = '';
  function bareSpots() {
    const key = JSON.stringify([innerWidth, innerHeight, Math.round(scrollX), Math.round(scrollY), openPanels().length, ...controls.map(([, s]) => box(s))]);
    if (key === spotsFor) return spots;
    const G = 12, cols = Math.floor(innerWidth / G), rows = Math.floor((innerHeight - 20) / G);
    const grid = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => isBare(document.elementFromPoint((c + 0.5) * G, (r + 0.5) * G))));
    const free = (r, c) => !!grid[r]?.[c];
    let clear = null, tall = null;
    for (let r = 1; r < rows - 1; r++) for (let c = 2; c < cols - 2; c++) {
      let d = 0, v = 0;
      while (d < 13 && [[d, 0], [-d, 0], [0, d], [0, -d], [d * 0.7, d * 0.7], [-d * 0.7, -d * 0.7], [d * 0.7, -d * 0.7], [-d * 0.7, d * 0.7]].every(([a, b]) => free(r + Math.round(a), c + Math.round(b)))) d++;
      while (v < 14 && [-1, 0, 1].every((a) => free(r + v, c + a) && free(r - v, c + a))) v++;
      const at = [Math.round((c + 0.5) * G), Math.round((r + 0.5) * G)];
      if (!clear || (d - 1) * G > clear[2]) clear = [...at, Math.max(0, d - 1) * G];
      if (!tall || (v - 1) * G > tall[2]) tall = [...at, Math.max(0, v - 1) * G];
    }
    spotsFor = key;
    return (spots = { clear, tall });
  }
  const ruler = document.body.appendChild(document.createElement('i'));
  ruler.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  const safe = () => { const s = getComputedStyle(ruler); return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat); };
  window.__probe = { problems };

  /** bring something into view: a selector, or @ and the name of a control. Puts the keyboard away first */
  async function show(what) {
    const named = what[0] === '@' && what.slice(1), it = $(named ? (site.controls[named] ?? site.places?.[named]) : what);
    if (it && visualViewport.height * visualViewport.scale < innerHeight - 100) { document.activeElement?.blur(); await new Promise((ok) => setTimeout(ok, 900)); }
    const b = it?.getBoundingClientRect(), top = named && b && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    if (it && !it.contains(top || null)) it.scrollIntoView({ block: it.offsetHeight > innerHeight ? 'start' : 'center', behavior: 'instant' });
    say('shown', { found: !!it });
    poke();
  }

  let queue = Promise.resolve();
  const say = (kind, data = {}) => { const body = JSON.stringify({ run, kind, t: Math.round(performance.now()), ...data }); queue = queue.then(() => fetch('/__report', { method: 'POST', body, keepalive: true })).catch(() => {}); };
  new EventSource(`/__line?run=${run}`).onmessage = (e) => {
    if (e.data === 'close') { say('closing'); setTimeout(() => window.close(), 50); }
    if (e.data.startsWith('show ')) show(e.data.slice(5));
    if (e.data === 'reload') { if (params.has('hurry')) params.set('hurry', '2'); params.set('again', Date.now()); location.replace(`?${params}`); }
  };
  addEventListener('error', (e) => say('error', { message: e.message }));
  addEventListener('unhandledrejection', (e) => say('error', { message: String(e.reason) }));

  // after anything happens, say so once the page has come to rest: nothing playing and nothing drifting
  let still = 0, was = '', asked = 0, told = -1, before = null, during = new Set(), frames = 0, since = performance.now(), restedAt = 0;
  const fingers = new Set(); // a click only comes when the finger lifts, so nothing is at rest before that
  const poke = () => { asked++; still = 0; };
  addEventListener('pointerdown', (e) => { fingers.add(e.pointerId); say('down', { x: e.clientX, y: e.clientY, on: under(e) }); poke(); }, true);
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => fingers.delete(e.pointerId), true);
  for (const type of ['click', 'pointerup', 'resize', 'toggle']) addEventListener(type, poke, true);
  const watch = () => {
    requestAnimationFrame(watch);
    frames++;
    if (!site.ready()) return;
    if (site.busy()) {
      for (const p of problems()) during.add(p); // the words are often already the new ones while things move
      if (realLeft < 1) site.hurry();
      else if (site.busy() > 0.9) realLeft--; // busy() says how far along it is: watched at its own speed, all but the end
    }
    const s = site.state(), eye = site.sight?.() ?? [0, 0], drift = before ? Math.hypot(eye[0] - before[0], eye[1] - before[1]) : 1;
    before = eye;
    const moving = !!site.busy(), now = JSON.stringify([innerWidth, innerHeight, asked, moving, openPanels().length, places()]);
    if (now !== was || moving || fingers.size || drift > 0.004) { still = 0; restedAt = performance.now(); if (now !== was) told = -1; was = now; } else still++;
    if (still === 4 && told !== asked) {
      told = asked;
      const t = performance.now();
      const more = { problems: [...new Set([...problems(), ...during])], places: places(), ...bareSpots() };
      say('rest', { ...s, ...more, ago: Math.round(performance.now() - restedAt), w: innerWidth, h: innerHeight, screen: [screen.width, screen.height], safe: safe(), fps: Math.round((frames * 1000) / (t - since)) });
      during = new Set(); frames = 0; since = t;
    }
  };
  watch();
})();
