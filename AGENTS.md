# For agents working on this site

## Checking it on iPhones

Do not write your own simulator scripts: `npm run phones` does the whole job.

```sh
npm run phones                          # layout at every iPhone page size, headless, about 30 s. Use it after each CSS change
npm run phones -- <cmd> <cmd> <cmd>     # the same, then Safari on the 17e, 18 Pro Max and Duo with real touches, about 5 minutes
npm run phones -- --skip-headless --only "closed landscape" <duo cmd>    # one pose, about a minute
npm run phones -- --dist <folder> ...   # another build, such as an old release
```

`<cmd>` is the `agent-device` command that T3's `device_open` returns, one per phone. Read the setup steps in [scripts/phones/README.md](scripts/phones/README.md) first; it also has the failure messages and their fixes.

- Find bugs with the headless check, and confirm on the simulators once at the end. Do not walk every phone again after each tweak: use `--only`.
- Look at the `sheet-*.png` pictures as well as the pass/fail list. The list knows about missing, cut, covered and overlapping things, not about ugly ones.
- What is tapped and expected is in `scripts/phones-flow/`. Change it there when the site's controls change.

`npm run check` tests behaviour (18 checks, about 15 s, needs `npx vite --port 5199`).

Pushing to `main` publishes to necktie.fit.
