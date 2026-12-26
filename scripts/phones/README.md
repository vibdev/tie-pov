# Checking a site on iPhone simulators, quickly

`run.mjs` checks a built site in a headless browser, then in Safari on real iPhone simulators, and ends with a list of what is wrong and one sheet of pictures per pose. This folder knows nothing about any one site. Everything about the site is in a **flow file**.

```sh
node run.mjs <flow.mjs>                       # headless layout check only
node run.mjs <flow.mjs> <command> [...]       # then every phone whose agent-device command is given
```

| Option | Does |
| --- | --- |
| `--dist <folder or URL>` | checks that build instead of making one (an old release, for example), or a server that is already running (`--dist http://localhost:3000`), for apps that are not just files |
| `--skip-headless` | simulators only |
| `--only <text>` | only poses whose name contains it: `--only "closed landscape"`. For looking into one failure; a full pass has no `--only` |
| `--clear-tabs` | first closes **every** Safari tab on those simulators, whoever opened it |
| `--real-time` | never skips through the site's own animations |

It exits with 1 if anything failed. Pictures, sheets and `events.ndjson` (every report from the pages) are in the folder it prints.

## Needs

- macOS with Xcode and its iPhone simulators; Node 20 or later. The engine imports only Node's own modules.
- T3 Code's `device_open`, for the `agent-device` commands (written against agent-device 0.22.0).
- A Playwright Chromium for the headless half and for PNG sheets. The flow hands it in; without one there is no headless half, and the sheets are HTML.

## Setup, once per session

1. `device_list`, then `device_open` for each phone. It boots a phone that is off. Each call returns a command such as `~/.t3/userdata/device/targets/t3-.../agent-device`. The commands are bound to your thread: never take one from another thread or an old log.
2. Prepare the test runners, all at once: `<command> prepare ios-runner --timeout 100000 & ...; wait`.
3. Straight after a boot, let the Mac calm down for a few minutes (`uptime`); phones that have just started do a lot of work of their own.
4. `node run.mjs <flow.mjs> <command> <command> <command>`.
5. When finished, run `<command> close` for each, so that other threads can use the phones.

## Your own flow

Two files.

**`flow.mjs`** (runs in Node), default export:

| Field | |
| --- | --- |
| `build(out)` | builds the site into `out` and returns the folder to serve |
| `pageScript` | file URL of the page script below |
| `browser()` | optional: launches Playwright's Chromium |
| `path` | optional: the page to open, default `/` |
| `sections` | `[{ name, acts, at, stepwise }]`, done in every pose. Each section is one agent-device request, so keep it under about 40 s. `at` (optional) is a selector to scroll to first. Positions are read once per section, after that scroll, so everything a section taps must be in view together. `stepwise: true` (optional) does one act at a time, for a section that moves what it taps: a form that opens the keyboard, a list that grows. It scrolls to each control, reads its position afresh, and puts the keyboard away in between. About a second more per act |
| `looks` | optional, for the headless half: `[{ name, shot, go(page) }]` |
| `pages` | optional: other headless page sizes, `{ name: [width, height, [safe top, right, bottom, left]] }` |
| `poses` | optional: `{ 'iPhone Duo': [['closed', 'portrait'], ...] }` to change what a phone goes through |

An act has a `name`, one of `tap: '<control>'`, `drag: [x, y]` (in parts of the free space) or `pinch: <scale>`, and optionally `shot` (take a picture, with this file name), `settle` (ms to give the page, default 300), `realTime` (ms more under `--real-time`) and `expect(after, before, memo)`, which returns what is wrong, or something falsy.

**`page.js`** (a classic script added to the page, only in tests) sets `window.__page`. Everything in it is optional:

| Field | |
| --- | --- |
| `ready()` | the page can be looked at. Default: it has loaded |
| `busy()` | 0 at rest; otherwise how far along the running animation or loading is, up to 1. Without it, an answer that takes a while is looked at too early |
| `state()` | anything `expect` needs, as plain data |
| `controls` | `{ name: selector }`: must always be on the screen, uncovered, and can be tapped by name. For fixed bars and one-screen apps; things further down a page belong in `places` |
| `bare` | selector of the element that is safe to tap and drag on, such as a canvas. Default: anything that is not a link, button, field or other control |
| `places` | optional: more things to tap by name, without checking them |
| `words` | optional: `[{ within, parts: { name: { selector, optional } } }]`: text that must be there and not be cut by its box (`within`). Only text counts, not decoration that spills over |
| `apart` | optional: `[[name, selector, name, selector]]`: must not overlap |
| `inside` | optional: `{ name: selector }`: must be wholly on the screen |
| `panels` | optional: `[{ name, selector, open() }]`: must fit, or scroll, when open |
| `canvases` | optional: `[{ selector, maxDpr, wrong }]`: must be drawn for the size they are shown at |
| `hurry()` | optional: plays the current animation on for a moment, if the site has a way to |
| `sight()` | optional: `[x, y]` that stops changing when the picture has stopped moving |
| `problems()` | optional: any other checks, as a list of sentences |

