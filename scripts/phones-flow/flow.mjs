// What `npm run phones` does on this site. The engine is in ../phones and knows nothing about ties.
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const MOVES = 7; // the Four-in-Hand, which the site opens with
const far = (a, b) => Math.hypot(a.gaze.x - b.gaze.x, a.gaze.y - b.gaze.y);
const recentre = (name) => ({ name, tap: 're-centre', expect: (s, _, memo) => { memo.home ??= s.gaze; return far(s, { gaze: memo.home }) > 0.06 && 'the picture did not come back'; } });
const pinch = (scale, name, shot) => ({ name, shot, pinch: scale, expect: (s, b) => { const r = s.gaze.spread / b.gaze.spread; return (scale > 1 ? r < 1.04 : r > 0.96) && `pinching by ${scale} changed the size by ${r.toFixed(2)}`; } });

export default {
  pageScript: new URL('./page.js', import.meta.url),
  build(out) { execFileSync('npx', ['vite', 'build', '--logLevel', 'error', '--outDir', out], { stdio: 'inherit' }); return out; },
  browser: () => chromium.launch({ args: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : [] }),

  /** in Safari on the simulators, with real touches */
  sections: [
    {
      name: 'walk the moves',
      acts: [
        ...Array.from({ length: MOVES }, (_, i) => ({ name: `move ${i + 1}`, shot: `move${i + 1}`, tap: i ? 'next' : 'first step dot', settle: 600, realTime: 5000, expect: (s) => s.step !== i && `it led to move ${s.step + 1}` })),
        { name: 'move 3 from the button band', tap: 'third step dot', settle: 600, realTime: 5000, expect: (s) => s.step !== 2 && `it led to move ${s.step + 1}` },
        { name: 'drag', shot: 'drag', drag: [1, 0.7], expect: (s, b) => far(s, b) < 0.05 && 'the picture did not move' },
      ],
    },
    {
      name: 'pinch and panels',
      acts: [
        recentre('re-centre after the drag'),
        pinch(1.6, 'pinch open', 'pinch-open'), recentre('re-centre after pinching open'),
        pinch(0.6, 'pinch closed', 'pinch-closed'), recentre('re-centre after pinching closed'),
        { name: 'mirror swap', shot: 'mirror', tap: 'the mirror', settle: 600, expect: (s) => s.view !== 'mirror' && `the view is ${s.view}` },
        { name: 'swap back', tap: 'the mirror', settle: 600, expect: (s) => s.view !== 'pov' && `the view is ${s.view}` },
        { name: 'settings', shot: 'settings', tap: 'settings', settle: 400, expect: (s) => !s.settings && 'settings did not open' },
        { name: 'knot list', shot: 'knots', tap: 'the knot tag', expect: (s) => (!s.knots && 'the knot list did not open') || (s.settings && 'settings stayed open') },
        { name: 'knot list closed', tap: 'the knot tag', expect: (s) => s.knots && 'the knot list stayed open' },
      ],
    },
  ],

  /** in the headless browser, at the same page sizes */
  looks: [
    ...Array.from({ length: MOVES }, (_, i) => ({ name: `move ${i + 1}`, shot: `move${i + 1}`, go: (page) => page.evaluate((i) => { tie.goTo(i, false); tie.tick(0.05, 24); }, i) })),
    { name: 'mirror swap', shot: 'mirror', go: (page) => page.evaluate(() => document.querySelector('#pip').click()) },
    { name: 'settings', shot: 'settings', go: (page) => page.evaluate(() => { document.querySelector('#pip').click(); document.querySelector('#settings').open = true; }) },
    { name: 'knot list', shot: 'knots', go: (page) => page.evaluate(() => { document.querySelector('#settings').open = false; document.querySelector('#knot-btn').click(); }) },
  ],
};
