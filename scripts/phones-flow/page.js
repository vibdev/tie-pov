// Runs inside the site's page, in tests only: tells ../phones/probe.js what is on it. It uses window.tie, the
// debugging handle the app already had.
window.__page = {
  ready: () => document.body.classList.contains('ready') && !!window.tie,
  /** how far along the demonstration is, just above 0 to 1; 0 when none is playing */
  busy: () => (tie.anim ? Math.max(0.01, Math.min(1, tie.anim.t)) : 0),
  /** play the demonstration on without waiting for it, in the steps a slow phone would take */
  hurry() {
    const until = performance.now() + 60;
    while (tie.anim && performance.now() < until) tie.tick(0.05);
    if (!tie.anim) tie.tick(0.05, 20); // the camera eases on for a moment after the tie has stopped
  },
  state() {
    // where two points of the tie are in the picture: they move with a drag and spread with a pinch
    const at = tie.cam(), p = tie.sim.pos, a = at(p[0]), b = at(p[Math.floor(p.length / 3)]);
    return { step: tie.step, view: document.body.className.match(/view-(\w+)/)?.[1], settings: document.querySelector('#settings').open, knots: !document.querySelector('#knots').hidden, gaze: { x: +a.x.toFixed(3), y: +a.y.toFixed(3), spread: +Math.hypot(a.x - b.x, a.y - b.y).toFixed(3) } };
  },
  sight: () => { const a = tie.cam()(tie.sim.pos[0]); return [a.x, a.y]; },

  /** must be there, on the screen and not covered */
  controls: {
    'zoom in': '#btn-zin', 're-centre': '#btn-center', 'zoom out': '#btn-zout', settings: '#settings > summary', 'the knot tag': '#knot-btn', 'the mirror': '#pip',
    back: '#btn-prev', again: '#btn-replay', next: '#btn-next', play: '#btn-play', 'first step dot': '#timeline button:first-child', 'last step dot': '#timeline button:last-child',
  },
  /** only named so that they can be tapped */
  places: { 'third step dot': '#timeline button:nth-child(3)' },
  bare: '#c',
  inside: { 'the card': '#stepcard' },
  words: [{ within: '.words', parts: { 'the instructions are': { selector: '#step-text' }, 'the Check line is': { selector: '#step-tip', optional: true } } }],
  apart: [
    ['the tape measure', '#cam-tools', 'the card', '#stepcard'], ['the settings button', '#settings > summary', 'the card', '#stepcard'], ['the knot tag', '#knot-btn', 'the card', '#stepcard'],
    ['the knot tag', '#knot-btn', 'the tape measure', '#cam-tools'], ['the knot tag', '#knot-btn', 'the settings button', '#settings > summary'],
    ['the mirror', '#pip', 'the card', '#stepcard'], ['the mirror', '#pip', 'the knot tag', '#knot-btn'], ['the mirror', '#pip', 'the tape measure', '#cam-tools'],
  ],
  panels: [
    { name: 'the settings panel', selector: '#settings-panel', open: () => document.querySelector('#settings').open },
    { name: 'the knot list', selector: '#knots', open: () => !document.querySelector('#knots').hidden },
  ],
  // the mirror's picture is drawn into the main canvas, underneath its frame
  canvases: [{ selector: '#c', maxDpr: 2, wrong: 'the mirror picture is out of its frame' }],
};
