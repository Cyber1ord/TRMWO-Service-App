# Napkin Runbook

## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".

## Execution & Validation (Highest Priority)
1. **[2026-11-28] Never commit or push without an explicit ask**
   Do instead: leave changes in the working tree, report them, and wait for "commit"/"push".
2. **[2026-12-07] app/ and browser/ must stay identical**
   Do instead: after editing app/, run `for f in $(git diff --name-only | grep '^app/'); do cp "$f" "browser/${f#app/}"; done` and `cmp` the pairs before reporting.
3. **[2026-12-07] Run e2e tests in a scratch copy, not in the repo**
   Do instead: `rm -rf /tmp/snap && mkdir /tmp/snap && cp -r app tests /tmp/snap/ && cd /tmp/snap && TRMWO_KJV=/tmp/m/kjv.json NODE_PATH=/opt/npm-tools/node_modules node tests/regress.js <name>`; also run `node tests/names.js` and `node tests/smoke.js` after touching index.html.
4. **[2026-12-07] CI runs EVERY file in tests/e2e, so a throwaway or investigation test breaks the build**
   Do instead: keep only tests that pass reliably; delete diagnostic tests before pushing (the netdrop test failed the first 1.47.10 run).
5. **[2026-12-07] CI regression takes 20-25 min and a timing test can flake (pressure, proof)**
   Do instead: re-run that suite locally in /tmp/snap; if it passes, `gh run rerun <id> --failed` instead of changing code.
6. **[2026-12-07] Building = push first, then dispatch the "Release (all downloads)" workflow**
   Do instead: `gh workflow run "Release (all downloads)" --ref native-engine -f version=X -f desktop_only=true -f only=windows|mac-intel -f prerelease=true -f engine=true`; bump the version each time; a rerun builds all desktop targets but publishes only the requested one.
7. **[2026-11-28] Do not attribute test failures to a fix before checking the baseline**
   Do instead: run the failing suites on the pre-fix commit in a scratch worktree, then compare per-suite pass/fail counts.
8. **[2026-11-28] Build agents run in parallel worktrees and must be merged only after their tests pass**
   Do instead: check each agent's worktree branch, run its tests, then merge; keep it out of native-engine until verified.
9. **[2026-11-28] Engine tests need the built engine binary**
   Do instead: set RS_ENGINE to the built rs-engine path before running tests/e2e/engine.test.js.

10. **[2026-12-22] Pressing every control finds faults the suites miss**
   Do instead: before a release, drive all buttons, lists and switches once in a scratch copy and collect page errors (it found the Bible-list, Offering and bracket-name faults).

## Shell & Command Reliability
1. **[2026-11-28] `.claude/` holds agent worktree checkouts and local settings**
   Do instead: stage only named project paths (napkin.md is the one tracked file there); never `git add -A` or `git add .claude`.
2. **[2026-11-28] Never commit key material**
   Do instead: before any commit, run `git status` and confirm no `*.pem` or `keys/` entries are staged (.gitignore covers them; the activation private key must never reach the public repo).
3. **[2026-12-07] Waiting on CI in one tool call is cut at 10 min**
   Do instead: poll with `gh run view <id> --json status,conclusion` in loops under 9 min and post a status line between them.
4. **[2026-12-23] A test run left going in the background makes every timing test lie**
   Do instead: stop runs by process number, then look at `ps aux --sort=-%cpu` before measuring; `pkill -f` with a pattern that is also in the command itself can miss.
5. **[2026-12-23] Figures averaged since the start hide a change (the log said 30 fps while 1 a second came)**
   Do instead: log what happened in the last half minute, counted by RS itself, and compare it with what RS asked for.

## Domain Behavior Guardrails
1. **[2026-12-07] Any restart loop of a child process needs back-off**
   Do instead: the stream encoder was started again for every picture (100+ ffmpeg starts in 12 s), froze the helper and the app relaunched itself; use the encFails/encWait pattern in stream-helper.js and log ffmpeg's own error lines.
2. **[2026-12-07] The helper watchdog relaunches the app when /health does not answer**
   Do instead: when a user says "the app keeps restarting", ask for helper.log and look for "stopped answering", "encoder stopped" and "page stopped" lines first.
3. **[2026-12-07] User data and helper.log live in one folder per OS**
   Do instead: Windows `%LOCALAPPDATA%\TRMWO Service App`, Mac `~/Library/Application Support/TRMWO Service App`; license.json, approved-cache.json and trial.json hold activation, so say so before telling anyone to clear the folder.
4. **[2026-12-07] The status board has a fixed 4 x 2 tile grid**
   Do instead: a 9th tile overlaps the sound meters; put new readouts in the header strip or a meter row, and check with `TRMWO_DEBUG.drawStatus` rendered to a canvas.
5. **[2026-11-28] Blurry screens come from the page's 480x270 proxy tiles**
   Do instead: feed screen outputs from the engine's full-size program picture, falling back to the page picture only when the engine is off (`engScreens` is off by default; the engine's JPEG copy made projectors stutter).
6. **[2026-11-28] Mark's pre-roll: same sound bitrate as the stream, never a silent change of format, encoder only while live**
   Do instead: match the recording's audio bitrate to the stream or show a warning; when pre-roll forces mkv/H.264 say so; keep "only while live" as the default.
7. **[2026-12-23] `document.hidden` is never true in the desktop app (backgroundThrottling is off), and a minimised window on Windows gets about one refresh a second**
   Do instead: anything that must keep moving on air uses `window.TRMWO_refreshGone()` (js/meters.js) and the background timer, never requestAnimationFrame alone; run `outofsight`.
8. **[2026-12-23] The browser's H.264 is a variable rate: the setting is an average, peaks go up to double**
   Do instead: never treat the set Mbps as a ceiling when planning for a line; a copy made by the helper (NVENC cbr) is strict. The brake (`brakeTick`) works only with one platform on air.
9. **[2026-12-22] BtbN's `releases/latest` is a dated build with other file names**
   Do instead: use `releases/download/latest/` in build scripts; "No Windows FFmpeg build found" means the address, not our code.
10. **[2026-12-22] Sound must never travel behind a picture that can be slow**
   Do instead: feed a platform's sound straight from the stream (`ownSound` in stream-helper.js); run `slowcopy`, `quality`, `seamless`, `upfit` after touching it.

## User Directives
1. **[2026-11-28] Wait for "Build" before building new features or installers**
   Do instead: plan and describe the change first; build only when told to build. "Don't build" means send a mockup or description only.
2. **[2026-11-28] Give regular status updates during long tasks**
   Do instead: post a short progress line every few minutes and immediately when an agent finishes or stalls; do not leave long silent waits.
3. **[2026-11-28] Ask when something is unclear instead of guessing**
   Do instead: ask one focused question, naming the exact item, before acting on an ambiguous request.
4. **[2026-11-28] Planning and building split across models when asked**
   Do instead: plan with the Opus model and build with Sonnet via the Agent tool's model parameter.
5. **[2026-12-07] Commit trailer and screenshots**
   Do instead: end commits with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and the `Claude-Session:` line; send a screenshot of any UI change.
