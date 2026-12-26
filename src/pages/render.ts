import { KNOTS } from '../knots/catalog';
import { COPY, LEFTY, type PageCopy } from './content';

const SITE = 'https://necktie.fit';
const plain = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');
const attr = (s: string) => plain(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const knot = (id: string) => KNOTS.find((k) => k.id === id)!;
const a = (name: string) => `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`;
const LEVEL = ['', 'Beginner', 'Easy', 'Intermediate', 'Tricky', 'Advanced'];

const CSS = `
@font-face{font-family:Jost;src:url(/fonts/jost.woff2) format('woff2');font-weight:100 900;font-display:swap}
@font-face{font-family:'Bodoni Moda';src:url(/fonts/bodoni-moda-italic.woff2) format('woff2');font-weight:400 900;font-style:italic;font-display:swap}
*{box-sizing:border-box}
body{margin:0;background:#f4e9d2;color:#33261a;font:400 19px/1.5 Jost,Futura,'Century Gothic',sans-serif;-webkit-text-size-adjust:100%}
main,header,footer{max-width:940px;margin:0 auto;padding:0 20px}
header{padding-top:18px;padding-bottom:18px;display:flex;gap:8px 24px;flex-wrap:wrap;align-items:baseline;justify-content:space-between;border-bottom:2px dashed #c4ab7d}
h1,h2,.brand{font-family:'Bodoni Moda',Didot,Georgia,serif;font-style:italic;font-weight:600;line-height:1.1;text-wrap:balance}
.brand{font-size:26px;text-decoration:none}
h1{font-size:clamp(36px,7vw,60px);margin:0 0 16px}
h2{font-size:32px;margin:56px 0 16px}
h3{font-size:21px;line-height:1.25;margin:0 0 4px;font-weight:600}
p{margin:0 0 14px;max-width:62ch}
a{color:#9a2413;text-underline-offset:3px}
a:focus-visible{outline:3px solid #33261a;outline-offset:3px}
img{display:block;width:100%;height:auto;border-radius:3px;background:#e3d2ab}
.top{display:grid;grid-template-columns:1fr 340px;gap:40px;align-items:center;padding-top:40px}
.go{display:inline-block;background:#b02c1a;color:#fff;text-decoration:none;font-weight:600;padding:14px 22px;border-radius:3px;outline:2px dashed #ffc22e;outline-offset:-6px}
.go:hover{background:#962313}
.facts{color:#6b5238}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:36px 28px}
.steps img{margin-bottom:12px}
.steps p{margin:0 0 6px}
.tip{color:#6b5238;font-size:17px}
dt{font-weight:600}dd{margin:0 0 16px;max-width:62ch}
.cards{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:28px 24px}
.cards a{font-weight:600}.cards img{margin-bottom:8px}.cards p{font-size:17px;margin:0}
footer{margin-top:64px;padding-top:20px;padding-bottom:40px;border-top:2px dashed #c4ab7d}
@media(max-width:720px){.top{grid-template-columns:1fr;gap:24px;padding-top:28px}.top .pic{max-width:340px}}
`;

/** where a knot's page is. The left-handed Four-in-Hand is the front page for left-handers. */
const pathOf = (id: string, lefty: boolean) => (!lefty ? id : id === LEFTY.id ? 'left-handed' : `left-handed/${id}`);
const sides = (s: string, lefty: boolean) => s.replace(/\{(left|right)\}/g, (_, w) => ((w === 'left') !== lefty ? 'left' : 'right'));

function page(o: { path: string; title: string; description: string; crumb: string; body: string }) {
  const lefty = o.path.startsWith('left-handed');
  const home = lefty ? '/#lefty=1' : '/';
  const all = lefty ? '<a href="/left-handed/#knots">All left-handed knots</a>' : '<a href="/knots/">All knots</a>';
  const url = `${SITE}/${o.path}/`;
  const crumbs = [['How to tie a tie', `${SITE}/`], ...(o.path === 'knots' ? [] : [['Knots', `${SITE}/knots/`]]), ...(o.path.startsWith('left-handed/') ? [['Left-handed', `${SITE}/left-handed/`]] : []), [o.crumb, url]];
  const ld = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${o.title}</title>
<meta name="description" content="${attr(o.description)}" />
<link rel="canonical" href="${url}" />
<meta name="theme-color" content="#f4e9d2" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="necktie.fit" />
<meta property="og:url" content="${url}" />
<meta property="og:title" content="${attr(o.title)}" />
<meta property="og:description" content="${attr(o.description)}" />
<meta property="og:image" content="${SITE}/og.jpg?v=2" />
<meta name="twitter:card" content="summary_large_image" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="preload" href="/fonts/bodoni-moda-italic.woff2" as="font" type="font/woff2" crossorigin />
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>${CSS}</style>
</head>
<body>
<header><a class="brand" href="${home}">Tie POV</a><nav>${all}</nav></header>
<main>
${o.body}
</main>
<footer><p>Free, with no sign-up. <a href="${home}">Open the 3D guide</a>, ${lefty ? 'see <a href="/left-handed/#knots">every knot left-handed</a>, or go to <a href="/knots/">the right-handed guides</a>' : 'see <a href="/knots/">all ten knots</a>, or <a href="/left-handed/">tie a tie left-handed</a>'}.</p></footer>
</body>
</html>
`;
}

const card = (id: string, lefty = false) => `<li><a href="/${pathOf(id, lefty)}/"><img src="/knots/${pathOf(id, lefty)}/done.webp" width="640" height="640" alt="" loading="lazy" />${knot(id).name}</a><p>${LEVEL[knot(id).difficulty]}, ${knot(id).size === 'Bow' ? 'bow' : knot(id).size.toLowerCase()}</p></li>`;

function guide(c: PageCopy, lefty: boolean) {
  const k = knot(c.id);
  const path = pathOf(c.id, lefty);
  const first = c === LEFTY; // about tying left-handed at all, not only about its knot
  const steps = k.build(lefty).steps;
  const heading = first ? 'How to tie a tie left-handed' : lefty ? `How to tie ${k.kind === 'bow' ? 'a bow tie' : a(`${k.name} knot`)} left-handed` : `How to tie ${a(c.called)}`;
  const app = `/#knot=${c.id}${lefty ? '&amp;lefty=1' : ''}`;
  const facts = [`${steps.length} moves`, LEVEL[k.difficulty], k.kind === 'bow' ? '' : `${k.size} knot`, k.kind === 'bow' ? '' : k.symmetric ? 'Even shape' : 'Slightly crooked shape'].filter(Boolean).join(' · ');
  return {
    path,
    html: page({
      path,
      crumb: first ? 'Left-handed' : k.name,
      title: `${first ? 'How to Tie a Tie Left-Handed' : `How to Tie ${a(k.kind === 'bow' ? 'Bow Tie' : `${k.name} Knot`)}${lefty ? ' Left-Handed' : ''}`}: Pictures From Your Own View`,
      description: `${heading} in ${steps.length} moves. Every picture is what you see looking down at your own ${k.kind === 'bow' ? 'collar' : 'tie'}, ${lefty ? 'with every side already swapped for left-handers' : 'so left and right are never swapped'}. With a free 3D guide.`,
      body: `<div class="top"><div>
<h1>${heading}</h1>
<p>${c.intro}</p>${lefty && !first ? `\n<p>These steps are for left-handers: the ${k.kind === 'bow' ? 'longer' : 'wide'} end starts on your left, and your left hand does the work.</p>` : ''}
<p class="facts">${facts}</p>
<p><a class="go" href="${app}">Tie it with the 3D guide</a></p>
<p>${lefty ? `Right-handed? <a href="/${c.id}/">Use these steps</a>.` : `Left-handed? <a href="/${pathOf(c.id, true)}/">Use these steps</a>.`}</p>
</div><img class="pic" src="/knots/${path}/done.webp" width="640" height="640" alt="A finished ${k.name}${k.kind === 'bow' ? '' : ' knot'}, seen in the mirror" fetchpriority="high" /></div>
<h2>Step by step</h2>
<p>Each picture is what you see when you look down at yourself. Your left is on the left. The gold thread shows where the ${k.kind === 'bow' ? 'end' : 'wide end'} went. The last picture is in the mirror.</p>
<ol class="steps">
${steps.map((s, i) => `<li><img src="/knots/${path}/${i + 1}.webp" width="640" height="640" loading="lazy" alt="${attr(s.text)}" /><h3>${i + 1}. ${s.title}</h3><p>${s.text}</p>${s.tip ? `<p class="tip">${s.tip}</p>` : ''}</li>`).join('\n')}
</ol>
<h2>When to wear it</h2>
<p>${c.wear}</p>
<h2>If it goes wrong</h2>
<dl>${c.fixes.map(([q, answer]) => `<dt>${q}</dt><dd>${sides(answer, lefty)}</dd>`).join('')}</dl>
<h2 id="knots">${first ? 'More knots, left-handed' : 'Try next'}</h2>
<ul class="cards">${c.next.map((id) => card(id, lefty)).join('')}</ul>`,
    }),
  };
}

const hub = () => ({
  path: 'knots',
  html: page({
    path: 'knots',
    crumb: 'Knots',
    title: '10 Ways to Tie a Tie: Every Knot in Pictures | necktie.fit',
    description: 'Nine necktie knots and a bow tie, each with step-by-step pictures from your own point of view. See which are easy, which are small, and which suit your collar.',
    body: `<h1 style="margin-top:40px">Ten ways to tie a tie</h1>
<p>New to this? Start with the <a href="/four-in-hand/">Four-in-Hand</a>. For an interview or a wedding, the <a href="/half-windsor/">Half Windsor</a> is a safe choice. If you are left-handed, there is <a href="/left-handed/">a guide for you</a>.</p>
<ul class="cards" style="margin-top:32px">${COPY.map((c) => card(c.id).replace(/<p>.*<\/p>/, `<p>${LEVEL[knot(c.id).difficulty]}. ${knot(c.id).blurb}</p>`)).join('')}</ul>`,
  }),
});

export function pages() {
  return [hub(), ...COPY.map((c) => guide(c, false)), guide(LEFTY, true), ...COPY.filter((c) => c.id !== LEFTY.id).map((c) => guide(c, true))];
}

export const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', ...pages().map((p) => `${p.path}/`)].map((p) => `  <url><loc>${SITE}/${p}</loc></url>`).join('\n')}
</urlset>
`;

/** what scripts/stills.mjs has to photograph */
export const stills = () => [false, true].flatMap((lefty) => COPY.map((c) => ({ dir: pathOf(c.id, lefty), id: c.id, lefty, steps: knot(c.id).build(lefty).steps.length })));
