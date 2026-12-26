// Walks a site in Safari on iPhone simulators. Everything done to a phone goes through the agent-device command
// that T3 Code's device_open returns. The page itself says what it looks like and where each tap landed
// (probe.js), so nothing here sleeps for luck, guesses a position or trusts a tap that went astray.
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const FLAT = [[null, 'portrait'], [null, 'landscape-left']];
// In this order on purpose: opening a Duo straight from closed and upright turns the page and unfolds it in one go,
// which is the change that most easily leaves a page drawn for the wrong size.
const FOLDING = [['closed', 'landscape-left'], ['closed', 'portrait'], ['open', 'landscape-left'], ['open', 'portrait'], ['half-open', 'portrait'], ['half-open', 'landscape-left']];

/** the phone a device_open command is bound to: { id, name, command, poses } */
export function phoneOf(command) {
  const udid = readFileSync(join(dirname(command), 'agent-device-launcher.mjs'), 'utf8').match(/"--udid","([^"]+)"/)?.[1];
  const list = JSON.parse(execFileSync('xcrun', ['simctl', 'list', 'devices', '-j'], { encoding: 'utf8' })); // only reads the names
  const name = Object.values(list.devices).flat().find((d) => d.udid === udid)?.name;
  if (!name) throw new Error(`${command} is not bound to a simulator on this Mac`);
  const folds = /Duo|Fold/i.test(name);
  return { id: name.replace(/^iPhone /, '').replace(/\W+/g, '-').toLowerCase(), name, command, folds, poses: folds ? FOLDING : FLAT };
}

const agent = (command, args, ms = 85000) => new Promise((done) => {
  execFile(command, args, { timeout: ms, maxBuffer: 1 << 25 }, (error, out, err) => done({ ok: !error, text: `${out}${err}`.trim() }));
});
/**
 * The test runner in a phone sometimes hangs, mostly on a turn, and then refuses everything until its session is
 * closed: waiting does not help. Our tab stays open in Safari meanwhile.
 */
const STUCK = /watchdog|main thread execution timed out|did not accept connection|still finishing a previous command/i;
async function revive(phone, note) {
  note(`${phone.name}: the test runner was stuck, so its session was started again`);
  await agent(phone.command, ['close'], 30000);
  return agent(phone.command, ['open', 'com.apple.mobilesafari', '--no-snapshot'], 120000);
}
/** a turn (1 to 7 s) or a fold (3 to 10 s): safe to ask for again */
async function insist(phone, args, note) {
  for (let go = 1; ; go++) {
    const o = await agent(phone.command, args, 45000); // a stuck runner gives up after 30 s by itself
    if (o.ok || go === 3) return o;
    await revive(phone, note);
  }
}
const wait = (ms) => ({ command: 'wait', input: { kind: 'duration', durationMs: ms } });
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const SETTLE = 300; // ms given to the page after a touch; one that needs longer is caught and done again with more

/**
 * Walk one phone through all its poses. `sections` is the flow's list of { name, acts, at, stepwise }.
 * Calls `result(pose, name, problems)` for every line of the report and `note(text)` for what is only worth knowing.
 */
