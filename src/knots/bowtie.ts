import { CP, cp, v3, polyLength, smooth } from '../tie/path';
import { LEFT, bodyFront } from '../scene/bodyShape';
import { CHECK, neckCore } from './finkmao';
import type { Program, Step } from './types';

export const KB = v3(0, -0.022, 0.092);

function bowWidth(total: number) {
  return (s: number) => {
    const d = Math.min(s, total - s);
    if (d < 0.03) return 0.05 + 0.012 * (d / 0.03);
    if (d < 0.065) return 0.062;
    if (d < 0.16) return 0.062 + (0.026 - 0.062) * smooth((d - 0.065) / 0.095);
    return 0.026;
  };
}

const clone = (cps: CP[]) => cps.map((c) => ({ p: c.p.clone(), g: c.g, side: c.side?.clone() }));

export function buildBowTie(lefty: boolean): Program {
  const L = LEFT;
  const y = KB.y;
  const sideName = (wearerLeft: boolean) => (wearerLeft !== lefty ? 'left' : 'right');
  const UP = v3(0, 1, 0);
  const X = v3(1, 0, 0);

  const { ring, rightCollar } = neckCore(0, KB, { bow: true });
  const a2 = cp(L * 0.017, y + 0.016, 0.088, 0.95);
  const a3 = cp(L * 0.03, 0.005, 0.077);
  const ay = y - 0.05;
  const aHang: CP[] = [cp(L * 0.006, ay, bodyFront(0, ay) + 0.01), cp(L * 0.004, y - 0.012, 0.094, 0.9), a2, a3];

  // Short end folded into the front loop (sits on the wearer's right)
  // (far enough out for the collar's points to stay behind it)
  const OUT = 0.009;
  const zA1 = 0.104 + OUT, zA2 = 0.097 + OUT;
  const aBow: CP[] = [
    cp(-L * 0.004, y, zA1, 1),
    cp(-L * 0.03, y, zA1, 1),
    cp(-L * 0.056, y, zA1 - 0.001, 1),
    cp(-L * 0.065, y, (zA1 + zA2) / 2, 1, UP),
    cp(-L * 0.056, y, zA2, 1),
    cp(-L * 0.03, y, zA2, 1),
    cp(-L * 0.004, y + 0.003, zA2 - 0.001, 0.5),
    cp(L * 0.008, y + 0.02, 0.09, 0.75),
    a2,
    a3,
  ];

  const crossFront: CP[] = [
    cp(-L * 0.014, y + 0.012, 0.094),
    cp(0, y - 0.004, 0.103, 0.8),
    cp(L * 0.024, y - 0.03, 0.104),
  ];
  const crossBack: CP[] = [
    cp(-L * 0.014, y + 0.012, 0.088),
    cp(0, y - 0.004, 0.085, 0.8),
    cp(L * 0.022, y - 0.03, 0.088),
  ];
  const upThrough = (zFall: number): CP[] => [
    cp(L * 0.014, y - 0.048, 0.09, 0.8),
    cp(0, y - 0.03, 0.08, 0.7),
    cp(0, y + 0.004, 0.078, 0.6),
    cp(0, y + 0.03, 0.082, 0.6),
    cp(0, y + 0.043, 0.093, 0.6, X),
    cp(0, y + 0.026, zFall, 0.7),
  ];
  const overShoulder: CP[] = [
    cp(-L * 0.03, y + 0.05, 0.12, 0.8),
    cp(-L * 0.08, 0.035, 0.125),
    cp(-L * 0.14, 0.02, 0.105),
  ];
  const drop: CP[] = [cp(0, y + 0.004, 0.111 + OUT, 0.9), cp(0, y - 0.022, 0.111 + OUT, 0.9)];
  const pushThrough: CP[] = [
    cp(0, y - 0.034, 0.106 + OUT, 0.8, X),
    cp(L * 0.004, y - 0.016, 0.1045 + OUT, 0.7),
    cp(L * 0.022, y, 0.104 + OUT, 1),
    cp(L * 0.056, y, 0.103 + OUT, 1),
    cp(L * 0.065, y, 0.0995 + OUT, 1, UP),
    cp(L * 0.056, y, 0.096 + OUT, 1),
    cp(L * 0.03, y, 0.096 + OUT, 1),
    cp(L * 0.006, y, 0.096 + OUT, 1),
  ];

  const s0 = [...aHang, ...ring, rightCollar];
  const s1 = [...s0, ...crossFront];
  const s2 = [...s1, ...upThrough(0.112)];
  const base3 = [...aBow, ...ring, rightCollar, ...crossBack, ...upThrough(0.112 + OUT)];
  const s3a = [...s0, ...crossFront, ...upThrough(0.112), ...overShoulder];
  const s3 = [...base3, ...overShoulder];
  const s4 = [...base3, ...drop];
  const s5a = [...s4, ...pushThrough.slice(0, 3)];
  const s5 = [...s4, ...pushThrough];
  // balanced: opposite loops are pulled apart, and what hung under the middle bunches up into a small band
  const s6 = clone(s5);
  const wraps = aBow.length + ring.length + 1; // from here on the fabric goes round the middle
  s6.forEach((c, i) => {
    const x = Math.abs(c.p.x);
    if (i > 6 && i < wraps) return; // round the neck
    if (x < 0.028 && i >= 6) {
      c.p.y = y + 0.015 * Math.tanh((c.p.y - y) / 0.02);
      c.g = Math.min(c.g ?? 1, 0.55);
    } else if (x < 0.035) c.g = Math.min(c.g ?? 1, 0.8); // the wings are pinched next to it
    else c.p.x *= 1.06;
  });

  const hA = polyLength(aBow) - polyLength(aHang);
  const total = polyLength(s5) + 0.004;

    // hand targets (tie space): the fold of the front loop, and the gap behind it
  const foldPt = v3(-L * 0.062, y, 0.104);
  const gapPt = v3(L * 0.012, y + 0.004, 0.1);
  const pinchFront = v3(-L * 0.03, y, 0.108);
  const st = (cps: CP[], headLen: number, right: Step['state']['right'], left: Step['state']['left']) => ({
    cps: clone(cps), headLen, tailKind: 'free' as const, right, left,
  });

  const steps: Step[] = [
    {
      title: 'Drape it',
      text: `Hang the bow tie with the end on your <b>${sideName(false)}</b> about <b>4 cm longer</b>.`,
      move: 'reshape',
      state: st(s0, hA, null, null),
      tip: 'If your bow tie is adjustable, set it to your collar size first.',
    },
    {
      title: 'Cross over',
      text: `Cross the long end <b>over</b> the short end, at your throat.`,
      tip: 'Pinch the crossing with your other hand.',
      move: 'lay',
      state: st(s1, hA, 'grip', 'knot'),
    },
    {
      title: 'Up through the neck loop',
      text: 'Take the long end <b>up behind</b> and <b>out through the neck loop</b>. Pull it snug.',
      tip: `${CHECK} this base knot sits close against your collar.`,
      move: 'lay',
      state: st(s2, hA, 'grip', 'knot'),
    },
    {
      title: 'Long end out of the way',
      text: `Flip the long end <b>over your ${sideName(false)} shoulder</b>.`,
      tip: `${CHECK} only the short end hangs down now.`,
      move: 'reshape',
      state: st(s3a, hA, 'grip', 'knot'),
    },
    {
      title: 'Fold the front loop',
      text: `<b>Fold the short end</b> at its widest point. Hold it <b>across your collar</b>, fold out to your <b>${sideName(false)}</b>.`,
      move: 'reshape',
      state: st(s3, 0, foldPt, 'knot'),
      tip: 'This is the front loop. Keep hold of it from here on.',
    },
    {
      title: 'Drop it over',
      text: 'Let the long end drop <b>over the middle</b> of the front loop.',
      tip: `${CHECK} it hangs straight down the front.`,
      move: 'reshape',
      state: st(s4, 0, 'grip', pinchFront),
    },
    {
      title: 'Fold the long end',
      text: 'Pinch the long end at its widest point and <b>fold it back up</b>, fold toward your chin.',
      move: 'lay',
      state: st(s5a, 0, 'grip', pinchFront),
      tip: 'Fold it the same way up as the front loop, or the bow twists.',
    },
    {
      title: 'Push it through',
      text: `Open the <b>gap behind the front loop</b>. <b>Push the fold through</b>, out to your <b>${sideName(true)}</b>.`,
      move: 'lay',
      // the thread stops where the fold comes out; the end doubling back inside it is not a direction to go in
      guide: [s4.length, s4.length + 3],
      state: st(s5, 0, 'grip', gapPt),
      tip: 'Fiddly, so take your time. Feed the fold in with a finger. Do not pull the tip.',
    },
    {
      title: 'Balance it',
      text: 'Tug <b>opposite loops</b> to tighten. Pull the folds to <b>even out the wings</b>.',
      tip: 'Slightly uneven looks better. It shows you tied it.',
      move: 'reshape',
      bunches: true,
      state: st(s6, 0, null, null),
    },
  ];
  const splitS = hA + polyLength([...aHang, ...ring.slice(0, 9)]);
  return { total, width: bowWidth(total), headKind: 'free', knotCenter: KB.clone(), splitS, reversible: true, steps };
}
