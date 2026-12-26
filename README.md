# Tie POV

Learn to tie a tie from your own point of view. Nine necktie knots and a bow tie, shown in 3D through your own eyes, with a mirror beside the instructions.

**Live:** https://necktie.fit

![Tie POV](docs/screenshot.jpg)

## Run

```sh
npm install
npm run dev      # local dev server
npm run build    # typecheck + static build into dist/
```

Pushing to `main` builds and publishes to GitHub Pages (`.github/workflows/pages.yml`).

## Knot pages

`npm run build` also writes a page for each knot (`/half-windsor/`, `/left-handed/half-windsor/`, `/knots/` and so on) and the sitemap. The moves come from `src/knots/`; the other words are in `src/pages/content.ts`. The pictures are in `public/knots/`: run `npm run stills` against a dev server when the scene or a knot changes. `npm run dev` does not serve these pages, so use `npm run build && npm run preview`.

## Keys

| Key | Does |
| --- | --- |
| `←` `→` | back / next move |
| `A` | show the move again |
| `Space` | play all / pause |
| `R` | start over |
| `1` `2` `3` | POV / mirror / orbit |
| `C` `+` `−` | re-centre, zoom |
| `K` | choose a knot |

## Links

Deep links use the URL hash, e.g. `#knot=windsor&step=3&view=mirror&lefty=1`.
The app wears "Sewn In": a cotton shirt, ribbed silk and a path sewn in thread. Older experimental looks for the 3D scene: `#look=atelier`, `woodblock`, `blueprint`, `riso`, `noir`.

## Code

- `src/knots/` knot definitions (Fink–Mao sequences, bow tie)
- `src/tie/` the tie itself: choreography, rope sim, ribbon mesh, fabric
- `src/scene/` the shirt (`tailor.ts`), cloth shader (`cloth.ts`), path thread (`thread.ts`), light (`sewn.ts`), room (`room.ts`), wooden head (`head.ts`, `wood.ts`)
- `public/fonts/` Bodoni Moda and Jost, both under the SIL Open Font License
- `src/looks.ts` alternate art directions
- `scripts/` Playwright screenshot and behaviour checks (`npm run check` against a dev server on port 5199, or set `PORT`)
- `scripts/phones/` checks a site on iPhone simulators; `scripts/phones-flow/` says what to do on this one (`npm run phones`)