export async function walk(phone, { server, path = '/', sections, out, result, note, hurry = true }) {
  const run = `${phone.id}-${Date.now().toString(36)}`;
  const shots = [], spent = {}, cost = {};
  const timed = async (what, job) => { const t = Date.now(); try { return await job(); } finally { spent[what] = (spent[what] ?? 0) + Date.now() - t; } };
  const rest = (since, test = () => true, ms = 12000) => server.wait(run, (e) => e.kind === 'rest' && test(e), { since, ms });
  mkdirSync(out, { recursive: true });

  const opened = await timed('open', async () => {
    const o = await agent(phone.command, ['open', 'com.apple.mobilesafari', `${server.base}${path}?run=${run}${hurry ? '&hurry=1' : ''}`, '--no-snapshot'], 180000);
    return o.ok ? (await rest(0, undefined, 40000)) ?? 'the page never came to rest' : o.text;
  });
  if (!opened.kind) { result('opening', 'the site opens in Safari', [String(opened).slice(0, 400)]); return { shots, spent }; }

  let slow = 0; // extra settling time; the first act of a run also plays at its real speed
  let fresh = true, fold = null;
  for (const [pose, turn] of phone.poses) {
    const where = [pose, turn.replace(/-.*/, '')].filter(Boolean).join(' '), slug = where.replace(/ /g, '-');
    // turn and fold the live page, as a person would, rather than loading it afresh
    let now = await timed('turn and fold', async () => {
      const since = server.events.length;
      if (pose && fold !== pose) { const f = await insist(phone, ['fold', pose], note); if (!f.ok) return f.text; fold = pose; }
      // every turn is a chance for the test runner to hang, so none that is not needed
      const seen = server.events.findLast((e) => e.run === run && e.kind === 'rest');
      const already = !pose && seen.w > seen.h === (turn !== 'portrait');
      const o = already ? { ok: true } : await insist(phone, ['orientation', turn], note);
      if (!o.ok) return o.text;
      const right = (e) => e.w > e.h === (turn !== 'portrait') && (!pose || Math.max(e.w, e.h) > 700 === (pose !== 'closed'));
      await pause(600); // Safari goes on moving its bars after a turn; the last word counts
      const last = server.events.findLast((e) => e.run === run && e.kind === 'rest');
      return last && right(last) ? last : (await rest(since, right)) ?? 'the page never took the new shape';
    });
    if (!now.kind) { result(where, 'turning the phone', [String(now).slice(0, 300)]); continue; }
    result(where, 'after the turn', now.problems);

    // Tap a bare spot once: the page says where it landed, which gives the page's place on the screen. It has to
    // be done again whenever the page changes size, because Safari folds its bars away (a drag does it on a Duo).
    let dx = 0, dy = 0, spot, reach, size;
    const reload = async () => {
      const since = server.events.length;
      server.tell(run, 'reload');
      now = (await rest(since, undefined, 20000)) ?? now;
    };
    const align = () => timed('line up taps', async () => {
      // a closed Duo on its side has Safari's buttons in a column on the left; elsewhere they are above or below
      const column = (now.w > now.h ? Math.max(...now.screen) : Math.min(...now.screen)) - now.w;
      for (const [gx, gy] of [...(size ? [[dx, dy]] : []), ...(column > 20 ? [[column, 0]] : []), [0, 60], [0, 100], [0, 140], [0, 30]]) {
        const since = server.events.length, x = now.clear[0] + gx, y = now.clear[1] + gy;
        await agent(phone.command, ['press', String(x), String(y)]);
        const down = await server.wait(run, (e) => e.kind === 'down', { since, ms: 1500 });
        if (!down) continue;
        dx = x - Math.round(down.x); dy = y - Math.round(down.y);
        now = (await rest(down.n, undefined, 4000)) ?? now;
        if (!down.on.includes('bare')) await reload(); // it pressed something: now we know the place, but not on this page
        size = `${now.w}x${now.h}`;
        spot = { x: now.clear[0] + dx, y: now.clear[1] + dy }; reach = Math.min(60, now.clear[2]);
        return true;
      }
      return false;
    });
    /** begin again from a freshly loaded page, after a tap went astray */
    const reset = async () => { await reload(); return align(); };
    if (!(await align()) && !(await reset())) { result(where, 'the page answers a tap', ['no tap reached the page']); continue; }

    const step = (a) => {
      if (a.drag) return { command: 'gesture', input: { kind: 'pan', origin: spot, delta: { x: Math.round(reach * a.drag[0]), y: Math.round(reach * a.drag[1]) }, durationMs: 300 } };
      if (a.pinch) return { command: 'gesture', input: { kind: 'pinch', scale: a.pinch, origin: { x: now.tall[0] + dx, y: now.tall[1] + dy } } };
      const [x, y] = now.places[a.tap] ?? [0, 0];
      return { command: 'press', input: { x: x + dx, y: y + dy } };
    };
    const picture = (a) => join(out, `${phone.id}-${slug}-${a.shot}.png`);

    /**
     * Do these acts in one request, then read back from the page's own reports how each one went: { trouble } when
     * they cannot be judged, otherwise a line for each. `at` is what to scroll to first: a selector, or @ and a control's name.
     */
    async function attempt(acts, memo, at, alone) {
      if (at) { // positions are read once, so everything these acts tap must be in view together
        const since = server.events.length;
        server.tell(run, `show ${at}`);
        const shown = await server.wait(run, (e) => e.kind === 'shown', { since, ms: 5000 });
        if (!shown?.found) return { trouble: `there is no ${at} on the page`, lines: [], taken: [] };
        now = (await rest(shown.n)) ?? now;
      }
      const latest = server.events.findLast((e) => e.run === run && e.kind === 'rest');
      if (size !== `${latest.w}x${latest.h}`) { now = latest; await align(); } // Safari moved its bars since
      const since = server.events.length, steps = [];
      // Two ways to take a picture. simctl's is the quicker one for a phone on its own, but takes 3 to 5 s when several
      // phones use it at once; so only the foldable does, being the slowest phone, and the rest use their test runner's.
      const shoot = (a) => ({ command: 'screenshot', input: { path: picture(a), stabilize: false, ...(phone.folds ? {} : { captureBackend: 'runner' }) } });
      for (const a of acts) {
        steps.push(step(a), wait((a.settle ?? SETTLE) + slow + (fresh && hurry && a === acts[0] ? 2400 : 0) + (hurry ? 0 : a.realTime ?? 0)));
        if (a.shot) steps.push(shoot(a));
      }
      fresh = false;
      const send = async (list) => {
        const b = await agent(phone.command, ['batch', '--json', '--steps', JSON.stringify(list)]);
        let reply = {};
        try { reply = JSON.parse(b.text.slice(b.text.indexOf('{'))); } catch { /* told by b.ok */ }
        for (const r of reply.data?.results ?? []) (cost[r.command] ??= []).push(r.durationMs);
        return b.ok ? '' : `agent-device: ${reply.error?.message ?? b.text.slice(0, 300)}`;
      };
      const refused = await send(steps);
      // agent-device can answer before the page's last reports are in: wait for every finger, then for the rest after it
      const fingers = acts.reduce((n, a) => n + (a.pinch ? 2 : 1), 0), downs = new Set();
      const countDown = (e) => downs.add(e.n).size === fingers;
      const lastDown = !refused && (await server.wait(run, (e) => e.kind === 'down' && countDown(e), { since, ms: 3000 }));
      if (lastDown) await rest(lastDown.n, undefined, 3000);
      const judge = () => {
        const seen = server.events.slice(since).filter((e) => e.run === run), lines = [], taken = [];
        let trouble = refused, before = now, next = 0, astray = false, early = false;
        for (const a of acts) {
          if (trouble) break;
          const d = seen.findIndex((e, i) => i >= next && e.kind === 'down');
          if (d < 0) { trouble = `${a.name}: the tap never reached the page`; break; }
          if (!seen[d].on.includes(a.tap ?? 'bare')) { trouble = `${a.name}: the tap landed on ${seen[d].on[0] ?? 'something else'} at ${Math.round(seen[d].x)},${Math.round(seen[d].y)}`; break; }
          let end = d + 1; // up to the next touch; a pinch is two touches, with nothing at rest between them
          while (end < seen.length && (seen[end].kind !== 'down' || (a.pinch && !seen.slice(d, end).some((e) => e.kind === 'rest')))) end++;
          const after = seen.slice(d, end).findLast((e) => e.kind === 'rest');
          if (!after) { trouble = `${a.name}: the page was still moving when it was looked at`; break; }
          if (a.shot) {
            if (!(statSync(picture(a), { throwIfNoEntry: false })?.mtimeMs >= after.at)) { trouble = `${a.name}: the picture was taken before the page came to rest`; early = true; break; }
            taken.push({ file: picture(a), label: `${where}: ${a.name}`, where: slug });
          }
          const wrong = a.expect?.(after, before, memo);
          astray ||= !!wrong;
          lines.push([a.name, [...(wrong ? [wrong] : []), ...after.problems]]);
          before = after; next = end;
        }
        return { trouble, lines, taken, before, astray, early };
      };
      let verdict = judge();
      // an act on its own can simply have its picture taken again, once the page (or the keyboard) has stopped moving
      for (let go = 0; alone && verdict.early && go < 4; go++) { await pause(400); if (await send([shoot(acts[0])])) break; await pause(200); verdict = judge(); }
      return verdict;
    }

    /** one section of the flow: all in one go, or act by act when it moves the things it taps; done again when it could not be judged */
    async function act({ name: section, acts: all, at, stepwise }) {
      for (let go = 1; ; go++) {
        // the fingers of a pinch are a fifth of the screen's short side above and below the spot, whatever the scale
        const need = Math.min(...now.screen) / 5 + 6, room = now.tall[2] >= need;
        const acts = room ? all : all.filter((a) => !a.pinch), memo = {}, lines = [], taken = [];
        const alone = stepwise || go > 1;
        let trouble = '', astray = false;
        for (const [i, part] of (alone ? acts.map((a) => [a]) : [acts]).entries()) {
          const v = await attempt(part, memo, alone && part[0].tap ? `@${part[0].tap}` : i ? null : at, alone);
          lines.push(...v.lines); taken.push(...v.taken); trouble = v.trouble; astray ||= v.astray; now = v.before ?? now;
          if (trouble) break;
        }
        if (trouble && go < 3) { note(`${phone.name}, ${where}: ${section} done again, act by act (${trouble})`); slow = Math.min(1200, slow + 400); if (STUCK.test(trouble)) await revive(phone, note); await reset(); continue; }
        for (const [name, problems] of lines) result(where, name, problems);
        if (!room) for (const a of all) if (a.pinch) result(where, a.name, [`not tried: no bare spot is tall enough for two fingers (${now.tall[2]} points free, ${Math.ceil(need)} needed)`]);
        shots.push(...taken);
        if (trouble) result(where, section, [`could not be finished: ${trouble}`]);
        if (trouble || astray) await reset(); // so that one thing gone wrong does not spoil what comes after
        slow = 0;
        return;
      }
    }
    for (const s of sections) await timed(s.name, () => act(s));
    note(`${phone.name} ${where}: page ${now.w}x${now.h}, safe area ${now.safe.join(' ')}, ${now.fps} frames a second`);
  }
  for (const e of server.events) if (e.run === run && e.kind === 'error') result('whole run', 'no page errors', [e.message]);
  // close our own tab, so that tabs do not pile up (a second tab makes Safari's bars taller), and let the phone rest
  await timed('put away', async () => { server.tell(run, 'close'); await server.wait(run, (e) => e.kind === 'closing', { ms: 1500 }); await pause(300); await insist(phone, ['orientation', 'portrait'], note); await agent(phone.command, ['home']); }); // upright: a run that starts sideways is likelier to hang
  note(`${phone.name}: ${Object.entries(cost).map(([c, l]) => `${l.length} ${c} of ${Math.round(l.reduce((a, b) => a + b) / l.length)}ms`).join(', ')}`);
  return { shots, spent };
}

