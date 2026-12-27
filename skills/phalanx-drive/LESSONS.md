# phalanx-drive lessons

Newest last. Symptom, cause, what to do.

## 2026-12-27 - USB-MIDI firmware run (session USB-Stack, not finished when recorded)

### web planner sites

- **DeepSeek** answered the first message with "Send failed. Try again later."; once followed by a "verify you're
  human" check. Ask the user; do not retry in a loop.
- **Qwen**: the chat was created, but `check` failed at stage `reply` after 200 s: the message arrives, the bridge
  does not see the answer. One run got a single prose reply. Cause not found (guess: reply selector).
- **Kimi**: `check` failed at stage `input`, "input field not found".
- **Gemini**: `check` ok in 20 s and planned well. It replies with a `js` fence.
- `chat-bridge --listen PORT check` said "no chat-bridge serving"; `curl -X POST .../v1/check` on the same port
  worked.
- Run `check` before starting a planner; it saves a silent idle session.

### planner

- `504: no reply seen before timeout`, "stopped after 0 replies": only in the session's output, not in the
  transcript, which just ends at the goal. Keep a `watch` log running.
- A first reply in prose gets "I could not read your last reply"; approve it, it usually recovers.
- The planner's file list leaves out untracked files, so it saw an example directory as "(empty)" and its patch was
  refused: "the file exists, patch it". Move old attempts aside first (`git stash push -u -- PATHS`) and tell the
  user.
- A patch is refused when `old` is not unique in the file; the planner retries by itself.
- Bundling four files and the full build in one task ran into the token cap. Ask for one or two files.
- `agent-N` stays open after a run: `/agent close agent-N` before the next one.

### worker

- After `/restart` the list showed `qwen3.8-27b`, but the worker's requests went to the saved default
  `agnes-2.5-flash`, pin or not. `/model qwen3.8-27b` then a one-word prompt fixed and proved it. Cause not found.
- The 100k task cap counts the tokens of all requests of the task: agnes 34 requests, 569k; Qwen 17 requests,
  250k and no change. Small tasks only.
- `ledger.js` shows this at a glance; `triage.js --session USB-Stack` found 0 turnarounds, worker runs of a planner
  seem not to be in the session cache (guess).

### coordination

- Another Claude session committed, pushed, edited `CLAUDE.md` and reinstalled qjsm and phalanx during the run.
  `ListAgents` and one message about files and sessions first; re-read `git log` before committing.
- A planner fix in `lib/planner/` reaches a running session only after its `/restart`.
