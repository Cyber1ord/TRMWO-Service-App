# Napkin Runbook

## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".

## Execution & Validation (Highest Priority)
1. **[2026-11-28] Never commit or push without an explicit ask**
   Do instead: leave changes in the working tree, report them, and wait for "commit"/"push".
2. **[2026-11-28] Do not attribute test failures to a fix before checking the baseline**
   Do instead: run the failing suites on the pre-fix commit in a scratch worktree, then compare per-suite pass/fail counts.
3. **[2026-11-28] Build agents run in parallel worktrees and must be merged only after their tests pass**
   Do instead: check each agent's worktree branch, run its tests, then merge; keep it out of native-engine until verified.
4. **[2026-11-28] Engine tests need the built engine binary**
   Do instead: set RS_ENGINE to the built rs-engine path before running tests/e2e/engine.test.js.

## Shell & Command Reliability
1. **[2026-11-28] `.claude/` holds agent worktree checkouts and local settings**
   Do instead: stage only named project paths; never `git add -A` or `git add .claude`.
2. **[2026-11-28] Never commit key material**
   Do instead: before any commit, run `git status` and confirm no `*.pem` or `keys/` entries are staged (.gitignore covers them; the activation private key must never reach the public repo).

## Domain Behavior Guardrails
1. **[2026-11-28] Blurry screens come from the page's 480x270 proxy tiles**
   Do instead: feed screen outputs from the engine's full-size program picture, falling back to the page picture only when the engine is off.
2. **[2026-11-28] Mark pre-roll is silently skipped when recording audio bitrate differs from the stream's**
   Do instead: match recording audio bitrate to the stream, or show a warning when pre-roll cannot start.
3. **[2026-11-28] Mark must not silently change the recording format**
   Do instead: when pre-roll forces mkv/H.264, show a message saying so.
4. **[2026-11-28] Pre-roll encoder should run only while live**
   Do instead: default pre-roll to "only while live" with an explicit switch to keep it always on.

## User Directives
1. **[2026-11-28] Wait for "Build" before building new features or installers**
   Do instead: plan and describe the change first; build only when told to build.
2. **[2026-11-28] Give regular status updates during long tasks**
   Do instead: post a short progress line every few minutes and immediately when an agent finishes or stalls; do not leave long silent waits.
3. **[2026-11-28] Ask when something is unclear instead of guessing**
   Do instead: ask one focused question, naming the exact item, before acting on an ambiguous request.
4. **[2026-11-28] Planning and building split across models when asked**
   Do instead: plan with the Opus model and build with Sonnet via the Agent tool's model parameter.