/** close every Safari tab on the phone, so that Safari shows its bars as it does with one tab; returns how many */
export async function clearTabs(phone) {
  const spot = async (label) => {
    const s = await agent(phone.command, ['snapshot', '-i', '--json']);
    let found = null; // the lowest button of that name: Safari's tip above the tabs has a Close of its own
    const look = (o) => {
      if (!o || typeof o !== 'object') return;
      if (o.label === label && o.rect && /button/i.test(o.type ?? o.role ?? '') && !(found?.y > o.rect.y)) found = o.rect;
      Object.values(o).forEach(look);
    };
    try { look(JSON.parse(s.text.slice(s.text.indexOf('{')))); } catch { /* no tree this time */ }
    return found && [found.x + found.width / 2, found.y + found.height / 2].map((v) => String(Math.round(v)));
  };
  await agent(phone.command, ['open', 'com.apple.mobilesafari', '--no-snapshot'], 180000);
  // a turn there and back brings out Safari's bars if they were folded away
  for (const turn of ['landscape-left', 'portrait']) await agent(phone.command, ['orientation', turn]);
  await pause(800);
  let closed = 0;
  if (!(await spot('Close'))) { const tabs = await spot('Tabs'); if (tabs) await agent(phone.command, ['press', ...tabs]); await pause(1200); }
  for (let misses = 0; closed < 40 && misses < 2; ) {
    const at = await spot('Close');
    if (at) { await agent(phone.command, ['press', ...at]); closed++; misses = 0; } else misses++;
    await pause(900);
  }
  await agent(phone.command, ['home']);
  return closed;
}