## How it is quick, and still sure

- Many touches go in one `agent-device batch`. A separate command per touch costs about half a second extra each time.
- The page reports when it has come to rest and where every touch landed. A touch that landed elsewhere, or a picture taken before the page was at rest, is never counted: the section is done again on a fresh page, act by act (at most three times in all), with a `note`. After that it is a FAIL.
- Taps go by position, because label presses are refused in landscape Safari. The position on the screen is worked out from one tap on a bare spot, and again whenever the page changes size.
- Phones are turned and folded with the page open, as people do it. That is what finds pages that do not adjust.
- The headless half runs first, because it finds most layout bugs in seconds.

## Things that go wrong, and what to do

| What you see | Why, and what to do |
| --- | --- |
| `DEVICE_IN_USE` | Another thread's session holds the phone. Ask that thread to run `close` with its own command; do not close or reuse its session. |
| A phone is missing from `device_list` | T3's list leaves out simulators that have never been booted. Boot it once, in Xcode for example. |
| First `open` or `snapshot` stops after 90 s | The XCTest runner is still being built. Do step 2 of the setup first. |
| `Runner did not accept connection` | Seen when a runner was prepared while other phones were busy. Send those to the home screen and prepare again. |
| `main thread execution timed out`, `still finishing a previous command` | The runner in that phone is stuck, usually from a turn, and stays stuck (over 3 minutes when watched). `<command> close`, then `<command> open com.apple.mobilesafari`: about 8 s. The engine does this by itself, with a `note`. |
| `could not be confirmed as the element a tap would reach`, `not hittable` | Label presses are refused in landscape Safari. The engine taps by position instead. |
| `The panel table of iPhone Duo did not answer`, timeouts of 200 s | The Mac is overloaded: too many phones drawing at once, or phones that have only just booted. Send idle phones home (`<command> home`) and wait. |
| `Selector matched 2 distinct actionable elements` | Safari has several of the same control, `Close` in the tab view for instance. Press by position. |
| `note ... done again, act by act (the tap landed on X)` | Safari moved its bars after the taps were lined up, or the page moved the control. It has been dealt with; only a FAIL needs you. If the same section says so in every pose, give it `stepwise: true`. |
| `note ... done again, act by act (the picture was taken before the page came to rest)` | The Mac was slow, or that act needs a longer `settle` in the flow. |
| Pages in landscape, or on an open Duo, are shorter than in `PAGES` | Another tab is open, and Safari shows its tab bar. Use `--clear-tabs`. |
| `Safari can't open the page` in a leftover tab | A run was killed outright. Ctrl-C and SIGTERM close the tab; SIGKILL cannot. Use `--clear-tabs`. |

## Things worth knowing about the phones

- Safari moves its bars by itself. On an open Duo a drag over the page folds them away and the page grows by up to about 80 points, moving every control.
- A closed Duo on its side has Safari's buttons in a column at the left, so the page does not start at the screen's left edge.
- Poses and turns can change the page a moment after the last resize event. The engine waits, then uses the last report.
- Every action on a Duo is slower (about 0.8 s a press, against 0.45 s), because agent-device looks up the lit screen each time.
- Slowing a page's drawing while nothing happens was tried, to spare the Mac: it made no difference.
- Pictures from the test runner leave out the Dynamic Island. Its place is in the reported safe area.
- A turn sometimes hangs the test runner (seen on about every other pass). It gives up after 30 s and is then useless until its session is closed. Phones left lying sideways seem likelier to do it, so the engine stands them up at the end.
- The fingers of a pinch start or end a fifth of the screen's short side above and below its middle, whatever the scale. The engine looks for a spot with that much room, and says so when a layout has none.
- Opening a Duo straight from closed and upright turns and unfolds the page in one go. That is the change that left a canvas at the wrong size, so the poses are in that order.
- Pictures through `simctl` (agent-device's default) take 3 to 5 s each when several phones use it at once; through the test runner (`captureBackend: 'runner'`) 0.3 to 0.6 s. A phone on its own is as quick with `simctl`.
- One batch may take 60 s at most.
- `record stop` saved the film in the current folder although `record start` had been given a path. Check `git status` after trying it.
- `100vh`, fixed bars and safe areas behave differently in Safari from any headless browser. The headless half cannot find bugs in how Safari itself resizes a page: only the simulators can.
